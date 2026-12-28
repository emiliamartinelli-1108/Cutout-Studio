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
