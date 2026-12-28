/**
 * Decodes uploaded audio files, computes normalized waveform peaks for the timeline,
 * and manages synchronized Web Audio playback during studio preview.
 */

let sharedCtx: AudioContext | null = null;

export function getAudioContext(): AudioContext {
  if (!sharedCtx) {
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    sharedCtx = new AC();
  }
  return sharedCtx;
}

export async function decodeAudioFromArrayBuffer(buffer: ArrayBuffer): Promise<AudioBuffer> {
  const ctx = getAudioContext();
  // Clone so caller buffer stays intact if reused
  return await ctx.decodeAudioData(buffer.slice(0));
}

export async function decodeAudioFromDataUrl(dataUrl: string): Promise<AudioBuffer> {
  const res = await fetch(dataUrl);
  const ab = await res.arrayBuffer();
  return decodeAudioFromArrayBuffer(ab);
}

export function computeWaveformPeaks(buffer: AudioBuffer, bars = 180): number[] {
  const channel = buffer.getChannelData(0);
  const blockSize = Math.max(1, Math.floor(channel.length / bars));
  const peaks: number[] = new Array(bars).fill(0);
  let maxPeak = 0.0001;

  for (let i = 0; i < bars; i++) {
    const start = i * blockSize;
    let peak = 0;
    const stride = Math.max(1, Math.floor(blockSize / 64));
    for (let j = 0; j < blockSize && start + j < channel.length; j += stride) {
      const v = Math.abs(channel[start + j]);
      if (v > peak) peak = v;
    }
    peaks[i] = peak;
    if (peak > maxPeak) maxPeak = peak;
  }

  return peaks.map((p) => p / maxPeak);
}

export function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("Could not read audio file."));
    reader.readAsDataURL(file);
  });
}

/**
 * Slices and mixes an AudioBuffer into a target duration window starting at offsetSec.
 * Returns interleaved Float32 samples suitable for WebCodecs AudioEncoder.
 */
export function extractAudioSegment(
  buffer: AudioBuffer,
  totalDurationSec: number,
  offsetSec: number,
  volume: number,
  targetSampleRate = 48000,
  trimStartSec = 0,
  trimEndSec?: number
): { left: Float32Array; right: Float32Array; sampleRate: number; numFrames: number } {
  const numFrames = Math.max(1, Math.round(totalDurationSec * targetSampleRate));
  const left = new Float32Array(numFrames);
  const right = new Float32Array(numFrames);
  const srcL = buffer.getChannelData(0);
  const srcR = buffer.numberOfChannels > 1 ? buffer.getChannelData(1) : srcL;
  const srcRate = buffer.sampleRate;
  const srcLen = srcL.length;

  const effStart = Math.max(0, Math.min(buffer.duration, trimStartSec || 0));
  const effEnd =
    trimEndSec && trimEndSec > effStart
      ? Math.min(buffer.duration, trimEndSec)
      : buffer.duration;
  const clipLen = Math.max(0, effEnd - effStart);

  if (clipLen <= 0) {
    return { left, right, sampleRate: targetSampleRate, numFrames };
  }

  for (let i = 0; i < numFrames; i++) {
    const tOut = i / targetSampleRate;
    const tRel = tOut - offsetSec;
    if (tRel < 0 || tRel >= clipLen) continue;
    const tSrc = effStart + tRel;
    if (tSrc < 0 || tSrc >= buffer.duration) continue;
    const pos = tSrc * srcRate;
    const i0 = Math.floor(pos);
    if (i0 < 0 || i0 >= srcLen) continue;
    const i1 = i0 + 1 < srcLen ? i0 + 1 : i0;
    const frac = pos - i0;
    const lSample = srcL[i0] + (srcL[i1] - srcL[i0]) * frac;
    const rSample = srcR[i0] + (srcR[i1] - srcR[i0]) * frac;
    left[i] = Math.max(-1, Math.min(1, lSample * volume));
    right[i] = Math.max(-1, Math.min(1, rSample * volume));
  }

  return { left, right, sampleRate: targetSampleRate, numFrames };
}

