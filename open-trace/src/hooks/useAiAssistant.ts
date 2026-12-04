import { useCallback, useEffect, useRef, useState } from 'react';
import { apiFetchJson } from '../lib/apiClient';
import type {
  AIConversationRecord,
  NavSection,
  OpenTraceState,
  VoiceConfigStatus,
} from '../types';

export type VoicePlaybackState = 'idle' | 'loading' | 'playing' | 'paused';

interface UseAiAssistantArgs {
  conversations: AIConversationRecord[];
  currentSection: NavSection;
  onApplyServerState: (data: { state: OpenTraceState; calculation: unknown }) => void;
  onNavigate: (section: NavSection) => void;
}

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  0: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionErrorEventLike {
  error?: string;
}

interface SpeechRecognitionInstanceLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  onresult: ((e: SpeechRecognitionEventLike) => void) | null;
  onerror: ((e: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
}

export interface GeminiQuotaStatusInfo {
  category?: string;
  httpStatus?: number | null;
  errorCode?: string | null;
  model?: string;
  retryDelayMs?: number | null;
  quotaDetails?: string | null;
  message?: string | null;
  at?: string | null;
}

export interface GeminiAiStatusResponse {
  geminiConfigured?: boolean;
  model?: string;
  apiInterface?: string;
  freeTierLimits?: { rpm: number; tpm: number; rpd: number };
  quotaStatus?: GeminiQuotaStatusInfo | null;
}

function isDailyOrHardQuota(info: GeminiQuotaStatusInfo): boolean {
  const details = (info.quotaDetails || '').toLowerCase();
  const msg = (info.message || '').toLowerCase();
  return (
    details.includes('perday') ||
    details.includes('rpd') ||
    details.includes('limit=0') ||
    msg.includes('quota exhausted') ||
    (typeof info.retryDelayMs === 'number' && info.retryDelayMs > 60_000)
  );
}

export function useAiAssistant({
  conversations,
  currentSection,
  onApplyServerState,
  onNavigate,
}: UseAiAssistantArgs) {
  const [activeConversationId, setActiveConversationId] = useState<string>('');
  const [streamingText, setStreamingText] = useState<string>('');
  const [isStreaming, setIsStreaming] = useState<boolean>(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [lastFailedPrompt, setLastFailedPrompt] = useState<string | null>(null);
  const [geminiConfigured, setGeminiConfigured] = useState<boolean>(true);
  const [geminiModel, setGeminiModel] = useState<string>('gemini-4-hydrogen');
  const [freeTierLimits, setFreeTierLimits] = useState<{ rpm: number; tpm: number; rpd: number }>({
    rpm: 5,
    tpm: 250_000,
    rpd: 20,
  });
  const [quotaStatus, setQuotaStatus] = useState<GeminiQuotaStatusInfo | null>(null);
  const [quotaExhausted, setQuotaExhausted] = useState<boolean>(false);

  const [voiceConfig, setVoiceConfig] = useState<VoiceConfigStatus>({
    configured: false,
    defaultVoiceId: '',
    voices: [],
    missingSecrets: ['ELEVENLABS_API_KEY', 'ELEVENLABS_VOICE_ID'],
  });
  const [selectedVoiceId, setSelectedVoiceId] = useState<string>('');
  const [autoSpeak, setAutoSpeak] = useState<boolean>(false);
  const [muted, setMuted] = useState<boolean>(false);
  const [voiceState, setVoiceState] = useState<VoicePlaybackState>('idle');
  const [activeVoiceMessageId, setActiveVoiceMessageId] = useState<string | null>(null);
  const [voiceError, setVoiceError] = useState<string | null>(null);

  const [isListening, setIsListening] = useState<boolean>(false);
  const [micError, setMicError] = useState<string | null>(null);

  const streamAbortRef = useRef<AbortController | null>(null);
  const isSendingRef = useRef<boolean>(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioUrlRef = useRef<string | null>(null);
  const lastAudioPayloadRef = useRef<{ messageId: string; text: string } | null>(null);
  const recognitionRef = useRef<SpeechRecognitionInstanceLike | null>(null);

  useEffect(() => {
    if (!activeConversationId && conversations.length > 0) {
      setActiveConversationId(conversations[0].id);
    } else if (
      activeConversationId &&
      conversations.length > 0 &&
      !conversations.some((c) => c.id === activeConversationId)
    ) {
      setActiveConversationId(conversations[0].id);
    }
  }, [activeConversationId, conversations]);

  const refreshAiStatus = useCallback(async (clearErrorLock = false) => {
    try {
      const d = await apiFetchJson<GeminiAiStatusResponse>('/api/ai/status');
      setGeminiConfigured(Boolean(d?.geminiConfigured));
      if (d?.model) setGeminiModel(d.model);
      if (d?.freeTierLimits) setFreeTierLimits(d.freeTierLimits);
      if (clearErrorLock) {
        setQuotaExhausted(false);
        setAiError(null);
      }
      if (d?.quotaStatus) {
        setQuotaStatus(d.quotaStatus);
        if (!clearErrorLock && isDailyOrHardQuota(d.quotaStatus)) {
          setQuotaExhausted(true);
        }
      } else {
        setQuotaStatus(null);
        setQuotaExhausted(false);
      }
    } catch {
      // Ignore transient status fetch failure
    }
  }, []);

  useEffect(() => {
    void refreshAiStatus(false);

    apiFetchJson<VoiceConfigStatus>('/api/voice/config')
      .then((d) => {
        setVoiceConfig(d);
        if (d.defaultVoiceId) setSelectedVoiceId(d.defaultVoiceId);
      })
      .catch(() => {});

    return () => {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current = null;
      }
      if (audioUrlRef.current) {
        URL.revokeObjectURL(audioUrlRef.current);
      }
    };
  }, [refreshAiStatus]);

  const activeConversation =
    conversations.find((c) => c.id === activeConversationId) || conversations[0] || null;

  const stopAudio = useCallback(() => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
    }
    setVoiceState('idle');
    setActiveVoiceMessageId(null);
  }, []);

  const pauseAudio = useCallback(() => {
    if (audioRef.current && !audioRef.current.paused) {
      audioRef.current.pause();
      setVoiceState('paused');
    }
  }, []);

  const resumeAudio = useCallback(async () => {
    if (audioRef.current && audioRef.current.paused) {
      try {
        await audioRef.current.play();
        setVoiceState('playing');
      } catch (err) {
        setVoiceError(err instanceof Error ? err.message : 'Unable to resume audio playback.');
        setVoiceState('idle');
      }
    }
  }, []);

  const speakText = useCallback(
    async (messageId: string, text: string) => {
      setVoiceError(null);
      if (!voiceConfig.configured) {
        setVoiceError(
          'ElevenLabs voice requires ELEVENLABS_API_KEY and ELEVENLABS_VOICE_ID in Settings > Secrets.'
        );
        return;
      }

      if (audioRef.current) {
        audioRef.current.pause();
      }
      if (audioUrlRef.current) {
        URL.revokeObjectURL(audioUrlRef.current);
        audioUrlRef.current = null;
      }

      lastAudioPayloadRef.current = { messageId, text };
      setActiveVoiceMessageId(messageId);
      setVoiceState('loading');

      try {
        const res = await fetch('/api/voice/speak', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            text,
            voiceId: selectedVoiceId || voiceConfig.defaultVoiceId,
          }),
        });

        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          throw new Error(data.error || `ElevenLabs error (${res.status})`);
        }

        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        audioUrlRef.current = url;

        const audio = new Audio(url);
        audio.muted = muted;
        audioRef.current = audio;

        audio.onended = () => {
          setVoiceState('idle');
          setActiveVoiceMessageId(null);
        };
        audio.onerror = () => {
          setVoiceError('Browser audio playback failed.');
          setVoiceState('idle');
          setActiveVoiceMessageId(null);
        };

        await audio.play();
        setVoiceState('playing');
      } catch (err) {
        setVoiceError(err instanceof Error ? err.message : 'ElevenLabs synthesis failed.');
        setVoiceState('idle');
        setActiveVoiceMessageId(null);
      }
    },
    [muted, selectedVoiceId, voiceConfig.configured, voiceConfig.defaultVoiceId]
  );

  const replayLastAudio = useCallback(() => {
    if (audioRef.current && audioUrlRef.current) {
      audioRef.current.currentTime = 0;
      audioRef.current
        .play()
        .then(() => setVoiceState('playing'))
        .catch(() => setVoiceError('Unable to replay audio.'));
    } else if (lastAudioPayloadRef.current) {
      void speakText(lastAudioPayloadRef.current.messageId, lastAudioPayloadRef.current.text);
    }
  }, [speakText]);

  const toggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      if (audioRef.current) audioRef.current.muted = next;
      return next;
    });
  }, []);

  const stopStreaming = useCallback(() => {
    streamAbortRef.current?.abort();
    streamAbortRef.current = null;
    isSendingRef.current = false;
    setIsStreaming(false);
    setStreamingText('');
  }, []);

  const sendMessage = useCallback(
    async (
      rawMessage: string,
      options?: { regenerate?: boolean; overrideSection?: NavSection; bypassQuotaLock?: boolean }
    ) => {
      if (isSendingRef.current) {
        return;
      }

      if (quotaExhausted && !options?.bypassQuotaLock) {
        setAiError(
          quotaStatus?.message ||
            `Gemini (${geminiModel}) quota is currently exhausted. Click "Recheck & Retry" when quota resets, or continue using ElevenLabs voice and manual tools.`
        );
        return;
      }

      const trimmed = rawMessage.trim();
      if (!trimmed && !options?.regenerate) {
        setAiError('Please type a question first.');
        return;
      }

      isSendingRef.current = true;
      setAiError(null);
      setLastFailedPrompt(null);
      setIsStreaming(true);
      setStreamingText('');

      const controller = new AbortController();
      streamAbortRef.current = controller;

      try {
        const res = await fetch('/api/ai/chat/stream', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            message: trimmed,
            conversationId: activeConversation?.id || activeConversationId || '',
            pageContext: options?.overrideSection || currentSection,
            regenerate: Boolean(options?.regenerate),
          }),
        });

        const contentType = (res.headers.get('content-type') || '').toLowerCase();
        if (contentType.includes('text/html')) {
          throw new Error(`Chat endpoint returned HTML instead of JSON/SSE (HTTP ${res.status}).`);
        }
        if (!res.ok && contentType.includes('application/json')) {
          const errJson = await res.json();
          throw new Error(errJson.error || `Gemini error (${res.status})`);
        }
        if (!res.ok) {
          throw new Error(`Gemini request failed (HTTP ${res.status}).`);
        }
        if (!res.body) {
          throw new Error('Streaming response unavailable.');
        }

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';

        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const frames = buffer.split('\n\n');
          buffer = frames.pop() || '';

          for (const frame of frames) {
            const dataLine = frame
              .split('\n')
              .find((l) => l.startsWith('data: '));
            if (!dataLine) continue;
            const event = JSON.parse(dataLine.slice(6)) as {
              type: 'delta' | 'done' | 'error';
              text?: string;
              error?: string;
              category?: string;
              httpStatus?: number;
              errorCode?: string | null;
              model?: string;
              retryDelayMs?: number | null;
              quotaDetails?: string | null;
              conversation?: AIConversationRecord;
              navigationTarget?: NavSection | null;
              state?: OpenTraceState;
              calculation?: unknown;
            };

            if (event.type === 'delta' && event.text) {
              setStreamingText((prev) => prev + event.text);
            } else if (event.type === 'error') {
              const info: GeminiQuotaStatusInfo = {
                category: event.category,
                httpStatus: event.httpStatus ?? null,
                errorCode: event.errorCode ?? null,
                model: event.model || geminiModel,
                retryDelayMs: event.retryDelayMs ?? null,
                quotaDetails: event.quotaDetails ?? null,
                message: event.error || 'Gemini generation failed.',
                at: new Date().toISOString(),
              };
              if (event.category === 'QUOTA_EXHAUSTED' || event.httpStatus === 429) {
                setQuotaStatus(info);
                if (isDailyOrHardQuota(info)) {
                  setQuotaExhausted(true);
                }
              }
              throw new Error(event.error || 'Gemini generation failed.');
            } else if (event.type === 'done') {
              setQuotaStatus(null);
              setQuotaExhausted(false);
              if (event.state) {
                onApplyServerState({ state: event.state, calculation: event.calculation ?? null });
              }
              if (event.conversation) {
                setActiveConversationId(event.conversation.id);
                const lastAssistant = [...event.conversation.messages]
                  .reverse()
                  .find((m) => m.role === 'assistant');
                if (autoSpeak && voiceConfig.configured && !muted && lastAssistant) {
                  void speakText(lastAssistant.id, lastAssistant.content);
                }
              }
              if (event.navigationTarget && event.navigationTarget !== currentSection) {
                onNavigate(event.navigationTarget);
              }
            }
          }
        }
      } catch (err) {
        if ((err as Error).name !== 'AbortError') {
          setAiError(err instanceof Error ? err.message : 'Unable to reach OPEN TRACE AI.');
          if (trimmed) setLastFailedPrompt(trimmed);
        }
      } finally {
        streamAbortRef.current = null;
        isSendingRef.current = false;
        setIsStreaming(false);
        setStreamingText('');
      }
    },
    [
      activeConversation?.id,
      activeConversationId,
      autoSpeak,
      currentSection,
      geminiModel,
      muted,
      onApplyServerState,
      onNavigate,
      quotaExhausted,
      quotaStatus?.message,
      speakText,
      voiceConfig.configured,
    ]
  );

  const createNewConversation = useCallback(
    async (title = 'New Investigation') => {
      setAiError(null);
      try {
        const data = await apiFetchJson<{
          state?: OpenTraceState;
          calculation?: unknown;
          conversation?: AIConversationRecord;
        }>('/api/ai/conversations', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ title }),
        });
        if (data.state) {
          onApplyServerState({ state: data.state, calculation: data.calculation });
          if (data.conversation?.id) setActiveConversationId(data.conversation.id);
        }
      } catch (err) {
        setAiError(err instanceof Error ? err.message : 'Unable to start new conversation.');
      }
    },
    [onApplyServerState]
  );

  const clearActiveConversation = useCallback(async () => {
    if (!activeConversation) return;
    try {
      const data = await apiFetchJson<{ state?: OpenTraceState; calculation?: unknown }>(
        `/api/ai/conversations/${activeConversation.id}/clear`,
        { method: 'POST' }
      );
      if (data.state) {
        onApplyServerState({ state: data.state, calculation: data.calculation });
      }
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Unable to clear conversation.');
    }
  }, [activeConversation, onApplyServerState]);

  const deleteConversation = useCallback(
    async (id: string) => {
      try {
        const data = await apiFetchJson<{ state?: OpenTraceState; calculation?: unknown }>(
          `/api/ai/conversations/${id}`,
          { method: 'DELETE' }
        );
        if (data.state) {
          onApplyServerState({ state: data.state, calculation: data.calculation });
          if (activeConversationId === id) {
            setActiveConversationId(data.state.conversations?.[0]?.id || '');
          }
        }
      } catch (err) {
        setAiError(err instanceof Error ? err.message : 'Unable to delete conversation.');
      }
    },
    [activeConversationId, onApplyServerState]
  );

  const startVoiceInput = useCallback(
    (onTranscriptReady: (transcript: string) => void) => {
      setMicError(null);
      const win = window as unknown as {
        SpeechRecognition?: new () => SpeechRecognitionInstanceLike;
        webkitSpeechRecognition?: new () => SpeechRecognitionInstanceLike;
      };
      const SpeechCtor = win.SpeechRecognition || win.webkitSpeechRecognition;
      if (!SpeechCtor) {
        setMicError(
          'Browser speech recognition is not supported in this browser. You can still type questions directly.'
        );
        return;
      }

      if (isListening && recognitionRef.current) {
        recognitionRef.current.stop();
        setIsListening(false);
        return;
      }

      try {
        const recognition = new SpeechCtor();
        recognition.lang = 'en-IN';
        recognition.interimResults = false;
        recognition.maxAlternatives = 1;
        recognitionRef.current = recognition;
        setIsListening(true);

        recognition.onresult = (event) => {
          const transcript = event.results?.[0]?.[0]?.transcript?.trim() || '';
          setIsListening(false);
          if (transcript) {
            onTranscriptReady(transcript);
          } else {
            setMicError('No speech detected. Try speaking clearly closer to the microphone.');
          }
        };

        recognition.onerror = (event) => {
          setIsListening(false);
          const code = event.error || 'unknown';
          if (code === 'not-allowed' || code === 'service-not-allowed') {
            setMicError('Microphone permission denied. Allow microphone access in browser settings or type below.');
          } else if (code === 'no-speech') {
            setMicError('No speech heard. Click the microphone to try again.');
          } else {
            setMicError(`Voice recognition error (${code}). You can type your question directly.`);
          }
        };

        recognition.onend = () => {
          setIsListening(false);
        };

        recognition.start();
      } catch (err) {
        setIsListening(false);
        setMicError(err instanceof Error ? err.message : 'Could not start microphone recognition.');
      }
    },
    [isListening]
  );

  return {
    activeConversation,
    activeConversationId,
    setActiveConversationId,
    streamingText,
    isStreaming,
    aiError,
    lastFailedPrompt,
    geminiConfigured,
    geminiModel,
    freeTierLimits,
    quotaStatus,
    quotaExhausted,
    refreshAiStatus,
    sendMessage,
    stopStreaming,
    createNewConversation,
    clearActiveConversation,
    deleteConversation,
    // Voice & Audio
    voiceConfig,
    selectedVoiceId,
    setSelectedVoiceId,
    autoSpeak,
    setAutoSpeak,
    muted,
    toggleMute,
    voiceState,
    activeVoiceMessageId,
    voiceError,
    speakText,
    pauseAudio,
    resumeAudio,
    stopAudio,
    replayLastAudio,
    // Mic
    isListening,
    micError,
    startVoiceInput,
  };
}
