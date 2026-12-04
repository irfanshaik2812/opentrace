export interface ScribeWordToken {
  text?: string;
  type?: string;
}

const PREFERRED_AUDIO_MIME_TYPES = [
  'audio/webm;codecs=opus',
  'audio/webm',
  'audio/ogg;codecs=opus',
  'audio/ogg',
  'audio/mp4',
  'audio/mp4;codecs=mp4a.40.2',
  'audio/mpeg',
  'audio/wav',
];

const STANDARD_ELEVENLABS_AUDIO_MIME_PREFIXES = [
  'audio/webm',
  'audio/ogg',
  'audio/mp4',
  'audio/mpeg',
  'audio/mp3',
  'audio/wav',
  'audio/x-wav',
  'audio/wave',
  'audio/flac',
  'audio/m4a',
  'audio/x-m4a',
  'audio/aac',
];

export function selectSupportedAudioMimeType(): string {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
    return '';
  }
  for (const candidate of PREFERRED_AUDIO_MIME_TYPES) {
    try {
      if (MediaRecorder.isTypeSupported(candidate)) {
        return candidate;
      }
    } catch {
      // Ignore probe error and test next MIME candidate
    }
  }
  return '';
}

export function normalizeAudioMimeType(rawMime?: string | null): string {
  const clean = String(rawMime || '').trim();
  return clean || 'audio/webm';
}

export function baseAudioMimeType(rawMime?: string | null): string {
  return normalizeAudioMimeType(rawMime).split(';')[0].trim().toLowerCase();
}

export function isStandardPlayableAudioMime(rawMime?: string | null): boolean {
  const base = baseAudioMimeType(rawMime);
  return STANDARD_ELEVENLABS_AUDIO_MIME_PREFIXES.some((prefix) => base === prefix);
}

export function extensionForAudioMime(rawMime?: string | null): string {
  const base = baseAudioMimeType(rawMime);
  if (base.includes('wav')) return 'wav';
  if (base.includes('ogg')) return 'ogg';
  if (base.includes('mp4')) return 'mp4';
  if (base.includes('m4a')) return 'm4a';
  if (base.includes('mpeg') || base.includes('mp3')) return 'mp3';
  if (base.includes('flac')) return 'flac';
  if (base.includes('aac')) return 'aac';
  return 'webm';
}

/**
 * Downmixes an AudioBuffer to mono 16-bit linear PCM WAV for reliable cross-browser STT fallback.
 */
export function encodeAudioBufferToWavArrayBuffer(audioBuffer: AudioBuffer): ArrayBuffer {
  const numChannels = Math.max(1, audioBuffer.numberOfChannels);
  const sampleRate = Math.max(8000, Math.min(48000, Math.round(audioBuffer.sampleRate || 16000)));
  const length = audioBuffer.length;
  const monoSamples = new Float32Array(length);

  for (let ch = 0; ch < numChannels; ch += 1) {
    const channelData = audioBuffer.getChannelData(ch);
    for (let i = 0; i < length; i += 1) {
      monoSamples[i] += channelData[i] / numChannels;
    }
  }

  const dataByteLength = length * 2;
  const buffer = new ArrayBuffer(44 + dataByteLength);
  const view = new DataView(buffer);

  const writeString = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i += 1) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeString(0, 'RIFF');
  view.setUint32(4, 36 + dataByteLength, true);
  writeString(8, 'WAVE');
  writeString(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format = 1
  view.setUint16(22, 1, true); // Mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true); // ByteRate = SampleRate * NumChannels * BitsPerSample/8
  view.setUint16(32, 2, true); // BlockAlign
  view.setUint16(34, 16, true); // BitsPerSample
  writeString(36, 'data');
  view.setUint32(40, dataByteLength, true);

  let offset = 44;
  for (let i = 0; i < length; i += 1) {
    const clamped = Math.max(-1, Math.min(1, monoSamples[i]));
    view.setInt16(offset, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true);
    offset += 2;
  }

  return buffer;
}

export function encodeAudioBufferToWavBlob(audioBuffer: AudioBuffer): Blob {
  return new Blob([encodeAudioBufferToWavArrayBuffer(audioBuffer)], { type: 'audio/wav' });
}

export async function decodeAndValidateAudioBlob(
  blob: Blob
): Promise<{ audioBuffer: AudioBuffer; durationMs: number }> {
  if (!blob || blob.size === 0) {
    throw new Error('Recorded audio file is empty (0 bytes).');
  }

  const win = window as unknown as {
    AudioContext?: typeof AudioContext;
    webkitAudioContext?: typeof AudioContext;
  };
  const AudioCtx = win.AudioContext || win.webkitAudioContext;
  if (!AudioCtx) {
    // Environments without Web Audio API cannot decode-check client-side
    throw new Error('AUDIO_CONTEXT_UNAVAILABLE');
  }

  const ctx = new AudioCtx();
  try {
    const arrayBuffer = await blob.arrayBuffer();
    const decoded = await ctx.decodeAudioData(arrayBuffer.slice(0));
    const durationMs = Math.round((decoded.duration || 0) * 1000);
    if (!Number.isFinite(durationMs) || durationMs < 100 || decoded.length === 0) {
      throw new Error('Recording duration is under 100 ms. Speak slightly longer before clicking Stop.');
    }
    return { audioBuffer: decoded, durationMs };
  } finally {
    try {
      await ctx.close();
    } catch {
      // Ignore close error
    }
  }
}

/**
 * Extracts only actual spoken words when ElevenLabs returns structured word tokens
 * (excluding non-speech `audio_event` tags like [laughter] or [लगातार बातचीत की आवाज़]),
 * without modifying any recognized spoken words.
 */
export function cleanElevenLabsTranscript(
  rawText: string,
  words?: ScribeWordToken[] | null
): string {
  if (Array.isArray(words) && words.length > 0) {
    const hasExplicitSpacing = words.some((token) => token?.type === 'spacing');
    const speechParts: string[] = [];
    for (const token of words) {
      if (!token || typeof token.text !== 'string') continue;
      if (token.type === 'audio_event') continue;
      speechParts.push(token.text);
    }
    return speechParts
      .join(hasExplicitSpacing ? '' : ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }
  return String(rawText || '').trim();
}
