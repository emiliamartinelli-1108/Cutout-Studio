import { GIFEncoder, quantize, applyPalette } from "gifenc";
import JSZip from "jszip";
import { Muxer, ArrayBufferTarget } from "mp4-muxer";
import {
  type AnimationFrame,
  type BackdropId,
  type BackdropTransform,
  type CustomAsset,
  getSyncedMediaTime,
  type JointPoint,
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

export type ExportFormat = "mp4" | "avi" | "png-zip" | "gif";
export type ExportQuality = "standard" | "high" | "master" | "studio";

export interface ExportOptions {
  format: ExportFormat;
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
  transparentBackground?: boolean;
  /** Encode MP4 at 2x resolution (capped at 4K) so yuv420p chroma matches the target resolution 1:1 (eliminates 2x2 color stair-stepping). */
  fullChromaMp4?: boolean;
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
  actualFormat: "gif" | "mp4" | "webm" | "avi" | "png-zip";
  includedAudio?: boolean;
  videoBitrateMbps?: number;
  audioBitrateKbps?: number;
  frameCount?: number;
  uncompressed?: boolean;
  encodedWidth?: number;
  encodedHeight?: number;
  usedQuantizer?: number;
}

export const MAX_SAFE_AVI_BYTES = 1_900_000_000;

export function estimateUncompressedAviBytes(
  width: number,
  height: number,
  frameCount: number,
  fps: number,
  hasAudio: boolean,
  sampleRate = 48000
): number {
  const safeW = Math.max(2, Math.floor(width / 2) * 2);
  const safeH = Math.max(2, Math.floor(height / 2) * 2);
  const rowStride = Math.ceil((safeW * 3) / 4) * 4;
  const videoBytes = rowStride * safeH * frameCount;
  const durationSec = frameCount / Math.max(1, fps);
  const audioBytes = hasAudio ? Math.ceil(durationSec * sampleRate) * 4 : 0;
  const overhead = 4096 + frameCount * 32;
  return videoBytes + audioBytes + overhead;
}

function sanitizeFilename(name: string): string {
  const clean = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-_]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return clean || "cutout-animation";
}

function getTargetVideoBitrate(
  width: number,
  height: number,
  fps: number,
  quality: ExportQuality
): number {
  const pixels = width * height;
  const scale = pixels / (1280 * 720);
  // Scale modestly with fps so 12 fps exports don't trigger encoder rate-control instability
  const fpsScale = Math.max(0.55, Math.min(1.4, Math.pow(Math.max(1, fps) / 24, 0.55)));
  const base720 =
    quality === "studio"
      ? 24_000_000
      : quality === "master"
      ? 16_000_000
      : quality === "high"
      ? 10_000_000
      : 5_000_000;
  return Math.round(Math.max(3_000_000, Math.min(60_000_000, base720 * Math.pow(scale, 0.85) * fpsScale)));
}

function getTargetQuantizer(quality: ExportQuality): number {
  if (quality === "studio") return 10;
  if (quality === "master") return 14;
  if (quality === "high") return 18;
  return 22;
}

function getTargetAudioBitrates(quality: ExportQuality): number[] {
  if (quality === "studio" || quality === "master") return [320_000, 256_000, 192_000, 128_000];
  if (quality === "high") return [192_000, 128_000];
  return [128_000];
}

function seekVideoElement(video: HTMLVideoElement, targetSec: number): Promise<void> {
  if (!video.paused) {
    try {
      video.pause();
    } catch {
      // ignore
    }
  }
  video.playbackRate = 1;
  const dur = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : targetSec;
  const clamped = Math.max(0, Math.min(Math.max(0, dur - 0.001), targetSec));
  if (Math.abs(video.currentTime - clamped) < 0.006 && video.readyState >= 2 && !video.seeking) {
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
    const timer = window.setTimeout(finish, 800);
    video.addEventListener("seeked", finish);
    try {
      video.currentTime = clamped;
    } catch {
      finish();
    }
  });
}

let exportCharScratch: HTMLCanvasElement | null = null;
function getExportCharScratch(w: number, h: number): HTMLCanvasElement {
  if (!exportCharScratch) {
    exportCharScratch = document.createElement("canvas");
  }
  if (exportCharScratch.width !== w || exportCharScratch.height !== h) {
    exportCharScratch.width = w;
    exportCharScratch.height = h;
  }
  return exportCharScratch;
}

