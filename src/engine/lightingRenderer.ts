import {
  DEFAULT_LIGHTING,
  type LightingSettings,
  STAGE_HEIGHT,
  STAGE_WIDTH,
} from "../types/studio";

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace("#", "");
  const full =
    clean.length === 3
      ? clean[0] + clean[0] + clean[1] + clean[1] + clean[2] + clean[2]
      : clean;
  const num = parseInt(full, 16);
  if (Number.isNaN(num)) return `rgba(20, 18, 16, ${alpha})`;
  const r = (num >> 16) & 255;
  const g = (num >> 8) & 255;
  const b = num & 255;
  return `rgba(${r}, ${g}, ${b}, ${Math.max(0, Math.min(1, alpha)).toFixed(3)})`;
}

export function getDirectionalShadow(
  lighting: LightingSettings | undefined,
  enabled: boolean,
  strong = false,
  shadowScale = 1
): { color: string; blur: number; offsetX: number; offsetY: number } {
  const l = lighting ?? DEFAULT_LIGHTING;
  if (!enabled || l.shadowOpacity <= 0.001 || (l.shadowDistance <= 0 && l.shadowBlur <= 0)) {
    return { color: "transparent", blur: 0, offsetX: 0, offsetY: 0 };
  }
  const s = Number.isFinite(shadowScale) && shadowScale > 0 ? shadowScale : 1;
  // Shadow casts opposite the incoming light direction angle
  const rad = ((l.angleDeg + 180) * Math.PI) / 180;
  const distScale = strong ? 1.25 : 0.9;
  const opacityScale = strong ? 1.0 : 0.72;
  return {
    color: hexToRgba(l.shadowColor || "#141210", l.shadowOpacity * opacityScale),
    blur: l.shadowBlur * (strong ? 1.0 : 0.8) * s,
    offsetX: Math.cos(rad) * l.shadowDistance * distScale * s,
    offsetY: Math.sin(rad) * l.shadowDistance * distScale * s,
  };
}

let lightingScratch: HTMLCanvasElement | null = null;
function getScratchCanvas(w: number, h: number): HTMLCanvasElement {
  if (!lightingScratch) {
    lightingScratch = document.createElement("canvas");
  }
  if (lightingScratch.width !== w || lightingScratch.height !== h) {
    lightingScratch.width = w;
    lightingScratch.height = h;
  }
  return lightingScratch;
}

let grainPatternCanvas: HTMLCanvasElement | null = null;
function getPaperGrainTile(): HTMLCanvasElement {
  if (grainPatternCanvas) return grainPatternCanvas;
  const size = 256;
  const c = document.createElement("canvas");
  c.width = size;
  c.height = size;
  const gctx = c.getContext("2d");
  if (!gctx) {
    grainPatternCanvas = c;
    return c;
  }
  const img = gctx.createImageData(size, size);
  const d = img.data;
  // Deterministic PRNG so grain is crisp and consistent between live preview and export
  let seed = 19970813;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let y = 0; y < size; y++) {
    // Subtle horizontal construction-paper fiber streak per row
    const rowFiber = (rand() - 0.5) * 18;
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      const n = (rand() - 0.5) * 84 + rowFiber;
      const v = Math.max(0, Math.min(255, Math.round(128 + n)));
      // Slightly warm tactile matte paper undertone
      d[idx] = Math.min(255, v + 2);
      d[idx + 1] = v;
      d[idx + 2] = Math.max(0, v - 3);
      d[idx + 3] = 255;
    }
  }
  gctx.putImageData(img, 0, 0);
  grainPatternCanvas = c;
  return c;
}

let grainStageCanvas: HTMLCanvasElement | null = null;
function getPaperGrainStageCanvas(): HTMLCanvasElement {
  if (grainStageCanvas) return grainStageCanvas;
  const tile = getPaperGrainTile();
  const c = document.createElement("canvas");
  c.width = STAGE_WIDTH;
  c.height = STAGE_HEIGHT;
  const gctx = c.getContext("2d");
  if (gctx) {
    const pattern = gctx.createPattern(tile, "repeat");
    if (pattern) {
      gctx.fillStyle = pattern;
      gctx.fillRect(0, 0, STAGE_WIDTH, STAGE_HEIGHT);
    }
  }
  grainStageCanvas = c;
  return c;
}

/**
 * Applies stage lighting (exposure, brightness, contrast, saturation, hue shift,
 * sepia, color temperature, matte fade, ambient color tint, plus optional optical
 * softness, rostrum-camera vignette, and construction-paper/film grain) consistently
 * across StageViewport (at any zoom/DPR) and GIF/MP4 export.
 */
