import {
  type AssetQualityPresetId,
  type CharacterInstance,
  type CustomAsset,
  type CustomAssetKind,
  type CustomAssetShape,
  getAssetQualityPreset,
  getAssetRenderDimensions,
  type JointPoint,
  type LightingSettings,
  type PropInstance,
  STAGE_HEIGHT,
  STAGE_WIDTH,
  VECTOR_TEXTURES,
  type VectorGradient,
  type VectorGradientStop,
  type VectorPathPoint,
  type VectorTextureId,
} from "../types/studio";
import { uid } from "./poseDefaults";
import { drawImageMipmapped } from "./spriteAtlas";

const CUSTOM_ASSETS_STORAGE_KEY = "cutout_studio_custom_assets_v1";
const MAX_CACHED_CANVASES = 64;

export const PROP_DEFAULT_SIZE = 512;

export function createBlankCustomAsset(
  kind: CustomAssetKind,
  name?: string
): CustomAsset {
  const now = Date.now();
  const isBg = kind === "background";
  return {
    id: uid(isBg ? "bg" : "prop"),
    name: name?.trim() || (isBg ? "New Background" : "New Prop"),
    kind,
    width: isBg ? STAGE_WIDTH : PROP_DEFAULT_SIZE,
    height: isBg ? STAGE_HEIGHT : PROP_DEFAULT_SIZE,
    qualityPreset: "standard",
    backgroundColor: isBg ? "#FFFFFF" : "transparent",
    backgroundTextureId: "none",
    backgroundTextureStrength: 0.55,
    backgroundTextureScale: 1,
    shapes: [],
    createdAt: now,
    updatedAt: now,
  };
}

export function cloneCustomAsset(asset: CustomAsset): CustomAsset {
  return JSON.parse(JSON.stringify(asset)) as CustomAsset;
}

export function duplicateCustomAsset(asset: CustomAsset): CustomAsset {
  const now = Date.now();
  const copy = cloneCustomAsset(asset);
  copy.id = uid(asset.kind === "background" ? "bg" : "prop");
  copy.name = `${asset.name} Copy`;
  copy.createdAt = now;
  copy.updatedAt = now;
  copy.shapes = copy.shapes.map((s) => ({ ...s, id: uid("sh") }));
  return copy;
}

export function createPropInstanceFromAsset(
  asset: CustomAsset,
  overrides?: Partial<PropInstance>
): PropInstance {
  const baseScale = asset.kind === "prop" ? 0.5 : 0.35;
  return {
    id: uid("pi"),
    assetId: asset.id,
    name: asset.name,
    x: STAGE_WIDTH / 2,
    y: STAGE_HEIGHT / 2 + 40,
    scale: baseScale,
    scaleX: 1,
    scaleY: 1,
    rotation: 0,
    flipX: false,
    flipY: false,
    opacity: 1,
    layer: "front",
    showShadow: true,
    locked: false,
    ...overrides,
  };
}

const VALID_VECTOR_KINDS = new Set([
  "rect",
  "ellipse",
  "triangle",
  "star",
  "line",
  "brush",
  "polygon",
  "text",
]);

function remapTextureId(id: unknown): VectorTextureId {
  if (id === "heavy-twill") return "twill-paper";
  if (id === "none" || typeof id !== "string") return "none";
  return VECTOR_TEXTURES.some((t) => t.id === id) ? (id as VectorTextureId) : "none";
}

function sanitizeGradient(g: unknown): VectorGradient | null {
  if (!g || typeof g !== "object") return null;
  const obj = g as Partial<VectorGradient>;
  const type = obj.type === "radial" ? "radial" : "linear";
  const angle = typeof obj.angle === "number" && Number.isFinite(obj.angle) ? obj.angle : 90;
  if (!Array.isArray(obj.stops) || obj.stops.length < 2) return null;
  const stops: VectorGradientStop[] = obj.stops
    .filter(
      (s): s is VectorGradientStop =>
        Boolean(s) &&
        typeof s === "object" &&
        typeof s.offset === "number" &&
        Number.isFinite(s.offset) &&
        typeof s.color === "string"
    )
    .map((s) => ({
      offset: Math.max(0, Math.min(1, s.offset)),
      color: s.color,
    }))
    .sort((a, b) => a.offset - b.offset);
  if (stops.length < 2) return null;
  return { type, angle, stops };
}

const VALID_QUALITY_PRESETS = new Set<AssetQualityPresetId>([
  "draft",
  "standard",
  "high",
  "ultra",
]);

function sanitizeAsset(asset: CustomAsset): CustomAsset {
  return {
    ...asset,
    qualityPreset:
      asset.qualityPreset && VALID_QUALITY_PRESETS.has(asset.qualityPreset)
        ? asset.qualityPreset
        : "standard",
    backgroundTextureId: remapTextureId(asset.backgroundTextureId),
    backgroundGradient: sanitizeGradient(asset.backgroundGradient),
    shapes: asset.shapes
      .filter((s) => VALID_VECTOR_KINDS.has(s.kind))
      .map((s) => ({
        ...s,
        textureId: remapTextureId(s.textureId),
        fillGradient: sanitizeGradient(s.fillGradient),
        strokeGradient: sanitizeGradient(s.strokeGradient),
      })),
  };
}

export function loadCustomAssetsLibrary(): CustomAsset[] {
  try {
    const raw = localStorage.getItem(CUSTOM_ASSETS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is CustomAsset =>
          Boolean(item) &&
          typeof item === "object" &&
          typeof (item as CustomAsset).id === "string" &&
          typeof (item as CustomAsset).name === "string" &&
          ((item as CustomAsset).kind === "background" ||
            (item as CustomAsset).kind === "prop") &&
          Array.isArray((item as CustomAsset).shapes)
      )
      .map(sanitizeAsset);
  } catch {
    return [];
  }
}

export function saveCustomAssetsLibrary(assets: CustomAsset[]): void {
  try {
    localStorage.setItem(CUSTOM_ASSETS_STORAGE_KEY, JSON.stringify(assets));
  } catch {
    // Ignore storage quota errors
  }
}

/** Merge project-embedded assets and local library, preferring the most recently updated version. */
export function mergeCustomAssets(
  library: CustomAsset[],
  projectAssets?: CustomAsset[]
): CustomAsset[] {
  const byId = new Map<string, CustomAsset>();
  for (const a of library) byId.set(a.id, sanitizeAsset(a));
  if (projectAssets) {
    for (const a of projectAssets) {
      const clean = sanitizeAsset(a);
      const existing = byId.get(clean.id);
      if (!existing || (clean.updatedAt ?? 0) >= (existing.updatedAt ?? 0)) {
        byId.set(clean.id, clean);
      }
    }
  }
  return Array.from(byId.values()).sort((a, b) => a.createdAt - b.createdAt);
}

// ---------- Uncolored Grayscale Texture Cache ----------

interface TextureVariantSet {
  img: HTMLImageElement;
  loaded: boolean;
  midCanvas: HTMLCanvasElement | null;
  lightCanvas: HTMLCanvasElement | null;
  darkCanvas: HTMLCanvasElement | null;
}

const textureImageCache = new Map<string, TextureVariantSet>();
const assetLoadListeners = new Set<() => void>();
let texturesPreloaded = false;

export function subscribeAssetImageLoads(listener: () => void): () => void {
  assetLoadListeners.add(listener);
  return () => {
    assetLoadListeners.delete(listener);
  };
}

export function preloadVectorTextures(): void {
  if (texturesPreloaded || typeof Image === "undefined") return;
  texturesPreloaded = true;
  for (const tex of VECTOR_TEXTURES) {
    getTextureEntry(tex.id);
  }
}

/**
 * Toroidal 1D box-blur helper (used twice for soft Gaussian-like low-frequency estimation).
 */
function toroidalBoxBlur(
  src: Float32Array,
  w: number,
  h: number,
  radius: number
): Float32Array {
  const horiz = new Float32Array(w * h);
  const out = new Float32Array(w * h);
  const winW = radius * 2 + 1;

  for (let y = 0; y < h; y++) {
    const rowOff = y * w;
    let sum = 0;
    for (let k = -radius; k <= radius; k++) {
      const xk = ((k % w) + w) % w;
      sum += src[rowOff + xk];
    }
    for (let x = 0; x < w; x++) {
      horiz[rowOff + x] = sum / winW;
      const xRem = (((x - radius) % w) + w) % w;
      const xAdd = (x + radius + 1) % w;
      sum += src[rowOff + xAdd] - src[rowOff + xRem];
    }
  }

  for (let x = 0; x < w; x++) {
    let sum = 0;
    for (let k = -radius; k <= radius; k++) {
      const yk = ((k % h) + h) % h;
      sum += horiz[yk * w + x];
    }
    for (let y = 0; y < h; y++) {
      out[y * w + x] = sum / winW;
      const yRem = (((y - radius) % h) + h) % h;
      const yAdd = (y + radius + 1) % h;
      sum += horiz[yAdd * w + x] - horiz[yRem * w + x];
    }
  }

  return out;
}