export interface RenderFrameOptions {
  transparent?: boolean;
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
  customBackdropAssetId?: string | null,
  options?: RenderFrameOptions
): void {
  const transparent = Boolean(options?.transparent);
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  ctx.save();
  // Always clear full output surface so held/transparent frames have zero ghosting or stale pixels
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  if (!transparent) {
    ctx.fillStyle = backdrop === "green-screen" ? "#00B140" : "#FFFFFF";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }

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

  if (!transparent) {
    const bgAsset =
      backdrop === "custom-asset" && customBackdropAssetId && customAssets
        ? customAssets.find((a) => a.id === customBackdropAssetId) ?? null
        : null;

    drawBackdrop(ctx, backdrop, customBackdropImage, customBackdropTransform, bgAsset);
  }

  const hasBehindAttached = Boolean(
    frame.props?.some((p) => p.layer === "behind" && p.attachedTo)
  );
  const hasAnyAttached = Boolean(frame.props?.some((p) => p.attachedTo));

  if (!hasBehindAttached) {
    drawPropsLayer(ctx, frame.props, customAssets, "behind", lighting);
  }

  const drawRef = Boolean(
    !transparent &&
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

  const exportJoints: JointPoint[] = [];
  if (hasAnyAttached) {
    // Render attached-prop character pass at FULL output resolution (never downscaled to 720p!)
    const charCanvas = getExportCharScratch(canvas.width, canvas.height);
    const cctx = charCanvas.getContext("2d");
    if (cctx) {
      cctx.save();
      cctx.setTransform(1, 0, 0, 1, 0, 0);
      cctx.clearRect(0, 0, charCanvas.width, charCanvas.height);
      cctx.imageSmoothingEnabled = true;
      cctx.imageSmoothingQuality = "high";
      cctx.setTransform(sx, 0, 0, sy, 0, 0);
      renderCharactersWithUnifiedShadows(cctx, frame.characters, {
        lighting,
        collectJoints: exportJoints,
      });
      cctx.restore();

      // Convert joint coordinates back to stage space (1280x720) since props expect stage units
      const invX = STAGE_WIDTH / Math.max(1, canvas.width);
      const invY = STAGE_HEIGHT / Math.max(1, canvas.height);
      for (const j of exportJoints) {
        j.x *= invX;
        j.y *= invY;
        if (j.endX !== undefined) j.endX *= invX;
        if (j.endY !== undefined) j.endY *= invY;
      }

      if (hasBehindAttached) {
        drawPropsLayer(
          ctx,
          frame.props,
          customAssets,
          "behind",
          lighting,
          exportJoints,
          frame.characters
        );
      }
      ctx.drawImage(charCanvas, 0, 0, STAGE_WIDTH, STAGE_HEIGHT);
    } else {
      renderCharactersWithUnifiedShadows(ctx, frame.characters, { lighting });
    }
  } else {
    renderCharactersWithUnifiedShadows(ctx, frame.characters, { lighting });
  }

  drawPropsLayer(
    ctx,
    frame.props,
    customAssets,
    "front",
    lighting,
    hasAnyAttached ? exportJoints : undefined,
    frame.characters
  );
  if (!transparent) {
    applyStageLighting(ctx, lighting);
  }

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

function encodeFloatStereoToPcm16(
  left: Float32Array,
  right: Float32Array,
  startFrame: number,
  frameCount: number
): Uint8Array {
  const out = new Uint8Array(frameCount * 4);
  const view = new DataView(out.buffer);
  for (let i = 0; i < frameCount; i++) {
    const idx = startFrame + i;
    const l = Math.max(-1, Math.min(1, left[idx] ?? 0));
    const r = Math.max(-1, Math.min(1, right[idx] ?? 0));
    const lInt = l < 0 ? Math.round(l * 32768) : Math.round(l * 32767);
    const rInt = r < 0 ? Math.round(r * 32768) : Math.round(r * 32767);
    view.setInt16(i * 4, lInt, true);
    view.setInt16(i * 4 + 2, rInt, true);
  }
  return out;
}

function buildWavBlobBytes(
  left: Float32Array,
  right: Float32Array,
  sampleRate: number
): Uint8Array {
  const numFrames = Math.min(left.length, right.length);
  const pcm = encodeFloatStereoToPcm16(left, right, 0, numFrames);
  const header = new ArrayBuffer(44);
  const v = new DataView(header);
  const writeStr = (off: number, s: string) => {
    for (let i = 0; i < s.length; i++) v.setUint8(off + i, s.charCodeAt(i));
  };
  writeStr(0, "RIFF");
  v.setUint32(4, 36 + pcm.byteLength, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  v.setUint32(16, 16, true); // PCM chunk size
  v.setUint16(20, 1, true); // PCM format
  v.setUint16(22, 2, true); // stereo
  v.setUint32(24, sampleRate, true);
  v.setUint32(28, sampleRate * 4, true); // byte rate
  v.setUint16(32, 4, true); // block align
  v.setUint16(34, 16, true); // bits per sample
  writeStr(36, "data");
  v.setUint32(40, pcm.byteLength, true);

  const out = new Uint8Array(44 + pcm.byteLength);
  out.set(new Uint8Array(header), 0);
  out.set(pcm, 44);
  return out;
}

function writeAscii(view: DataView, offset: number, text: string): void {
  for (let i = 0; i < text.length; i++) {
    view.setUint8(offset + i, text.charCodeAt(i));
  }
}

/**
 * Exports a TRUE uncompressed RIFF AVI file:
 * - Raw 24-bit BGR (BI_RGB) video frames (zero compression, zero chroma subsampling, zero artifacts)
 * - Optional uncompressed 16-bit stereo PCM audio track (interleaved for tight A/V sync)
 * - Full idx1 seeking index for VLC, FFmpeg, Premiere, DaVinci Resolve, After Effects, etc.
 */
export async function exportToUncompressedAvi(opts: ExportOptions): Promise<ExportResult> {
  const {
    frames,
    fps,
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
  const safeFps = Math.max(1, Math.round(fps));
  const expanded = expandFramesForVideo(frames);
  const totalFrames = expanded.length;
  const totalDurationSec = totalFrames / safeFps;
  const hasAudio = Boolean(audioBuffer && !audioMuted);
  const sampleRate = hasAudio && audioBuffer ? (audioBuffer.sampleRate === 44100 ? 44100 : 48000) : 48000;

  const estBytes = estimateUncompressedAviBytes(width, height, totalFrames, safeFps, hasAudio, sampleRate);
  if (estBytes > MAX_SAFE_AVI_BYTES) {
    const estGb = (estBytes / (1024 * 1024 * 1024)).toFixed(2);
    throw new Error(
      `Uncompressed AVI would be ~${estGb} GB (over the 1.9 GB browser limit). Use PNG Sequence (.zip) for uncompressed export, or lower resolution / frame rate.`
    );
  }

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d", { alpha: false, willReadFrequently: true });
  if (!ctx) throw new Error("Unable to initialize 2D canvas context.");

  const rowStride = Math.ceil((width * 3) / 4) * 4;
  const frameBytes = rowStride * height;
  const useVideo = Boolean(
    refVideoEl && refVideoSettings?.visible && refVideoSettings.includeInExport
  );

  // Extract uncompressed stereo PCM audio once up front if enabled
  let audioSeg: { left: Float32Array; right: Float32Array; numFrames: number } | null = null;
  if (hasAudio && audioBuffer) {
    onProgress?.(0.02, "Preparing uncompressed PCM audio...");
    audioSeg = extractAudioSegment(
      audioBuffer,
      totalDurationSec,
      audioOffsetSec,
      audioVolume,
      sampleRate,
      audioTrimStartSec,
      audioTrimEndSec
    );
  }

  const chunks: Uint8Array[] = [];
  const indexEntries: { id: string; flags: number; offset: number; size: number }[] = [];
  let moviCursor = 4; // starts right after 'movi' fourCC

  const pushChunk = (fourCC: string, data: Uint8Array, isKey: boolean) => {
    const pad = data.byteLength & 1;
    const hdr = new ArrayBuffer(8);
    const hv = new DataView(hdr);
    writeAscii(hv, 0, fourCC);
    hv.setUint32(4, data.byteLength, true);
    chunks.push(new Uint8Array(hdr));
    chunks.push(data);
    if (pad) chunks.push(new Uint8Array(1));
    indexEntries.push({
      id: fourCC,
      flags: isKey ? 0x10 : 0, // AVIIF_KEYFRAME
      offset: moviCursor,
      size: data.byteLength,
    });
    moviCursor += 8 + data.byteLength + pad;
  };

  let audioPos = 0;
  for (let i = 0; i < totalFrames; i++) {
    let refActive = false;
    if (useVideo && refVideoEl && refVideoSettings) {
      const animSec = i / safeFps;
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

    // Pack RGBA canvas pixels into raw 24-bit BGR bottom-up rows (BI_RGB)
    const imgData = ctx.getImageData(0, 0, width, height).data;
    const bgr = new Uint8Array(frameBytes);
    for (let y = 0; y < height; y++) {
      const srcRow = (height - 1 - y) * width * 4;
      let dst = y * rowStride;
      for (let x = 0; x < width; x++) {
        const s = srcRow + x * 4;
        bgr[dst] = imgData[s + 2]; // B
        bgr[dst + 1] = imgData[s + 1]; // G
        bgr[dst + 2] = imgData[s]; // R
        dst += 3;
      }
    }
    pushChunk("00dc", bgr, true);

    if (audioSeg && audioPos < audioSeg.numFrames) {
      const targetAudioEnd = Math.min(
        audioSeg.numFrames,
        i === totalFrames - 1
          ? audioSeg.numFrames
          : Math.round(((i + 1) * sampleRate) / safeFps)
      );
      const count = targetAudioEnd - audioPos;
      if (count > 0) {
        const pcm = encodeFloatStereoToPcm16(audioSeg.left, audioSeg.right, audioPos, count);
        pushChunk("01wb", pcm, false);
        audioPos = targetAudioEnd;
      }
    }

    onProgress?.(
      (i + 1) / totalFrames,
      `Writing raw frame ${i + 1} of ${totalFrames}`
    );
    await new Promise((r) => setTimeout(r, 0));
  }

  // Build hdrl (avih + video strl + optional audio strl)
  const buildStrlVideo = (): Uint8Array => {
    const buf = new ArrayBuffer(116);
    const v = new DataView(buf);
    writeAscii(v, 0, "LIST");
    v.setUint32(4, 108, true);
    writeAscii(v, 8, "strl");
    // strh (56 bytes)
    writeAscii(v, 12, "strh");
    v.setUint32(16, 56, true);
    writeAscii(v, 20, "vids");
    writeAscii(v, 24, "DIB ");
    v.setUint32(28, 0, true); // flags
    v.setUint16(32, 0, true); // priority
    v.setUint16(34, 0, true); // language
    v.setUint32(36, 0, true); // initialFrames
    v.setUint32(40, 1, true); // scale
    v.setUint32(44, safeFps, true); // rate
    v.setUint32(48, 0, true); // start
    v.setUint32(52, totalFrames, true); // length
    v.setUint32(56, frameBytes, true); // suggestedBufferSize
    v.setUint32(60, 10000, true); // quality (10000 = max)
    v.setUint32(64, 0, true); // sampleSize
    v.setInt16(68, 0, true); // frame left
    v.setInt16(70, 0, true); // frame top
    v.setInt16(72, width, true); // frame right
    v.setInt16(74, height, true); // frame bottom
    // strf (BITMAPINFOHEADER, 40 bytes)
    writeAscii(v, 76, "strf");
    v.setUint32(80, 40, true);
    v.setUint32(84, 40, true); // biSize
    v.setInt32(88, width, true); // biWidth
    v.setInt32(92, height, true); // biHeight (>0 = bottom-up BI_RGB)
    v.setUint16(96, 1, true); // biPlanes
    v.setUint16(98, 24, true); // biBitCount
    v.setUint32(100, 0, true); // biCompression = BI_RGB
    v.setUint32(104, frameBytes, true); // biSizeImage
    v.setInt32(108, 0, true);
    v.setInt32(112, 0, true);
    return new Uint8Array(buf);
  };

  const strlAudioBuf = audioSeg
    ? (() => {
        const buf = new ArrayBuffer(100);
        const v = new DataView(buf);
        const totalAudioFrames = audioSeg.numFrames;
        writeAscii(v, 0, "LIST");
        v.setUint32(4, 92, true);
        writeAscii(v, 8, "strl");
        writeAscii(v, 12, "strh");
        v.setUint32(16, 56, true);
        writeAscii(v, 20, "auds");
        v.setUint32(24, 0, true);
        v.setUint32(28, 0, true);
        v.setUint16(32, 0, true);
        v.setUint16(34, 0, true);
        v.setUint32(36, 0, true);
        v.setUint32(40, 1, true);
        v.setUint32(44, sampleRate, true);
        v.setUint32(48, 0, true);
        v.setUint32(52, totalAudioFrames, true);
        v.setUint32(56, Math.ceil(sampleRate / safeFps) * 4, true);
        v.setUint32(60, 0xffffffff, true);
        v.setUint32(64, 4, true);
        v.setInt16(68, 0, true);
        v.setInt16(70, 0, true);
        v.setInt16(72, 0, true);
        v.setInt16(74, 0, true);
        // strf WAVEFORMATEX (16 bytes + 0 extra bytes = 16-byte PCM header)
        writeAscii(v, 76, "strf");
        v.setUint32(80, 16, true);
        v.setUint16(84, 1, true); // wFormatTag = WAVE_FORMAT_PCM
        v.setUint16(86, 2, true); // nChannels = 2
        v.setUint32(88, sampleRate, true); // nSamplesPerSec
        v.setUint32(92, sampleRate * 4, true); // nAvgBytesPerSec
        v.setUint16(96, 4, true); // nBlockAlign
        v.setUint16(98, 16, true); // wBitsPerSample
        return new Uint8Array(buf);
      })()
    : null;

  const strlVideo = buildStrlVideo();
  const avihBuf = new ArrayBuffer(64);
  const av = new DataView(avihBuf);
  writeAscii(av, 0, "avih");
  av.setUint32(4, 56, true);
  av.setUint32(8, Math.round(1_000_000 / safeFps), true); // dwMicroSecPerFrame
  av.setUint32(12, Math.round((frameBytes + (audioSeg ? Math.ceil(sampleRate / safeFps) * 4 : 0)) * safeFps), true); // dwMaxBytesPerSec
  av.setUint32(16, 0, true); // dwPaddingGranularity
  av.setUint32(20, 0x10 | 0x100, true); // AVIF_HASINDEX | AVIF_ISINTERLEAVED
  av.setUint32(24, totalFrames, true); // dwTotalFrames
  av.setUint32(28, 0, true); // dwInitialFrames
  av.setUint32(32, strlAudioBuf ? 2 : 1, true); // dwStreams
  av.setUint32(36, frameBytes, true); // dwSuggestedBufferSize
  av.setUint32(40, width, true); // dwWidth
  av.setUint32(44, height, true); // dwHeight
  const avihBytes = new Uint8Array(avihBuf);

  const hdrlContentSize = 4 + avihBytes.byteLength + strlVideo.byteLength + (strlAudioBuf ? strlAudioBuf.byteLength : 0);
  const hdrlHdr = new ArrayBuffer(12);
  const hh = new DataView(hdrlHdr);
  writeAscii(hh, 0, "LIST");
  hh.setUint32(4, hdrlContentSize, true);
  writeAscii(hh, 8, "hdrl");

  const moviHdr = new ArrayBuffer(12);
  const mh = new DataView(moviHdr);
  writeAscii(mh, 0, "LIST");
  mh.setUint32(4, moviCursor, true);
  writeAscii(mh, 8, "movi");

  const idxDataSize = indexEntries.length * 16;
  const idxBuf = new ArrayBuffer(8 + idxDataSize);
  const iv = new DataView(idxBuf);
  writeAscii(iv, 0, "idx1");
  iv.setUint32(4, idxDataSize, true);
  for (let k = 0; k < indexEntries.length; k++) {
    const e = indexEntries[k];
    const base = 8 + k * 16;
    writeAscii(iv, base, e.id);
    iv.setUint32(base + 4, e.flags, true);
    iv.setUint32(base + 8, e.offset, true);
    iv.setUint32(base + 12, e.size, true);
  }
  const idxBytes = new Uint8Array(idxBuf);

  const riffDataSize = 4 + (8 + hdrlContentSize) + (8 + moviCursor) + idxBytes.byteLength;
  const riffHdr = new ArrayBuffer(12);
  const rh = new DataView(riffHdr);
  writeAscii(rh, 0, "RIFF");
  rh.setUint32(4, riffDataSize, true);
  writeAscii(rh, 8, "AVI ");

  onProgress?.(1, "Finalizing uncompressed AVI...");

  const blobParts: BlobPart[] = [
    new Uint8Array(riffHdr),
    new Uint8Array(hdrlHdr),
    avihBytes as BlobPart,
    strlVideo as BlobPart,
    ...(strlAudioBuf ? [strlAudioBuf as BlobPart] : []),
    new Uint8Array(moviHdr),
    ...(chunks as BlobPart[]),
    idxBytes as BlobPart,
  ];
  const blob = new Blob(blobParts, { type: "video/avi" });

  return {
    blob,
    filename: `${sanitizeFilename(projectName)}-uncompressed.avi`,
    actualFormat: "avi",
    includedAudio: Boolean(audioSeg),
    frameCount: totalFrames,
    uncompressed: true,
  };
}

/**
 * Exports a lossless RGBA PNG image sequence inside an uncompressed (STORE) ZIP archive,
 * with optional transparent background and lossless 16-bit PCM WAV audio.
 */
export async function exportToPngSequence(opts: ExportOptions): Promise<ExportResult> {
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
    transparentBackground = false,
    audioBuffer,
    audioVolume = 1,
    audioOffsetSec = 0,
    audioTrimStartSec = 0,
    audioTrimEndSec,
    audioMuted = false,
    onProgress,
  } = opts;

  const safeFps = Math.max(1, Math.round(fps));
  const expanded = expandFramesForVideo(frames);
  const totalFrames = expanded.length;
  const totalDurationSec = totalFrames / safeFps;
  const useVideo = Boolean(
    !transparentBackground &&
      refVideoEl &&
      refVideoSettings?.visible &&
      refVideoSettings.includeInExport
  );

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;

  const zip = new JSZip();
  const digits = Math.max(4, String(totalFrames).length);

  for (let i = 0; i < totalFrames; i++) {
    let refActive = false;
    if (useVideo && refVideoEl && refVideoSettings) {
      const animSec = i / safeFps;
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
      customBackdropAssetId,
      { transparent: transparentBackground }
    );

    const pngBlob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error("Failed to encode PNG frame."))),
        "image/png"
      );
    });
    const frameName = `frame_${String(i + 1).padStart(digits, "0")}.png`;
    zip.file(frameName, pngBlob, { compression: "STORE" });

    onProgress?.(
      ((i + 1) / totalFrames) * 0.9,
      `Rendering PNG frame ${i + 1} of ${totalFrames}`
    );
    await new Promise((r) => setTimeout(r, 0));
  }

  let includedAudio = false;
  if (audioBuffer && !audioMuted) {
    const sampleRate = audioBuffer.sampleRate === 44100 ? 44100 : 48000;
    const seg = extractAudioSegment(
      audioBuffer,
      totalDurationSec,
      audioOffsetSec,
      audioVolume,
      sampleRate,
      audioTrimStartSec,
      audioTrimEndSec
    );
    const wavBytes = buildWavBlobBytes(seg.left, seg.right, sampleRate);
    zip.file("audio.wav", wavBytes, { compression: "STORE" });
    includedAudio = true;
  }

  zip.file(
    "README.txt",
    [
      `Project: ${projectName}`,
      `Format: Lossless RGBA PNG Sequence${transparentBackground ? " (transparent background)" : ""}`,
      `Resolution: ${width} x ${height}`,
      `Frame Rate: ${safeFps} fps`,
      `Frames: ${totalFrames}`,
      `Audio: ${includedAudio ? "audio.wav (uncompressed 16-bit PCM stereo)" : "none"}`,
      "",
      `Example FFmpeg command to combine into lossless video:`,
      `ffmpeg -framerate ${safeFps} -i frame_%0${digits}d.png${includedAudio ? " -i audio.wav -c:a pcm_s16le" : ""} -c:v libx264rgb -crf 0 output.mkv`,
    ].join("\n"),
    { compression: "STORE" }
  );

  onProgress?.(0.95, "Packaging ZIP archive...");
  const blob = await zip.generateAsync({ type: "blob", compression: "STORE" });
  onProgress?.(1, "Done!");

  return {
    blob,
    filename: `${sanitizeFilename(projectName)}-png-sequence.zip`,
    actualFormat: "png-zip",
    includedAudio,
    frameCount: totalFrames,
    uncompressed: true,
  };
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
  const ctx = canvas.getContext("2d", { alpha: false, willReadFrequently: true });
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

