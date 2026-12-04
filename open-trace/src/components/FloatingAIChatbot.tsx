import React, { useEffect, useRef, useState } from 'react';
import {
  Maximize2,
  Mic,
  MicOff,
  Minimize2,
  Pause,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Send,
  Settings2,
  Square,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { useAiAssistant } from '../hooks/useAiAssistant';
import type { NavSection } from '../types';
import { ArcaneResearchOrb } from './GeminiInvestigatorView';

interface FloatingAIChatbotProps {
  currentSection: NavSection;
  ai: ReturnType<typeof useAiAssistant>;
  isOpen: boolean;
  setIsOpen: (open: boolean) => void;
  onExpandFull: () => void;
}

const SECTION_LABELS: Record<NavSection, string> = {
  landing: 'Kingdom Overview',
  dashboard: 'Funding Dashboard',
  projects: 'Project Setup',
  organisations: 'Participating Guilds',
  developers: 'Developer Ledger',
  graph: 'Contribution Village Graph',
  'auto-distribute': 'Auto Distribution',
  distribute: 'Wallet & Smart-Contract Settlement',
  history: 'Transaction Explorer',
  'gemini-investigator': 'Gemini Investigator Lab',
  'money-trail': 'Money Trail Replay',
  'dependency-radar': 'Dependency Rescue Radar',
  'what-if': 'What If? Simulator',
};

export function FloatingAIChatbot({
  currentSection,
  ai,
  isOpen,
  setIsOpen,
  onExpandFull,
}: FloatingAIChatbotProps) {
  const [input, setInput] = useState('');
  const [minimized, setMinimized] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [hasNotification, setHasNotification] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  const msgCount = ai.activeConversation?.messages.length || 0;
  useEffect(() => {
    if (isOpen && !minimized) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
      setHasNotification(false);
    } else if (msgCount > 0 && ai.isStreaming) {
      setHasNotification(true);
    }
  }, [isOpen, minimized, msgCount, ai.streamingText, ai.isStreaming]);

  const orbState = ai.isStreaming
    ? 'thinking'
    : ai.isListening
    ? 'listening'
    : ai.voiceState === 'playing'
    ? 'speaking'
    : 'idle';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim() || ai.isStreaming) return;
    const text = input;
    setInput('');
    await ai.sendMessage(text);
  };

  if (!isOpen) {
    return (
      <div className="fixed bottom-5 right-5 z-50 no-print">
        <button
          type="button"
          onClick={() => {
            setIsOpen(true);
            setMinimized(false);
            setHasNotification(false);
          }}
          aria-label="Open OPEN TRACE AI Assistant"
          className="group relative flex items-center justify-center w-16 h-16 rounded-full coc-wood-panel border-3 border-[#F5BD37] shadow-[0_8px_24px_rgba(30,70,16,0.45)] hover:scale-105 transition-transform cursor-pointer coc-orb-float"
        >
          <ArcaneResearchOrb state={orbState} size="md" />
          {hasNotification && (
            <span
              className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-[#4ADE80] border-2 border-[#3D2212]"
              aria-label="New AI insight ready"
            />
          )}
          <span className="sr-only">OPEN TRACE AI</span>
        </button>
      </div>
    );
  }

  return (
    <div
      className={`fixed z-50 no-print ${
        minimized
          ? 'bottom-5 right-5 w-72'
          : 'bottom-3 right-3 left-3 sm:left-auto sm:bottom-5 sm:right-5 sm:w-[410px]'
      }`}
    >
      <div className="coc-parchment rounded-3xl overflow-hidden shadow-[0_18px_42px_rgba(24,14,6,0.42)] flex flex-col max-h-[82vh]">
        {/* Carved Wood Header */}
        <div className="coc-wood-bar px-4 py-3 text-[#FFF3D4] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <ArcaneResearchOrb state={orbState} size="sm" />
            <div className="min-w-0">
              <div className="font-display font-extrabold text-sm text-[#FFD65A] leading-tight truncate">
                OPEN TRACE AI
              </div>
              <div className="text-[10px] font-bold text-[#FFF3D4]/85 truncate">
                {ai.geminiModel} ·{' '}
                {ai.quotaExhausted
                  ? 'Quota Exhausted (429)'
                  : ai.geminiConfigured
                  ? 'Online'
                  : 'Key Required'}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => setShowSettings((v) => !v)}
              aria-label="Voice and AI settings"
              className="p-1.5 rounded-lg hover:bg-[#3D2212]/60 text-[#FFD65A] cursor-pointer"
            >
              <Settings2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={onExpandFull}
              aria-label="Open full Gemini Investigator"
              className="p-1.5 rounded-lg hover:bg-[#3D2212]/60 text-[#FFF3D4] cursor-pointer"
            >
              <Maximize2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setMinimized((v) => !v)}
              aria-label={minimized ? 'Expand chatbot' : 'Minimize chatbot'}
              className="p-1.5 rounded-lg hover:bg-[#3D2212]/60 text-[#FFF3D4] cursor-pointer"
            >
              <Minimize2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setIsOpen(false)}
              aria-label="Close OPEN TRACE AI"
              className="p-1.5 rounded-lg hover:bg-[#3D2212]/60 text-[#FCA5A5] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {!minimized && (
          <>
            {/* Context Bar */}
            <div className="px-4 py-2 bg-[#FFE8A3]/55 border-b border-[#C89D66] flex items-center justify-between gap-2 text-[11px]">
              <span className="font-extrabold text-[#57341F] truncate">
                Context: {SECTION_LABELS[currentSection]}
              </span>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => ai.createNewConversation('Quick Investigation')}
                  className="font-extrabold text-[#1E4610] hover:underline cursor-pointer flex items-center gap-0.5"
                >
                  <Plus className="w-3 h-3" />
                  <span>New</span>
                </button>
                {ai.activeConversation && ai.activeConversation.messages.length > 0 && (
                  <button
                    type="button"
                    onClick={ai.clearActiveConversation}
                    className="font-extrabold text-[#991B1B] hover:underline cursor-pointer flex items-center gap-0.5"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>Clear</span>
                  </button>
                )}
              </div>
            </div>

            {showSettings && (
              <div className="px-4 py-2.5 bg-[#FAF5FF] border-b border-[#C89D66] text-[11px] space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label className="flex items-center gap-1.5 font-extrabold text-[#49316C] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={ai.autoSpeak}
                      onChange={(e) => ai.setAutoSpeak(e.target.checked)}
                      className="accent-[#7E22CE]"
                    />
                    <span>AUTO SPEAK RESPONSES</span>
                  </label>
                  <button
                    type="button"
                    onClick={ai.toggleMute}
                    className="font-bold text-[#49316C] flex items-center gap-1 cursor-pointer"
                  >
                    {ai.muted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
                    <span>{ai.muted ? 'Muted' : 'Audio On'}</span>
                  </button>
                </div>
                {ai.voiceConfig.configured ? (
                  ai.voiceConfig.voices.length > 0 && (
                    <select
                      value={ai.selectedVoiceId}
                      onChange={(e) => ai.setSelectedVoiceId(e.target.value)}
                      className="w-full px-2.5 py-1 rounded-lg border border-[#7E22CE] bg-white font-bold text-[#3D2212]"
                      aria-label="Select ElevenLabs voice"
                    >
                      {ai.voiceConfig.voices.map((v) => (
                        <option key={v.voiceId} value={v.voiceId}>
                          {v.name}
                        </option>
                      ))}
                    </select>
                  )
                ) : (
                  <p className="text-[#57341F]">
                    Add <strong>ELEVENLABS_API_KEY</strong> and <strong>ELEVENLABS_VOICE_ID</strong> in Settings &gt; Secrets for voice playback.
                  </p>
                )}
              </div>
            )}

            {/* Chat Messages */}
            <div className="flex-1 overflow-y-auto p-3.5 space-y-2.5 min-h-[240px] max-h-[380px]">
              {(!ai.activeConversation || ai.activeConversation.messages.length === 0) && !ai.isStreaming ? (
                <div className="space-y-2.5 py-2 text-xs text-[#4A2E1B]">
                  <p className="font-bold text-[#3D2212]">
                    Ask anything about the current view, or ask me to open any OPEN TRACE module:
                  </p>
                  <div className="flex flex-col gap-1.5">
                    {[
                      'Summarise what is currently shown on this page.',
                      'Open Money Trail Replay',
                      'Open Dependency Rescue Radar',
                      'Open What If Simulator',
                    ].map((q) => (
                      <button
                        key={q}
                        type="button"
                        disabled={ai.isStreaming || ai.quotaExhausted}
                        onClick={() => ai.sendMessage(q)}
                        className="text-left px-3 py-2 rounded-xl bg-white border border-[#C89D66] hover:border-[#7E22CE] font-bold text-[#3D2212] cursor-pointer disabled:opacity-50"
                      >
                        {q}
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                <>
                  {ai.activeConversation?.messages.map((msg) => {
                    const isUser = msg.role === 'user';
                    const isThisPlaying = ai.activeVoiceMessageId === msg.id && ai.voiceState === 'playing';
                    const isThisPaused = ai.activeVoiceMessageId === msg.id && ai.voiceState === 'paused';
                    const isThisLoading = ai.activeVoiceMessageId === msg.id && ai.voiceState === 'loading';
                    return (
                      <div
                        key={msg.id}
                        className={`rounded-2xl p-3 text-xs space-y-1.5 ${
                          isUser
                            ? 'bg-[#FFE8A3]/80 border border-[#B45309] ml-6 text-[#3D2212]'
                            : 'bg-white border border-[#C89D66] mr-3 text-[#2B1A0E]'
                        }`}
                      >
                        <div className="whitespace-pre-wrap leading-relaxed font-medium">{msg.content}</div>
                        {!isUser && (
                          <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-[#E5D3B3]">
                            {isThisPlaying ? (
                              <button
                                type="button"
                                onClick={ai.pauseAudio}
                                className="coc-btn-gold px-2 py-0.5 rounded-md text-[10px] font-extrabold cursor-pointer flex items-center gap-1"
                              >
                                <Pause className="w-2.5 h-2.5" />
                                <span>Pause</span>
                              </button>
                            ) : isThisPaused ? (
                              <button
                                type="button"
                                onClick={ai.resumeAudio}
                                className="coc-btn-green px-2 py-0.5 rounded-md text-[10px] font-extrabold cursor-pointer flex items-center gap-1"
                              >
                                <Play className="w-2.5 h-2.5" />
                                <span>Resume</span>
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => ai.speakText(msg.id, msg.content)}
                                disabled={isThisLoading}
                                aria-label="Play voice response"
                                className="coc-btn-elixir px-2 py-0.5 rounded-md text-[10px] font-extrabold cursor-pointer flex items-center gap-1 disabled:opacity-60"
                              >
                                <Volume2 className="w-2.5 h-2.5" />
                                <span>{isThisLoading ? 'Loading...' : 'Listen'}</span>
                              </button>
                            )}
                            {(isThisPlaying || isThisPaused) && (
                              <>
                                <button
                                  type="button"
                                  onClick={ai.stopAudio}
                                  className="bg-white border border-[#8B542C] px-1.5 py-0.5 rounded-md text-[10px] font-bold text-[#3D2212] cursor-pointer"
                                >
                                  Stop
                                </button>
                                <button
                                  type="button"
                                  onClick={ai.replayLastAudio}
                                  className="bg-white border border-[#8B542C] px-1.5 py-0.5 rounded-md text-[10px] font-bold text-[#3D2212] cursor-pointer"
                                >
                                  <RotateCcw className="w-2.5 h-2.5 inline" />
                                </button>
                              </>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}

                  {ai.isStreaming && (
                    <div className="rounded-2xl p-3 bg-white border border-[#7E22CE] mr-3 text-xs space-y-1">
                      <div className="font-extrabold text-[#793EB9] text-[10px]">Gemini is thinking...</div>
                      <div className="whitespace-pre-wrap leading-relaxed text-[#2B1A0E]">
                        {ai.streamingText || 'Inspecting page context...'}
                      </div>
                    </div>
                  )}
                </>
              )}
              <div ref={messagesEndRef} />
            </div>

            {(ai.quotaExhausted || ai.quotaStatus) && !ai.aiError && (
              <div className="mx-3 mb-2 p-2.5 rounded-xl bg-amber-50 border border-amber-400 text-[11px] text-[#78350F] space-y-1">
                <div className="font-extrabold">
                  Gemini ({ai.quotaStatus?.model || ai.geminiModel}) · HTTP {ai.quotaStatus?.httpStatus || 429}{' '}
                  {ai.quotaStatus?.errorCode ? `(${ai.quotaStatus.errorCode})` : ''}
                </div>
                <div className="font-medium">
                  {ai.quotaStatus?.message || 'Free-tier quota reached. ElevenLabs voice & manual features remain active.'}
                </div>
                {ai.quotaStatus?.quotaDetails && (
                  <div className="text-[10px] font-bold text-[#92400E]">{ai.quotaStatus.quotaDetails}</div>
                )}
                <button
                  type="button"
                  onClick={() => void ai.refreshAiStatus(true)}
                  className="coc-btn-gold px-2.5 py-0.5 rounded-md text-[10px] font-extrabold cursor-pointer inline-flex items-center gap-1"
                >
                  <RefreshCw className="w-2.5 h-2.5" />
                  <span>Recheck Quota Status</span>
                </button>
              </div>
            )}

            {(ai.aiError || ai.voiceError || ai.micError) && (
              <div className="mx-3 mb-2 p-2.5 rounded-xl bg-red-50 border border-red-300 text-[11px] text-red-900 space-y-1">
                {ai.aiError && <div className="font-bold">{ai.aiError}</div>}
                {ai.quotaStatus?.quotaDetails && (
                  <div className="text-[10px] font-semibold text-red-800">
                    Model: {ai.quotaStatus.model || ai.geminiModel}
                    {ai.quotaStatus.httpStatus ? ` · HTTP ${ai.quotaStatus.httpStatus}` : ''}
                    {ai.quotaStatus.errorCode ? ` · ${ai.quotaStatus.errorCode}` : ''}
                    {` · ${ai.quotaStatus.quotaDetails}`}
                  </div>
                )}
                {ai.voiceError && <div className="font-bold">{ai.voiceError}</div>}
                {ai.micError && <div className="font-bold">{ai.micError}</div>}
                {!ai.isStreaming && (ai.lastFailedPrompt || ai.quotaExhausted) && (
                  <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                    {ai.lastFailedPrompt && (
                      <button
                        type="button"
                        onClick={() => {
                          void ai.refreshAiStatus(true);
                          void ai.sendMessage(ai.lastFailedPrompt!, { bypassQuotaLock: true });
                        }}
                        className="coc-btn-gold px-2.5 py-0.5 rounded-md text-[10px] font-extrabold cursor-pointer inline-flex items-center gap-1"
                      >
                        <RefreshCw className="w-2.5 h-2.5" />
                        <span>{ai.quotaExhausted ? 'Recheck & Retry' : 'Retry'}</span>
                      </button>
                    )}
                    {ai.lastFailedPrompt && (
                      <button
                        type="button"
                        onClick={() => setInput(ai.lastFailedPrompt!)}
                        className="bg-white border border-[#8B542C] px-2.5 py-0.5 rounded-md text-[10px] font-bold text-[#3D2212] cursor-pointer"
                      >
                        Restore to Input
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Input Form */}
            <form onSubmit={handleSubmit} className="p-3 border-t-2 border-[#C89D66] bg-[#FFFDF5] flex items-center gap-1.5">
              <button
                type="button"
                onClick={() =>
                  ai.startVoiceInput((transcript) => {
                    setInput(transcript);
                    void ai.sendMessage(transcript);
                  })
                }
                aria-label="Speak question via microphone"
                className={`p-2 rounded-xl cursor-pointer shrink-0 ${
                  ai.isListening ? 'coc-btn-green' : 'coc-btn-gold'
                }`}
              >
                {ai.isListening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
              </button>

              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder={ai.isListening ? 'Listening...' : 'Ask OPEN TRACE AI...'}
                className="flex-1 min-w-0 px-3 py-2 rounded-xl border-2 border-[#C89D66] bg-white text-xs text-[#3D2212] font-medium"
              />

              {ai.isStreaming ? (
                <button
                  type="button"
                  onClick={ai.stopStreaming}
                  aria-label="Stop Gemini response"
                  className="bg-[#991B1B] text-white border-2 border-[#450A0A] p-2 rounded-xl cursor-pointer shrink-0"
                >
                  <Square className="w-4 h-4" />
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={!input.trim()}
                  aria-label="Send message"
                  className="coc-btn-green p-2 rounded-xl cursor-pointer shrink-0 disabled:opacity-50"
                >
                  <Send className="w-4 h-4" />
                </button>
              )}
            </form>
          </>
        )}
      </div>
    </div>
  );
}