/** Plays a brief (~75ms) audio snippet when scrubbing or stepping frames. */
export function playScrubSnippet(
  buffer: AudioBuffer,
  animTimeSec: number,
  offsetSec: number,
  trimStartSec: number,
  trimEndSec: number | undefined,
  volume: number,
  durationSec = 0.08
): void {
  const effStart = Math.max(0, Math.min(buffer.duration, trimStartSec || 0));
  const effEnd =
    trimEndSec && trimEndSec > effStart
      ? Math.min(buffer.duration, trimEndSec)
      : buffer.duration;
  const rel = animTimeSec - offsetSec;
  if (rel < 0 || effStart + rel >= effEnd) return;

  try {
    const ctx = getAudioContext();
    if (ctx.state === "suspended") {
      void ctx.resume();
    }
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const gain = ctx.createGain();
    const safeVol = Math.max(0, Math.min(1, volume));
    const startAt = ctx.currentTime;
    const playLen = Math.min(durationSec, effEnd - (effStart + rel));
    if (playLen <= 0.005) return;
    gain.gain.setValueAtTime(safeVol * 0.9, startAt);
    gain.gain.exponentialRampToValueAtTime(0.001, startAt + playLen);
    src.connect(gain);
    gain.connect(ctx.destination);
    src.start(startAt, effStart + rel, playLen);
  } catch {
    // Ignore audio context autoplay errors
  }
}

/**
 * Computes mouth sprite index per frame from RMS loudness inside the trimmed audio window.
 * Both Cartman and Stan mouth sheets are sorted from widest open (0) to neutral closed (31).
 */
export function computeAutoLipSyncMouths(
  buffer: AudioBuffer,
  frameDurations: number[],
  fps: number,
  offsetSec: number,
  trimStartSec = 0,
  trimEndSec?: number
): number[] {
  const safeFps = Math.max(1, fps);
  const channel = buffer.getChannelData(0);
  const sampleRate = buffer.sampleRate;
  const effStart = Math.max(0, Math.min(buffer.duration, trimStartSec || 0));
  const effEnd =
    trimEndSec && trimEndSec > effStart
      ? Math.min(buffer.duration, trimEndSec)
      : buffer.duration;

  const rmsValues: number[] = [];
  let maxRms = 0.0001;
  let elapsedSlots = 0;

  for (const mult of frameDurations) {
    const slots = Math.max(1, mult);
    const t0 = elapsedSlots / safeFps;
    const t1 = (elapsedSlots + slots) / safeFps;
    elapsedSlots += slots;

    const src0 = effStart + (t0 - offsetSec);
    const src1 = effStart + (t1 - offsetSec);
    const clamped0 = Math.max(effStart, src0);
    const clamped1 = Math.min(effEnd, src1);
    if (clamped1 <= clamped0) {
      rmsValues.push(0);
      continue;
    }

    const i0 = Math.max(0, Math.floor(clamped0 * sampleRate));
    const i1 = Math.min(channel.length, Math.ceil(clamped1 * sampleRate));
    const len = Math.max(1, i1 - i0);
    const stride = Math.max(1, Math.floor(len / 256));
    let sumSq = 0;
    let count = 0;
    for (let i = i0; i < i1; i += stride) {
      const s = channel[i];
      sumSq += s * s;
      count++;
    }
    const rms = count > 0 ? Math.sqrt(sumSq / count) : 0;
    rmsValues.push(rms);
    if (rms > maxRms) maxRms = rms;
  }

  // Silence -> closed line (31), stepping up cleanly through talking mouths
  const loudPalette = [0, 2, 1, 4];
  const midPalette = [8, 10, 12, 14];
  const softPalette = [22, 24, 26];

  return rmsValues.map((rms, idx) => {
    const norm = rms / maxRms;
    if (norm < 0.14) return 31; // closed neutral
    if (norm < 0.34) return softPalette[idx % softPalette.length];
    if (norm < 0.62) return midPalette[idx % midPalette.length];
    return loudPalette[idx % loudPalette.length];
  });
}