const H264_CODEC_CANDIDATES = [
  "avc1.640033", // High Profile L5.1 (supports 4K / 2560x1440 / high bitrate)
  "avc1.640032", // High Profile L5.0 (2560x1440)
  "avc1.64002a", // High Profile L4.2 (1080p60)
  "avc1.640028", // High Profile L4.0 (1080p30)
  "avc1.4d002a", // Main Profile L4.2
  "avc1.4d0028", // Main Profile L4.0
  "avc1.420028", // Baseline Profile L4.0
  "avc1.42001f", // Baseline Profile L3.1 (720p)
];

interface SelectedH264Config {
  config: VideoEncoderConfig;
  useQuantizer: boolean;
}

async function pickWebCodecsH264Config(
  width: number,
  height: number,
  fps: number,
  bitrate: number
): Promise<SelectedH264Config | null> {
  if (typeof VideoEncoder === "undefined" || typeof VideoFrame === "undefined") {
    return null;
  }

  // Prefer constant-quality quantizer mode FIRST:
  // eliminates frame-0 rate-control starvation (43 KB mush) and compresses held frames cleanly
  for (const codec of H264_CODEC_CANDIDATES) {
    try {
      const cfg: VideoEncoderConfig = {
        codec,
        width,
        height,
        framerate: fps,
        bitrateMode: "quantizer",
        latencyMode: "quality",
      };
      const res = await VideoEncoder.isConfigSupported(cfg);
      if (res.supported) {
        return { config: res.config ?? cfg, useQuantizer: true };
      }
    } catch {
      // try next codec
    }
  }

  const bitrates = Array.from(
    new Set([
      bitrate,
      Math.round(bitrate * 0.75),
      Math.round(bitrate * 0.5),
      12_000_000,
      6_000_000,
    ])
  );
  // Fallback: quality latencyMode + VBR/CBR with proper GOP keyframes
  const modes: Partial<VideoEncoderConfig>[] = [
    { latencyMode: "quality", bitrateMode: "variable" },
    { latencyMode: "quality" },
    {},
  ];
  for (const mode of modes) {
    for (const codec of H264_CODEC_CANDIDATES) {
      for (const br of bitrates) {
        try {
          const cfg: VideoEncoderConfig = {
            codec,
            width,
            height,
            bitrate: br,
            framerate: fps,
            ...mode,
          };
          const res = await VideoEncoder.isConfigSupported(cfg);
          if (res.supported) {
            return { config: res.config ?? cfg, useQuantizer: false };
          }
        } catch {
          // try next
        }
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
    fullChromaMp4 = true,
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
  const reqWidth = Math.max(320, Math.floor(opts.width / 2) * 2);
  const reqHeight = Math.max(180, Math.floor(opts.height / 2) * 2);
  const safeFps = Math.max(1, fps);
  const expanded = expandFramesForVideo(frames);
  const totalDurationSec = expanded.length / safeFps;
  const useVideo = Boolean(
    refVideoEl && refVideoSettings?.visible && refVideoSettings.includeInExport
  );

  // When fullChromaMp4 is enabled, encode at 2x resolution (capped at 3840x2160) so H.264 yuv420p
  // chroma planes match the requested output resolution 1:1 (eliminates 2x2 color stair-stepping).
  const wantsFullChroma = fullChromaMp4 && reqWidth <= 1920 && reqHeight <= 1080;
  const chromaScale = wantsFullChroma
    ? Math.min(2, 3840 / reqWidth, 2160 / reqHeight)
    : 1;
  const chromaW = Math.floor((reqWidth * chromaScale) / 2) * 2;
  const chromaH = Math.floor((reqHeight * chromaScale) / 2) * 2;

  let encodeWidth = reqWidth;
  let encodeHeight = reqHeight;
  let selectedVideo: SelectedH264Config | null = null;
  let targetVideoBitrate = getTargetVideoBitrate(reqWidth, reqHeight, safeFps, quality);

  if (wantsFullChroma && (chromaW > reqWidth || chromaH > reqHeight)) {
    const hiBitrate = getTargetVideoBitrate(chromaW, chromaH, safeFps, quality);
    const hiSelected = await pickWebCodecsH264Config(chromaW, chromaH, safeFps, hiBitrate);
    if (hiSelected) {
      selectedVideo = hiSelected;
      encodeWidth = chromaW;
      encodeHeight = chromaH;
      targetVideoBitrate = hiBitrate;
    }
  }
  if (!selectedVideo) {
    selectedVideo = await pickWebCodecsH264Config(reqWidth, reqHeight, safeFps, targetVideoBitrate);
  }

  const canvas = document.createElement("canvas");
  canvas.width = encodeWidth;
  canvas.height = encodeHeight;
  // Pre-warm opaque 2D context so VideoFrame has clean alpha-discarded RGB surfaces
  canvas.getContext("2d", { alpha: false });

  const wantsAudio = Boolean(audioBuffer && !audioMuted);
  const aacConfig =
    wantsAudio && selectedVideo && audioBuffer
      ? await pickWebCodecsAacConfig(audioBuffer.sampleRate, quality)
      : null;

  if (selectedVideo) {
    const videoConfig = selectedVideo.config;
    const useQuantizer = selectedVideo.useQuantizer;
    const targetQp = getTargetQuantizer(quality);

    const muxer = new Muxer({
      target: new ArrayBufferTarget(),
      video: {
        codec: "avc",
        width: encodeWidth,
        height: encodeHeight,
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

    for (let i = 0; i < expanded.length; i++) {
      if (encodeError) throw encodeError;

      // Backpressure guard so Chromium never drops or glitches frames
      while (videoEncoder.encodeQueueSize > 4 && !encodeError) {
        await new Promise((r) => setTimeout(r, 4));
      }
      if (encodeError) throw encodeError;

      let refActive = false;
      if (useVideo && refVideoEl && refVideoSettings) {
        const animSec = i / safeFps;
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
      // Render directly at encodeWidth x encodeHeight (no intermediate double-resampling blur)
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

      // Exact CFR timestamps (no cumulative rounding drift)
      const timestampUs = Math.round((i * 1_000_000) / safeFps);
      const nextTimestampUs = Math.round(((i + 1) * 1_000_000) / safeFps);
      const durationUs = Math.max(1, nextTimestampUs - timestampUs);

      const vf = new VideoFrame(canvas, {
        timestamp: timestampUs,
        duration: durationUs,
        alpha: "discard",
      });

      // Clean GOP keyframes: avoid forcing All-I on duplicate held frames (eliminates 24 MB bloat & rate-control thrashing)
      const isCut = i === 0 || expanded[i] !== expanded[i - 1];
      const gopInterval = Math.max(12, Math.round(safeFps * 2));
      const forceKey =
        i === 0 ||
        (useQuantizer && isCut) ||
        i % gopInterval === 0;

      const encOpts: VideoEncoderEncodeOptions = useQuantizer
        ? ({ keyFrame: forceKey, avc: { quantizer: targetQp } } as VideoEncoderEncodeOptions)
        : { keyFrame: forceKey };

      videoEncoder.encode(vf, encOpts);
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
        while (audioEncoder.encodeQueueSize > 16 && !encodeError) {
          await new Promise((r) => setTimeout(r, 2));
        }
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
    const actualMbps =
      totalDurationSec > 0
        ? Number(((buffer.byteLength * 8) / totalDurationSec / 1_000_000).toFixed(1))
        : Number(((videoConfig.bitrate ?? targetVideoBitrate) / 1_000_000).toFixed(1));
    return {
      blob,
      filename: `${sanitizeFilename(projectName)}.mp4`,
      actualFormat: "mp4",
      includedAudio: Boolean(aacConfig),
      videoBitrateMbps: actualMbps,
      audioBitrateKbps: aacConfig ? Math.round(aacConfig.bitrate / 1000) : undefined,
      frameCount: expanded.length,
      encodedWidth: encodeWidth,
      encodedHeight: encodeHeight,
      usedQuantizer: useQuantizer ? targetQp : undefined,
    };
  }

  // Fallback: MediaRecorder (with live imported audio track muxing when available!)
  const mimeCandidates = [
    "video/mp4;codecs=avc1,mp4a.40.2",
    "video/mp4;codecs=avc1",
    "video/mp4",
    "video/webm;codecs=vp9,opus",
    "video/webm;codecs=vp9",
    "video/webm;codecs=vp8,opus",
    "video/webm;codecs=vp8",
    "video/webm",
  ];
  const chosenMime =
    mimeCandidates.find((m) =>
      typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(m)
    ) || "";

  if (!chosenMime) {
    throw new Error(
      "Your browser does not support video recording. Try exporting as Uncompressed AVI or PNG Sequence instead."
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

  const delayMs = 1000 / safeFps;
  const startPerf = performance.now();

  for (let i = 0; i < expanded.length; i++) {
    let refActive = false;
    if (useVideo && refVideoEl && refVideoSettings) {
      const animSec = i / safeFps;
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

  await new Promise((r) => setTimeout(r, Math.max(40, delayMs)));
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
    frameCount: expanded.length,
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
