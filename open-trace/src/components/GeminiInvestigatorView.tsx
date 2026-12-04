import React, { useState } from 'react';
import {
  AlertTriangle,
  Download,
  FileText,
  History,
  Mic,
  MicOff,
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
} from 'lucide-react';
import type { useAiAssistant } from '../hooks/useAiAssistant';
import type { AIConversationRecord, NavSection, ProjectRecord } from '../types';

interface GeminiInvestigatorViewProps {
  project: ProjectRecord | null;
  conversations: AIConversationRecord[];
  ai: ReturnType<typeof useAiAssistant>;
  onNavigate: (section: NavSection) => void;
}

const SUGGESTED_INVESTIGATIONS = [
  'Summarise our project treasury, organisation allocations, and contribution gaps.',
  'Compare organisation contribution scores and highlight any developer funding disparities.',
  'Inspect our blockchain transaction history and verify which developers are settled vs unpaid.',
  'Analyse critical dependencies and potential funding gaps in our Dependency Rescue Radar.',
];

export function ArcaneResearchOrb({
  state,
  size = 'md',
}: {
  state: 'idle' | 'thinking' | 'speaking' | 'listening';
  size?: 'sm' | 'md' | 'lg';
}) {
  const dim = size === 'sm' ? 'w-7 h-7' : size === 'lg' ? 'w-14 h-14' : 'w-10 h-10';
  return (
    <div className={`relative inline-flex items-center justify-center ${dim} shrink-0`} aria-hidden="true">
      <div
        className={`absolute inset-0 rounded-full blur-md transition-opacity ${
          state === 'thinking'
            ? 'bg-gradient-to-tr from-[#65B845] via-[#F5BD37] to-[#9D65D7] opacity-85 animate-pulse'
            : state === 'speaking'
            ? 'bg-gradient-to-tr from-[#F5BD37] to-[#9D65D7] opacity-80 animate-pulse'
            : state === 'listening'
            ? 'bg-gradient-to-tr from-[#4ADE80] to-[#72C9EB] opacity-85 animate-pulse'
            : 'bg-gradient-to-tr from-[#65B845]/50 via-[#F5BD37]/40 to-[#9D65D7]/50 opacity-70'
        }`}
      />
      <svg viewBox="0 0 64 64" className="relative w-full h-full drop-shadow">
        <defs>
          <radialGradient id="orbCoreGrad" cx="38%" cy="32%" r="65%">
            <stop offset="0%" stopColor="#FFF7DB" />
            <stop offset="35%" stopColor="#86EFAC" />
            <stop offset="72%" stopColor="#9D65D7" />
            <stop offset="100%" stopColor="#285B35" />
          </radialGradient>
        </defs>
        <circle cx="32" cy="32" r="24" fill="url(#orbCoreGrad)" stroke="#F5BD37" strokeWidth="3.5" />
        <path
          d="M20 26C24 19 34 17 42 22"
          stroke="#FFFFFF"
          strokeOpacity="0.65"
          strokeWidth="3"
          strokeLinecap="round"
          fill="none"
        />
        <polygon points="32,18 36,28 45,32 36,36 32,46 28,36 19,32 28,28" fill="#FFD65A" fillOpacity="0.82" />
      </svg>
    </div>
  );
}

