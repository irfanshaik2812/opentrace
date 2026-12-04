import { useCallback, useEffect, useRef, useState } from 'react';
import { apiFetchJson } from '../lib/apiClient';
import {
  decodeAndValidateAudioBlob,
  encodeAudioBufferToWavBlob,
  extensionForAudioMime,
  isStandardPlayableAudioMime,
  normalizeAudioMimeType,
  selectSupportedAudioMimeType,
} from '../lib/audioRecorderHelper';
import type {
  VoiceCaptureState,
  VoiceExtractResponse,
  VoiceFormScope,
  VoiceLanguageCode,
} from '../types';

export const VOICE_LANGUAGE_OPTIONS: Array<{ code: VoiceLanguageCode; label: string; bcp47: string }> = [
  { code: 'auto', label: 'Auto Detect (Multi)', bcp47: 'en-IN' },
  { code: 'en', label: 'English', bcp47: 'en-IN' },
  { code: 'te', label: 'Telugu (తెలుగు)', bcp47: 'te-IN' },
  { code: 'hi', label: 'Hindi (हिन्दी)', bcp47: 'hi-IN' },
  { code: 'ta', label: 'Tamil (தமிழ்)', bcp47: 'ta-IN' },
];

export type VoiceFailureSource =
  | 'microphone'
  | 'recording'
  | 'elevenlabs'
  | 'browser-speech'
  | 'gemini'
  | null;

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  0: SpeechRecognitionAlternativeLike;
  isFinal?: boolean;
}

interface SpeechRecognitionEventLike {
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionErrorEventLike {
  error?: string;
}

interface SpeechRecognitionInstanceLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  onresult: ((e: SpeechRecognitionEventLike) => void) | null;
  onerror: ((e: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const res = String(reader.result || '');
      const idx = res.indexOf(',');
      resolve(idx >= 0 ? res.slice(idx + 1) : res);
    };
    reader.onerror = () => reject(new Error('Failed to read recorded audio bytes.'));
    reader.readAsDataURL(blob);
  });
}

export function isBrowserSpeechRecognitionSupported(): boolean {
  if (typeof window === 'undefined') return false;
  const win = window as unknown as {
    SpeechRecognition?: unknown;
    webkitSpeechRecognition?: unknown;
  };
  return Boolean(win.SpeechRecognition || win.webkitSpeechRecognition);
}

