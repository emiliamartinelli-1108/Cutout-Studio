import { GIFEncoder, quantize, applyPalette } from "gifenc";
import { Muxer, ArrayBufferTarget } from "mp4-muxer";
import {
  type AnimationFrame,
  type BackdropId,
  type BackdropTransform,
  type CustomAsset,
  getSyncedMediaTime,
  type LightingSettings,
  type ReferenceVideoSettings,
  resolveMediaTrim,
  STAGE_HEIGHT,
  STAGE_WIDTH,
} from "../types/studio";
import { drawBackdrop, drawReferenceVideo } from "./backdropRenderer";
import { renderCharactersWithUnifiedShadows } from "./characterRenderer";
import { drawPropsLayer } from "./customAssets";
import { applyStageLighting } from "./lightingRenderer";
import { extractAudioSegment, getAudioContext } from "./audioEngine";
import { applyCameraTransform } from "./propsRenderer";

export type ExportQuality = "standard" | "high" | "master";

export interface ExportOptions {
  format: "gif" | "mp4";
  quality?: ExportQuality;
  frames: AnimationFrame[];
  fps: number;
  width: number;
  height: number;
  backdrop: BackdropId;
  customBackdropImage: HTMLImageElement | null;
  customBackdropTransform?: BackdropTransform;
  customBackdropAssetId?: string | null;
  customAssets?: CustomAsset[];
  lighting?: LightingSettings;
  refVideoEl?: HTMLVideoElement | null;
  refVideoSettings?: ReferenceVideoSettings;
  projectName: string;
  gifLoop?: boolean;
  audioBuffer?: AudioBuffer | null;
  audioVolume?: number;
  audioOffsetSec?: number;
  audioTrimStartSec?: number;
  audioTrimEndSec?: number;
  audioMuted?: boolean;
  onProgress?: (progress: number, label: string) => void;
}

export interface ExportResult {
  blob: Blob;
  filename: string;
  actualFormat: "gif" | "mp4" | "webm";
  includedAudio?: boolean;
  videoBitrateMbps?: number;
  audioBitrateKbps?: number;
}

function sanitizeFilename(name: string): string {
  const clean = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-_]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return clean || "cutout-animation";
}

function getTargetVideoBitrate(width: number, height: number, quality: ExportQuality): number {
  const pixels = width * height;
  const scale = pixels / (1280 * 720);
  const base720 =
    quality === "master"
      ? 14_000_000
      : quality === "high"
      ? 7_500_000
      : 3_500_000;
  return Math.round(Math.max(1_800_000, base720 * Math.pow(scale, 0.85)));
}

function getTargetAudioBitrates(quality: ExportQuality): number[] {
  if (quality === "master") return [256_000, 192_000, 128_000];
  if (quality === "high") return [192_000, 128_000];
  return [128_000];
}

function seekVideoElement(video: HTMLVideoElement, targetSec: number): Promise<void> {
  const dur = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : targetSec;
  const clamped = Math.max(0, Math.min(dur - 0.001, targetSec));
  if (Math.abs(video.currentTime - clamped) < 0.01 && video.readyState >= 2) {
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      video.removeEventListener("seeked", finish);
      clearTimeout(timer);
      resolve();
    };
    const timer = window.setTimeout(finish, 400);
    video.addEventListener("seeked", finish);
    try {
      video.currentTime = clamped;
    } catch {
      finish();
    }
  });
}

