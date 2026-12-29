import {
  SPRITE_RECTS,
  SPRITE_SHEET_URLS,
  type SpriteRect,
  type SpriteSheetKey,
} from "../data/cartmanSprites";
import {
  STAN_SPRITE_RECTS,
  STAN_SPRITE_SHEET_URLS,
} from "../data/stanSprites";
import {
  KYLE_SPRITE_RECTS,
  KYLE_SPRITE_SHEET_URLS,
} from "../data/kyleSprites";
import {
  KENNY_SPRITE_RECTS,
  KENNY_SPRITE_SHEET_URLS,
} from "../data/kennySprites";
import {
  CHEF_SPRITE_RECTS,
  CHEF_SPRITE_SHEET_URLS,
} from "../data/chefSprites";
import { type CharacterId } from "../types/studio";

export interface LoadedSprite {
  canvas: HTMLCanvasElement;
  w: number;
  h: number;
  rect: SpriteRect;
}

const CHARACTER_SHEET_URLS: Record<CharacterId, Partial<Record<SpriteSheetKey, string>>> = {
  cartman: SPRITE_SHEET_URLS,
  stan: STAN_SPRITE_SHEET_URLS,
  kyle: KYLE_SPRITE_SHEET_URLS,
  kenny: KENNY_SPRITE_SHEET_URLS,
  chef: CHEF_SPRITE_SHEET_URLS,
};

const CHARACTER_SHEET_RECTS: Record<CharacterId, Partial<Record<SpriteSheetKey, SpriteRect[]>>> = {
  cartman: SPRITE_RECTS,
  stan: STAN_SPRITE_RECTS,
  kyle: KYLE_SPRITE_RECTS,
  kenny: KENNY_SPRITE_RECTS,
  chef: CHEF_SPRITE_RECTS,
};

/**
 * Logical display scale per character sprite sheet.
 * Chef's 4000x4000 sheets are 2x density relative to the original 2000x2000 rig coordinates,
 * so we retain the full 4000x4000 pixels on `sprite.canvas` and scale logical `w`/`h` by 0.5.
 */
const CHARACTER_SPRITE_SCALES: Partial<Record<CharacterId, number>> = {
  chef: 0.5,
};

export function getCharacterRects(
  sheet: SpriteSheetKey,
  characterId: CharacterId = "cartman"
): SpriteRect[] {
  return CHARACTER_SHEET_RECTS[characterId]?.[sheet] ?? [];
}

export class SpriteAtlas {
  private sheets: Map<string, HTMLImageElement> = new Map();
  private cache: Map<string, LoadedSprite> = new Map();
  private thumbCache: Map<string, string> = new Map();
  private loaded = false;
  private loadPromise: Promise<void> | null = null;

  public async loadAll(): Promise<void> {
    if (this.loaded) return;
    if (this.loadPromise) return this.loadPromise;

    const entries: Array<{ charId: CharacterId; key: SpriteSheetKey; url: string }> = [];
    for (const charId of ["cartman", "stan", "kyle", "kenny", "chef"] as CharacterId[]) {
      const urls = CHARACTER_SHEET_URLS[charId];
      for (const [key, url] of Object.entries(urls) as Array<[SpriteSheetKey, string | undefined]>) {
        if (url) entries.push({ charId, key, url });
      }
    }

    this.loadPromise = Promise.all(
      entries.map(
        ({ charId, key, url }) =>
          new Promise<void>((resolve, reject) => {
            const img = new Image();
            img.crossOrigin = "anonymous";
            img.onload = () => {
              this.sheets.set(`${charId}:${key}`, img);
              resolve();
            };
            img.onerror = () =>
              reject(new Error(`Failed to load sprite sheet: ${charId}/${key}`));
            img.src = url;
          })
      )
    ).then(() => {
      // Pre-slice all sprites into individual offscreen canvases for 60fps rendering
      for (const { charId, key } of entries) {
        const rects = getCharacterRects(key, charId);
        for (let i = 0; i < rects.length; i++) {
          this.getSprite(key, i, charId);
        }
      }
      this.loaded = true;
    });

    return this.loadPromise;
  }

  public isLoaded(): boolean {
    return this.loaded;
  }