export function useVoiceToForm() {
  const [captureState, setCaptureState] = useState<VoiceCaptureState>('READY');
  const [language, setLanguage] = useState<VoiceLanguageCode>('auto');
  const [transcript, setTranscript] = useState<string>('');
  const [liveTranscript, setLiveTranscript] = useState<string>('');
  const [durationSec, setDurationSec] = useState<number>(0);
  const [engineUsed, setEngineUsed] = useState<'elevenlabs-scribe' | 'browser-speech' | 'manual' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [failureSource, setFailureSource] = useState<VoiceFailureSource>(null);
  const [extracting, setExtracting] = useState<boolean>(false);
  const [geminiQuotaExhausted, setGeminiQuotaExhausted] = useState<boolean>(false);
  const [extracted, setExtracted] = useState<VoiceExtractResponse | null>(null);
  const [hasLastAudio, setHasLastAudio] = useState<boolean>(false);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const recognitionRef = useRef<SpeechRecognitionInstanceLike | null>(null);
  const timerRef = useRef<number | null>(null);
  const startTimestampRef = useRef<number>(0);
  const cancelledRef = useRef<boolean>(false);
  const browserTranscriptRef = useRef<string>('');
  const lastAudioRef = useRef<{ blob: Blob; mimeType: string; decodedBuffer: AudioBuffer | null } | null>(null);

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const releaseMedia = useCallback(() => {
    clearTimer();
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
    }
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // Ignore already-stopped recognition
      }
      recognitionRef.current = null;
    }
  }, [clearTimer]);

  useEffect(() => {
    return () => {
      cancelledRef.current = true;
      releaseMedia();
    };
  }, [releaseMedia]);

  const resetCapture = useCallback(() => {
    cancelledRef.current = true;
    releaseMedia();
    mediaRecorderRef.current = null;
    chunksRef.current = [];
    browserTranscriptRef.current = '';
    lastAudioRef.current = null;
    setHasLastAudio(false);
    setCaptureState('READY');
    setTranscript('');
    setLiveTranscript('');
    setDurationSec(0);
    setEngineUsed(null);
    setError(null);
    setFailureSource(null);
    setExtracted(null);
  }, [releaseMedia]);

  const uploadAudioToElevenLabs = useCallback(
    async (audioBlob: Blob, rawMimeType: string, decodedBuffer: AudioBuffer | null): Promise<void> => {
      const cleanMime = normalizeAudioMimeType(rawMimeType || audioBlob.type);
      const ext = extensionForAudioMime(cleanMime);
      const sendUpload = async (blobToUpload: Blob, mimeToUpload: string, filename: string) => {
        const audioBase64 = await blobToBase64(blobToUpload);
        return apiFetchJson<{ text: string; languageCode?: string; engine?: string }>(
          '/api/voice/transcribe',
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              audioBase64,
              mimeType: mimeToUpload,
              filename,
              language,
            }),
          }
        );
      };

      try {
        const sttData = await sendUpload(audioBlob, cleanMime, `voice-input.${ext}`);
        const finalText = (sttData.text || '').trim();
        if (!finalText) {
          setCaptureState('ERROR');
          setFailureSource('elevenlabs');
          setError('ElevenLabs Scribe did not detect spoken words in that recording. Previous transcript is preserved — click Retry or edit manually.');
          return;
        }
        setTranscript(finalText);
        setEngineUsed('elevenlabs-scribe');
        setFailureSource(null);
        setError(null);
        setCaptureState('COMPLETED');
      } catch (err) {
        const errMsg = err instanceof Error ? err.message : 'ElevenLabs Scribe transcription failed.';
        const errCode = (err as { code?: string }).code;

        // Reliable conversion fallback: if container was rejected as invalid_audio/corrupt and we have a decoded PCM AudioBuffer, convert to 16-bit WAV once
        const looksLikeContainerError =
          errMsg.toLowerCase().includes('invalid_audio') ||
          errMsg.toLowerCase().includes('corrupt') ||
          errMsg.toLowerCase().includes('format');

        if (looksLikeContainerError && decodedBuffer && !cleanMime.includes('wav')) {
          try {
            const wavBlob = encodeAudioBufferToWavBlob(decodedBuffer);
            const wavRes = await sendUpload(wavBlob, 'audio/wav', 'voice-input.wav');
            const wavText = (wavRes.text || '').trim();
            if (wavText) {
              setTranscript(wavText);
              setEngineUsed('elevenlabs-scribe');
              setFailureSource(null);
              setError(null);
              setCaptureState('COMPLETED');
              return;
            }
          } catch (wavErr) {
            const wavMsg = wavErr instanceof Error ? wavErr.message : errMsg;
            setCaptureState('ERROR');
            setFailureSource('elevenlabs');
            setError(
              `ElevenLabs STT error: ${wavMsg}. Your existing transcript is preserved — edit manually, retry, or use Browser Speech Fallback.`
            );
            return;
          }
        }

        if (errCode === 'ELEVENLABS_NOT_CONFIGURED') {
          setCaptureState('ERROR');
          setFailureSource('elevenlabs');
          setError('ElevenLabs API key is not configured on the server. Use Browser Speech Fallback or edit the transcript manually.');
          return;
        }

        setCaptureState('ERROR');
        setFailureSource('elevenlabs');
        setError(
          `ElevenLabs STT failed: ${errMsg}. Your previous transcript is preserved — retry transcription, try Browser Speech Fallback, or edit manually.`
        );
      }
    },
    [language]
  );

  const retryLastRecording = useCallback(async () => {
    const last = lastAudioRef.current;
    if (!last) return;
    setError(null);
    setFailureSource(null);
    setCaptureState('PROCESSING');
    await uploadAudioToElevenLabs(last.blob, last.mimeType, last.decodedBuffer);
  }, [uploadAudioToElevenLabs]);

  const startBrowserSpeechFallback = useCallback(
    (selectedLang?: VoiceLanguageCode, prefixNote?: string) => {
      releaseMedia();
      const targetLang = selectedLang ?? language;
      const win = window as unknown as {
        SpeechRecognition?: new () => SpeechRecognitionInstanceLike;
        webkitSpeechRecognition?: new () => SpeechRecognitionInstanceLike;
      };
      const SpeechCtor = win.SpeechRecognition || win.webkitSpeechRecognition;
      if (!SpeechCtor) {
        setCaptureState('ERROR');
        setFailureSource('browser-speech');
        setEngineUsed('manual');
        setError(
          prefixNote ||
            'Browser SpeechRecognition is not supported in this browser. Record via ElevenLabs Scribe or edit the transcript manually below.'
        );
        return false;
      }

      try {
        cancelledRef.current = false;
        const rec = new SpeechCtor();
        const opt = VOICE_LANGUAGE_OPTIONS.find((o) => o.code === targetLang) || VOICE_LANGUAGE_OPTIONS[0];
        rec.lang = opt.bcp47;
        rec.continuous = true;
        rec.interimResults = true;
        rec.maxAlternatives = 1;
        recognitionRef.current = rec;
        browserTranscriptRef.current = '';
        setError(prefixNote || null);
        setFailureSource(null);
        setLiveTranscript('');
        setCaptureState('LISTENING');
        setDurationSec(0);
        startTimestampRef.current = Date.now();
        clearTimer();
        timerRef.current = window.setInterval(() => {
          setDurationSec((s) => s + 1);
        }, 1000);

        rec.onresult = (event) => {
          let combined = '';
          for (let i = 0; i < event.results.length; i += 1) {
            combined += `${event.results[i][0]?.transcript || ''} `;
          }
          const clean = combined.trim();
          browserTranscriptRef.current = clean;
          setLiveTranscript(clean);
        };

        rec.onerror = (event) => {
          clearTimer();
          const code = event.error || 'unknown';
          setCaptureState('ERROR');
          if (code === 'not-allowed' || code === 'service-not-allowed') {
            setFailureSource('microphone');
            setError('Microphone permission denied for browser speech fallback. Allow mic access or edit manually.');
          } else {
            setFailureSource('browser-speech');
            setError(`Browser SpeechRecognition error (${code}). Previous transcript preserved — you can retry or edit manually.`);
          }
        };

        rec.onend = () => {
          clearTimer();
          recognitionRef.current = null;
          if (cancelledRef.current) return;
          const finalTxt = browserTranscriptRef.current.trim();
          if (finalTxt) {
            setTranscript(finalTxt);
            setEngineUsed('browser-speech');
            setFailureSource(null);
            setCaptureState('COMPLETED');
          } else {
            setCaptureState((prev) => {
              if (prev === 'LISTENING') {
                setFailureSource('browser-speech');
                setError('Browser SpeechRecognition detected no speech. Click Retry or edit manually.');
                return 'ERROR';
              }
              return prev;
            });
          }
        };

        rec.start();
        return true;
      } catch (err) {
        clearTimer();
        setCaptureState('ERROR');
        setFailureSource('browser-speech');
        setError(err instanceof Error ? err.message : 'Unable to start browser speech recognition.');
        return false;
      }
    },
    [clearTimer, language, releaseMedia]
  );

  const startListening = useCallback(async () => {
    cancelledRef.current = false;
    releaseMedia();
    setError(null);
    setFailureSource(null);
    setExtracted(null);
    setLiveTranscript('');
    browserTranscriptRef.current = '';

    const hasMediaRecorder =
      typeof navigator !== 'undefined' &&
      Boolean(navigator.mediaDevices?.getUserMedia) &&
      typeof MediaRecorder !== 'undefined';

    if (!hasMediaRecorder) {
      startBrowserSpeechFallback(language);
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
        video: false,
      });

      if (cancelledRef.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }

      // Guard: ensure no accidental video tracks exist
      stream.getVideoTracks().forEach((vt) => {
        vt.stop();
        stream.removeTrack(vt);
      });

      mediaStreamRef.current = stream;

      const selectedMime = selectSupportedAudioMimeType();
      const recorder = selectedMime
        ? new MediaRecorder(stream, { mimeType: selectedMime })
        : new MediaRecorder(stream);

      chunksRef.current = [];
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) {
          chunksRef.current.push(e.data);
        }
      };

      recorder.onerror = () => {
        releaseMedia();
        setCaptureState('ERROR');
        setFailureSource('recording');
        setError('Browser audio recording interrupted. Previous transcript preserved — click Retry or edit manually.');
      };

      recorder.onstop = async () => {
        const elapsedMs = Date.now() - startTimestampRef.current;
        releaseMedia();
        if (cancelledRef.current) return;

        setCaptureState('PROCESSING');
        const actualMime = normalizeAudioMimeType(recorder.mimeType || selectedMime || chunksRef.current[0]?.type);
        const rawBlob = new Blob(chunksRef.current, { type: actualMime });

        if (rawBlob.size === 0 || chunksRef.current.length === 0) {
          setCaptureState('ERROR');
          setFailureSource('recording');
          setError('Recorded audio was empty (0 bytes). Hold recording for at least half a second before stopping.');
          return;
        }

        if (elapsedMs < 100) {
          setCaptureState('ERROR');
          setFailureSource('recording');
          setError(`Recording was too short (${elapsedMs} ms). Minimum length is 100 ms — please speak clearly and try again.`);
          return;
        }

        // Decode & validate playable audio via AudioContext before uploading to ElevenLabs
        let uploadBlob = rawBlob;
        let uploadMime = actualMime;
        let decodedAudioBuffer: AudioBuffer | null = null;

        try {
          const decoded = await decodeAndValidateAudioBlob(rawBlob);
          decodedAudioBuffer = decoded.audioBuffer;
          if (!isStandardPlayableAudioMime(actualMime)) {
            uploadBlob = encodeAudioBufferToWavBlob(decoded.audioBuffer);
            uploadMime = 'audio/wav';
          }
        } catch (decodeErr) {
          const decodeMsg = decodeErr instanceof Error ? decodeErr.message : '';
          if (decodeMsg !== 'AUDIO_CONTEXT_UNAVAILABLE') {
            setCaptureState('ERROR');
            setFailureSource('recording');
            setError(
              decodeMsg ||
                'Recorded audio container could not be decoded cleanly. Previous transcript preserved — click Retry or use Browser Speech Fallback.'
            );
            return;
          }
        }

        lastAudioRef.current = { blob: uploadBlob, mimeType: uploadMime, decodedBuffer: decodedAudioBuffer };
        setHasLastAudio(true);

        await uploadAudioToElevenLabs(uploadBlob, uploadMime, decodedAudioBuffer);
      };

      setCaptureState('LISTENING');
      setDurationSec(0);
      startTimestampRef.current = Date.now();
      clearTimer();
      timerRef.current = window.setInterval(() => {
        setDurationSec((s) => s + 1);
      }, 1000);

      // Start without micro-timeslice so the browser finalizes a single valid container header + cluster on stop()
      recorder.start();
    } catch (err) {
      releaseMedia();
      const name = err instanceof Error ? err.name : '';
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        setCaptureState('ERROR');
        setFailureSource('microphone');
        setError('Microphone permission denied. Allow microphone access in browser settings or edit fields manually.');
      } else {
        setCaptureState('ERROR');
        setFailureSource('microphone');
        setError(
          err instanceof Error
            ? `Microphone initialization failed: ${err.message}. You can retry, use Browser Speech Fallback, or type manually.`
            : 'Unable to access microphone. You can edit the transcript manually.'
        );
      }
    }
  }, [clearTimer, language, releaseMedia, startBrowserSpeechFallback, uploadAudioToElevenLabs]);

  const stopListening = useCallback(() => {
    clearTimer();
    const rec = mediaRecorderRef.current;
    if (rec && rec.state !== 'inactive') {
      try {
        if (typeof rec.requestData === 'function') {
          rec.requestData();
        }
      } catch {
        // Ignore if recorder is transitioning state
      }
      rec.stop();
      return;
    }
    if (recognitionRef.current) {
      recognitionRef.current.stop();
    }
  }, [clearTimer]);

  const extractWithGemini = useCallback(
    async (
      formScope: VoiceFormScope,
      options?: { fieldHint?: string; overrideTranscript?: string }
    ): Promise<VoiceExtractResponse | null> => {
      const targetText = (options?.overrideTranscript ?? transcript).trim();
      if (!targetText) {
        setFailureSource('gemini');
        setError('Record or enter a spoken transcript first.');
        return null;
      }

      setExtracting(true);
      setError(null);
      setFailureSource(null);
      try {
        const res = await apiFetchJson<VoiceExtractResponse>('/api/ai/voice-extract', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            transcript: targetText,
            formScope,
            fieldHint: options?.fieldHint || '',
            language,
          }),
        });
        setGeminiQuotaExhausted(false);
        setExtracted(res);
        return res;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to extract form fields from voice transcript.';
        const status = (err as { status?: number }).status;
        if (status === 429 || msg.toLowerCase().includes('quota') || msg.toLowerCase().includes('rate limit')) {
          setGeminiQuotaExhausted(true);
        }
        setFailureSource('gemini');
        setError(`${msg} Your ElevenLabs transcript is preserved — copy/enter values directly into the form if needed.`);
        return null;
      } finally {
        setExtracting(false);
      }
    },
    [language, transcript]
  );

  return {
    captureState,
    language,
    setLanguage,
    transcript,
    setTranscript,
    liveTranscript,
    durationSec,
    engineUsed,
    error,
    setError,
    failureSource,
    extracting,
    geminiQuotaExhausted,
    setGeminiQuotaExhausted,
    extracted,
    setExtracted,
    hasLastAudio,
    startListening,
    stopListening,
    retryLastRecording,
    startBrowserSpeechFallback,
    resetCapture,
    extractWithGemini,
  };
}