function hashTextureSeed(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function makeSeededRng(seed: number): () => number {
  let a = seed || 1;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Sample integer pixel with smooth wrapped/clamped coordinates and dihedral transform (0..7).
 */
function sampleDihedralPatch(
  src: Float32Array,
  sw: number,
  sh: number,
  sx: number,
  sy: number,
  px: number,
  py: number,
  pw: number,
  ph: number,
  sym: number
): number {
  const rx = sym & 1 ? pw - 1 - px : px;
  const ry = sym & 2 ? ph - 1 - py : py;
  const fx = sym & 4 ? ry : rx;
  const fy = sym & 4 ? rx : ry;
  const ix = Math.max(0, Math.min(sw - 1, Math.round(sx + fx)));
  const iy = Math.max(0, Math.min(sh - 1, Math.round(sy + fy)));
  return src[iy * sw + ix];
}

/**
 * Synthesize a 512x512 randomly quilted, mathematically seamless neutral grayscale tile:
 * - Anti-block denoising + source low-frequency flattening (removes smudge patches before sampling)
 * - Isotropic textures & brushed-fiber: toroidal stratified-jittered patch splatting with raised-cosine feather
 *   and variance normalization (1/sqrt(sum w^2)) -> zero wallpaper repetition, zero blur dip, zero edge seams
 * - Twill-paper: preserves crisp diagonal weave seamlessly while injecting subtle deterministic pulp variation
 * - Produces calibrated midCanvas (soft-light), lightCanvas (multiply), darkCanvas (screen)
 */
function buildTextureVariants(
  img: HTMLImageElement,
  textureId: VectorTextureId
): {
  midCanvas: HTMLCanvasElement;
  lightCanvas: HTMLCanvasElement;
  darkCanvas: HTMLCanvasElement;
} {
  const natW = img.naturalWidth || img.width || 256;
  const natH = img.naturalHeight || img.height || 256;
  const maxSrcDim = 512;
  const downScale = Math.max(natW, natH) > maxSrcDim ? maxSrcDim / Math.max(natW, natH) : 1;
  const sw = Math.max(32, Math.round(natW * downScale));
  const sh = Math.max(32, Math.round(natH * downScale));

  const TW = 512;
  const TH = 512;

  const midCanvas = document.createElement("canvas");
  midCanvas.width = TW;
  midCanvas.height = TH;
  const mctx = midCanvas.getContext("2d");

  const lightCanvas = document.createElement("canvas");
  lightCanvas.width = TW;
  lightCanvas.height = TH;
  const lctx = lightCanvas.getContext("2d");

  const darkCanvas = document.createElement("canvas");
  darkCanvas.width = TW;
  darkCanvas.height = TH;
  const dctx = darkCanvas.getContext("2d");

  if (mctx && lctx && dctx) {
    const tmpCanvas = document.createElement("canvas");
    tmpCanvas.width = sw;
    tmpCanvas.height = sh;
    const tctx = tmpCanvas.getContext("2d");
    tctx?.drawImage(img, 0, 0, sw, sh);
    const srcData = (tctx ?? mctx).getImageData(0, 0, sw, sh);
    const s = srcData.data;
    const srcTotal = sw * sh;

    // 1. Convert to strictly neutral luminance
    const raw = new Float32Array(srcTotal);
    for (let i = 0; i < srcTotal; i++) {
      const idx = i * 4;
      raw[i] = 0.2126 * s[idx] + 0.7152 * s[idx + 1] + 0.0722 * s[idx + 2];
    }

    // 2. Gentle 3x3 anti-block pass blended with original crisp detail
    const denoised = new Float32Array(srcTotal);
    for (let y = 0; y < sh; y++) {
      const ym = Math.max(0, y - 1);
      const yp = Math.min(sh - 1, y + 1);
      for (let x = 0; x < sw; x++) {
        const xm = Math.max(0, x - 1);
        const xp = Math.min(sw - 1, x + 1);
        const center = raw[y * sw + x];
        const gauss =
          (raw[ym * sw + xm] +
            2 * raw[ym * sw + x] +
            raw[ym * sw + xp] +
            2 * raw[y * sw + xm] +
            4 * center +
            2 * raw[y * sw + xp] +
            raw[yp * sw + xm] +
            2 * raw[yp * sw + x] +
            raw[yp * sw + xp]) /
          16;
        denoised[y * sw + x] = 0.62 * center + 0.38 * gauss;
      }
    }

    // 3. Remove slow smudge/lighting gradients on source before patch sampling
    const srcDriftR = Math.max(6, Math.round(Math.min(sw, sh) * 0.09));
    const srcLow = toroidalBoxBlur(denoised, sw, sh, srcDriftR);
    const srcDev = new Float32Array(srcTotal);
    let srcMean = 0;
    for (let i = 0; i < srcTotal; i++) {
      const v = denoised[i] - 0.78 * srcLow[i];
      srcDev[i] = v;
      srcMean += v;
    }
    srcMean /= Math.max(1, srcTotal);
    for (let i = 0; i < srcTotal; i++) {
      srcDev[i] -= srcMean;
    }

    const total = TW * TH;
    const seamless = new Float32Array(total);
    const rng = makeSeededRng(hashTextureSeed(textureId));

    if (textureId === "twill-paper") {
      // Preserve crisp geometric diagonal weave seamlessly on 512x512, then modulate with subtle random pulp grain
      const wx0 = new Float32Array(sw);
      const wx1 = new Float32Array(sw);
      for (let x = 0; x < sw; x++) {
        const w = 0.5 * (1 - Math.cos((2 * Math.PI * (x + 0.5)) / sw));
        wx0[x] = w;
        wx1[x] = 1 - w;
      }
      const wy0 = new Float32Array(sh);
      const wy1 = new Float32Array(sh);
      for (let y = 0; y < sh; y++) {
        const w = 0.5 * (1 - Math.cos((2 * Math.PI * (y + 0.5)) / sh));
        wy0[y] = w;
        wy1[y] = 1 - w;
      }
      const hsw = Math.floor(sw / 2);
      const hsh = Math.floor(sh / 2);
      const baseTile = new Float32Array(srcTotal);
      for (let y = 0; y < sh; y++) {
        const y1 = (y + hsh) % sh;
        for (let x = 0; x < sw; x++) {
          const x1 = (x + hsw) % sw;
          const wA = wx0[x] * wy0[y];
          const wB = wx1[x] * wy0[y];
          const wC = wx0[x] * wy1[y];
          const wD = wx1[x] * wy1[y];
          const norm = Math.sqrt(wA * wA + wB * wB + wC * wC + wD * wD) || 1;
          baseTile[y * sw + x] =
            (wA * srcDev[y * sw + x] +
              wB * srcDev[y * sw + x1] +
              wC * srcDev[y1 * sw + x] +
              wD * srcDev[y1 * sw + x1]) /
            norm;
        }
      }
      // Low-frequency organic pulp field (smooth toroidal cosine blobs)
      const pulp = new Float32Array(total);
      for (let y = 0; y < TH; y++) {
        for (let x = 0; x < TW; x++) {
          pulp[y * TW + x] = (rng() - 0.5) * 14;
        }
      }
      const smoothPulp = toroidalBoxBlur(pulp, TW, TH, 18);
      for (let y = 0; y < TH; y++) {
        const sy = y % sh;
        for (let x = 0; x < TW; x++) {
          const sx = x % sw;
          const idx = y * TW + x;
          seamless[idx] = baseTile[sy * sw + sx] + smoothPulp[idx] * 0.45;
        }
      }
    } else {
      // Toroidal Stratified-Jittered Random Patch Quilting (100% seamless & organic non-repeating)
      const isDirectional = textureId === "brushed-fiber";
      const gridCols = isDirectional ? 10 : 13;
      const gridRows = isDirectional ? 15 : 13;
      const accum = new Float32Array(total);
      const wSq = new Float32Array(total);

      for (let gy = 0; gy < gridRows; gy++) {
        for (let gx = 0; gx < gridCols; gx++) {
          const cx = Math.floor(((gx + 0.15 + rng() * 0.7) / gridCols) * TW);
          const cy = Math.floor(((gy + 0.15 + rng() * 0.7) / gridRows) * TH);
          const rx = isDirectional
            ? Math.round(68 + rng() * 34)
            : Math.round(42 + rng() * 24);
          const ry = isDirectional
            ? Math.round(28 + rng() * 16)
            : Math.round(42 + rng() * 24);
          const pw = Math.min(sw - 2, rx * 2 + 1);
          const ph = Math.min(sh - 2, ry * 2 + 1);
          const sym = isDirectional
            ? rng() < 0.5
              ? 0
              : 3 // 0deg or 180deg preserves fiber brush direction
            : Math.floor(rng() * 8); // All 8 rotations + flips for random organic isotropic textures
          const maxSx = Math.max(1, sw - (sym & 4 ? ph : pw));
          const maxSy = Math.max(1, sh - (sym & 4 ? pw : ph));
          const sx = Math.floor(rng() * maxSx);
          const sy = Math.floor(rng() * maxSy);

          for (let dy = -ry; dy <= ry; dy++) {
            const v = dy / ry;
            const v2 = v * v;
            if (v2 >= 1) continue;
            const ty = (((cy + dy) % TH) + TH) % TH;
            const py = Math.min(ph - 1, Math.max(0, Math.round(((dy + ry) / (2 * ry)) * (ph - 1))));
            const rowBase = ty * TW;
            for (let dx = -rx; dx <= rx; dx++) {
              const u = dx / rx;
              const r2 = u * u + v2;
              if (r2 >= 1) continue;
              const r = Math.sqrt(r2);
              const weight = 0.5 * (1 + Math.cos(Math.PI * r));
              const tx = (((cx + dx) % TW) + TW) % TW;
              const px = Math.min(
                pw - 1,
                Math.max(0, Math.round(((dx + rx) / (2 * rx)) * (pw - 1)))
              );
              const sample = sampleDihedralPatch(srcDev, sw, sh, sx, sy, px, py, pw, ph, sym);
              const tidx = rowBase + tx;
              accum[tidx] += weight * sample;
              wSq[tidx] += weight * weight;
            }
          }
        }
      }

      for (let i = 0; i < total; i++) {
        seamless[i] = accum[i] / Math.sqrt(Math.max(1e-4, wSq[i]));
      }
    }

    // 4. Final toroidal tonal balance so exact global mean is 0 with zero blotches
    const lowFinal = toroidalBoxBlur(seamless, TW, TH, 24);
    const balanced = new Float32Array(total);
    let balSum = 0;
    for (let i = 0; i < total; i++) {
      const v = seamless[i] - 0.65 * lowFinal[i];
      balanced[i] = v;
      balSum += v;
    }
    const balMean = balSum / Math.max(1, total);

    const midData = mctx.createImageData(TW, TH);
    const lightData = lctx.createImageData(TW, TH);
    const darkData = dctx.createImageData(TW, TH);
    const md = midData.data;
    const ld = lightData.data;
    const dd = darkData.data;

    for (let i = 0; i < total; i++) {
      const idx = i * 4;
      const dev = 46 * Math.tanh((balanced[i] - balMean) / 52);

      // Soft-light neutral tile centered at #808080
      const mv = Math.max(32, Math.min(224, Math.round(128 + dev * 0.92)));
      md[idx] = mv;
      md[idx + 1] = mv;
      md[idx + 2] = mv;
      md[idx + 3] = 255;

      // White-anchored tooth for multiply on bright colors & highlights
      const lv = Math.max(198, Math.min(255, Math.round(255 - Math.max(0, -dev) * 0.85)));
      ld[idx] = lv;
      ld[idx + 1] = lv;
      ld[idx + 2] = lv;
      ld[idx + 3] = 255;

      // Black-anchored fiber for screen on deep colors & shadows
      const dv = Math.max(0, Math.min(58, Math.round(Math.max(0, dev) * 0.85)));
      dd[idx] = dv;
      dd[idx + 1] = dv;
      dd[idx + 2] = dv;
      dd[idx + 3] = 255;
    }

    mctx.putImageData(midData, 0, 0);
    lctx.putImageData(lightData, 0, 0);
    dctx.putImageData(darkData, 0, 0);
  }

  return { midCanvas, lightCanvas, darkCanvas };
}

function getTextureEntry(textureId: VectorTextureId | undefined): TextureVariantSet | null {
  if (!textureId || textureId === "none") return null;
  const meta = VECTOR_TEXTURES.find((t) => t.id === textureId);
  if (!meta) return null;
  let entry = textureImageCache.get(meta.id);
  if (!entry) {
    const img = new Image();
    const record: TextureVariantSet = {
      img,
      loaded: false,
      midCanvas: null,
      lightCanvas: null,
      darkCanvas: null,
    };
    img.onload = () => {
      record.loaded = true;
      try {
        const variants = buildTextureVariants(img, meta.id);
        record.midCanvas = variants.midCanvas;
        record.lightCanvas = variants.lightCanvas;
        record.darkCanvas = variants.darkCanvas;
      } catch {
        // Fallback to raw grayscale image if canvas readback fails
      }
      assetCanvasCache.clear();
      thumbCache.clear();
      assetLoadListeners.forEach((fn) => fn());
    };
    img.src = meta.src;
    textureImageCache.set(meta.id, record);
    entry = record;
  }
  return entry.loaded ? entry : null;
}

export interface ParsedRgba {
  r: number; // 0..255
  g: number; // 0..255
  b: number; // 0..255
  a: number; // 0..1
}

export function parseCssColor(input: string | undefined | null): ParsedRgba {
  if (!input) return { r: 0, g: 0, b: 0, a: 0 };
  const s = input.trim().toLowerCase();
  if (s === "transparent" || s === "none") return { r: 0, g: 0, b: 0, a: 0 };

  if (s.startsWith("#")) {
    const hex = s.slice(1);
    if (hex.length === 3) {
      return {
        r: parseInt(hex[0] + hex[0], 16),
        g: parseInt(hex[1] + hex[1], 16),
        b: parseInt(hex[2] + hex[2], 16),
        a: 1,
      };
    }
    if (hex.length === 4) {
      return {
        r: parseInt(hex[0] + hex[0], 16),
        g: parseInt(hex[1] + hex[1], 16),
        b: parseInt(hex[2] + hex[2], 16),
        a: Math.round((parseInt(hex[3] + hex[3], 16) / 255) * 100) / 100,
      };
    }
    if (hex.length === 6) {
      return {
        r: parseInt(hex.slice(0, 2), 16),
        g: parseInt(hex.slice(2, 4), 16),
        b: parseInt(hex.slice(4, 6), 16),
        a: 1,
      };
    }
    if (hex.length === 8) {
      return {
        r: parseInt(hex.slice(0, 2), 16),
        g: parseInt(hex.slice(2, 4), 16),
        b: parseInt(hex.slice(4, 6), 16),
        a: Math.round((parseInt(hex.slice(6, 8), 16) / 255) * 100) / 100,
      };
    }
  }

  const rgbaMatch = s.match(
    /^rgba?\(\s*([\d.]+)\s*[,\s]\s*([\d.]+)\s*[,\s]\s*([\d.]+)(?:\s*[,/]\s*([\d.]+))?\s*\)$/
  );
  if (rgbaMatch) {
    return {
      r: Math.max(0, Math.min(255, Math.round(Number(rgbaMatch[1])))),
      g: Math.max(0, Math.min(255, Math.round(Number(rgbaMatch[2])))),
      b: Math.max(0, Math.min(255, Math.round(Number(rgbaMatch[3])))),
      a:
        rgbaMatch[4] !== undefined
          ? Math.max(0, Math.min(1, Number(rgbaMatch[4])))
          : 1,
    };
  }

  return { r: 128, g: 128, b: 128, a: 1 };
}

export function formatCssColor(c: ParsedRgba): string {
  const a = Math.max(0, Math.min(1, c.a));
  if (a <= 0.004) return "transparent";
  const r = Math.max(0, Math.min(255, Math.round(c.r)));
  const g = Math.max(0, Math.min(255, Math.round(c.g)));
  const b = Math.max(0, Math.min(255, Math.round(c.b)));
  if (a >= 0.996) {
    return (
      "#" +
      r.toString(16).padStart(2, "0") +
      g.toString(16).padStart(2, "0") +
      b.toString(16).padStart(2, "0")
    );
  }
  const roundedA = Math.round(a * 100) / 100;
  return `rgba(${r}, ${g}, ${b}, ${roundedA})`;
}

export function isColorTransparent(input: string | undefined | null): boolean {
  if (!input) return true;
  const s = input.trim().toLowerCase();
  if (s === "transparent" || s === "none") return true;
  return parseCssColor(s).a <= 0.004;
}

export function rgbToHexString(c: { r: number; g: number; b: number }): string {
  const r = Math.max(0, Math.min(255, Math.round(c.r)));
  const g = Math.max(0, Math.min(255, Math.round(c.g)));
  const b = Math.max(0, Math.min(255, Math.round(c.b)));
  return (
    "#" +
    r.toString(16).padStart(2, "0") +
    g.toString(16).padStart(2, "0") +
    b.toString(16).padStart(2, "0")
  );
}

export function colorLuminance(color: string): number {
  const { r, g, b } = parseCssColor(color);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function gradientLuminance(grad: VectorGradient): number {
  if (!grad.stops.length) return 128;
  let total = 0;
  for (const s of grad.stops) {
    total += colorLuminance(s.color);
  }
  return total / grad.stops.length;
}

export function gradientToCss(grad: VectorGradient): string {
  const sorted = [...grad.stops].sort((a, b) => a.offset - b.offset);
  const stopsStr = sorted
    .map((s) => `${s.color} ${Math.round(Math.max(0, Math.min(1, s.offset)) * 100)}%`)
    .join(", ");
  if (grad.type === "radial") {
    return `radial-gradient(circle, ${stopsStr})`;
  }
  // CSS linear-gradient 0deg goes bottom->top; our canvas angle 0deg goes left->right (+90deg CSS)
  const cssDeg = ((grad.angle + 90) % 360 + 360) % 360;
  return `linear-gradient(${cssDeg}deg, ${stopsStr})`;
}

export function buildCanvasGradient(
  ctx: CanvasRenderingContext2D,
  grad: VectorGradient,
  bx: number,
  by: number,
  bw: number,
  bh: number
): CanvasGradient {
  const w = Math.max(1, bw);
  const h = Math.max(1, bh);
  const cx = bx + w / 2;
  const cy = by + h / 2;
  let cg: CanvasGradient;

  if (grad.type === "radial") {
    const radius = Math.max(1, Math.hypot(w, h) / 2);
    cg = ctx.createRadialGradient(cx, cy, 0, cx, cy, radius);
  } else {
    const rad = ((grad.angle || 0) * Math.PI) / 180;
    const dx = Math.cos(rad);
    const dy = Math.sin(rad);
    // Project box half-extents onto direction vector so gradient spans edge-to-edge at any angle
    const halfSpan = (Math.abs(dx) * w + Math.abs(dy) * h) / 2;
    cg = ctx.createLinearGradient(
      cx - dx * halfSpan,
      cy - dy * halfSpan,
      cx + dx * halfSpan,
      cy + dy * halfSpan
    );
  }

  const sorted = [...grad.stops].sort((a, b) => a.offset - b.offset);
  for (const st of sorted) {
    cg.addColorStop(
      Math.max(0, Math.min(1, st.offset)),
      st.color === "transparent" ? "rgba(0,0,0,0)" : st.color
    );
  }
  return cg;
}

function resolvePaintStyle(
  ctx: CanvasRenderingContext2D,
  solidColor: string,
  gradient: VectorGradient | null | undefined,
  bx: number,
  by: number,
  bw: number,
  bh: number
): string | CanvasGradient {
  if (gradient && gradient.stops.length >= 2) {
    return buildCanvasGradient(ctx, gradient, bx, by, bw, bh);
  }
  return solidColor === "transparent" ? "rgba(0,0,0,0)" : solidColor;
}

export function shapeHasVisibleFill(shape: CustomAssetShape): boolean {
  if (shape.fillGradient && shape.fillGradient.stops.length >= 2) {
    return shape.fillGradient.stops.some((s) => !isColorTransparent(s.color));
  }
  return !isColorTransparent(shape.fill);
}

export function shapeHasVisibleStroke(shape: CustomAssetShape): boolean {
  if (shape.strokeWidth <= 0) return false;
  if (shape.strokeGradient && shape.strokeGradient.stops.length >= 2) {
    return shape.strokeGradient.stops.some((s) => !isColorTransparent(s.color));
  }
  return !isColorTransparent(shape.stroke);
}

interface TextureShapeTransform {
  x: number;
  y: number;
  rotation?: number;
  flipX?: boolean;
  flipY?: boolean;
}

interface TexturePaintOptions {
  gradient?: VectorGradient | null;
  shapeTransform?: TextureShapeTransform;
  maskOffset?: {
    dx: number;
    dy: number;
    scaleX: number;
    scaleY: number;
  };
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const span = edge1 - edge0;
  if (Math.abs(span) < 1e-6) return x >= edge1 ? 1 : 0;
  const t = Math.max(0, Math.min(1, (x - edge0) / span));
  return t * t * (3 - 2 * t);
}

function buildWorldAlignedPatternMatrix(
  scale: number,
  options?: TexturePaintOptions,
  extra?: { dx: number; dy: number; rotateDeg: number; scaleMul: number }
): DOMMatrix | null {
  if (typeof DOMMatrix === "undefined") return null;
  const s = Math.max(0.25, Math.min(4, scale));
  let m = new DOMMatrix();
  if (options?.maskOffset) {
    const { dx, dy, scaleX, scaleY } = options.maskOffset;
    m = m.scale(scaleX, scaleY).translate(-dx, -dy);
  }
  if (options?.shapeTransform) {
    const { x, y, rotation, flipX, flipY } = options.shapeTransform;
    m = m
      .scale(flipX ? -1 : 1, flipY ? -1 : 1)
      .rotate(-(rotation || 0))
      .translate(-x, -y);
  }
  m = m.scale(s, s);
  if (extra) {
    m = m
      .translate(extra.dx, extra.dy)
      .rotate(extra.rotateDeg)
      .scale(extra.scaleMul, extra.scaleMul);
  }
  return m;
}

/**
 * Blend an uncolored seamless grayscale paper texture inside the current clip region
 * using dual-layer incommensurate composition (eliminates any periodic tile repetition),
 * continuous soft-light/multiply/screen tonal roll-off, and world-space alignment across shapes.
 */
function paintTextureOverlayInClip(
  ctx: CanvasRenderingContext2D,
  textureId: VectorTextureId | undefined,
  strength: number,
  scale: number,
  baseColorOrLum: string | number,
  x: number,
  y: number,
  w: number,
  h: number,
  options?: TexturePaintOptions
): void {
  const entry = getTextureEntry(textureId);
  if (!entry) return;
  const alpha = Math.max(0.02, Math.min(1, strength));
  const isDirectional = textureId === "brushed-fiber" || textureId === "twill-paper";
  const primaryMatrix = buildWorldAlignedPatternMatrix(scale, options);
  const secondaryMatrix = buildWorldAlignedPatternMatrix(
    scale,
    options,
    isDirectional
      ? { dx: 197, dy: 313, rotateDeg: 180, scaleMul: 1.43 }
      : { dx: 173, dy: 293, rotateDeg: 37, scaleMul: 1.37 }
  );

  const paintSinglePass = (
    source: CanvasImageSource,
    composite: GlobalCompositeOperation,
    passAlpha: number,
    matrix: DOMMatrix | null
  ) => {
    if (passAlpha <= 0.008) return;
    const pattern = ctx.createPattern(source, "repeat");
    if (!pattern) return;
    if (matrix && typeof pattern.setTransform === "function") {
      pattern.setTransform(matrix);
    }
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.fillStyle = pattern;
    ctx.globalCompositeOperation = composite;
    ctx.globalAlpha = Math.max(0, Math.min(1, passAlpha));
    ctx.fillRect(x, y, w, h);
    ctx.restore();
  };

  // Dual incommensurate seamless layers eliminate any macro periodicity across large surfaces
  const paintPass = (
    source: CanvasImageSource,
    composite: GlobalCompositeOperation,
    passAlpha: number
  ) => {
    if (passAlpha <= 0.008) return;
    paintSinglePass(source, composite, passAlpha * 0.72, primaryMatrix);
    paintSinglePass(source, composite, passAlpha * 0.46, secondaryMatrix);
  };

  if (!entry.midCanvas || !entry.lightCanvas || !entry.darkCanvas) {
    const lum =
      typeof baseColorOrLum === "number" ? baseColorOrLum : colorLuminance(baseColorOrLum);
    const lightMix = smoothstep(180, 245, lum);
    const darkMix = smoothstep(75, 10, lum);
    paintPass(entry.img, "soft-light", alpha * 0.72 * (1 - 0.4 * Math.max(lightMix, darkMix)));
    if (lightMix > 0.01) paintPass(entry.img, "multiply", alpha * 0.22 * lightMix);
    if (darkMix > 0.01) paintPass(entry.img, "screen", alpha * 0.22 * darkMix);
    return;
  }

  const grad = options?.gradient && options.gradient.stops.length >= 2 ? options.gradient : null;
  if (grad) {
    let minLum = 255;
    let maxLum = 0;
    for (const st of grad.stops) {
      if (isColorTransparent(st.color)) continue;
      const stLum = colorLuminance(st.color);
      if (stLum < minLum) minLum = stLum;
      if (stLum > maxLum) maxLum = stLum;
    }
    if (minLum > maxLum) {
      minLum = 128;
      maxLum = 128;
    }
    const lightMix = smoothstep(168, 246, maxLum);
    const darkMix = smoothstep(88, 8, minLum);
    paintPass(entry.midCanvas, "soft-light", alpha * 0.8);
    if (lightMix > 0.01) paintPass(entry.lightCanvas, "multiply", alpha * 0.44 * lightMix);
    if (darkMix > 0.01) paintPass(entry.darkCanvas, "screen", alpha * 0.4 * darkMix);
    return;
  }

  const lum =
    typeof baseColorOrLum === "number" ? baseColorOrLum : colorLuminance(baseColorOrLum);
  const lightMix = smoothstep(168, 246, lum);
  const darkMix = smoothstep(88, 8, lum);
  const midWeight = 1 - 0.55 * Math.max(lightMix, darkMix);

  paintPass(entry.midCanvas, "soft-light", alpha * 0.88 * midWeight);
  if (lightMix > 0.01) {
    paintPass(entry.lightCanvas, "multiply", alpha * 0.7 * lightMix);
  }
  if (darkMix > 0.01) {
    paintPass(entry.darkCanvas, "screen", alpha * 0.68 * darkMix);
  }
}

/**
 * Paint a textured solid color OR gradient strictly inside an already-drawn alpha mask on `maskCanvas`
 * without letting paintTextureOverlayInClip's composite mode bleed outside the shape or shift transparency.
 */
function compositeTextureOntoMask(
  targetCtx: CanvasRenderingContext2D,
  maskCanvas: HTMLCanvasElement,
  dx: number,
  dy: number,
  solidColor: string,
  gradient: VectorGradient | null | undefined,
  textureId: VectorTextureId,
  strength: number,
  scale: number,
  destW?: number,
  destH?: number,
  shapeTransform?: TextureShapeTransform
): void {
  const w = maskCanvas.width;
  const h = maskCanvas.height;
  const outW = destW ?? w;
  const outH = destH ?? h;
  const texCanvas = document.createElement("canvas");
  texCanvas.width = w;
  texCanvas.height = h;
  const tctx = texCanvas.getContext("2d");
  if (!tctx) {
    targetCtx.drawImage(maskCanvas, dx, dy, outW, outH);
    return;
  }
  // 1. Fill base color or gradient with world-aligned texture blend on an isolated canvas
  tctx.fillStyle = resolvePaintStyle(tctx, solidColor, gradient, 0, 0, w, h);
  tctx.fillRect(0, 0, w, h);
  const approxLum =
    gradient && gradient.stops.length >= 2
      ? gradientLuminance(gradient)
      : colorLuminance(solidColor);
  paintTextureOverlayInClip(
    tctx,
    textureId,
    strength,
    scale,
    approxLum,
    0,
    0,
    w,
    h,
    {
      gradient: gradient ?? null,
      shapeTransform,
      maskOffset: {
        dx,
        dy,
        scaleX: w / Math.max(1e-4, outW),
        scaleY: h / Math.max(1e-4, outH),
      },
    }
  );
  // 2. Clip strictly to the stroke/text alpha silhouette (preserving exact alpha & transparency!)
  tctx.globalCompositeOperation = "destination-in";
  tctx.drawImage(maskCanvas, 0, 0);
  targetCtx.drawImage(texCanvas, dx, dy, outW, outH);
}

// ---------- Bezier Curve & Geometry Helpers ----------

export function evalCubicBezierPoint(
  a: VectorPathPoint,
  b: VectorPathPoint,
  t: number
): { x: number; y: number } {
  const c1x = a.x + (a.hOut?.x ?? 0);
  const c1y = a.y + (a.hOut?.y ?? 0);
  const c2x = b.x + (b.hIn?.x ?? 0);
  const c2y = b.y + (b.hIn?.y ?? 0);
  const mt = 1 - t;
  const mt2 = mt * mt;
  const t2 = t * t;
  return {
    x: mt2 * mt * a.x + 3 * mt2 * t * c1x + 3 * mt * t2 * c2x + t2 * t * b.x,
    y: mt2 * mt * a.y + 3 * mt2 * t * c1y + 3 * mt * t2 * c2y + t2 * t * b.y,
  };
}

export function segmentHasCurve(a: VectorPathPoint, b: VectorPathPoint): boolean {
  const out = a.hOut;
  const inn = b.hIn;
  return Boolean(
    (out && (Math.abs(out.x) > 0.05 || Math.abs(out.y) > 0.05)) ||
      (inn && (Math.abs(inn.x) > 0.05 || Math.abs(inn.y) > 0.05))
  );
}

/** Subdivide a cubic Bezier vector path into a polyline for accurate bounds & hit testing. */
export function sampleVectorPathPoints(
  pts: VectorPathPoint[],
  closed: boolean,
  stepsPerCurve = 12
): { x: number; y: number }[] {
  if (pts.length === 0) return [];
  const out: { x: number; y: number }[] = [{ x: pts[0].x, y: pts[0].y }];
  const count = closed ? pts.length : pts.length - 1;
  for (let i = 0; i < count; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    if (segmentHasCurve(a, b)) {
      for (let s = 1; s <= stepsPerCurve; s++) {
        out.push(evalCubicBezierPoint(a, b, s / stepsPerCurve));
      }
    } else if (i + 1 < pts.length) {
      out.push({ x: b.x, y: b.y });
    }
  }
  return out;
}

/** Trace a polygon/Bezier path on a Canvas2D context using cubic curves where handles exist. */
export function traceVectorPath(
  ctx: CanvasRenderingContext2D,
  pts: VectorPathPoint[],
  closed: boolean
): void {
  if (pts.length < 2) return;
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  const count = closed ? pts.length : pts.length - 1;
  for (let i = 0; i < count; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    if (segmentHasCurve(a, b)) {
      ctx.bezierCurveTo(
        a.x + (a.hOut?.x ?? 0),
        a.y + (a.hOut?.y ?? 0),
        b.x + (b.hIn?.x ?? 0),
        b.y + (b.hIn?.y ?? 0),
        b.x,
        b.y
      );
    } else {
      ctx.lineTo(b.x, b.y);
    }
  }
  if (closed) ctx.closePath();
}

/** Split a cubic Bezier segment at parameter t using De Casteljau's algorithm. */
export function splitCubicBezier(
  a: VectorPathPoint,
  b: VectorPathPoint,
  t: number
): { aOut: { x: number; y: number }; mid: VectorPathPoint; bIn: { x: number; y: number } } {
  const p0 = { x: a.x, y: a.y };
  const p1 = { x: a.x + (a.hOut?.x ?? 0), y: a.y + (a.hOut?.y ?? 0) };
  const p2 = { x: b.x + (b.hIn?.x ?? 0), y: b.y + (b.hIn?.y ?? 0) };
  const p3 = { x: b.x, y: b.y };
  const lerp = (u: { x: number; y: number }, v: { x: number; y: number }) => ({
    x: u.x + (v.x - u.x) * t,
    y: u.y + (v.y - u.y) * t,
  });
  const q0 = lerp(p0, p1);
  const q1 = lerp(p1, p2);
  const q2 = lerp(p2, p3);
  const r0 = lerp(q0, q1);
  const r1 = lerp(q1, q2);
  const s = lerp(r0, r1);
  return {
    aOut: { x: q0.x - a.x, y: q0.y - a.y },
    mid: {
      x: s.x,
      y: s.y,
      hIn: { x: r0.x - s.x, y: r0.y - s.y },
      hOut: { x: r1.x - s.x, y: r1.y - s.y },
      mode: "curved",
    },
    bIn: { x: q2.x - b.x, y: q2.y - b.y },
  };
}

/** Compute balanced Scratch-style curved handles for node `idx` from its neighbors. */
export function computeSmoothHandlesForNode(
  pts: VectorPathPoint[],
  idx: number,
  closed: boolean
): { hIn?: { x: number; y: number }; hOut?: { x: number; y: number } } {
  const n = pts.length;
  const cur = pts[idx];
  const isStart = !closed && idx === 0;
  const isEnd = !closed && idx === n - 1;

  if (isStart && n >= 2) {
    const next = pts[1];
    const dx = next.x - cur.x;
    const dy = next.y - cur.y;
    const len = Math.hypot(dx, dy);
    const hl = Math.max(18, len * 0.34);
    const ux = len > 0.001 ? dx / len : 1;
    const uy = len > 0.001 ? dy / len : 0;
    return { hOut: { x: ux * hl, y: uy * hl } };
  }
  if (isEnd && n >= 2) {
    const prev = pts[n - 2];
    const dx = prev.x - cur.x;
    const dy = prev.y - cur.y;
    const len = Math.hypot(dx, dy);
    const hl = Math.max(18, len * 0.34);
    const ux = len > 0.001 ? dx / len : -1;
    const uy = len > 0.001 ? dy / len : 0;
    return { hIn: { x: ux * hl, y: uy * hl } };
  }

  const prev = idx > 0 ? pts[idx - 1] : closed ? pts[n - 1] : cur;
  const next = idx < n - 1 ? pts[idx + 1] : closed ? pts[0] : cur;
  const tx = next.x - prev.x;
  const ty = next.y - prev.y;
  const len = Math.hypot(tx, ty);
  const dPrev = Math.hypot(cur.x - prev.x, cur.y - prev.y);
  const dNext = Math.hypot(next.x - cur.x, next.y - cur.y);
  const handleLen = Math.max(16, Math.min(dPrev || dNext, dNext || dPrev) * 0.34);
  if (len < 0.001) {
    return { hIn: { x: -handleLen, y: 0 }, hOut: { x: handleLen, y: 0 } };
  }
  const ux = tx / len;
  const uy = ty / len;
  return {
    hIn: { x: -ux * handleLen, y: -uy * handleLen },
    hOut: { x: ux * handleLen, y: uy * handleLen },
  };
}

export function getShapeLocalBounds(shape: CustomAssetShape): {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  width: number;
  height: number;
  cx: number;
  cy: number;
} {
  if (
    (shape.kind === "line" || shape.kind === "brush" || shape.kind === "polygon") &&
    shape.points &&
    shape.points.length > 0
  ) {
    const sampled =
      shape.kind === "polygon" || shape.kind === "line"
        ? sampleVectorPathPoints(
            shape.points,
            shape.kind === "polygon" && Boolean(shape.closed),
            16
          )
        : shape.points;
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const pt of sampled) {
      if (pt.x < minX) minX = pt.x;
      if (pt.x > maxX) maxX = pt.x;
      if (pt.y < minY) minY = pt.y;
      if (pt.y > maxY) maxY = pt.y;
    }
    const pad = Math.max(4, shape.strokeWidth / 2);
    minX -= pad;
    maxX += pad;
    minY -= pad;
    maxY += pad;
    return {
      minX,
      minY,
      maxX,
      maxY,
      width: Math.max(1, maxX - minX),
      height: Math.max(1, maxY - minY),
      cx: (minX + maxX) / 2,
      cy: (minY + maxY) / 2,
    };
  }
  const hw = Math.abs(shape.width) / 2;
  const hh = Math.abs(shape.height) / 2;
  return {
    minX: -hw,
    minY: -hh,
    maxX: hw,
    maxY: hh,
    width: Math.max(1, hw * 2),
    height: Math.max(1, hh * 2),
    cx: 0,
    cy: 0,
  };
}

/** Recenter a path-based shape so its points (and curves) are centered around (shape.x, shape.y) even when rotated or flipped. */
export function normalizePathShapeBounds(shape: CustomAssetShape): CustomAssetShape {
  if (!shape.points || shape.points.length === 0) return shape;
  const sampled =
    shape.kind === "polygon" || shape.kind === "line"
      ? sampleVectorPathPoints(
          shape.points,
          shape.kind === "polygon" && Boolean(shape.closed),
          16
        )
      : shape.points;
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const pt of sampled) {
    if (pt.x < minX) minX = pt.x;
    if (pt.x > maxX) maxX = pt.x;
    if (pt.y < minY) minY = pt.y;
    if (pt.y > maxY) maxY = pt.y;
  }
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;
  // Convert local center shift through rotation & flip so the shape NEVER teleports!
  const nextWorldCenter = localToShapeAsset(shape, cx, cy);
  return {
    ...shape,
    x: nextWorldCenter.x,
    y: nextWorldCenter.y,
    width: Math.max(1, maxX - minX),
    height: Math.max(1, maxY - minY),
    // Bezier hIn/hOut are relative to each anchor point so they remain unchanged!
    points: shape.points.map((pt) => ({
      ...pt,
      x: pt.x - cx,
      y: pt.y - cy,
    })),
  };
}

export function pointToShapeLocal(
  shape: CustomAssetShape,
  px: number,
  py: number
): { x: number; y: number } {
  const dx = px - shape.x;
  const dy = py - shape.y;
  const rad = (-shape.rotation * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  let lx = dx * cos - dy * sin;
  let ly = dx * sin + dy * cos;
  if (shape.flipX) lx = -lx;
  if (shape.flipY) ly = -ly;
  return { x: lx, y: ly };
}

export function localToShapeAsset(
  shape: CustomAssetShape,
  lx: number,
  ly: number
): { x: number; y: number } {
  let sx = lx;
  let sy = ly;
  if (shape.flipX) sx = -sx;
  if (shape.flipY) sy = -sy;
  const rad = (shape.rotation * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  return {
    x: shape.x + sx * cos - sy * sin,
    y: shape.y + sx * sin + sy * cos,
  };
}

function distToSegment(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number
): number {
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  if (lenSq <= 0.0001) return Math.hypot(px - ax, py - ay);
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

function pointInPolygon(
  x: number,
  y: number,
  pts: { x: number; y: number }[]
): boolean {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const xi = pts[i].x;
    const yi = pts[i].y;
    const xj = pts[j].x;
    const yj = pts[j].y;
    const intersect =
      yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi + 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

/** Check whether a freehand brush stroke forms a closed loop (endpoints close relative to path size). */
export function isBrushPathClosedLoop(
  pts: VectorPathPoint[] | undefined,
  extraTol = 28
): boolean {
  if (!pts || pts.length < 4) return false;
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const p of pts) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  }
  const span = Math.max(maxX - minX, maxY - minY);
  const gap = Math.hypot(pts[0].x - pts[pts.length - 1].x, pts[0].y - pts[pts.length - 1].y);
  return gap <= Math.max(extraTol, span * 0.24);
}

/** Simplify a dense brush stroke into a fillable closed polygon shape. */
export function closeBrushToPolygon(shape: CustomAssetShape): CustomAssetShape {
  const pts = shape.points ?? [];
  if (pts.length < 3) return shape;
  const simplified: VectorPathPoint[] = [];
  const minDist = Math.max(6, Math.min(18, Math.max(shape.width, shape.height) * 0.04));
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    if (
      simplified.length === 0 ||
      i === pts.length - 1 ||
      Math.hypot(
        p.x - simplified[simplified.length - 1].x,
        p.y - simplified[simplified.length - 1].y
      ) >= minDist
    ) {
      simplified.push({ x: p.x, y: p.y, mode: "curved" });
    }
  }
  if (
    simplified.length >= 4 &&
    Math.hypot(
      simplified[0].x - simplified[simplified.length - 1].x,
      simplified[0].y - simplified[simplified.length - 1].y
    ) < minDist * 1.4
  ) {
    simplified.pop();
  }
  const finalPts = simplified.length >= 3 ? simplified : pts.map((p) => ({ x: p.x, y: p.y, mode: "pointed" as const }));
  return normalizePathShapeBounds({
    ...shape,
    kind: "polygon",
    closed: true,
    points: finalPts,
  });
}

export function hitTestShape(
  shape: CustomAssetShape,
  assetX: number,
  assetY: number,
  tolerance = 8,
  hitInterior = false
): boolean {
  const local = pointToShapeLocal(shape, assetX, assetY);
  const halfStroke = Math.max(tolerance, shape.strokeWidth / 2 + 4);
  const hasFill = shapeHasVisibleFill(shape);

  if (shape.kind === "line") {
    const pts = shape.points ?? [];
    if (pts.length === 0) return false;
    if (pts.length === 1) {
      return Math.hypot(local.x - pts[0].x, local.y - pts[0].y) <= halfStroke;
    }
    const sampled = sampleVectorPathPoints(pts, false, 16);
    for (let i = 0; i < sampled.length - 1; i++) {
      if (
        distToSegment(
          local.x,
          local.y,
          sampled[i].x,
          sampled[i].y,
          sampled[i + 1].x,
          sampled[i + 1].y
        ) <= halfStroke
      ) {
        return true;
      }
    }
    return false;
  }

  if (shape.kind === "brush") {
    const pts = shape.points ?? [];
    if (pts.length === 0) return false;
    if (hitInterior && isBrushPathClosedLoop(pts) && pointInPolygon(local.x, local.y, pts)) {
      return true;
    }
    if (pts.length === 1) {
      return Math.hypot(local.x - pts[0].x, local.y - pts[0].y) <= halfStroke;
    }
    for (let i = 0; i < pts.length - 1; i++) {
      if (
        distToSegment(local.x, local.y, pts[i].x, pts[i].y, pts[i + 1].x, pts[i + 1].y) <=
        halfStroke
      ) {
        return true;
      }
    }
    return false;
  }

  if (shape.kind === "polygon") {
    const pts = shape.points ?? [];
    if (pts.length < 2) return false;
    const sampled = sampleVectorPathPoints(pts, Boolean(shape.closed), 12);
    if (
      (shape.closed && (hasFill || hitInterior) && pointInPolygon(local.x, local.y, sampled)) ||
      (hitInterior && pts.length >= 3 && pointInPolygon(local.x, local.y, sampled))
    ) {
      return true;
    }
    const count = shape.closed ? sampled.length : sampled.length - 1;
    for (let i = 0; i < count; i++) {
      const a = sampled[i];
      const b = sampled[(i + 1) % sampled.length];
      if (distToSegment(local.x, local.y, a.x, a.y, b.x, b.y) <= halfStroke) {
        return true;
      }
    }
    return false;
  }

  if (shape.kind === "ellipse") {
    const rx = Math.max(1, Math.abs(shape.width) / 2);
    const ry = Math.max(1, Math.abs(shape.height) / 2);
    const norm = Math.sqrt((local.x / rx) ** 2 + (local.y / ry) ** 2);
    if (hasFill || hitInterior) {
      return norm <= 1 + tolerance / Math.min(rx, ry);
    }
    return Math.abs(norm - 1) * Math.min(rx, ry) <= halfStroke;
  }

  if (shape.kind === "rect") {
    const hw = Math.abs(shape.width) / 2;
    const hh = Math.abs(shape.height) / 2;
    const pad = hasFill || hitInterior ? tolerance : halfStroke;
    if (Math.abs(local.x) > hw + pad || Math.abs(local.y) > hh + pad) return false;
    if (hasFill || hitInterior) return true;
    const nearLeft = Math.abs(local.x + hw) <= halfStroke;
    const nearRight = Math.abs(local.x - hw) <= halfStroke;
    const nearTop = Math.abs(local.y + hh) <= halfStroke;
    const nearBottom = Math.abs(local.y - hh) <= halfStroke;
    return nearLeft || nearRight || nearTop || nearBottom;
  }

  if (shape.kind === "triangle") {
    const hw = Math.abs(shape.width) / 2;
    const hh = Math.abs(shape.height) / 2;
    const tri = [
      { x: 0, y: -hh },
      { x: hw, y: hh },
      { x: -hw, y: hh },
    ];
    if ((hasFill || hitInterior) && pointInPolygon(local.x, local.y, tri)) {
      return true;
    }
    for (let i = 0; i < 3; i++) {
      const a = tri[i];
      const b = tri[(i + 1) % 3];
      if (distToSegment(local.x, local.y, a.x, a.y, b.x, b.y) <= halfStroke) {
        return true;
      }
    }
    return false;
  }

  if (shape.kind === "star") {
    const hw = Math.abs(shape.width) / 2;
    const hh = Math.abs(shape.height) / 2;
    const star: { x: number; y: number }[] = [];
    for (let i = 0; i < 10; i++) {
      const r = i % 2 === 0 ? 1 : 0.44;
      const a = (i * Math.PI) / 5 - Math.PI / 2;
      star.push({ x: Math.cos(a) * hw * r, y: Math.sin(a) * hh * r });
    }
    if ((hasFill || hitInterior) && pointInPolygon(local.x, local.y, star)) {
      return true;
    }
    for (let i = 0; i < 10; i++) {
      const a = star[i];
      const b = star[(i + 1) % 10];
      if (distToSegment(local.x, local.y, a.x, a.y, b.x, b.y) <= halfStroke) {
        return true;
      }
    }
    return false;
  }

  const hw = Math.abs(shape.width) / 2 + tolerance;
  const hh = Math.abs(shape.height) / 2 + tolerance;
  return Math.abs(local.x) <= hw && Math.abs(local.y) <= hh;
}

// ---------- Open Path Endpoint Snapping & Connecting Multiple Lines ----------

export function isConnectableOpenPath(shape: CustomAssetShape): boolean {
  if (!shape.points || shape.points.length < 2) return false;
  if (shape.kind === "line") return true;
  if (shape.kind === "polygon") return !shape.closed;
  if (shape.kind === "brush") return true;
  return false;
}

function shapePointToAssetWorld(
  shape: CustomAssetShape,
  pt: VectorPathPoint
): VectorPathPoint {
  const worldPos = localToShapeAsset(shape, pt.x, pt.y);
  const toWorldVec = (v?: { x: number; y: number }) => {
    if (!v) return undefined;
    const tip = localToShapeAsset(shape, pt.x + v.x, pt.y + v.y);
    return { x: tip.x - worldPos.x, y: tip.y - worldPos.y };
  };
  return {
    x: worldPos.x,
    y: worldPos.y,
    hIn: toWorldVec(pt.hIn),
    hOut: toWorldVec(pt.hOut),
    mode: pt.mode,
  };
}

function reversePathPoints(pts: VectorPathPoint[]): VectorPathPoint[] {
  return [...pts].reverse().map((p) => ({
    x: p.x,
    y: p.y,
    hIn: p.hOut ? { ...p.hOut } : undefined,
    hOut: p.hIn ? { ...p.hIn } : undefined,
    mode: p.mode,
  }));
}

export interface OpenEndpointMatch {
  shapeId: string;
  endpoint: "start" | "end";
  nodeIndex: number;
  x: number;
  y: number;
  dist: number;
}

/** Find the closest open endpoint across line / open-polygon paths for magnetic drawing or welding. */
export function findNearestOpenEndpoint(
  shapes: CustomAssetShape[],
  assetX: number,
  assetY: number,
  maxDist: number,
  exclude?: { shapeId: string; endpoint?: "start" | "end" }
): OpenEndpointMatch | null {
  let best: OpenEndpointMatch | null = null;
  for (const s of shapes) {
    if (s.kind !== "line" && !(s.kind === "polygon" && !s.closed)) continue;
    const pts = s.points;
    if (!pts || pts.length < 2) continue;
    const checks: { endpoint: "start" | "end"; nodeIndex: number }[] = [
      { endpoint: "start", nodeIndex: 0 },
      { endpoint: "end", nodeIndex: pts.length - 1 },
    ];
    for (const ch of checks) {
      if (
        exclude &&
        exclude.shapeId === s.id &&
        (!exclude.endpoint || exclude.endpoint === ch.endpoint)
      ) {
        continue;
      }
      const wp = localToShapeAsset(s, pts[ch.nodeIndex].x, pts[ch.nodeIndex].y);
      const d = Math.hypot(assetX - wp.x, assetY - wp.y);
      if (d <= maxDist && (!best || d < best.dist)) {
        best = {
          shapeId: s.id,
          endpoint: ch.endpoint,
          nodeIndex: ch.nodeIndex,
          x: wp.x,
          y: wp.y,
          dist: d,
        };
      }
    }
  }
  return best;
}

/**
 * Connect 2 or more open paths (lines, open polygons, brush strokes) into ONE continuous
 * vector path while preserving exact world positions, rotations, flips, and Bezier curves.
 * Auto-reverses segments to join closest endpoints and welds touching tips into shared nodes.
 */
export function connectOpenPaths(
  shapes: CustomAssetShape[],
  targetIds: string[],
  weldThreshold = 24
): { merged: CustomAssetShape; removedIds: string[] } | null {
  const idSet = new Set(targetIds);
  const candidates = shapes.filter((s) => idSet.has(s.id) && isConnectableOpenPath(s));
  if (candidates.length < 2) return null;

  const base = candidates[0];
  const pool = candidates.map((s) => ({
    shape: s,
    pts: (s.points ?? []).map((p) => shapePointToAssetWorld(s, p)),
  }));

  const first = pool.shift()!;
  let chain: VectorPathPoint[] = first.pts;

  const dist = (a: { x: number; y: number }, b: { x: number; y: number }) =>
    Math.hypot(a.x - b.x, a.y - b.y);

  const weldTwo = (a: VectorPathPoint, b: VectorPathPoint): VectorPathPoint => ({
    x: (a.x + b.x) / 2,
    y: (a.y + b.y) / 2,
    hIn: a.hIn ? { ...a.hIn } : undefined,
    hOut: b.hOut ? { ...b.hOut } : undefined,
    mode:
      (a.hIn && (Math.abs(a.hIn.x) > 0.05 || Math.abs(a.hIn.y) > 0.05)) ||
      (b.hOut && (Math.abs(b.hOut.x) > 0.05 || Math.abs(b.hOut.y) > 0.05))
        ? "free"
        : "pointed",
  });

  while (pool.length > 0) {
    const cStart = chain[0];
    const cEnd = chain[chain.length - 1];
    let bestIdx = 0;
    let bestMode: "end-start" | "end-end" | "start-end" | "start-start" = "end-start";
    let bestDist = Infinity;

    for (let i = 0; i < pool.length; i++) {
      const pts = pool[i].pts;
      const pStart = pts[0];
      const pEnd = pts[pts.length - 1];
      const options: {
        mode: "end-start" | "end-end" | "start-end" | "start-start";
        d: number;
      }[] = [
        { mode: "end-start", d: dist(cEnd, pStart) },
        { mode: "end-end", d: dist(cEnd, pEnd) },
        { mode: "start-end", d: dist(cStart, pEnd) },
        { mode: "start-start", d: dist(cStart, pStart) },
      ];
      for (const opt of options) {
        if (opt.d < bestDist) {
          bestDist = opt.d;
          bestIdx = i;
          bestMode = opt.mode;
        }
      }
    }

    const chosen = pool.splice(bestIdx, 1)[0].pts;
    if (bestMode === "end-start") {
      if (bestDist <= weldThreshold) {
        chain = [...chain.slice(0, -1), weldTwo(chain[chain.length - 1], chosen[0]), ...chosen.slice(1)];
      } else {
        chain = [...chain, ...chosen];
      }
    } else if (bestMode === "end-end") {
      const rev = reversePathPoints(chosen);
      if (bestDist <= weldThreshold) {
        chain = [...chain.slice(0, -1), weldTwo(chain[chain.length - 1], rev[0]), ...rev.slice(1)];
      } else {
        chain = [...chain, ...rev];
      }
    } else if (bestMode === "start-end") {
      if (bestDist <= weldThreshold) {
        chain = [...chosen.slice(0, -1), weldTwo(chosen[chosen.length - 1], chain[0]), ...chain.slice(1)];
      } else {
        chain = [...chosen, ...chain];
      }
    } else {
      const rev = reversePathPoints(chosen);
      if (bestDist <= weldThreshold) {
        chain = [...rev.slice(0, -1), weldTwo(rev[rev.length - 1], chain[0]), ...chain.slice(1)];
      } else {
        chain = [...rev, ...chain];
      }
    }
  }

  let closed = false;
  if (chain.length >= 3 && dist(chain[0], chain[chain.length - 1]) <= Math.max(14, weldThreshold * 0.65)) {
    chain = [weldTwo(chain[chain.length - 1], chain[0]), ...chain.slice(1, -1)];
    closed = true;
  }

  const strokeVal =
    base.stroke && base.stroke !== "transparent" ? base.stroke : base.fill || "#0A0A0A";

  const merged = normalizePathShapeBounds({
    ...base,
    kind: "polygon",
    x: 0,
    y: 0,
    rotation: 0,
    flipX: false,
    flipY: false,
    closed,
    fill: base.kind === "line" ? "transparent" : base.fill,
    stroke: strokeVal,
    strokeWidth: Math.max(1, base.strokeWidth || 4),
    points: chain,
  });

  return {
    merged,
    removedIds: candidates.slice(1).map((c) => c.id),
  };
}

// ---------- Vector Canvas Rendering ----------

function traceRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const radius = Math.max(0, Math.min(r, Math.min(w, h) / 2));
  ctx.beginPath();
  if (radius <= 0.1) {
    ctx.rect(x, y, w, h);
    return;
  }
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function traceSmoothPolyline(
  ctx: CanvasRenderingContext2D,
  pts: { x: number; y: number }[]
): void {
  if (pts.length === 0) return;
  ctx.beginPath();
  if (pts.length === 1) {
    ctx.moveTo(pts[0].x, pts[0].y);
    ctx.lineTo(pts[0].x + 0.01, pts[0].y);
    return;
  }
  ctx.moveTo(pts[0].x, pts[0].y);
  if (pts.length === 2) {
    ctx.lineTo(pts[1].x, pts[1].y);
    return;
  }
  for (let i = 1; i < pts.length - 1; i++) {
    const midX = (pts[i].x + pts[i + 1].x) / 2;
    const midY = (pts[i].y + pts[i + 1].y) / 2;
    ctx.quadraticCurveTo(pts[i].x, pts[i].y, midX, midY);
  }
  const last = pts[pts.length - 1];
  ctx.lineTo(last.x, last.y);
}

function traceStarPath(
  ctx: CanvasRenderingContext2D,
  hw: number,
  hh: number,
  points = 5
): void {
  ctx.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const rFactor = i % 2 === 0 ? 1 : 0.44;
    const angle = (i * Math.PI) / points - Math.PI / 2;
    const px = Math.cos(angle) * hw * rFactor;
    const py = Math.sin(angle) * hh * rFactor;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

function fillAndTextureCurrentPath(
  ctx: CanvasRenderingContext2D,
  shape: CustomAssetShape,
  bx: number,
  by: number,
  bw: number,
  bh: number
): void {
  if (!shapeHasVisibleFill(shape)) return;
  const hasGradient = Boolean(shape.fillGradient && shape.fillGradient.stops.length >= 2);
  ctx.fillStyle = resolvePaintStyle(ctx, shape.fill, shape.fillGradient, bx, by, bw, bh);
  ctx.fill();

  if (shape.textureId && shape.textureId !== "none") {
    ctx.save();
    ctx.clip();
    paintTextureOverlayInClip(
      ctx,
      shape.textureId,
      shape.textureStrength ?? 0.55,
      shape.textureScale ?? 1,
      hasGradient ? gradientLuminance(shape.fillGradient!) : shape.fill,
      bx,
      by,
      bw,
      bh,
      {
        gradient: hasGradient ? shape.fillGradient : null,
        shapeTransform: {
          x: shape.x,
          y: shape.y,
          rotation: shape.rotation,
          flipX: shape.flipX,
          flipY: shape.flipY,
        },
      }
    );
    ctx.restore();
  }
}

function strokeCurrentPath(
  ctx: CanvasRenderingContext2D,
  shape: CustomAssetShape,
  bx: number,
  by: number,
  bw: number,
  bh: number
): void {
  if (!shapeHasVisibleStroke(shape)) return;
  ctx.strokeStyle = resolvePaintStyle(ctx, shape.stroke, shape.strokeGradient, bx, by, bw, bh);
  ctx.lineWidth = shape.strokeWidth;
  ctx.stroke();
}

export function renderShapeToContext(
  ctx: CanvasRenderingContext2D,
  shape: CustomAssetShape,
  renderScale = 1
): void {
  ctx.save();
  ctx.translate(shape.x, shape.y);
  if (shape.rotation) ctx.rotate((shape.rotation * Math.PI) / 180);
  if (shape.flipX || shape.flipY) {
    ctx.scale(shape.flipX ? -1 : 1, shape.flipY ? -1 : 1);
  }
  ctx.globalAlpha = Math.max(0, Math.min(1, shape.opacity ?? 1));
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  const hasFill = shapeHasVisibleFill(shape);
  const hasStroke = shapeHasVisibleStroke(shape);
  const shapeTransform: TextureShapeTransform = {
    x: shape.x,
    y: shape.y,
    rotation: shape.rotation,
    flipX: shape.flipX,
    flipY: shape.flipY,
  };

  switch (shape.kind) {
    case "rect": {
      const w = Math.abs(shape.width);
      const h = Math.abs(shape.height);
      traceRoundedRect(ctx, -w / 2, -h / 2, w, h, shape.cornerRadius ?? 0);
      fillAndTextureCurrentPath(ctx, shape, -w / 2, -h / 2, w, h);
      strokeCurrentPath(ctx, shape, -w / 2, -h / 2, w, h);
      break;
    }
    case "ellipse": {
      const rx = Math.max(0.5, Math.abs(shape.width) / 2);
      const ry = Math.max(0.5, Math.abs(shape.height) / 2);
      ctx.beginPath();
      ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
      fillAndTextureCurrentPath(ctx, shape, -rx, -ry, rx * 2, ry * 2);
      strokeCurrentPath(ctx, shape, -rx, -ry, rx * 2, ry * 2);
      break;
    }
    case "triangle": {
      const hw = Math.abs(shape.width) / 2;
      const hh = Math.abs(shape.height) / 2;
      ctx.beginPath();
      ctx.moveTo(0, -hh);
      ctx.lineTo(hw, hh);
      ctx.lineTo(-hw, hh);
      ctx.closePath();
      fillAndTextureCurrentPath(ctx, shape, -hw, -hh, hw * 2, hh * 2);
      strokeCurrentPath(ctx, shape, -hw, -hh, hw * 2, hh * 2);
      break;
    }
    case "star": {
      const hw = Math.abs(shape.width) / 2;
      const hh = Math.abs(shape.height) / 2;
      traceStarPath(ctx, hw, hh, 5);
      fillAndTextureCurrentPath(ctx, shape, -hw, -hh, hw * 2, hh * 2);
      strokeCurrentPath(ctx, shape, -hw, -hh, hw * 2, hh * 2);
      break;
    }
    case "line": {
      const pts = shape.points ?? [];
      if (pts.length >= 2 && (hasStroke || shape.strokeWidth > 0)) {
        const b = getShapeLocalBounds(shape);
        const grad = hasStroke ? shape.strokeGradient : shape.fillGradient;
        const col = hasStroke ? shape.stroke : shape.fill;
        const lw = Math.max(1, shape.strokeWidth);
        if (shape.textureId && shape.textureId !== "none") {
          const pad = Math.max(8, Math.ceil(lw / 2) + 4);
          const logW = Math.max(2, Math.ceil(b.width + pad * 2));
          const logH = Math.max(2, Math.ceil(b.height + pad * 2));
          const effScale = Math.max(0.5, Math.min(4, renderScale));
          const off = document.createElement("canvas");
          off.width = Math.max(2, Math.ceil(logW * effScale));
          off.height = Math.max(2, Math.ceil(logH * effScale));
          const octx = off.getContext("2d");
          if (octx) {
            octx.scale(effScale, effScale);
            octx.translate(-b.minX + pad, -b.minY + pad);
            octx.lineCap = "round";
            octx.lineJoin = "round";
            traceVectorPath(octx, pts, false);
            octx.strokeStyle = resolvePaintStyle(octx, col, grad, b.minX, b.minY, b.width, b.height);
            octx.lineWidth = lw;
            octx.stroke();
            compositeTextureOntoMask(
              ctx,
              off,
              b.minX - pad,
              b.minY - pad,
              col,
              grad,
              shape.textureId,
              shape.textureStrength ?? 0.55,
              shape.textureScale ?? 1,
              logW,
              logH,
              shapeTransform
            );
            break;
          }
        }
        traceVectorPath(ctx, pts, false);
        ctx.strokeStyle = resolvePaintStyle(ctx, col, grad, b.minX, b.minY, b.width, b.height);
        ctx.lineWidth = lw;
        ctx.stroke();
      }
      break;
    }
    case "brush": {
      const pts = shape.points ?? [];
      if (pts.length > 0) {
        const b = getShapeLocalBounds(shape);
        const useStroke = hasStroke;
        const grad = useStroke ? shape.strokeGradient : shape.fillGradient;
        const col = useStroke ? shape.stroke : shape.fill;
        const lw = Math.max(1, shape.strokeWidth);
        if (shape.textureId && shape.textureId !== "none") {
          const pad = Math.max(8, Math.ceil(lw / 2) + 4);
          const logW = Math.max(2, Math.ceil(b.width + pad * 2));
          const logH = Math.max(2, Math.ceil(b.height + pad * 2));
          const effScale = Math.max(0.5, Math.min(4, renderScale));
          const off = document.createElement("canvas");
          off.width = Math.max(2, Math.ceil(logW * effScale));
          off.height = Math.max(2, Math.ceil(logH * effScale));
          const octx = off.getContext("2d");
          if (octx) {
            octx.scale(effScale, effScale);
            octx.translate(-b.minX + pad, -b.minY + pad);
            octx.lineCap = "round";
            octx.lineJoin = "round";
            traceSmoothPolyline(octx, pts);
            octx.strokeStyle = resolvePaintStyle(octx, col, grad, b.minX, b.minY, b.width, b.height);
            octx.lineWidth = lw;
            octx.stroke();
            compositeTextureOntoMask(
              ctx,
              off,
              b.minX - pad,
              b.minY - pad,
              col,
              grad,
              shape.textureId,
              shape.textureStrength ?? 0.55,
              shape.textureScale ?? 1,
              logW,
              logH,
              shapeTransform
            );
            break;
          }
        }
        traceSmoothPolyline(ctx, pts);
        ctx.strokeStyle = resolvePaintStyle(ctx, col, grad, b.minX, b.minY, b.width, b.height);
        ctx.lineWidth = lw;
        ctx.stroke();
      }
      break;
    }
    case "polygon": {
      const pts = shape.points ?? [];
      if (pts.length >= 2) {
        const b = getShapeLocalBounds(shape);
        traceVectorPath(ctx, pts, Boolean(shape.closed));
        if (shape.closed && hasFill) {
          fillAndTextureCurrentPath(ctx, shape, b.minX, b.minY, b.width, b.height);
        }
        if (
          hasStroke &&
          (!shape.closed || !hasFill) &&
          shape.textureId &&
          shape.textureId !== "none"
        ) {
          const pad = Math.max(8, Math.ceil(shape.strokeWidth / 2) + 4);
          const logW = Math.max(2, Math.ceil(b.width + pad * 2));
          const logH = Math.max(2, Math.ceil(b.height + pad * 2));
          const effScale = Math.max(0.5, Math.min(4, renderScale));
          const off = document.createElement("canvas");
          off.width = Math.max(2, Math.ceil(logW * effScale));
          off.height = Math.max(2, Math.ceil(logH * effScale));
          const octx = off.getContext("2d");
          if (octx) {
            octx.scale(effScale, effScale);
            octx.translate(-b.minX + pad, -b.minY + pad);
            octx.lineCap = "round";
            octx.lineJoin = "round";
            traceVectorPath(octx, pts, Boolean(shape.closed));
            octx.strokeStyle = resolvePaintStyle(
              octx,
              shape.stroke,
              shape.strokeGradient,
              b.minX,
              b.minY,
              b.width,
              b.height
            );
            octx.lineWidth = shape.strokeWidth;
            octx.stroke();
            compositeTextureOntoMask(
              ctx,
              off,
              b.minX - pad,
              b.minY - pad,
              shape.stroke,
              shape.strokeGradient,
              shape.textureId,
              shape.textureStrength ?? 0.55,
              shape.textureScale ?? 1,
              logW,
              logH,
              shapeTransform
            );
            break;
          }
        }
        strokeCurrentPath(ctx, shape, b.minX, b.minY, b.width, b.height);
      }
      break;
    }
    case "text": {
      const text = shape.text ?? "Text";
      const size = Math.max(8, shape.fontSize ?? 42);
      const weight = shape.fontWeight === "bold" ? "700" : "500";
      ctx.font = `${weight} ${size}px "Outfit", -apple-system, BlinkMacSystemFont, sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      const lines = text.split("\n");
      const lineHeight = size * 1.18;
      const startY = -((lines.length - 1) * lineHeight) / 2;
      const b = getShapeLocalBounds(shape);

      if (hasFill && shape.textureId && shape.textureId !== "none") {
        const pad = Math.max(16, (shape.strokeWidth || 0) * 2 + 12);
        const logW = Math.max(4, Math.ceil(b.width + pad));
        const logH = Math.max(4, Math.ceil(b.height + pad));
        const effScale = Math.max(0.5, Math.min(4, renderScale));
        const off = document.createElement("canvas");
        off.width = Math.max(4, Math.ceil(logW * effScale));
        off.height = Math.max(4, Math.ceil(logH * effScale));
        const octx = off.getContext("2d");
        if (octx) {
          octx.scale(effScale, effScale);
          octx.translate(logW / 2, logH / 2);
          octx.font = ctx.font;
          octx.textAlign = "center";
          octx.textBaseline = "middle";
          octx.fillStyle = resolvePaintStyle(
            octx,
            shape.fill,
            shape.fillGradient,
            b.minX,
            b.minY,
            b.width,
            b.height
          );
          for (let i = 0; i < lines.length; i++) {
            octx.fillText(lines[i], 0, startY + i * lineHeight);
          }
          if (hasStroke) {
            ctx.strokeStyle = resolvePaintStyle(
              ctx,
              shape.stroke,
              shape.strokeGradient,
              b.minX,
              b.minY,
              b.width,
              b.height
            );
            ctx.lineWidth = shape.strokeWidth;
            for (let i = 0; i < lines.length; i++) {
              ctx.strokeText(lines[i], 0, startY + i * lineHeight);
            }
          }
          compositeTextureOntoMask(
            ctx,
            off,
            -logW / 2,
            -logH / 2,
            shape.fill,
            shape.fillGradient,
            shape.textureId,
            shape.textureStrength ?? 0.55,
            shape.textureScale ?? 1,
            logW,
            logH,
            shapeTransform
          );
          break;
        }
      }

      for (let i = 0; i < lines.length; i++) {
        const ly = startY + i * lineHeight;
        if (hasStroke) {
          ctx.strokeStyle = resolvePaintStyle(
            ctx,
            shape.stroke,
            shape.strokeGradient,
            b.minX,
            b.minY,
            b.width,
            b.height
          );
          ctx.lineWidth = shape.strokeWidth;
          ctx.strokeText(lines[i], 0, ly);
        }
        if (hasFill) {
          ctx.fillStyle = resolvePaintStyle(
            ctx,
            shape.fill,
            shape.fillGradient,
            b.minX,
            b.minY,
            b.width,
            b.height
          );
          ctx.fillText(lines[i], 0, ly);
        }
      }
      break;
    }
  }

  ctx.restore();
}

export function renderAssetToCanvas(
  asset: CustomAsset,
  targetCanvas?: HTMLCanvasElement,
  qualityOverride?: AssetQualityPresetId
): HTMLCanvasElement {
  const effectivePresetId = qualityOverride ?? asset.qualityPreset ?? "standard";
  const preset = getAssetQualityPreset(effectivePresetId);
  const { width: renderW, height: renderH, scale } = getAssetRenderDimensions({
    kind: asset.kind,
    width: asset.width,
    height: asset.height,
    qualityPreset: effectivePresetId,
  });

  const canvas = targetCanvas ?? document.createElement("canvas");
  if (canvas.width !== renderW) canvas.width = renderW;
  if (canvas.height !== renderH) canvas.height = renderH;
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;

  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, renderW, renderH);
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = preset.smoothing;

  const hasBgGradient = Boolean(
    asset.backgroundGradient && asset.backgroundGradient.stops.length >= 2
  );
  const hasBgSolid = !isColorTransparent(asset.backgroundColor);

  if (hasBgGradient || hasBgSolid) {
    ctx.fillStyle = resolvePaintStyle(
      ctx,
      asset.backgroundColor,
      asset.backgroundGradient,
      0,
      0,
      asset.width,
      asset.height
    );
    ctx.fillRect(0, 0, asset.width, asset.height);
    if (asset.backgroundTextureId && asset.backgroundTextureId !== "none") {
      paintTextureOverlayInClip(
        ctx,
        asset.backgroundTextureId,
        asset.backgroundTextureStrength ?? 0.55,
        asset.backgroundTextureScale ?? 1,
        hasBgGradient
          ? gradientLuminance(asset.backgroundGradient!)
          : asset.backgroundColor,
        0,
        0,
        asset.width,
        asset.height,
        {
          gradient: hasBgGradient ? asset.backgroundGradient : null,
        }
      );
    }
  }

  for (const shape of asset.shapes) {
    renderShapeToContext(ctx, shape, scale);
  }
  return canvas;
}

const assetCanvasCache = new Map<
  string,
  { updatedAt: number; qualityPreset: AssetQualityPresetId; canvas: HTMLCanvasElement }
>();
const thumbCache = new Map<string, { updatedAt: number; url: string }>();

export function invalidateAssetCache(assetId?: string): void {
  if (assetId) {
    assetCanvasCache.delete(assetId);
    for (const k of Array.from(thumbCache.keys())) {
      if (k.startsWith(`${assetId}:`)) thumbCache.delete(k);
    }
  } else {
    assetCanvasCache.clear();
    thumbCache.clear();
  }
}

export function getRenderedAssetCanvas(asset: CustomAsset): HTMLCanvasElement {
  preloadVectorTextures();
  const q: AssetQualityPresetId = asset.qualityPreset ?? "standard";
  const { width: renderW, height: renderH } = getAssetRenderDimensions(asset);
  const cached = assetCanvasCache.get(asset.id);
  if (
    cached &&
    cached.updatedAt === asset.updatedAt &&
    cached.qualityPreset === q &&
    cached.canvas.width === renderW &&
    cached.canvas.height === renderH
  ) {
    return cached.canvas;
  }
  const canvas = renderAssetToCanvas(asset);
  if (assetCanvasCache.size >= MAX_CACHED_CANVASES) {
    const firstKey = assetCanvasCache.keys().next().value;
    if (firstKey) assetCanvasCache.delete(firstKey);
  }
  assetCanvasCache.set(asset.id, { updatedAt: asset.updatedAt, qualityPreset: q, canvas });
  return canvas;
}

export function getAssetThumbnailUrl(asset: CustomAsset, maxDim = 160): string {
  const key = `${asset.id}:${maxDim}`;
  const cached = thumbCache.get(key);
  if (cached && cached.updatedAt === asset.updatedAt) return cached.url;

  const full = getRenderedAssetCanvas(asset);
  const scale = Math.min(1, maxDim / Math.max(asset.width, asset.height));
  const w = Math.max(1, Math.round(asset.width * scale));
  const h = Math.max(1, Math.round(asset.height * scale));
  const t = document.createElement("canvas");
  t.width = w;
  t.height = h;
  const tctx = t.getContext("2d");
  if (tctx) {
    tctx.imageSmoothingEnabled = true;
    tctx.imageSmoothingQuality = "high";
    tctx.drawImage(full, 0, 0, w, h);
  }
  const url = t.toDataURL("image/png");
  thumbCache.set(key, { updatedAt: asset.updatedAt, url });
  return url;
}

// ---------- Stage Prop Drawing & Hit Testing ----------

/**
 * Resolve a PropInstance's live stage coordinates & rotation when attached to a character's hand.
 * Uses the exact rendered hand joint (position + rotation vector) so held props follow EVERY rig
 * (Cartman, Stan, Kyle, Kenny, Chef) just like Chef's spatula.
 */
export function resolvePropForStage(
  prop: PropInstance,
  stageJoints?: JointPoint[],
  characters?: CharacterInstance[]
): PropInstance {
  const att = prop.attachedTo;
  if (!att || !stageJoints || stageJoints.length === 0) return prop;

  const joint = stageJoints.find(
    (j) => j.characterId === att.characterId && j.partId === att.hand
  );
  if (!joint) return prop;

  const char = characters?.find((c) => c.id === att.characterId);
  const handWorldAngle =
    joint.endX !== undefined && joint.endY !== undefined
      ? (Math.atan2(joint.endY - joint.y, joint.endX - joint.x) * 180) / Math.PI
      : 0;
  const deltaAngle = handWorldAngle - (att.handBaseAngle ?? handWorldAngle);
  const rad = (deltaAngle * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);

  const ox = att.offsetX ?? 0;
  const oy = att.offsetY ?? 0;
  const rx = ox * cos - oy * sin;
  const ry = ox * sin + oy * cos;
  const flippedChanged =
    char && att.flipXOnAttach !== undefined
      ? Boolean(char.pose.flipX) !== Boolean(att.flipXOnAttach)
      : false;

  return {
    ...prop,
    x: joint.x + rx,
    y: joint.y + ry,
    rotation: deltaAngle + (att.rotationOffset ?? 0),
    flipX: flippedChanged ? !prop.flipX : prop.flipX,
  };
}

/** Convert a stage-space point offset back into the hand's rotation-invariant local attachment space. */
export function stageOffsetToHandAttachmentOffset(
  stageDx: number,
  stageDy: number,
  joint: JointPoint,
  handBaseAngle: number
): { offsetX: number; offsetY: number } {
  const handWorldAngle =
    joint.endX !== undefined && joint.endY !== undefined
      ? (Math.atan2(joint.endY - joint.y, joint.endX - joint.x) * 180) / Math.PI
      : 0;
  const deltaAngle = handWorldAngle - handBaseAngle;
  const rad = (-deltaAngle * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  return {
    offsetX: stageDx * cos - stageDy * sin,
    offsetY: stageDx * sin + stageDy * cos,
  };
}

export function drawPropsLayer(
  ctx: CanvasRenderingContext2D,
  props: PropInstance[] | undefined,
  customAssets: CustomAsset[] | undefined,
  layer: "behind" | "front",
  lighting?: LightingSettings,
  stageJoints?: JointPoint[],
  characters?: CharacterInstance[]
): void {
  if (!props || props.length === 0 || !customAssets || customAssets.length === 0) {
    return;
  }
  const byId = new Map(customAssets.map((a) => [a.id, a]));
  const rad = ((lighting?.angleDeg ?? 135) * Math.PI) / 180;
  const shadowDist = lighting?.shadowDistance ?? 4;
  const shadowBlur = lighting?.shadowBlur ?? 4;
  const shadowOpacity = lighting?.shadowOpacity ?? 0.2;
  const shadowColor = lighting?.shadowColor ?? "#141210";

  const baseM = ctx.getTransform();
  const canvasScale = Math.hypot(baseM.a, baseM.b) || 1;

  for (const rawProp of props) {
    if (rawProp.layer !== layer) continue;
    const prop = resolvePropForStage(rawProp, stageJoints, characters);
    const asset = byId.get(prop.assetId);
    if (!asset) continue;
    const alpha = Math.max(0, Math.min(1, prop.opacity ?? 1));
    if (alpha <= 0.005) continue;

    const canvas = getRenderedAssetCanvas(asset);
    const sx = prop.scale * (prop.scaleX ?? 1) * (prop.flipX ? -1 : 1);
    const sy = prop.scale * (prop.scaleY ?? 1) * (prop.flipY ? -1 : 1);

    ctx.save();
    ctx.translate(prop.x, prop.y);
    if (prop.rotation) ctx.rotate((prop.rotation * Math.PI) / 180);
    ctx.scale(sx, sy);
    ctx.globalAlpha = alpha;

    if (prop.showShadow && shadowOpacity > 0.005 && shadowDist > 0) {
      const invS = Math.max(0.15, Math.abs(prop.scale));
      ctx.shadowColor = hexWithAlpha(shadowColor, shadowOpacity);
      ctx.shadowBlur = (shadowBlur / invS) * canvasScale;
      ctx.shadowOffsetX = Math.cos(rad) * shadowDist * canvasScale;
      ctx.shadowOffsetY = Math.sin(rad) * shadowDist * canvasScale;
    }

    drawImageMipmapped(ctx, canvas, -asset.width / 2, -asset.height / 2, asset.width, asset.height);
    ctx.restore();
  }
}

function hexWithAlpha(hex: string, alpha: number): string {
  const clean = hex.replace("#", "");
  if (clean.length === 6) {
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    return `rgba(${r}, ${g}, ${b}, ${Math.max(0, Math.min(1, alpha)).toFixed(3)})`;
  }
  return `rgba(20, 18, 16, ${Math.max(0, Math.min(1, alpha)).toFixed(3)})`;
}

export function pointToPropLocal(
  prop: PropInstance,
  stageX: number,
  stageY: number
): { x: number; y: number } {
  const dx = stageX - prop.x;
  const dy = stageY - prop.y;
  const rad = (-prop.rotation * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  let lx = dx * cos - dy * sin;
  let ly = dx * sin + dy * cos;
  const sx = Math.max(0.01, Math.abs(prop.scale * (prop.scaleX ?? 1)));
  const sy = Math.max(0.01, Math.abs(prop.scale * (prop.scaleY ?? 1)));
  lx /= sx;
  ly /= sy;
  if (prop.flipX) lx = -lx;
  if (prop.flipY) ly = -ly;
  return { x: lx, y: ly };
}

export function getPropStageCorners(
  prop: PropInstance,
  asset: CustomAsset
): {
  tl: { x: number; y: number };
  tr: { x: number; y: number };
  br: { x: number; y: number };
  bl: { x: number; y: number };
  rotateHandle: { x: number; y: number };
  topMid: { x: number; y: number };
} {
  const hw = (asset.width / 2) * Math.abs(prop.scale * (prop.scaleX ?? 1));
  const hh = (asset.height / 2) * Math.abs(prop.scale * (prop.scaleY ?? 1));
  const rad = (prop.rotation * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const xform = (lx: number, ly: number) => ({
    x: prop.x + lx * cos - ly * sin,
    y: prop.y + lx * sin + ly * cos,
  });
  return {
    tl: xform(-hw, -hh),
    tr: xform(hw, -hh),
    br: xform(hw, hh),
    bl: xform(-hw, hh),
    topMid: xform(0, -hh),
    rotateHandle: xform(0, -hh - 28),
  };
}

export function hitTestPropInstances(
  props: PropInstance[] | undefined,
  customAssets: CustomAsset[] | undefined,
  stageX: number,
  stageY: number,
  layerFilter?: "behind" | "front",
  stageJoints?: JointPoint[],
  characters?: CharacterInstance[]
): PropInstance | null {
  if (!props || !customAssets || props.length === 0) return null;
  const byId = new Map(customAssets.map((a) => [a.id, a]));
  for (let i = props.length - 1; i >= 0; i--) {
    const rawProp = props[i];
    if (rawProp.locked) continue;
    if (layerFilter && rawProp.layer !== layerFilter) continue;
    if ((rawProp.opacity ?? 1) <= 0.01) continue;
    const asset = byId.get(rawProp.assetId);
    if (!asset) continue;
    const prop = resolvePropForStage(rawProp, stageJoints, characters);
    const local = pointToPropLocal(prop, stageX, stageY);
    if (
      Math.abs(local.x) <= asset.width / 2 + 8 &&
      Math.abs(local.y) <= asset.height / 2 + 8
    ) {
      return rawProp;
    }
  }
  return null;
}

let textMeasureCtx: CanvasRenderingContext2D | null = null;

export function measureTextSize(shape: CustomAssetShape): { width: number; height: number } {
  const size = Math.max(8, shape.fontSize ?? 42);
  const weight = shape.fontWeight === "bold" ? "700" : "500";
  const lines = (shape.text ?? "Text").split("\n");
  let maxW = 0;

  if (typeof document !== "undefined") {
    if (!textMeasureCtx) {
      const c = document.createElement("canvas");
      textMeasureCtx = c.getContext("2d");
    }
    if (textMeasureCtx) {
      textMeasureCtx.font = `${weight} ${size}px "Outfit", -apple-system, BlinkMacSystemFont, sans-serif`;
      for (const line of lines) {
        const m = textMeasureCtx.measureText(line || " ");
        if (m.width > maxW) maxW = m.width;
      }
    }
  }

  if (maxW <= 0) {
    const maxLen = Math.max(1, ...lines.map((l) => l.length));
    maxW = maxLen * size * 0.6;
  }

  const strokePad = (shape.stroke && shape.stroke !== "transparent" ? shape.strokeWidth || 0 : 0) * 2;
  return {
    width: Math.max(28, Math.ceil(maxW + 18 + strokePad)),
    height: Math.max(size * 1.2, Math.ceil(lines.length * size * 1.18 + 12 + strokePad)),
  };
}