export function renderFrameToCanvas(
  canvas: HTMLCanvasElement,
  frame: AnimationFrame,
  backdrop: BackdropId,
  customBackdropImage: HTMLImageElement | null,
  lighting?: LightingSettings,
  customBackdropTransform?: BackdropTransform,
  refVideoEl?: HTMLVideoElement | null,
  refVideoSettings?: ReferenceVideoSettings,
  refVideoActive = true,
  frameIndex = 0,
  customAssets?: CustomAsset[],
  customBackdropAssetId?: string | null
): void {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  const sx = canvas.width / STAGE_WIDTH;
  const sy = canvas.height / STAGE_HEIGHT;
  ctx.setTransform(sx, 0, 0, sy, 0, 0);

  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, STAGE_WIDTH, STAGE_HEIGHT);
  ctx.clip();
  applyCameraTransform(ctx, frame.camera, frameIndex);

  const bgAsset =
    backdrop === "custom-asset" && customBackdropAssetId && customAssets
      ? customAssets.find((a) => a.id === customBackdropAssetId) ?? null
      : null;

  drawBackdrop(ctx, backdrop, customBackdropImage, customBackdropTransform, bgAsset);
  drawPropsLayer(ctx, frame.props, customAssets, "behind", lighting);

  const drawRef = Boolean(
    refVideoActive &&
      refVideoEl &&
      refVideoSettings?.visible &&
      refVideoSettings.includeInExport
  );
  if (drawRef && refVideoSettings?.layer === "behind") {
    drawReferenceVideo(
      ctx,
      refVideoEl ?? null,
      refVideoSettings.opacity,
      Boolean(refVideoSettings.invertColors)
    );
  }

  renderCharactersWithUnifiedShadows(ctx, frame.characters, { lighting });
  drawPropsLayer(ctx, frame.props, customAssets, "front", lighting);
  applyStageLighting(ctx, lighting);

  if (drawRef && refVideoSettings?.layer === "overlay") {
    drawReferenceVideo(
      ctx,
      refVideoEl ?? null,
      refVideoSettings.opacity,
      Boolean(refVideoSettings.invertColors)
    );
  }
  ctx.restore();
  ctx.restore();
}

export async function exportToGif(opts: ExportOptions): Promise<ExportResult> {
  const {
    frames,
    fps,
    width,
    height,
    backdrop,
    customBackdropImage,
    customBackdropTransform,
    customBackdropAssetId,
    customAssets,
    lighting,
    refVideoEl,
    refVideoSettings,
    projectName,
    gifLoop = true,
    onProgress,
  } = opts;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("Unable to initialize 2D canvas context.");

  const gif = GIFEncoder();
  const baseDelayMs = Math.max(20, Math.round(1000 / Math.max(1, fps)));
  const useVideo = Boolean(
    refVideoEl && refVideoSettings?.visible && refVideoSettings.includeInExport
  );

  let elapsedSlots = 0;
  for (let i = 0; i < frames.length; i++) {
    const frame = frames[i];
    let refActive = false;
    if (useVideo && refVideoEl && refVideoSettings) {
      const animSec = elapsedSlots / Math.max(1, fps);
      const vidDur =
        Number.isFinite(refVideoEl.duration) && refVideoEl.duration > 0
          ? refVideoEl.duration
          : 0;
      const sampleSec = getSyncedMediaTime(
        animSec,
        refVideoSettings.offsetSec,
        vidDur,
        refVideoSettings.trimStartSec,
        refVideoSettings.trimEndSec
      );
      if (sampleSec !== null) {
        refActive = true;
        await seekVideoElement(refVideoEl, sampleSec);
      }
    }
    renderFrameToCanvas(
      canvas,
      frame,
      backdrop,
      customBackdropImage,
      lighting,
      customBackdropTransform,
      refVideoEl,
      refVideoSettings,
      refActive,
      i,
      customAssets,
      customBackdropAssetId
    );
    const { data } = ctx.getImageData(0, 0, width, height);
    // rgb565 preserves far smoother gradients & colors than rgba4444
    const palette = quantize(data, 256, { format: "rgb565" });
    const indexed = applyPalette(data, palette, "rgb565");
    const delay = baseDelayMs * Math.max(1, Math.round(frame.durationMultiplier));

    gif.writeFrame(indexed, width, height, {
      palette,
      delay,
      repeat: gifLoop ? 0 : -1,
    });

    elapsedSlots += Math.max(1, Math.round(frame.durationMultiplier));
    onProgress?.(
      (i + 1) / frames.length,
      `Encoding frame ${i + 1} of ${frames.length}`
    );
    await new Promise((r) => setTimeout(r, 0));
  }

  gif.finish();
  const bytes = gif.bytes();
  const blob = new Blob([new Uint8Array(bytes)], { type: "image/gif" });
  return {
    blob,
    filename: `${sanitizeFilename(projectName)}.gif`,
    actualFormat: "gif",
  };
}

function expandFramesForVideo(frames: AnimationFrame[]): AnimationFrame[] {
  const out: AnimationFrame[] = [];
  for (const f of frames) {
    const count = Math.max(1, Math.round(f.durationMultiplier));
    for (let k = 0; k < count; k++) {
      out.push(f);
    }
  }
  return out;
}

