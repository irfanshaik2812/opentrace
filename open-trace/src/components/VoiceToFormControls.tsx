import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Languages,
  Mic,
  RefreshCw,
  Sparkles,
  Square,
  X,
} from 'lucide-react';
import { formatAccountingMinor } from '../lib/distributionEngine';
import {
  normalizeSpokenWalletCandidate,
  parseSpokenInrAmount,
  parseSpokenNumericValue,
} from '../lib/voiceAmountHelper';
import {
  VOICE_LANGUAGE_OPTIONS,
  isBrowserSpeechRecognitionSupported,
  useVoiceToForm,
  type VoiceFailureSource,
} from '../hooks/useVoiceToForm';
import type {
  VoiceCaptureState,
  VoiceExtractResponse,
  VoiceFormScope,
  VoiceLanguageCode,
} from '../types';
import { ArcaneResearchOrb } from './GeminiInvestigatorView';

function formatDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function SoundWaveBars({ active }: { active: boolean }) {
  const heights = ['h-2', 'h-4', 'h-6', 'h-3', 'h-5', 'h-3', 'h-4'];
  return (
    <div className="flex items-center gap-1 h-7" aria-hidden="true">
      {heights.map((h, i) => (
        <span
          key={i}
          className={`w-1 rounded-full transition-all ${
            active
              ? `${h} bg-gradient-to-t from-[#7E22CE] via-[#F5BD37] to-[#4ADE80] animate-pulse`
              : 'h-1.5 bg-[#C89D66]/60'
          }`}
          style={active ? { animationDelay: `${i * 90}ms` } : undefined}
        />
      ))}
    </div>
  );
}

const STATE_LABELS: Record<VoiceCaptureState, string> = {
  READY: 'READY',
  LISTENING: 'LISTENING',
  PROCESSING: 'PROCESSING',
  COMPLETED: 'COMPLETED',
  ERROR: 'ERROR',
};

const FAILURE_SOURCE_LABELS: Record<Exclude<VoiceFailureSource, null>, string> = {
  elevenlabs: 'ElevenLabs Scribe STT Error',
  'browser-speech': 'Browser Speech Fallback Error',
  microphone: 'Microphone Permission / Input Error',
  recording: 'Browser Audio Capture Error',
  gemini: 'Gemini Field Extraction Error',
};

interface VoiceMicButtonProps {
  fieldLabel: string;
  onApplyText: (value: string) => void;
  isCurrencyField?: boolean;
  isNumericField?: boolean;
  isWalletField?: boolean;
  compact?: boolean;
}

export function VoiceMicButton({
  fieldLabel,
  onApplyText,
  isCurrencyField = false,
  isNumericField = false,
  isWalletField = false,
  compact = true,
}: VoiceMicButtonProps) {
  const [open, setOpen] = useState(false);
  const [walletVerified, setWalletVerified] = useState(false);
  const voice = useVoiceToForm();

  const orbState =
    voice.captureState === 'LISTENING'
      ? 'listening'
      : voice.captureState === 'PROCESSING'
      ? 'thinking'
      : 'idle';

  const handleOpen = () => {
    setOpen(true);
    setWalletVerified(false);
    voice.resetCapture();
    void voice.startListening();
  };

  const handleClose = () => {
    voice.resetCapture();
    setOpen(false);
  };

  const processedPreview = (() => {
    const raw = voice.transcript.trim();
    if (!raw) return '';
    if (isCurrencyField) {
      return parseSpokenInrAmount(raw) || raw;
    }
    if (isNumericField) {
      const n = parseSpokenNumericValue(raw);
      return n !== null ? String(n) : raw;
    }
    if (isWalletField) {
      return normalizeSpokenWalletCandidate(raw).cleaned;
    }
    return raw;
  })();

  const walletCheck = isWalletField ? normalizeSpokenWalletCandidate(voice.transcript) : null;

  const handleConfirmInsert = () => {
    if (!processedPreview) return;
    if (isWalletField && !walletVerified) return;
    onApplyText(processedPreview);
    handleClose();
  };

  return (
    <>
      <button
        type="button"
        onClick={handleOpen}
        title={`Speak ${fieldLabel}`}
        aria-label={`Speak ${fieldLabel}`}
        className={`coc-btn-gold rounded-lg cursor-pointer inline-flex items-center justify-center shrink-0 ${
          compact ? 'p-1.5' : 'px-2.5 py-1.5 gap-1 text-[11px] font-extrabold'
        }`}
      >
        <Mic className="w-3.5 h-3.5 text-[#3D2212]" />
        {!compact && <span>Speak</span>}
      </button>

      {open && (
        <div className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4 no-print">
          <div className="coc-parchment rounded-3xl max-w-md w-full p-5 space-y-4 text-xs">
            <div className="flex items-center justify-between gap-2 border-b-2 border-[#C89D66] pb-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <ArcaneResearchOrb state={orbState} size="sm" />
                <div className="min-w-0">
                  <div className="font-display font-extrabold text-sm text-[#3D2212] truncate">
                    Voice Input · {fieldLabel}
                  </div>
                  <div className="text-[11px] font-bold text-[#793EB9]">
                    Status: {STATE_LABELS[voice.captureState]} · {formatDuration(voice.durationSec)}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={handleClose}
                aria-label="Close voice field input"
                className="p-1.5 rounded-lg hover:bg-[#FFE8A3] text-[#3D2212] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex items-center justify-between gap-2">
              <label className="font-extrabold text-[#57341F] flex items-center gap-1">
                <Languages className="w-3.5 h-3.5 text-[#793EB9]" />
                <span>Language:</span>
              </label>
              <select
                value={voice.language}
                onChange={(e) => voice.setLanguage(e.target.value as VoiceLanguageCode)}
                disabled={voice.captureState === 'LISTENING'}
                className="px-2.5 py-1.5 rounded-xl border-2 border-[#C89D66] bg-white font-bold text-[#3D2212]"
              >
                {VOICE_LANGUAGE_OPTIONS.map((opt) => (
                  <option key={opt.code} value={opt.code}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="coc-elixir-card rounded-2xl p-3.5 flex items-center justify-between gap-3">
              <SoundWaveBars active={voice.captureState === 'LISTENING'} />
              <div className="flex items-center gap-2">
                {voice.captureState === 'LISTENING' ? (
                  <button
                    type="button"
                    onClick={voice.stopListening}
                    className="bg-[#991B1B] text-white border-2 border-[#450A0A] px-3 py-1.5 rounded-xl font-extrabold cursor-pointer flex items-center gap-1"
                  >
                    <Square className="w-3 h-3" />
                    <span>Stop</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setWalletVerified(false);
                      void voice.startListening();
                    }}
                    disabled={voice.captureState === 'PROCESSING'}
                    className="coc-btn-gold px-3 py-1.5 rounded-xl font-extrabold cursor-pointer flex items-center gap-1 disabled:opacity-50"
                  >
                    <RefreshCw className="w-3 h-3" />
                    <span>{voice.transcript ? 'Retry' : 'Start Mic'}</span>
                  </button>
                )}
              </div>
            </div>

            {voice.captureState === 'LISTENING' && voice.liveTranscript && (
              <div className="rounded-xl bg-white/90 border border-[#C89D66] p-2.5 text-[#57341F]">
                <div className="text-[10px] font-extrabold text-[#793EB9]">Live Transcript</div>
                <div className="mt-0.5 font-medium">{voice.liveTranscript}</div>
              </div>
            )}

            {voice.error && (
              <div className="rounded-xl bg-red-50 border-2 border-red-300 p-2.5 text-red-900 space-y-1.5">
                <div className="flex items-start gap-2 font-bold">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <div>
                    {voice.failureSource && (
                      <div className="text-[10px] uppercase tracking-wide text-red-700 font-extrabold">
                        {FAILURE_SOURCE_LABELS[voice.failureSource]}
                      </div>
                    )}
                    <div>{voice.error}</div>
                  </div>
                </div>
                {voice.captureState !== 'LISTENING' && voice.captureState !== 'PROCESSING' && (
                  <div className="flex flex-wrap gap-1.5 pl-6">
                    {voice.hasLastAudio && voice.failureSource === 'elevenlabs' && (
                      <button
                        type="button"
                        onClick={() => void voice.retryLastRecording()}
                        className="coc-btn-gold px-2.5 py-1 rounded-lg text-[10px] font-extrabold cursor-pointer"
                      >
                        Retry Last Audio
                      </button>
                    )}
                    {isBrowserSpeechRecognitionSupported() && (
                      <button
                        type="button"
                        onClick={() => voice.startBrowserSpeechFallback()}
                        className="bg-white border border-[#8B542C] px-2.5 py-1 rounded-lg text-[10px] font-extrabold text-[#3D2212] cursor-pointer"
                      >
                        Use Browser Speech Fallback
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}

            <div className="space-y-1.5">
              <label className="block font-extrabold text-[#3D2212]">
                Recognised Text (Edit manually if needed)
              </label>
              <textarea
                rows={2}
                value={voice.transcript}
                onChange={(e) => {
                  setWalletVerified(false);
                  voice.setTranscript(e.target.value);
                }}
                placeholder="Speak or type here to edit before inserting..."
                className="w-full px-3 py-2 rounded-xl border-2 border-[#C89D66] bg-white text-sm font-medium text-[#3D2212]"
              />
              {(isCurrencyField || isNumericField) && processedPreview && processedPreview !== voice.transcript.trim() && (
                <div className="text-[11px] font-bold text-[#1E4610]">
                  Normalized value to insert: <span className="font-mono">{processedPreview}</span>
                </div>
              )}
            </div>

            {isWalletField && voice.transcript.trim() && (
              <div className="rounded-xl bg-[#FEF3C7] border-2 border-[#B45309] p-3 space-y-2 text-[#78350F]">
                <div className="font-extrabold">Wallet Character Confirmation Required</div>
                <div className="font-mono text-[11px] break-all bg-white px-2.5 py-1.5 rounded-lg border border-[#D97706]">
                  {walletCheck?.cleaned}
                </div>
                {!walletCheck?.isValidAddress && (
                  <div className="text-[11px] font-bold text-[#991B1B]">
                    Warning: Not a complete 42-character 0x EVM address yet. Edit characters above before inserting.
                  </div>
                )}
                <label className="flex items-center gap-2 font-bold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={walletVerified}
                    onChange={(e) => setWalletVerified(e.target.checked)}
                    className="accent-[#1E4610]"
                  />
                  <span>I manually verified every wallet character above</span>
                </label>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={handleClose}
                className="px-4 py-2 rounded-xl border-2 border-[#8B542C] font-bold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmInsert}
                disabled={!processedPreview || (isWalletField && !walletVerified)}
                className="coc-btn-green px-4 py-2 rounded-xl font-extrabold cursor-pointer flex items-center gap-1.5 disabled:opacity-50"
              >
                <Check className="w-3.5 h-3.5" />
                <span>Insert Field</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

interface VoiceToFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  formScope: VoiceFormScope;
  title: string;
  examplePrompt: string;
  onApplyExtracted: (extracted: VoiceExtractResponse) => void;
}

export function VoiceToFormModal({
  isOpen,
  onClose,
  formScope,
  title,
  examplePrompt,
  onApplyExtracted,
}: VoiceToFormModalProps) {
  const voice = useVoiceToForm();
  const [walletConfirmed, setWalletConfirmed] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setWalletConfirmed(false);
    } else {
      voice.resetCapture();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  if (!isOpen) return null;

  const orbState =
    voice.captureState === 'LISTENING'
      ? 'listening'
      : voice.captureState === 'PROCESSING' || voice.extracting
      ? 'thinking'
      : 'idle';

  const handleExtract = async () => {
    setWalletConfirmed(false);
    await voice.extractWithGemini(formScope);
  };

  const handleApply = () => {
    if (!voice.extracted) return;
    if (voice.extracted.needsWalletConfirmation && !walletConfirmed) return;
    onApplyExtracted(voice.extracted);
    voice.resetCapture();
    onClose();
  };

  const handleDiscard = () => {
    voice.resetCapture();
    onClose();
  };

  const extracted = voice.extracted;

  const formatPreviewInr = (majorStr?: string | null) => {
    if (!majorStr) return '—';
    const num = Number(majorStr);
    if (!Number.isFinite(num)) return majorStr;
    return formatAccountingMinor(String(Math.round(num * 100)), 'INR');
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/65 flex items-center justify-center p-4 overflow-y-auto no-print">
      <div className="coc-parchment rounded-3xl max-w-2xl w-full p-5 sm:p-6 my-8 space-y-4 text-xs">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b-2 border-[#C89D66] pb-3.5">
          <div className="flex items-center gap-3">
            <ArcaneResearchOrb state={orbState} size="md" />
            <div>
              <div className="text-[11px] font-extrabold text-[#793EB9] uppercase tracking-wider">
                Voice-to-Form · Gemini Smart Extraction
              </div>
              <h2 className="font-display font-extrabold text-lg sm:text-xl text-[#3D2212]">{title}</h2>
            </div>
          </div>
          <button
            type="button"
            onClick={handleDiscard}
            aria-label="Close Voice-to-Form"
            className="p-1.5 rounded-xl hover:bg-[#FFE8A3] text-[#3D2212] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Example Hint */}
        <div className="rounded-2xl bg-[#FFFDF5] border border-[#C89D66] p-3 text-[#57341F]">
          <span className="font-extrabold text-[#3D2212]">Example: </span>
          <span>&ldquo;{examplePrompt}&rdquo;</span>
        </div>

        {/* Recording Controls & Animated Orb Bar */}
        <div className="coc-elixir-card rounded-2xl p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <SoundWaveBars active={voice.captureState === 'LISTENING'} />
              <div>
                <div className="font-extrabold text-[#49316C]">
                  Status: {STATE_LABELS[voice.captureState]} · {formatDuration(voice.durationSec)}
                </div>
                <div className="text-[11px] text-[#57341F]">
                  {voice.engineUsed === 'elevenlabs-scribe'
                    ? 'Transcribed with ElevenLabs Scribe'
                    : voice.engineUsed === 'browser-speech'
                    ? 'Transcribed with Browser Speech Fallback'
                    : 'Supports English, Telugu, Hindi, Tamil & mixed speech'}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <select
                value={voice.language}
                onChange={(e) => voice.setLanguage(e.target.value as VoiceLanguageCode)}
                disabled={voice.captureState === 'LISTENING'}
                aria-label="Voice recognition language"
                className="px-2.5 py-1.5 rounded-xl border-2 border-[#7E22CE] bg-white font-bold text-[#3D2212]"
              >
                {VOICE_LANGUAGE_OPTIONS.map((opt) => (
                  <option key={opt.code} value={opt.code}>
                    {opt.label}
                  </option>
                ))}
              </select>

              {voice.captureState === 'LISTENING' ? (
                <button
                  type="button"
                  onClick={voice.stopListening}
                  className="bg-[#991B1B] text-white border-2 border-[#450A0A] px-3.5 py-1.5 rounded-xl font-extrabold cursor-pointer flex items-center gap-1.5"
                >
                  <Square className="w-3.5 h-3.5" />
                  <span>Stop</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void voice.startListening()}
                  disabled={voice.captureState === 'PROCESSING'}
                  className="coc-btn-gold px-3.5 py-1.5 rounded-xl font-extrabold cursor-pointer flex items-center gap-1.5 disabled:opacity-50"
                >
                  {voice.transcript ? <RefreshCw className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
                  <span>{voice.transcript ? 'Retry Recording' : 'Start Listening'}</span>
                </button>
              )}
            </div>
          </div>

          {voice.captureState === 'LISTENING' && voice.liveTranscript && (
            <div className="rounded-xl bg-white/95 border border-[#7E22CE]/40 p-2.5 text-[#3D2212]">
              <div className="text-[10px] font-extrabold text-[#793EB9]">Live Transcript</div>
              <div className="mt-0.5">{voice.liveTranscript}</div>
            </div>
          )}
        </div>

        {voice.error && (
          <div className="rounded-xl bg-red-50 border-2 border-red-300 p-3 text-red-900 space-y-2">
            <div className="flex items-start gap-2 font-bold">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <div>
                {voice.failureSource && (
                  <div className="text-[10px] uppercase tracking-wide text-red-700 font-extrabold">
                    {FAILURE_SOURCE_LABELS[voice.failureSource]}
                  </div>
                )}
                <div>{voice.error}</div>
              </div>
            </div>
            {voice.captureState !== 'LISTENING' && voice.captureState !== 'PROCESSING' && (
              <div className="flex flex-wrap items-center gap-2 pl-6">
                {voice.hasLastAudio && voice.failureSource === 'elevenlabs' && (
                  <button
                    type="button"
                    onClick={() => void voice.retryLastRecording()}
                    className="coc-btn-gold px-3 py-1 rounded-lg text-[11px] font-extrabold cursor-pointer"
                  >
                    Retry Last Audio Upload
                  </button>
                )}
                {isBrowserSpeechRecognitionSupported() && (
                  <button
                    type="button"
                    onClick={() => voice.startBrowserSpeechFallback()}
                    className="bg-white border border-[#8B542C] px-3 py-1 rounded-lg text-[11px] font-extrabold text-[#3D2212] cursor-pointer"
                  >
                    Switch to Browser Speech Fallback
                  </button>
                )}
                {voice.geminiQuotaExhausted && voice.transcript.trim() && (
                  <button
                    type="button"
                    onClick={() => {
                      voice.setGeminiQuotaExhausted(false);
                      void handleExtract();
                    }}
                    className="coc-btn-elixir px-3 py-1 rounded-lg text-[11px] font-extrabold cursor-pointer"
                  >
                    Retry Gemini Extraction
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        {/* Editable Spoken Transcript */}
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <label className="font-extrabold text-[#3D2212]">
              Recognised Speech Transcript (Edit or correct any word before extracting)
            </label>
          </div>
          <textarea
            rows={3}
            value={voice.transcript}
            onChange={(e) => voice.setTranscript(e.target.value)}
            placeholder="Speak with your microphone or type/correct your description here..."
            className="w-full px-3.5 py-2.5 rounded-xl border-2 border-[#C89D66] bg-white text-sm font-medium text-[#3D2212]"
          />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] font-medium text-[#57341F]">
              {voice.geminiQuotaExhausted
                ? 'Gemini extraction quota paused — ElevenLabs transcript remains editable so you can copy values directly.'
                : 'Review transcript before extracting. Applying fields never auto-submits forms or payments.'}
            </span>
            <button
              type="button"
              onClick={handleExtract}
              disabled={
                !voice.transcript.trim() ||
                voice.extracting ||
                voice.captureState === 'LISTENING' ||
                voice.geminiQuotaExhausted
              }
              className="coc-btn-elixir px-4 py-2 rounded-xl font-extrabold cursor-pointer flex items-center gap-1.5 disabled:opacity-50"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>{voice.extracting ? 'Extracting Fields...' : 'Extract Form Fields'}</span>
            </button>
          </div>
        </div>

        {/* Structured Preview */}
        {extracted && (
          <div className="coc-gold-frame rounded-2xl p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="font-display font-extrabold text-sm text-[#3D2212] flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-[#1E4610]" />
                <span>Voice-to-Form Preview (Review before applying)</span>
              </div>
              {extracted.detectedLanguage && (
                <span className="text-[11px] font-bold text-[#78350F]">
                  Language: {extracted.detectedLanguage}
                </span>
              )}
            </div>

            {extracted.project && (
              <div className="bg-white/90 rounded-xl p-3 border border-[#D97706] space-y-1 text-[#3D2212]">
                {extracted.project.name && (
                  <div><strong>Project:</strong> {extracted.project.name}</div>
                )}
                {extracted.project.totalFundingMajor && (
                  <div><strong>Funding:</strong> <span className="font-mono font-bold text-[#1E4610]">{formatPreviewInr(extracted.project.totalFundingMajor)}</span></div>
                )}
                {extracted.project.fundingOrganisation && (
                  <div><strong>Funding Source:</strong> {extracted.project.fundingOrganisation}</div>
                )}
                {extracted.project.description && (
                  <div><strong>Description:</strong> {extracted.project.description}</div>
                )}
              </div>
            )}

            {extracted.organisations && extracted.organisations.length > 0 && (
              <div className="bg-white/90 rounded-xl p-3 border border-[#D97706] space-y-1.5 text-[#3D2212]">
                <div className="font-extrabold">Participating Organisations ({extracted.organisations.length}):</div>
                {extracted.organisations.map((org, idx) => (
                  <div key={idx} className="flex items-center justify-between border-t border-[#E5D3B3] pt-1">
                    <span className="font-bold">Organisation {idx + 1}: {org.name}</span>
                    {org.plannedDeveloperCount !== undefined && org.plannedDeveloperCount !== null && (
                      <span className="font-mono font-bold text-[#49316C]">
                        Developers: {org.plannedDeveloperCount}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            )}

            {extracted.developer && (
              <div className="bg-white/90 rounded-xl p-3 border border-[#D97706] grid grid-cols-2 gap-1.5 text-[#3D2212]">
                {extracted.developer.fullName && <div><strong>Developer:</strong> {extracted.developer.fullName}</div>}
                {extracted.developer.organisationName && <div><strong>Organisation:</strong> {extracted.developer.organisationName}</div>}
                {extracted.developer.role && <div><strong>Role:</strong> {extracted.developer.role}</div>}
                {extracted.developer.workHours !== undefined && extracted.developer.workHours !== null && (
                  <div><strong>Hours:</strong> {extracted.developer.workHours}</div>
                )}
                {extracted.developer.contributionLevel && (
                  <div><strong>Level:</strong> {extracted.developer.contributionLevel}</div>
                )}
                {extracted.developer.quality !== undefined && extracted.developer.quality !== null && (
                  <div><strong>Quality:</strong> {extracted.developer.quality}</div>
                )}
                {extracted.developer.technicalImpact !== undefined && extracted.developer.technicalImpact !== null && (
                  <div><strong>Impact:</strong> {extracted.developer.technicalImpact}</div>
                )}
                {extracted.developer.workDescription && (
                  <div className="col-span-2"><strong>Work:</strong> {extracted.developer.workDescription}</div>
                )}
                {extracted.developer.walletAddress && (
                  <div className="col-span-2 font-mono text-[11px] break-all">
                    <strong>Wallet:</strong> {extracted.developer.walletAddress}
                  </div>
                )}
              </div>
            )}

            {extracted.developers && extracted.developers.length > 0 && (
              <div className="bg-white/90 rounded-xl p-3 border border-[#D97706] space-y-1 text-[#3D2212]">
                <div className="font-extrabold">Extracted Developers ({extracted.developers.length}):</div>
                {extracted.developers.map((d, idx) => (
                  <div key={idx} className="border-t border-[#E5D3B3] pt-1">
                    <strong>{d.fullName}</strong> ({d.organisationName || 'Org unspecified'} · {d.contributionLevel || 'ACTIVE'})
                  </div>
                ))}
              </div>
            )}

            {extracted.clarificationQuestions.length > 0 && (
              <div className="rounded-xl bg-amber-50 border border-[#B45309] p-2.5 text-[#78350F] space-y-1">
                <div className="font-extrabold">Please Clarify or Confirm:</div>
                {extracted.clarificationQuestions.map((q, i) => (
                  <div key={i}>• {q}</div>
                ))}
              </div>
            )}

            {extracted.warnings.length > 0 && (
              <div className="rounded-xl bg-red-50 border border-red-300 p-2.5 text-red-900 space-y-1">
                {extracted.warnings.map((w, i) => (
                  <div key={i}>• {w}</div>
                ))}
              </div>
            )}

            {extracted.needsWalletConfirmation && (
              <label className="flex items-center gap-2 font-bold text-[#78350F] cursor-pointer">
                <input
                  type="checkbox"
                  checked={walletConfirmed}
                  onChange={(e) => setWalletConfirmed(e.target.checked)}
                  className="accent-[#1E4610]"
                />
                <span>I manually verified the spoken 0x wallet characters above</span>
              </label>
            )}

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={handleDiscard}
                className="px-4 py-2 rounded-xl border-2 border-[#8B542C] bg-white font-extrabold text-[#3D2212] cursor-pointer"
              >
                DISCARD
              </button>
              <button
                type="button"
                onClick={handleApply}
                disabled={Boolean(extracted.needsWalletConfirmation && !walletConfirmed)}
                className="coc-btn-green px-5 py-2 rounded-xl font-extrabold cursor-pointer disabled:opacity-50"
              >
                APPLY TO FORM
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