export function applyStageLighting(
  ctx: CanvasRenderingContext2D,
  lighting?: LightingSettings
): void {
  const l = { ...DEFAULT_LIGHTING, ...(lighting ?? {}) };
  const baseM = ctx.getTransform();
  const stageScale = Math.hypot(baseM.a, baseM.b) || 1;

  const effectiveBrightness = Math.max(
    0.15,
    l.brightness * Math.pow(2, (l.exposure ?? 0) * 0.65)
  );
  const contrast = l.contrast ?? 1;
  const saturation = l.saturation ?? 1;
  const hueShift = l.hueShift ?? 0;
  const sepia = l.sepia ?? 0;
  const softness = Math.max(0, Math.min(1, l.softness ?? 0));

  const needsFilter =
    Math.abs(effectiveBrightness - 1) > 0.005 ||
    Math.abs(contrast - 1) > 0.005 ||
    Math.abs(saturation - 1) > 0.005 ||
    Math.abs(hueShift) > 0.5 ||
    sepia > 0.005 ||
    softness > 0.005;

  if (needsFilter) {
    const cw = ctx.canvas.width;
    const ch = ctx.canvas.height;
    const scratch = getScratchCanvas(cw, ch);
    const sctx = scratch.getContext("2d");
    if (sctx) {
      sctx.setTransform(1, 0, 0, 1, 0, 0);
      sctx.clearRect(0, 0, cw, ch);
      const blurPx = softness > 0.005 ? softness * 1.15 * stageScale : 0;
      sctx.filter = [
        `brightness(${effectiveBrightness.toFixed(3)})`,
        `contrast(${contrast.toFixed(3)})`,
        `saturate(${saturation.toFixed(3)})`,
        hueShift !== 0 ? `hue-rotate(${hueShift.toFixed(1)}deg)` : "",
        sepia > 0 ? `sepia(${sepia.toFixed(3)})` : "",
        blurPx > 0.05 ? `blur(${blurPx.toFixed(2)}px)` : "",
      ]
        .filter(Boolean)
        .join(" ");
      sctx.drawImage(ctx.canvas, 0, 0);
      sctx.filter = "none";

      // Clip to the stage rect in current (possibly zoomed/panned) coordinates,
      // then blit the filtered stage at identity transform so outer mat stays clean.
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, STAGE_WIDTH, STAGE_HEIGHT);
      ctx.clip();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.drawImage(scratch, 0, 0);
      ctx.restore();
    }
  }

  // Color temperature shift (cool blue ↔ warm amber)
  const temp = l.temperature ?? 0;
  if (Math.abs(temp) > 1) {
    ctx.save();
    ctx.globalCompositeOperation = "soft-light";
    const strength = Math.min(0.32, Math.abs(temp) / 210);
    ctx.globalAlpha = strength;
    ctx.fillStyle = temp > 0 ? "#ffc282" : "#7cbaff";
    ctx.fillRect(0, 0, STAGE_WIDTH, STAGE_HEIGHT);
    ctx.restore();
  }

  // Matte fade / lifted blacks (subtle paper wash that preserves ink lines)
  const fade = l.fade ?? 0;
  if (fade > 0.005) {
    ctx.save();
    ctx.globalCompositeOperation = "lighten";
    ctx.globalAlpha = Math.min(0.5, fade);
    ctx.fillStyle = "#2c2926";
    ctx.fillRect(0, 0, STAGE_WIDTH, STAGE_HEIGHT);
    ctx.restore();
  }

  // Ambient color tint
  if (l.tintIntensity > 0.01) {
    ctx.save();
    ctx.globalCompositeOperation = "multiply";
    ctx.globalAlpha = l.tintIntensity;
    ctx.fillStyle = l.tintColor;
    ctx.fillRect(0, 0, STAGE_WIDTH, STAGE_HEIGHT);
    ctx.restore();
  }

  // Construction-paper fiber & 16mm film grain (clipped inside export frame)
  const grain = Math.max(0, Math.min(0.5, l.paperGrain ?? 0));
  if (grain > 0.005) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, STAGE_WIDTH, STAGE_HEIGHT);
    ctx.clip();
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.globalCompositeOperation = "overlay";
    ctx.globalAlpha = Math.min(0.55, grain * 0.85);
    ctx.drawImage(getPaperGrainStageCanvas(), 0, 0, STAGE_WIDTH, STAGE_HEIGHT);
    ctx.restore();
  }

  // Soft, widely spread optical vignette (gentle multi-stop edge feather with no harsh ring)
  const vignette = Math.max(0, Math.min(0.85, l.vignette ?? 0));
  if (vignette > 0.005) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, STAGE_WIDTH, STAGE_HEIGHT);
    ctx.clip();
    ctx.globalCompositeOperation = "multiply";
    const cx = STAGE_WIDTH * 0.5;
    const cy = STAGE_HEIGHT * 0.53;
    const innerR = STAGE_WIDTH * 0.08;
    const outerR = STAGE_WIDTH * 1.04;
    const grad = ctx.createRadialGradient(cx, cy, innerR, cx, cy, outerR);
    grad.addColorStop(0, "rgba(38, 35, 30, 0)");
    grad.addColorStop(0.32, "rgba(38, 35, 30, 0)");
    grad.addColorStop(0.6, `rgba(38, 35, 30, ${(vignette * 0.14).toFixed(3)})`);
    grad.addColorStop(0.82, `rgba(38, 35, 30, ${(vignette * 0.44).toFixed(3)})`);
    grad.addColorStop(1, `rgba(38, 35, 30, ${Math.min(0.85, vignette * 0.82).toFixed(3)})`);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, STAGE_WIDTH, STAGE_HEIGHT);
    ctx.restore();
  }
}