export function GeminiInvestigatorView({
  project,
  conversations,
  ai,
  onNavigate,
}: GeminiInvestigatorViewProps) {
  const [input, setInput] = useState('');
  const [showVoiceSettings, setShowVoiceSettings] = useState(false);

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
    await ai.sendMessage(text, { overrideSection: 'gemini-investigator' });
  };

  const handleExportMarkdown = () => {
    if (!ai.activeConversation) return;
    const lines = [
      `# OPEN TRACE — Gemini Investigator Report`,
      `Title: ${ai.activeConversation.title}`,
      `Project: ${project?.name || 'No active project'}`,
      `Exported: ${new Date().toISOString()}`,
      '',
      ...ai.activeConversation.messages.map(
        (m) => `## ${m.role === 'user' ? 'Organiser Question' : 'Gemini Investigator'}\n\n${m.content}\n`
      ),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `opentrace-investigation-${ai.activeConversation.id.slice(0, 8)}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      {/* Magical Research Laboratory Banner */}
      <div className="coc-parchment rounded-3xl p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="w-20 h-16 rounded-2xl overflow-hidden border-2 border-[#7E22CE] shrink-0 hidden sm:block">
            <img
              src="/src/assets/images/gemini_research_lab_1796418621311.jpg"
              alt="OPEN TRACE Gemini Research Laboratory"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          </div>
          <div>
            <div className="flex items-center gap-2 text-xs font-extrabold text-[#793EB9] uppercase tracking-wider">
              <ArcaneResearchOrb state={orbState} size="sm" />
              <span>
                Arcane Research Laboratory · {ai.geminiModel} ({ai.freeTierLimits.rpm} RPM / {ai.freeTierLimits.rpd} RPD)
              </span>
            </div>
            <h1 className="font-display font-extrabold text-2xl text-[#3D2212] mt-0.5">
              GEMINI INVESTIGATOR
            </h1>
            <p className="text-xs sm:text-sm text-[#57341F]">
              Ask grounded questions on transactions, wallet relationships, developer merit, dependencies, and funding gaps.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowVoiceSettings((v) => !v)}
            className="coc-btn-elixir px-3.5 py-2 rounded-xl text-xs font-extrabold cursor-pointer flex items-center gap-1.5"
          >
            <Settings2 className="w-3.5 h-3.5" />
            <span>Voice Settings</span>
          </button>
          <button
            type="button"
            onClick={handleExportMarkdown}
            disabled={!ai.activeConversation || ai.activeConversation.messages.length === 0}
            className="coc-btn-gold px-3.5 py-2 rounded-xl text-xs font-extrabold cursor-pointer flex items-center gap-1.5 disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export Report</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="bg-white border-2 border-[#8B542C] text-[#3D2212] px-3.5 py-2 rounded-xl text-xs font-extrabold cursor-pointer flex items-center gap-1.5"
          >
            <FileText className="w-3.5 h-3.5" />
            <span>Print PDF</span>
          </button>
        </div>
      </div>

      {showVoiceSettings && (
        <div className="coc-elixir-card rounded-2xl p-4 space-y-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="font-display font-extrabold text-sm text-[#49316C]">
                ElevenLabs Realistic Voice Settings
              </div>
              <p className="text-[#4A2E1B] mt-0.5">
                {ai.voiceConfig.configured
                  ? 'ElevenLabs voice engine is connected on the server.'
                  : 'ElevenLabs secrets are not yet configured. Add ELEVENLABS_API_KEY and ELEVENLABS_VOICE_ID in Settings > Secrets to enable audio.'}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <label className="flex items-center gap-2 font-extrabold text-[#3D2212] cursor-pointer">
                <input
                  type="checkbox"
                  checked={ai.autoSpeak}
                  onChange={(e) => ai.setAutoSpeak(e.target.checked)}
                  className="w-4 h-4 accent-[#7E22CE]"
                />
                <span>AUTO SPEAK RESPONSES</span>
              </label>
              <button
                type="button"
                onClick={ai.toggleMute}
                className="bg-white border-2 border-[#7E22CE] px-3 py-1.5 rounded-xl font-bold text-[#49316C] cursor-pointer flex items-center gap-1"
              >
                {ai.muted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
                <span>{ai.muted ? 'Muted' : 'Audio On'}</span>
              </button>
            </div>
          </div>

          {ai.voiceConfig.configured && ai.voiceConfig.voices.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <label htmlFor="investigator-voice-select" className="font-extrabold text-[#49316C]">
                Voice Persona:
              </label>
              <select
                id="investigator-voice-select"
                value={ai.selectedVoiceId}
                onChange={(e) => ai.setSelectedVoiceId(e.target.value)}
                className="px-3 py-1.5 rounded-xl border-2 border-[#7E22CE] bg-white font-bold text-[#3D2212]"
              >
                {ai.voiceConfig.voices.map((v) => (
                  <option key={v.voiceId} value={v.voiceId}>
                    {v.name} {v.category ? `(${v.category})` : ''}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
      )}

      {!ai.geminiConfigured && (
        <div className="coc-gold-frame rounded-2xl p-4 flex items-start gap-3 text-xs text-[#78350F]">
          <AlertTriangle className="w-5 h-5 shrink-0 text-[#B45309]" />
          <div>
            <div className="font-extrabold">OPEN_TRACE_GEMINI_API_KEY Not Configured</div>
            <p className="mt-0.5">
              Set <strong>OPEN_TRACE_GEMINI_API_KEY</strong> in AI Studio <strong>Settings &gt; Secrets</strong> to activate live Gemini Investigator reasoning.
            </p>
          </div>
        </div>
      )}

      {(ai.quotaExhausted || ai.quotaStatus) && (
        <div className="rounded-2xl p-4 bg-amber-50 border-2 border-[#B45309] flex flex-wrap items-start justify-between gap-3 text-xs text-[#78350F]">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="w-5 h-5 shrink-0 text-[#B45309] mt-0.5" />
            <div>
              <div className="font-extrabold">
                Gemini ({ai.quotaStatus?.model || ai.geminiModel}) Quota Notice · HTTP {ai.quotaStatus?.httpStatus || 429}{' '}
                {ai.quotaStatus?.errorCode ? `(${ai.quotaStatus.errorCode})` : ''}
              </div>
              <p className="mt-0.5 font-medium">
                {ai.quotaStatus?.message ||
                  'Free-tier quota reached. ElevenLabs voice playback, transcription, and all ledger/blockchain modules remain active.'}
              </p>
              {ai.quotaStatus?.quotaDetails && (
                <div className="mt-1 text-[11px] font-bold text-[#92400E]">{ai.quotaStatus.quotaDetails}</div>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={() => void ai.refreshAiStatus(true)}
            className="coc-btn-gold px-3.5 py-1.5 rounded-xl text-xs font-extrabold cursor-pointer flex items-center gap-1.5 shrink-0"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Recheck Quota</span>
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Conversation History Sidebar */}
        <div className="lg:col-span-4 coc-wood-panel rounded-3xl p-4 text-[#FFF3D4] space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-display font-extrabold text-sm text-[#FFD65A]">
              <History className="w-4 h-4" />
              <span>Investigations ({conversations.length})</span>
            </div>
            <button
              type="button"
              onClick={() => ai.createNewConversation('New Investigation')}
              className="coc-btn-green px-3 py-1.5 rounded-xl text-xs font-extrabold cursor-pointer flex items-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>New</span>
            </button>
          </div>

          <div className="space-y-2 max-h-[420px] overflow-y-auto pr-1">
            {conversations.length === 0 ? (
              <p className="text-xs text-[#FFF3D4]/80 p-2">
                No previous investigations yet. Ask a question to start a persistent investigation thread.
              </p>
            ) : (
              conversations.map((conv) => {
                const isActive = ai.activeConversation?.id === conv.id;
                return (
                  <div
                    key={conv.id}
                    className={`rounded-2xl p-3 border-2 transition-all flex items-start justify-between gap-2 ${
                      isActive
                        ? 'bg-[#FFF3D4] text-[#3D2212] border-[#F5BD37]'
                        : 'bg-[#3D2212]/60 text-[#FFF3D4] border-[#8B542C] hover:border-[#FFD65A]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => ai.setActiveConversationId(conv.id)}
                      className="text-left flex-1 min-w-0 cursor-pointer"
                    >
                      <div className="text-xs font-extrabold truncate">{conv.title}</div>
                      <div className={`text-[11px] mt-0.5 ${isActive ? 'text-[#57341F]' : 'text-[#FFF3D4]/70'}`}>
                        {conv.messages.length} messages · {new Date(conv.updatedAt).toLocaleDateString()}
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => ai.deleteConversation(conv.id)}
                      aria-label={`Delete conversation ${conv.title}`}
                      className={`p-1.5 rounded-lg cursor-pointer ${
                        isActive ? 'text-[#991B1B] hover:bg-red-100' : 'text-[#FCA5A5] hover:bg-red-900/40'
                      }`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Main Research Console */}
        <div className="lg:col-span-8 coc-parchment rounded-3xl p-4 sm:p-6 space-y-4 print-report">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-[#C89D66] pb-3">
            <div>
              <div className="text-xs font-extrabold text-[#1E4610]">
                {ai.activeConversation?.title || 'New Gemini Investigation'}
              </div>
              <div className="text-[11px] font-semibold text-[#57341F]">
                Grounded strictly in active project ({project?.name || 'Empty Village'}), Sepolia ledger, Money Trail, and Dependency Radar.
              </div>
            </div>
            {ai.activeConversation && ai.activeConversation.messages.length > 0 && (
              <button
                type="button"
                onClick={ai.clearActiveConversation}
                className="text-xs font-extrabold text-[#78350F] hover:underline cursor-pointer"
              >
                Clear Thread
              </button>
            )}
          </div>

          {/* Messages Viewport */}
          <div className="space-y-3 min-h-[320px] max-h-[520px] overflow-y-auto pr-1">
            {(!ai.activeConversation || ai.activeConversation.messages.length === 0) && !ai.isStreaming ? (
              <div className="space-y-4 py-4">
                <div className="text-center space-y-2">
                  <ArcaneResearchOrb state={orbState} size="lg" />
                  <h2 className="font-display font-extrabold text-lg text-[#3D2212]">
                    Ready to Investigate Your Ecosystem
                  </h2>
                  <p className="text-xs text-[#57341F] max-w-md mx-auto">
                    Ask about funding allocations, wallet movements, contributor merit, critical dependencies, or use voice commands to navigate OPEN TRACE.
                  </p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {SUGGESTED_INVESTIGATIONS.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      disabled={ai.isStreaming || ai.quotaExhausted}
                      onClick={() => ai.sendMessage(prompt, { overrideSection: 'gemini-investigator' })}
                      className="text-left p-3 rounded-2xl bg-white border-2 border-[#C89D66] hover:border-[#7E22CE] text-xs font-bold text-[#3D2212] cursor-pointer transition-colors disabled:opacity-50"
                    >
                      {prompt}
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
                      className={`rounded-2xl p-4 text-xs sm:text-sm space-y-2 ${
                        isUser
                          ? 'bg-[#FFE8A3]/70 border-2 border-[#B45309] ml-6 sm:ml-12 text-[#3D2212]'
                          : 'bg-white border-2 border-[#C89D66] mr-2 sm:mr-8 text-[#2B1A0E]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-[11px] font-extrabold">
                        <span className={isUser ? 'text-[#78350F]' : 'text-[#793EB9]'}>
                          {isUser ? 'Organiser' : 'OPEN TRACE AI (Gemini)'}
                        </span>
                        <span className="text-[#57341F]/80">
                          {new Date(msg.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </span>
                      </div>

                      <div className="whitespace-pre-wrap leading-relaxed font-medium">{msg.content}</div>

                      {!isUser && (
                        <div className="flex flex-wrap items-center gap-2 pt-1.5 border-t border-[#E5D3B3]">
                          {isThisPlaying ? (
                            <button
                              type="button"
                              onClick={ai.pauseAudio}
                              className="coc-btn-gold px-2.5 py-1 rounded-lg text-[11px] font-extrabold cursor-pointer flex items-center gap-1"
                            >
                              <Pause className="w-3 h-3" />
                              <span>Pause</span>
                            </button>
                          ) : isThisPaused ? (
                            <button
                              type="button"
                              onClick={ai.resumeAudio}
                              className="coc-btn-green px-2.5 py-1 rounded-lg text-[11px] font-extrabold cursor-pointer flex items-center gap-1"
                            >
                              <Play className="w-3 h-3" />
                              <span>Resume</span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => ai.speakText(msg.id, msg.content)}
                              disabled={isThisLoading}
                              className="coc-btn-elixir px-2.5 py-1 rounded-lg text-[11px] font-extrabold cursor-pointer flex items-center gap-1 disabled:opacity-60"
                            >
                              <Volume2 className="w-3 h-3" />
                              <span>{isThisLoading ? 'Synthesizing...' : 'Speak (ElevenLabs)'}</span>
                            </button>
                          )}

                          {(isThisPlaying || isThisPaused) && (
                            <>
                              <button
                                type="button"
                                onClick={ai.stopAudio}
                                className="bg-white border border-[#8B542C] px-2 py-1 rounded-lg text-[11px] font-bold text-[#3D2212] cursor-pointer flex items-center gap-1"
                              >
                                <Square className="w-3 h-3" />
                                <span>Stop</span>
                              </button>
                              <button
                                type="button"
                                onClick={ai.replayLastAudio}
                                className="bg-white border border-[#8B542C] px-2 py-1 rounded-lg text-[11px] font-bold text-[#3D2212] cursor-pointer flex items-center gap-1"
                              >
                                <RotateCcw className="w-3 h-3" />
                                <span>Replay</span>
                              </button>
                            </>
                          )}

                          {msg.navigationTarget && (
                            <button
                              type="button"
                              onClick={() => onNavigate(msg.navigationTarget!)}
                              className="bg-[#DCFCE7] border border-[#1E4610] px-2.5 py-1 rounded-lg text-[11px] font-extrabold text-[#1E4610] cursor-pointer"
                            >
                              Opened: {msg.navigationTarget}
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}

                {ai.isStreaming && (
                  <div className="rounded-2xl p-4 bg-white border-2 border-[#7E22CE] mr-4 text-xs sm:text-sm space-y-2">
                    <div className="flex items-center gap-2 text-[11px] font-extrabold text-[#793EB9]">
                      <ArcaneResearchOrb state="thinking" size="sm" />
                      <span>Gemini Investigator is analyzing verified records...</span>
                    </div>
                    <div className="whitespace-pre-wrap leading-relaxed text-[#2B1A0E]">
                      {ai.streamingText || 'Inspecting OPEN TRACE data...'}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>

          {(ai.aiError || ai.voiceError || ai.micError) && (
            <div className="rounded-xl p-3 bg-red-50 border-2 border-red-300 text-xs text-red-900 space-y-1.5">
              {ai.aiError && <div className="font-bold">{ai.aiError}</div>}
              {ai.voiceError && <div className="font-bold">{ai.voiceError}</div>}
              {ai.micError && <div className="font-bold">{ai.micError}</div>}
              {ai.lastFailedPrompt && !ai.isStreaming && (
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      void ai.refreshAiStatus(true);
                      void ai.sendMessage(ai.lastFailedPrompt!, {
                        overrideSection: 'gemini-investigator',
                        bypassQuotaLock: true,
                      });
                    }}
                    className="coc-btn-gold px-3 py-1 rounded-lg text-[11px] font-extrabold cursor-pointer inline-flex items-center gap-1"
                  >
                    <RefreshCw className="w-3 h-3" />
                    <span>{ai.quotaExhausted ? 'Recheck & Retry Prompt' : 'Retry Last Prompt'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setInput(ai.lastFailedPrompt!)}
                    className="bg-white border border-[#8B542C] px-3 py-1 rounded-lg text-[11px] font-bold text-[#3D2212] cursor-pointer"
                  >
                    Edit Question
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Input Controls */}
          <form onSubmit={handleSubmit} className="space-y-2 no-print">
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Ask Gemini Investigator about transactions, wallets, dependencies, funding gaps..."
                className="flex-1 px-4 py-2.5 rounded-xl border-2 border-[#C89D66] bg-white text-sm text-[#3D2212] font-medium"
              />
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    ai.startVoiceInput((transcript) => {
                      setInput(transcript);
                      void ai.sendMessage(transcript, { overrideSection: 'gemini-investigator' });
                    })
                  }
                  aria-label="Speak question using microphone"
                  className={`px-3.5 py-2.5 rounded-xl text-xs font-extrabold cursor-pointer flex items-center gap-1.5 ${
                    ai.isListening ? 'coc-btn-green' : 'coc-btn-gold'
                  }`}
                >
                  {ai.isListening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                  <span className="sm:hidden">{ai.isListening ? 'Stop' : 'Speak'}</span>
                </button>

                {ai.isStreaming ? (
                  <button
                    type="button"
                    onClick={ai.stopStreaming}
                    className="bg-[#991B1B] text-white border-2 border-[#450A0A] px-4 py-2.5 rounded-xl text-xs font-extrabold cursor-pointer flex items-center gap-1.5"
                  >
                    <Square className="w-3.5 h-3.5" />
                    <span>Stop</span>
                  </button>
                ) : (
                  <button
                    type="submit"
                    disabled={!input.trim()}
                    className="coc-btn-green px-5 py-2.5 rounded-xl text-xs font-extrabold cursor-pointer flex items-center gap-1.5 disabled:opacity-50"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>Investigate</span>
                  </button>
                )}

                {ai.activeConversation && ai.activeConversation.messages.length > 0 && !ai.isStreaming && (
                  <button
                    type="button"
                    onClick={() => ai.sendMessage('', { regenerate: true, overrideSection: 'gemini-investigator' })}
                    aria-label="Regenerate last Gemini response"
                    className="bg-white border-2 border-[#8B542C] text-[#3D2212] px-3 py-2.5 rounded-xl text-xs font-extrabold cursor-pointer flex items-center gap-1"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
