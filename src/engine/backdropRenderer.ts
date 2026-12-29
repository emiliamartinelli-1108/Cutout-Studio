import {
  type BackdropId,
  type BackdropTransform,
  type CustomAsset,
  DEFAULT_BACKDROP_TRANSFORM,
  STAGE_HEIGHT,
  STAGE_WIDTH,
} from "../types/studio";
import { getRenderedAssetCanvas } from "./customAssets";

function drawTransformedSource(
  ctx: CanvasRenderingContext2D,
  source: HTMLImageElement | HTMLCanvasElement,
  srcW: number,
  srcH: number,
  transform?: BackdropTransform,
  smoothingQuality: ImageSmoothingQuality = "high"
): void {
  const t = { ...DEFAULT_BACKDROP_TRANSFORM, ...(transform ?? {}) };
  const cropL = Math.max(0, Math.min(0.45, t.cropLeft));
  const cropR = Math.max(0, Math.min(0.45, t.cropRight));
  const cropT = Math.max(0, Math.min(0.45, t.cropTop));
  const cropB = Math.max(0, Math.min(0.45, t.cropBottom));

  const sx = srcW * cropL;
  const sy = srcH * cropT;
  const sw = Math.max(1, srcW * (1 - cropL - cropR));
  const sh = Math.max(1, srcH * (1 - cropT - cropB));

  const baseScale = Math.max(STAGE_WIDTH / sw, STAGE_HEIGHT / sh);
  const drawScale = baseScale * Math.max(0.2, Math.min(4, t.scale));
  const dw = sw * drawScale;
  const dh = sh * drawScale;
  const dx = (STAGE_WIDTH - dw) / 2 + t.offsetX;
  const dy = (STAGE_HEIGHT - dh) / 2 + t.offsetY;

  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, STAGE_WIDTH, STAGE_HEIGHT);
  ctx.clip();
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = smoothingQuality;
  ctx.fillStyle = "#FFFFFF";
  ctx.fillRect(0, 0, STAGE_WIDTH, STAGE_HEIGHT);
  ctx.drawImage(source, sx, sy, sw, sh, dx, dy, dw, dh);
  ctx.restore();
}

export function drawBackdrop(
  ctx: CanvasRenderingContext2D,
  backdrop: BackdropId,
  customImage: HTMLImageElement | null,
  transform?: BackdropTransform,
  customAsset?: CustomAsset | null
): void {
  ctx.clearRect(0, 0, STAGE_WIDTH, STAGE_HEIGHT);

  if (backdrop === "custom-asset" && customAsset) {
    const canvas = getRenderedAssetCanvas(customAsset);
    drawTransformedSource(
      ctx,
      canvas,
      canvas.width,
      canvas.height,
      transform,
      "high"
    );
    return;
  }

  if (backdrop === "custom" && customImage) {
    drawTransformedSource(
      ctx,
      customImage,
      customImage.width,
      customImage.height,
      transform
    );
    return;
  }

  if (backdrop === "green-screen") {
    ctx.fillStyle = "#00B140";
    ctx.fillRect(0, 0, STAGE_WIDTH, STAGE_HEIGHT);
    return;
  }

  // Default: pure White Paper
  ctx.fillStyle = "#FFFFFF";
  ctx.fillRect(0, 0, STAGE_WIDTH, STAGE_HEIGHT);
}

export function drawReferenceVideo(
  ctx: CanvasRenderingContext2D,
  video: HTMLVideoElement | null,
  opacity: number,
  invertColors = false
): void {
  if (!video || video.readyState < 2 || video.videoWidth <= 0 || video.videoHeight <= 0) {
    return;
  }
  const alpha = Math.max(0, Math.min(1, opacity));
  if (alpha <= 0.005) return;

  const scale = Math.min(STAGE_WIDTH / video.videoWidth, STAGE_HEIGHT / video.videoHeight);
  const dw = video.videoWidth * scale;
  const dh = video.videoHeight * scale;
  const dx = (STAGE_WIDTH - dw) / 2;
  const dy = (STAGE_HEIGHT - dh) / 2;

  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, STAGE_WIDTH, STAGE_HEIGHT);
  ctx.clip();
  ctx.globalAlpha = alpha;
  if (invertColors) {
    ctx.filter = "invert(1)";
  }
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(video, dx, dy, dw, dh);
  ctx.restore();
}

export const BACKDROP_OPTIONS: { id: BackdropId; label: string }[] = [
  { id: "paper-white", label: "White Paper" },
  { id: "green-screen", label: "Green Screen" },
];
