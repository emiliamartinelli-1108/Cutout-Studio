import {
  type CustomAsset,
  type CustomAssetKind,
  type CustomAssetShape,
  type LightingSettings,
  type PropInstance,
  STAGE_HEIGHT,
  STAGE_WIDTH,
  VECTOR_TEXTURES,
  type VectorTextureId,
} from "../types/studio";
import { uid } from "./poseDefaults";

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

function sanitizeAsset(asset: CustomAsset): CustomAsset {
  return {
    ...asset,
    shapes: asset.shapes.filter((s) => VALID_VECTOR_KINDS.has(s.kind)),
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

const textureImageCache = new Map<string, { img: HTMLImageElement; loaded: boolean }>();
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
    getTextureImage(tex.id);
  }
}

function getTextureImage(textureId: VectorTextureId | undefined): HTMLImageElement | null {
  if (!textureId || textureId === "none") return null;
  const meta = VECTOR_TEXTURES.find((t) => t.id === textureId);
  if (!meta) return null;
  let entry = textureImageCache.get(meta.id);
  if (!entry) {
    const img = new Image();
    const record = { img, loaded: false };
    img.onload = () => {
      record.loaded = true;
      assetCanvasCache.clear();
      thumbCache.clear();
      assetLoadListeners.forEach((fn) => fn());
    };
    img.src = meta.src;
    textureImageCache.set(meta.id, record);
    entry = record;
  }
  return entry.loaded ? entry.img : null;
}

function hexLuminance(hex: string): number {
  const clean = hex.replace("#", "");
  if (clean.length === 3) {
    const r = parseInt(clean[0] + clean[0], 16);
    const g = parseInt(clean[1] + clean[1], 16);
    const b = parseInt(clean[2] + clean[2], 16);
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }
  if (clean.length === 6) {
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }
  return 128;
}

/**
 * Overlay a neutral uncolored grayscale paper texture inside the current clip region.
 * Uses overlay for midtones, with subtle multiply/screen assist on very light or dark colors
 * so paper grain stays visible on pure white snow AND deep charcoal asphalt without tinting.
 */
function paintTextureOverlayInClip(
  ctx: CanvasRenderingContext2D,
  textureId: VectorTextureId | undefined,
  strength: number,
  scale: number,
  baseColor: string,
  x: number,
  y: number,
  w: number,
  h: number
): void {
  const img = getTextureImage(textureId);
  if (!img) return;
  const alpha = Math.max(0.02, Math.min(1, strength));
  const pattern = ctx.createPattern(img, "repeat");
  if (!pattern) return;

  const s = Math.max(0.25, Math.min(4, scale));
  if (typeof DOMMatrix !== "undefined" && typeof pattern.setTransform === "function") {
    pattern.setTransform(new DOMMatrix().scale(s, s));
  }

  const lum = hexLuminance(baseColor);
  ctx.save();
  ctx.fillStyle = pattern;

  if (lum > 220) {
    // Near-white fills: overlay barely shows, so use gentle multiply paper tooth
    ctx.globalCompositeOperation = "multiply";
    ctx.globalAlpha = alpha * 0.22;
    ctx.fillRect(x, y, w, h);
  } else if (lum < 38) {
    // Near-black fills: overlay barely shows, so add gentle screen fiber grain
    ctx.globalCompositeOperation = "screen";
    ctx.globalAlpha = alpha * 0.22;
    ctx.fillRect(x, y, w, h);
  } else {
    // Midtone colors: neutral #808080 centered grayscale overlay preserves exact hue
    ctx.globalCompositeOperation = "overlay";
    ctx.globalAlpha = alpha * 0.68;
    ctx.fillRect(x, y, w, h);
  }

  ctx.restore();
}