  public getSprite(
    sheet: SpriteSheetKey,
    index: number,
    characterId: CharacterId = "cartman"
  ): LoadedSprite | null {
    const rects = getCharacterRects(sheet, characterId);
    if (!rects || rects.length === 0) return null;
    const clampedIdx = ((index % rects.length) + rects.length) % rects.length;
    const cacheKey = `${characterId}:${sheet}:${clampedIdx}`;
    const existing = this.cache.get(cacheKey);
    if (existing) return existing;

    const img = this.sheets.get(`${characterId}:${sheet}`);
    if (!img) return null;
    const rect = rects[clampedIdx];
    const displayScale = CHARACTER_SPRITE_SCALES[characterId] ?? 1;
    const pad = Math.max(2, Math.round(2 / displayScale));
    const canvas = document.createElement("canvas");
    canvas.width = rect.w + pad * 2;
    canvas.height = rect.h + pad * 2;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;

    ctx.drawImage(
      img,
      rect.x,
      rect.y,
      rect.w,
      rect.h,
      pad,
      pad,
      rect.w,
      rect.h
    );

    const sprite: LoadedSprite = {
      canvas,
      w: canvas.width * displayScale,
      h: canvas.height * displayScale,
      rect,
    };
    this.cache.set(cacheKey, sprite);
    return sprite;
  }

  public getThumbnail(
    sheet: SpriteSheetKey,
    index: number,
    characterId: CharacterId = "cartman"
  ): string {
    const cacheKey = `${characterId}:${sheet}:${index}`;
    const existing = this.thumbCache.get(cacheKey);
    if (existing) return existing;

    const sprite = this.getSprite(sheet, index, characterId);
    if (!sprite) return "";

    const maxSize = 84;
    const scale = Math.min(maxSize / sprite.w, maxSize / sprite.h, 1.8);
    const canvas = document.createElement("canvas");
    canvas.width = maxSize;
    canvas.height = maxSize;
    const ctx = canvas.getContext("2d");
    if (!ctx) return "";

    const dw = sprite.w * scale;
    const dh = sprite.h * scale;
    ctx.drawImage(sprite.canvas, (maxSize - dw) / 2, (maxSize - dh) / 2, dw, dh);

    const url = canvas.toDataURL("image/png");
    this.thumbCache.set(cacheKey, url);
    return url;
  }
}

export const spriteAtlas = new SpriteAtlas();

const mipmapChainCache = new WeakMap<HTMLCanvasElement, HTMLCanvasElement[]>();

function getOrBuildMipLevel(
  source: HTMLCanvasElement,
  targetW: number,
  targetH: number
): HTMLCanvasElement {
  const safeTargetW = Math.max(1, targetW);
  const safeTargetH = Math.max(1, targetH);

  // Fast path: skip mipmapping when source is <= 2.2x destination size so thin outlines stay pristine
  if (source.width <= safeTargetW * 2.2 && source.height <= safeTargetH * 2.2) {
    return source;
  }

  let chain = mipmapChainCache.get(source);
  if (!chain) {
    chain = [source];
    mipmapChainCache.set(source, chain);
  }

  let chosen = chain[0];
  for (let i = 1; i < chain.length; i++) {
    const lvl = chain[i];
    if (lvl.width >= safeTargetW && lvl.height >= safeTargetH) {
      chosen = lvl;
    } else {
      break;
    }
  }

  // Generate additional halved levels lazily until ratio is <= 2.2x
  while (chosen.width > safeTargetW * 2.2 || chosen.height > safeTargetH * 2.2) {
    const nextW = Math.max(1, Math.ceil(chosen.width / 2));
    const nextH = Math.max(1, Math.ceil(chosen.height / 2));
    if (nextW < 16 || nextH < 16) break;
    if (nextW < safeTargetW && nextH < safeTargetH) break;

    const existingIdx = chain.indexOf(chosen) + 1;
    let next = chain[existingIdx];
    if (!next) {
      next = document.createElement("canvas");
      next.width = nextW;
      next.height = nextH;
      const nctx = next.getContext("2d");
      if (!nctx) break;
      // Use bilinear ("medium") for exact 2x halving so zero negative-lobe ringing halos form on ink lines
      nctx.imageSmoothingEnabled = true;
      nctx.imageSmoothingQuality = "medium";
      nctx.drawImage(chosen, 0, 0, nextW, nextH);
      chain.push(next);
    }
    chosen = next;
  }

  return chosen;
}

/**
 * Draws a canvas sprite/asset with progressive 2x mipmap downsampling so Canvas 2D
 * never crushes high-res sprites (e.g. 2000px-4000px sheets) by >2x in one bilinear pass.
 */
export function drawImageMipmapped(
  ctx: CanvasRenderingContext2D,
  source: HTMLCanvasElement,
  dx: number,
  dy: number,
  dw: number,
  dh: number
): void {
  const m = ctx.getTransform();
  const devScaleX = Math.hypot(m.a, m.b) || 1;
  const devScaleY = Math.hypot(m.c, m.d) || 1;
  const targetW = Math.abs(dw) * devScaleX;
  const targetH = Math.abs(dh) * devScaleY;

  const mip = getOrBuildMipLevel(source, targetW, targetH);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(mip, dx, dy, dw, dh);
}