const H264_CODEC_CANDIDATES = [
  "avc1.64002a", // High Profile L4.2 (1080p60)
  "avc1.640028", // High Profile L4.0 (1080p30)
  "avc1.4d0028", // Main Profile L4.0
  "avc1.420028", // Baseline Profile L4.0
  "avc1.42001f", // Baseline Profile L3.1 (720p)
];

async function pickWebCodecsH264Config(
  width: number,
  height: number,
  fps: number,
  bitrate: number
): Promise<VideoEncoderConfig | null> {
  if (typeof VideoEncoder === "undefined" || typeof VideoFrame === "undefined") {
    return null;
  }
  const bitrates = Array.from(
    new Set([bitrate, Math.round(bitrate * 0.7), 4_000_000])
  );
  for (const codec of H264_CODEC_CANDIDATES) {
    for (const br of bitrates) {
      try {
        const cfg: VideoEncoderConfig = {
          codec,
          width,
          height,
          bitrate: br,
          framerate: fps,
        };
        const res = await VideoEncoder.isConfigSupported(cfg);
        if (res.supported) return res.config ?? cfg;
      } catch {
        // try next
      }
    }
  }
  return null;
}

async function pickWebCodecsAacConfig(
  preferredSampleRate: number,
  quality: ExportQuality
): Promise<{ sampleRate: number; numberOfChannels: number; bitrate: number } | null> {
  if (typeof AudioEncoder === "undefined" || typeof AudioData === "undefined") {
    return null;
  }
  const sampleRates = Array.from(
    new Set(
      [preferredSampleRate, 48000, 44100].filter(
        (sr) => sr === 48000 || sr === 44100
      )
    )
  );
  const bitrates = getTargetAudioBitrates(quality);

  for (const sampleRate of sampleRates) {
    for (const bitrate of bitrates) {
      try {
        const res = await AudioEncoder.isConfigSupported({
          codec: "mp4a.40.2",
          sampleRate,
          numberOfChannels: 2,
          bitrate,
        });
        if (res.supported) {
          return { sampleRate, numberOfChannels: 2, bitrate };
        }
      } catch {
        // try next
      }
    }
  }
  return null;
}