// ---------- Geometry Helpers ----------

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
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const pt of shape.points) {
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

/** Recenter a path-based shape so its points are centered around (shape.x, shape.y). */
export function normalizePathShapeBounds(shape: CustomAssetShape): CustomAssetShape {
  if (!shape.points || shape.points.length === 0) return shape;
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const pt of shape.points) {
    if (pt.x < minX) minX = pt.x;
    if (pt.x > maxX) maxX = pt.x;
    if (pt.y < minY) minY = pt.y;
    if (pt.y > maxY) maxY = pt.y;
  }
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;
  return {
    ...shape,
    x: shape.x + cx,
    y: shape.y + cy,
    width: Math.max(1, maxX - minX),
    height: Math.max(1, maxY - minY),
    points: shape.points.map((pt) => ({ x: pt.x - cx, y: pt.y - cy })),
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

export function hitTestShape(
  shape: CustomAssetShape,
  assetX: number,
  assetY: number,
  tolerance = 8
): boolean {
  const local = pointToShapeLocal(shape, assetX, assetY);
  const halfStroke = Math.max(tolerance, shape.strokeWidth / 2 + 4);

  if (shape.kind === "line" || shape.kind === "brush") {
    const pts = shape.points ?? [];
    if (pts.length === 0) return false;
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
    if (shape.closed && shape.fill !== "transparent" && pointInPolygon(local.x, local.y, pts)) {
      return true;
    }
    const count = shape.closed ? pts.length : pts.length - 1;
    for (let i = 0; i < count; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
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
    if (shape.fill !== "transparent") {
      return norm <= 1 + tolerance / Math.min(rx, ry);
    }
    return Math.abs(norm - 1) * Math.min(rx, ry) <= halfStroke;
  }

  const hw = Math.abs(shape.width) / 2 + tolerance;
  const hh = Math.abs(shape.height) / 2 + tolerance;
  return Math.abs(local.x) <= hw && Math.abs(local.y) <= hh;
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
  const hasFill = Boolean(shape.fill && shape.fill !== "transparent");
  if (!hasFill) return;
  ctx.fillStyle = shape.fill;
  ctx.fill();

  if (shape.textureId && shape.textureId !== "none") {
    ctx.save();
    ctx.clip();
    paintTextureOverlayInClip(
      ctx,
      shape.textureId,
      shape.textureStrength ?? 0.55,
      shape.textureScale ?? 1,
      shape.fill,
      bx,
      by,
      bw,
      bh
    );
    ctx.restore();
  }
}

export function renderShapeToContext(
  ctx: CanvasRenderingContext2D,
  shape: CustomAssetShape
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

  const hasFill = Boolean(shape.fill && shape.fill !== "transparent");
  const hasStroke = Boolean(
    shape.stroke && shape.stroke !== "transparent" && shape.strokeWidth > 0
  );

  switch (shape.kind) {
    case "rect": {
      const w = Math.abs(shape.width);
      const h = Math.abs(shape.height);
      traceRoundedRect(ctx, -w / 2, -h / 2, w, h, shape.cornerRadius ?? 0);
      fillAndTextureCurrentPath(ctx, shape, -w / 2, -h / 2, w, h);
      if (hasStroke) {
        ctx.strokeStyle = shape.stroke;
        ctx.lineWidth = shape.strokeWidth;
        ctx.stroke();
      }
      break;
    }
    case "ellipse": {
      const rx = Math.max(0.5, Math.abs(shape.width) / 2);
      const ry = Math.max(0.5, Math.abs(shape.height) / 2);
      ctx.beginPath();
      ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
      fillAndTextureCurrentPath(ctx, shape, -rx, -ry, rx * 2, ry * 2);
      if (hasStroke) {
        ctx.strokeStyle = shape.stroke;
        ctx.lineWidth = shape.strokeWidth;
        ctx.stroke();
      }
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
      if (hasStroke) {
        ctx.strokeStyle = shape.stroke;
        ctx.lineWidth = shape.strokeWidth;
        ctx.stroke();
      }
      break;
    }
    case "star": {
      const hw = Math.abs(shape.width) / 2;
      const hh = Math.abs(shape.height) / 2;
      traceStarPath(ctx, hw, hh, 5);
      fillAndTextureCurrentPath(ctx, shape, -hw, -hh, hw * 2, hh * 2);
      if (hasStroke) {
        ctx.strokeStyle = shape.stroke;
        ctx.lineWidth = shape.strokeWidth;
        ctx.stroke();
      }
      break;
    }
    case "line": {
      const pts = shape.points ?? [];
      if (pts.length >= 2 && (hasStroke || shape.strokeWidth > 0)) {
        ctx.beginPath();
        ctx.moveTo(pts[0].x, pts[0].y);
        ctx.lineTo(pts[pts.length - 1].x, pts[pts.length - 1].y);
        ctx.strokeStyle = hasStroke ? shape.stroke : shape.fill;
        ctx.lineWidth = Math.max(1, shape.strokeWidth);
        ctx.stroke();
      }
      break;
    }
    case "brush": {
      const pts = shape.points ?? [];
      if (pts.length > 0) {
        traceSmoothPolyline(ctx, pts);
        const col =
          shape.stroke && shape.stroke !== "transparent" ? shape.stroke : shape.fill;
        ctx.strokeStyle = col;
        ctx.lineWidth = Math.max(1, shape.strokeWidth);
        ctx.stroke();
        // If textured, render subtle clipped stroke grain via offscreen mask
        if (shape.textureId && shape.textureId !== "none") {
          const b = getShapeLocalBounds(shape);
          const off = document.createElement("canvas");
          off.width = Math.max(2, Math.ceil(b.width + 8));
          off.height = Math.max(2, Math.ceil(b.height + 8));
          const octx = off.getContext("2d");
          if (octx) {
            octx.translate(-b.minX + 4, -b.minY + 4);
            octx.lineCap = "round";
            octx.lineJoin = "round";
            traceSmoothPolyline(octx, pts);
            octx.strokeStyle = col;
            octx.lineWidth = Math.max(1, shape.strokeWidth);
            octx.stroke();
            octx.globalCompositeOperation = "source-atop";
            paintTextureOverlayInClip(
              octx,
              shape.textureId,
              shape.textureStrength ?? 0.55,
              shape.textureScale ?? 1,
              col,
              b.minX - 4,
              b.minY - 4,
              off.width,
              off.height
            );
            ctx.drawImage(off, b.minX - 4, b.minY - 4);
          }
        }
      }
      break;
    }
    case "polygon": {
      const pts = shape.points ?? [];
      if (pts.length >= 2) {
        ctx.beginPath();
        ctx.moveTo(pts[0].x, pts[0].y);
        for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
        if (shape.closed) ctx.closePath();
        if (shape.closed && hasFill) {
          const b = getShapeLocalBounds(shape);
          fillAndTextureCurrentPath(ctx, shape, b.minX, b.minY, b.width, b.height);
        }
        if (hasStroke) {
          ctx.strokeStyle = shape.stroke;
          ctx.lineWidth = shape.strokeWidth;
          ctx.stroke();
        }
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

      if (hasFill && shape.textureId && shape.textureId !== "none") {
        const b = getShapeLocalBounds(shape);
        const off = document.createElement("canvas");
        off.width = Math.max(4, Math.ceil(b.width + 16));
        off.height = Math.max(4, Math.ceil(b.height + 16));
        const octx = off.getContext("2d");
        if (octx) {
          octx.translate(off.width / 2, off.height / 2);
          octx.font = ctx.font;
          octx.textAlign = "center";
          octx.textBaseline = "middle";
          octx.fillStyle = shape.fill;
          for (let i = 0; i < lines.length; i++) {
            octx.fillText(lines[i], 0, startY + i * lineHeight);
          }
          octx.globalCompositeOperation = "source-atop";
          paintTextureOverlayInClip(
            octx,
            shape.textureId,
            shape.textureStrength ?? 0.55,
            shape.textureScale ?? 1,
            shape.fill,
            -off.width / 2,
            -off.height / 2,
            off.width,
            off.height
          );
          if (hasStroke) {
            ctx.strokeStyle = shape.stroke;
            ctx.lineWidth = shape.strokeWidth;
            for (let i = 0; i < lines.length; i++) {
              ctx.strokeText(lines[i], 0, startY + i * lineHeight);
            }
          }
          ctx.drawImage(off, -off.width / 2, -off.height / 2);
          break;
        }
      }

      for (let i = 0; i < lines.length; i++) {
        const ly = startY + i * lineHeight;
        if (hasStroke) {
          ctx.strokeStyle = shape.stroke;
          ctx.lineWidth = shape.strokeWidth;
          ctx.strokeText(lines[i], 0, ly);
        }
        if (hasFill) {
          ctx.fillStyle = shape.fill;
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
  targetCanvas?: HTMLCanvasElement
): HTMLCanvasElement {
  const canvas = targetCanvas ?? document.createElement("canvas");
  if (canvas.width !== asset.width) canvas.width = asset.width;
  if (canvas.height !== asset.height) canvas.height = asset.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;

  ctx.clearRect(0, 0, canvas.width, canvas.height);

  if (asset.backgroundColor && asset.backgroundColor !== "transparent") {
    ctx.fillStyle = asset.backgroundColor;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    if (asset.backgroundTextureId && asset.backgroundTextureId !== "none") {
      paintTextureOverlayInClip(
        ctx,
        asset.backgroundTextureId,
        asset.backgroundTextureStrength ?? 0.55,
        asset.backgroundTextureScale ?? 1,
        asset.backgroundColor,
        0,
        0,
        canvas.width,
        canvas.height
      );
    }
  }

  for (const shape of asset.shapes) {
    renderShapeToContext(ctx, shape);
  }
  return canvas;
}

const assetCanvasCache = new Map<string, { updatedAt: number; canvas: HTMLCanvasElement }>();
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
  const cached = assetCanvasCache.get(asset.id);
  if (
    cached &&
    cached.updatedAt === asset.updatedAt &&
    cached.canvas.width === asset.width &&
    cached.canvas.height === asset.height
  ) {
    return cached.canvas;
  }
  const canvas = renderAssetToCanvas(asset);
  if (assetCanvasCache.size >= MAX_CACHED_CANVASES) {
    const firstKey = assetCanvasCache.keys().next().value;
    if (firstKey) assetCanvasCache.delete(firstKey);
  }
  assetCanvasCache.set(asset.id, { updatedAt: asset.updatedAt, canvas });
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

export function drawPropsLayer(
  ctx: CanvasRenderingContext2D,
  props: PropInstance[] | undefined,
  customAssets: CustomAsset[] | undefined,
  layer: "behind" | "front",
  lighting?: LightingSettings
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

  for (const prop of props) {
    if (prop.layer !== layer) continue;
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
      ctx.shadowBlur = shadowBlur / invS;
      ctx.shadowOffsetX = Math.cos(rad) * shadowDist;
      ctx.shadowOffsetY = Math.sin(rad) * shadowDist;
    }

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(canvas, -asset.width / 2, -asset.height / 2);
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
  layerFilter?: "behind" | "front"
): PropInstance | null {
  if (!props || !customAssets || props.length === 0) return null;
  const byId = new Map(customAssets.map((a) => [a.id, a]));
  for (let i = props.length - 1; i >= 0; i--) {
    const prop = props[i];
    if (prop.locked) continue;
    if (layerFilter && prop.layer !== layerFilter) continue;
    if ((prop.opacity ?? 1) <= 0.01) continue;
    const asset = byId.get(prop.assetId);
    if (!asset) continue;
    const local = pointToPropLocal(prop, stageX, stageY);
    if (
      Math.abs(local.x) <= asset.width / 2 + 8 &&
      Math.abs(local.y) <= asset.height / 2 + 8
    ) {
      return prop;
    }
  }
  return null;
}

export function measureTextSize(shape: CustomAssetShape): { width: number; height: number } {
  const size = Math.max(8, shape.fontSize ?? 42);
  const lines = (shape.text ?? "Text").split("\n");
  const maxLen = Math.max(1, ...lines.map((l) => l.length));
  return {
    width: Math.max(36, maxLen * size * 0.62 + 16),
    height: Math.max(size * 1.2, lines.length * size * 1.18 + 12),
  };
}