export async function exportToMp4(opts: ExportOptions): Promise<ExportResult> {
  const {
    frames,
    fps,
    quality = "high",
    backdrop,
    customBackdropImage,
    customBackdropTransform,
    customBackdropAssetId,
    customAssets,
    lighting,
    refVideoEl,
    refVideoSettings,
    projectName,
    audioBuffer,
    audioVolume = 1,
    audioOffsetSec = 0,
    audioTrimStartSec = 0,
    audioTrimEndSec,
    audioMuted = false,
    onProgress,
  } = opts;
  const width = Math.max(320, Math.floor(opts.width / 2) * 2);
  const height = Math.max(180, Math.floor(opts.height / 2) * 2);
  const expanded = expandFramesForVideo(frames);
  const totalDurationSec = expanded.length / Math.max(1, fps);
  const targetVideoBitrate = getTargetVideoBitrate(width, height, quality);
  const useVideo = Boolean(
    refVideoEl && refVideoSettings?.visible && refVideoSettings.includeInExport
  );

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;

  const videoConfig = await pickWebCodecsH264Config(width, height, fps, targetVideoBitrate);
  const wantsAudio = Boolean(audioBuffer && !audioMuted);
  const aacConfig =
    wantsAudio && videoConfig && audioBuffer
      ? await pickWebCodecsAacConfig(audioBuffer.sampleRate, quality)
      : null;

  if (videoConfig) {
    const muxer = new Muxer({
      target: new ArrayBufferTarget(),
      video: {
        codec: "avc",
        width,
        height,
      },
      audio: aacConfig
        ? {
            codec: "aac",
            numberOfChannels: aacConfig.numberOfChannels,
            sampleRate: aacConfig.sampleRate,
          }
        : undefined,
      fastStart: "in-memory",
    });

    let encodeError: Error | null = null;
    const videoEncoder = new VideoEncoder({
      output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
      error: (err) => {
        encodeError = err instanceof Error ? err : new Error(String(err));
      },
    });

    videoEncoder.configure(videoConfig);

    const frameDurationUs = Math.round(1_000_000 / Math.max(1, fps));

    for (let i = 0; i < expanded.length; i++) {
      if (encodeError) throw encodeError;
      let refActive = false;
      if (useVideo && refVideoEl && refVideoSettings) {
        const animSec = i / Math.max(1, fps);
        const vidDur =
          Number.isFinite(refVideoEl.duration) && refVideoEl.duration > 0
            ? refVideoEl.duration
            : 0;
        const sampleSec = getSyncedMediaTime(
          animSec,
          refVideoSettings.offsetSec,
          vidDur,
          refVideoSettings.trimStartSec,
          refVideoSettings.trimEndSec
        );
        if (sampleSec !== null) {
          refActive = true;
          await seekVideoElement(refVideoEl, sampleSec);
        }
      }
      renderFrameToCanvas(
        canvas,
        expanded[i],
        backdrop,
        customBackdropImage,
        lighting,
        customBackdropTransform,
        refVideoEl,
        refVideoSettings,
        refActive,
        i,
        customAssets,
        customBackdropAssetId
      );
      const vf = new VideoFrame(canvas, {
        timestamp: i * frameDurationUs,
        duration: frameDurationUs,
      });
      videoEncoder.encode(vf, { keyFrame: i % Math.max(1, fps) === 0 });
      vf.close();

      onProgress?.(
        ((i + 1) / expanded.length) * (aacConfig ? 0.85 : 1),
        `Encoding frame ${i + 1} of ${expanded.length}`
      );
      await new Promise((r) => setTimeout(r, 0));
    }

    await videoEncoder.flush();
    videoEncoder.close();

    // Mux high-bitrate AAC audio track matching imported audio sample rate when available
    if (aacConfig && audioBuffer) {
      onProgress?.(0.9, "Muxing original audio track...");
      const seg = extractAudioSegment(
        audioBuffer,
        totalDurationSec,
        audioOffsetSec,
        audioVolume,
        aacConfig.sampleRate,
        audioTrimStartSec,
        audioTrimEndSec
      );
      const audioEncoder = new AudioEncoder({
        output: (chunk, meta) => muxer.addAudioChunk(chunk, meta),
        error: (err) => {
          encodeError = err instanceof Error ? err : new Error(String(err));
        },
      });
      audioEncoder.configure({
        codec: "mp4a.40.2",
        sampleRate: aacConfig.sampleRate,
        numberOfChannels: aacConfig.numberOfChannels,
        bitrate: aacConfig.bitrate,
      });

      const chunkFrames = 1024;
      for (let pos = 0; pos < seg.numFrames; pos += chunkFrames) {
        const len = Math.min(chunkFrames, seg.numFrames - pos);
        const planar = new Float32Array(len * 2);
        planar.set(seg.left.subarray(pos, pos + len), 0);
        planar.set(seg.right.subarray(pos, pos + len), len);
        const ad = new AudioData({
          format: "f32-planar",
          sampleRate: aacConfig.sampleRate,
          numberOfFrames: len,
          numberOfChannels: 2,
          timestamp: Math.round((pos / aacConfig.sampleRate) * 1_000_000),
          data: planar,
        });
        audioEncoder.encode(ad);
        ad.close();
      }
      await audioEncoder.flush();
      audioEncoder.close();
    }

    if (encodeError) throw encodeError;
    muxer.finalize();
    onProgress?.(1, "Finalizing MP4...");

    const buffer = (muxer.target as ArrayBufferTarget).buffer;
    const blob = new Blob([buffer], { type: "video/mp4" });
    return {
      blob,
      filename: `${sanitizeFilename(projectName)}.mp4`,
      actualFormat: "mp4",
      includedAudio: Boolean(aacConfig),
      videoBitrateMbps: Number(((videoConfig.bitrate ?? targetVideoBitrate) / 1_000_000).toFixed(1)),
      audioBitrateKbps: aacConfig ? Math.round(aacConfig.bitrate / 1000) : undefined,
    };
  }

  // Fallback: MediaRecorder (with live imported audio track muxing when available!)
  const mimeCandidates = [
    "video/mp4;codecs=avc1,mp4a.40.2",
    "video/mp4;codecs=avc1",
    "video/mp4",
    "video/webm;codecs=vp9,opus",
    "video/webm;codecs=vp8,opus",
    "video/webm;codecs=vp9",
    "video/webm;codecs=vp8",
    "video/webm",
  ];
  const chosenMime =
    mimeCandidates.find((m) =>
      typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(m)
    ) || "";

  if (!chosenMime) {
    throw new Error(
      "Your browser does not support video recording. Try exporting as GIF instead."
    );
  }

  const stream = canvas.captureStream(0);
  const videoTrack = stream.getVideoTracks()[0] as MediaStreamTrack & {
    requestFrame?: () => void;
  };

  let audioSource: AudioBufferSourceNode | null = null;
  let includedAudio = false;
  if (wantsAudio && audioBuffer) {
    try {
      const ctx = getAudioContext();
      if (ctx.state === "suspended") await ctx.resume();
      const dest = ctx.createMediaStreamDestination();
      const src = ctx.createBufferSource();
      src.buffer = audioBuffer;
      const gain = ctx.createGain();
      gain.gain.value = audioVolume;
      src.connect(gain);
      gain.connect(dest);
      for (const t of dest.stream.getAudioTracks()) {
        stream.addTrack(t);
      }
      audioSource = src;
      includedAudio = dest.stream.getAudioTracks().length > 0;
    } catch {
      includedAudio = false;
    }
  }

  const recorder = new MediaRecorder(stream, {
    mimeType: chosenMime,
    videoBitsPerSecond: targetVideoBitrate,
    audioBitsPerSecond: getTargetAudioBitrates(quality)[0],
  });

  const chunks: Blob[] = [];
  recorder.ondataavailable = (e) => {
    if (e.data && e.data.size > 0) chunks.push(e.data);
  };

  const stopPromise = new Promise<void>((resolve) => {
    recorder.onstop = () => resolve();
  });

  recorder.start();
  if (audioSource && audioBuffer) {
    const ctx = getAudioContext();
    const trim = resolveMediaTrim(
      audioBuffer.duration,
      audioTrimStartSec,
      audioTrimEndSec
    );
    const relTime = -audioOffsetSec;
    if (trim.length > 0) {
      if (relTime >= 0 && relTime < trim.length) {
        audioSource.start(ctx.currentTime, trim.start + relTime, trim.length - relTime);
      } else if (relTime < 0) {
        audioSource.start(ctx.currentTime + Math.abs(relTime), trim.start, trim.length);
      }
    }
  }

  const delayMs = 1000 / Math.max(1, fps);
  const startPerf = performance.now();

  for (let i = 0; i < expanded.length; i++) {
    let refActive = false;
    if (useVideo && refVideoEl && refVideoSettings) {
      const animSec = i / Math.max(1, fps);
      const vidDur =
        Number.isFinite(refVideoEl.duration) && refVideoEl.duration > 0
          ? refVideoEl.duration
          : 0;
      const sampleSec = getSyncedMediaTime(
        animSec,
        refVideoSettings.offsetSec,
        vidDur,
        refVideoSettings.trimStartSec,
        refVideoSettings.trimEndSec
      );
      if (sampleSec !== null) {
        refActive = true;
        await seekVideoElement(refVideoEl, sampleSec);
      }
    }
    renderFrameToCanvas(
      canvas,
      expanded[i],
      backdrop,
      customBackdropImage,
      lighting,
      customBackdropTransform,
      refVideoEl,
      refVideoSettings,
      refActive,
      i,
      customAssets,
      customBackdropAssetId
    );
    videoTrack.requestFrame?.();
    onProgress?.(
      (i + 1) / expanded.length,
      `Recording frame ${i + 1} of ${expanded.length}`
    );
    const targetNext = startPerf + (i + 1) * delayMs;
    const wait = Math.max(0, targetNext - performance.now());
    await new Promise((r) => setTimeout(r, wait));
  }

  if (audioSource) {
    try {
      audioSource.stop();
      audioSource.disconnect();
    } catch {
      // ignore
    }
  }
  recorder.stop();
  await stopPromise;

  const isMp4 = chosenMime.includes("mp4");
  const blob = new Blob(chunks, { type: chosenMime });
  return {
    blob,
    filename: `${sanitizeFilename(projectName)}.${isMp4 ? "mp4" : "webm"}`,
    actualFormat: isMp4 ? "mp4" : "webm",
    includedAudio,
    videoBitrateMbps: Number((targetVideoBitrate / 1_000_000).toFixed(1)),
  };
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
