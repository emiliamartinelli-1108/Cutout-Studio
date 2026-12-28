import {
  type CharacterId,
  type CharacterPose,
  type ColorZoneId,
  type PartColorMap,
  type PartId,
} from "../types/studio";
import { type SpriteSheetKey } from "../data/cartmanSprites";
import {
  STAN_BARE_HAND_INDICES,
  STAN_EYE_CLOSED_LID_INDICES,
  STAN_EYE_HALF_LID_INDICES,
  STAN_EYE_LINE_ONLY_INDICES,
} from "../data/stanSprites";
import {
  KYLE_BARE_HAND_INDICES,
  KYLE_EYE_CLOSED_LID_INDICES,
  KYLE_EYE_HALF_LID_INDICES,
  KYLE_EYE_LINE_ONLY_INDICES,
} from "../data/kyleSprites";
import {
  KENNY_BARE_HAND_INDICES,
  KENNY_EYE_CLOSED_LID_INDICES,
  KENNY_EYE_HALF_LID_INDICES,
  KENNY_EYE_LINE_ONLY_INDICES,
} from "../data/kennySprites";
import {
  CHEF_EYE_CLOSED_LID_INDICES,
  CHEF_EYE_HALF_LID_INDICES,
  CHEF_EYE_LINE_ONLY_INDICES,
} from "../data/chefSprites";
import { type LoadedSprite } from "./spriteAtlas";

export interface ColorZoneDef {
  id: ColorZoneId;
  label: string;
  defaultHex: string;
  /** Suggested palette family when this zone is focused */
  defaultPalette?: string;
}

export const DEFAULT_PART_COLORS: Record<ColorZoneId, string> = {
  hatBody: "#4eb8c1",
  hatBrim: "#f8e010",
  hatPom: "#f8e010",
  collar: "#d82043",
  skin: "#f8d8b8",
  coat: "#d82242",
  pants: "#704230",
  shoes: "#362e34",
  sleeveL: "#d82242",
  sleeveR: "#d82242",
  handL: "#f8e010",
  handR: "#f8e010",
  eyeWhite: "#f8f8f8",
  eyePupil: "#1a1a1a",
  leftBrow: "#222020",
  rightBrow: "#222020",
  mouth: "#221e20",
};

export const STAN_DEFAULT_PART_COLORS: Record<ColorZoneId, string> = {
  hatBody: "#4f64a0",
  hatBrim: "#d82043",
  hatPom: "#d82043",
  collar: "#d82043",
  skin: "#ffdeb7",
  coat: "#9d5f54",
  pants: "#4f64a0",
  shoes: "#2d242c",
  sleeveL: "#9d5f54",
  sleeveR: "#9d5f54",
  handL: "#d82043",
  handR: "#d82043",
  eyeWhite: "#f8f8f8",
  eyePupil: "#1a1a1a",
  leftBrow: "#222020",
  rightBrow: "#222020",
  mouth: "#221e20",
};

export const KYLE_DEFAULT_PART_COLORS: Record<ColorZoneId, string> = {
  hatBody: "#52c427",
  hatBrim: "#239c39",
  hatPom: "#239c39",
  collar: "#239c39",
  skin: "#ffdeb7",
  coat: "#fb5c13",
  pants: "#3c665c",
  shoes: "#2d242c",
  sleeveL: "#fb5c12",
  sleeveR: "#fb5c12",
  handL: "#55c825",
  handR: "#55c825",
  eyeWhite: "#f8f8f8",
  eyePupil: "#1a1a1a",
  leftBrow: "#222020",
  rightBrow: "#222020",
  mouth: "#221e20",
};

export const KENNY_DEFAULT_PART_COLORS: Record<ColorZoneId, string> = {
  hatBody: "#ff6117",
  hatBrim: "#724232",
  hatPom: "#724232",
  collar: "#724232",
  skin: "#ffdeb7",
  coat: "#ff6017",
  pants: "#ff6017",
  shoes: "#2c232b",
  sleeveL: "#fe6017",
  sleeveR: "#fe6017",
  handL: "#714231",
  handR: "#714231",
  eyeWhite: "#f8f8f8",
  eyePupil: "#1a1a1a",
  leftBrow: "#222020",
  rightBrow: "#222020",
  mouth: "#221e20",
};

export const CHEF_DEFAULT_PART_COLORS: Record<ColorZoneId, string> = {
  hatBody: "#ffffff",
  hatBrim: "#2b232b",
  hatPom: "#a1a1a1",
  collar: "#ffffff",
  skin: "#705c4d",
  coat: "#d82044",
  pants: "#4f64a0",
  shoes: "#2b232a",
  sleeveL: "#d72043",
  sleeveR: "#d72043",
  handL: "#705c4d",
  handR: "#705c4d",
  eyeWhite: "#f8f8f8",
  eyePupil: "#1a1a1a",
  leftBrow: "#222020",
  rightBrow: "#222020",
  mouth: "#221e20",
};

export function getDefaultPartColors(characterId: CharacterId = "cartman"): Record<ColorZoneId, string> {
  if (characterId === "stan") return STAN_DEFAULT_PART_COLORS;
  if (characterId === "kyle") return KYLE_DEFAULT_PART_COLORS;
  if (characterId === "kenny") return KENNY_DEFAULT_PART_COLORS;
  if (characterId === "chef") return CHEF_DEFAULT_PART_COLORS;
  return DEFAULT_PART_COLORS;
}

// Exact sprite classification verified directly against Cartman sprite sheets
export const BARE_HAND_INDICES = new Set<number>([1, 3, 5, 7, 9, 10, 13, 14, 15, 19]);
export const EYE_CLOSED_LID_INDICES = new Set<number>([0, 1, 30, 31]);
export const EYE_HALF_LID_INDICES = new Set<number>([
  2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 32, 33, 34, 35, 36, 37,
]);
export const EYE_LINE_ONLY_INDICES = new Set<number>([
  50, 51, 52, 53, 54, 55, 56, 57, 58, 59,
]);

export const PART_COLOR_ZONES: Partial<Record<PartId, ColorZoneDef[]>> = {
  head: [
    { id: "hatBody", label: "Hat Body", defaultHex: DEFAULT_PART_COLORS.hatBody, defaultPalette: "greens" },
    { id: "hatBrim", label: "Hat Brim", defaultHex: DEFAULT_PART_COLORS.hatBrim, defaultPalette: "yellows" },
    { id: "hatPom", label: "Pom-Pom", defaultHex: DEFAULT_PART_COLORS.hatPom, defaultPalette: "yellows" },
    { id: "skin", label: "Skin", defaultHex: DEFAULT_PART_COLORS.skin, defaultPalette: "skin" },
  ],
  torso: [
    { id: "coat", label: "Parka Coat", defaultHex: DEFAULT_PART_COLORS.coat, defaultPalette: "warm" },
  ],
  crossedArms: [
    { id: "coat", label: "Sleeves", defaultHex: DEFAULT_PART_COLORS.coat, defaultPalette: "warm" },
    { id: "handL", label: "Gloves", defaultHex: DEFAULT_PART_COLORS.handL, defaultPalette: "yellows" },
  ],
  legs: [
    { id: "pants", label: "Pants", defaultHex: DEFAULT_PART_COLORS.pants, defaultPalette: "yellows" },
    { id: "shoes", label: "Shoes", defaultHex: DEFAULT_PART_COLORS.shoes, defaultPalette: "neutrals" },
  ],
  leftArm: [
    { id: "sleeveL", label: "Sleeve", defaultHex: DEFAULT_PART_COLORS.sleeveL, defaultPalette: "warm" },
  ],
  rightArm: [
    { id: "sleeveR", label: "Sleeve", defaultHex: DEFAULT_PART_COLORS.sleeveR, defaultPalette: "warm" },
  ],
  leftHand: [
    { id: "handL", label: "Mitten", defaultHex: DEFAULT_PART_COLORS.handL, defaultPalette: "yellows" },
  ],
  rightHand: [
    { id: "handR", label: "Mitten", defaultHex: DEFAULT_PART_COLORS.handR, defaultPalette: "yellows" },
  ],
  eyes: [
    { id: "eyeWhite", label: "Eye White", defaultHex: DEFAULT_PART_COLORS.eyeWhite, defaultPalette: "neutrals" },
    { id: "eyePupil", label: "Pupil", defaultHex: DEFAULT_PART_COLORS.eyePupil, defaultPalette: "neutrals" },
  ],
  leftBrow: [
    { id: "leftBrow", label: "Brow Color", defaultHex: DEFAULT_PART_COLORS.leftBrow, defaultPalette: "neutrals" },
  ],
  rightBrow: [
    { id: "rightBrow", label: "Brow Color", defaultHex: DEFAULT_PART_COLORS.rightBrow, defaultPalette: "neutrals" },
  ],
  mouth: [
    { id: "mouth", label: "Mouth Color", defaultHex: DEFAULT_PART_COLORS.mouth, defaultPalette: "neutrals" },
  ],
};

/**
 * Returns ONLY the color zones that actually appear on the currently selected sprite.
 */
export function getColorZonesForPart(
  part: PartId,
  pose?: CharacterPose | null,
  characterId: CharacterId = "cartman"
): ColorZoneDef[] {
  const defs = getDefaultPartColors(characterId);
  const isStan = characterId === "stan";

  if (isStan) {
    if (part === "head") {
      return [
        { id: "skin", label: "Head Skin", defaultHex: defs.skin, defaultPalette: "skin" },
      ];
    }
    if (part === "hat") {
      return [
        { id: "hatBody", label: "Hat Body", defaultHex: defs.hatBody, defaultPalette: "blues" },
        { id: "hatBrim", label: "Hat Brim", defaultHex: defs.hatBrim, defaultPalette: "warm" },
        { id: "hatPom", label: "Pom-Pom", defaultHex: defs.hatPom, defaultPalette: "warm" },
      ];
    }
    if (part === "collar") {
      return [
        { id: "collar", label: "Collar", defaultHex: defs.collar, defaultPalette: "warm" },
      ];
    }
    if (part === "torso") {
      const idx = pose?.torso.spriteIndex ?? 0;
      if (idx === 3) {
        return [
          { id: "coat", label: "Sleeves", defaultHex: defs.coat, defaultPalette: "yellows" },
          { id: "handL", label: "Mittens", defaultHex: defs.handL, defaultPalette: "warm" },
        ];
      }
      if (idx === 4) {
        return [
          { id: "coat", label: "Sleeves", defaultHex: defs.coat, defaultPalette: "yellows" },
          { id: "skin", label: "Hands Skin", defaultHex: defs.skin, defaultPalette: "skin" },
        ];
      }
      return [{ id: "coat", label: "Jacket", defaultHex: defs.coat, defaultPalette: "yellows" }];
    }
    if (part === "crossedArms") {
      const isBare = pose?.crossedArms.spriteIndex === 4;
      return [
        { id: "coat", label: "Sleeves", defaultHex: defs.coat, defaultPalette: "yellows" },
        isBare
          ? { id: "skin", label: "Hands Skin", defaultHex: defs.skin, defaultPalette: "skin" }
          : { id: "handL", label: "Mittens", defaultHex: defs.handL, defaultPalette: "warm" },
      ];
    }
    if (part === "legs") {
      const idx = pose?.legs.spriteIndex ?? 4;
      const hasShoes = idx === 2 || idx === 3 || idx === 4 || idx === 5 || idx === 6 || Boolean(pose?.frontShoes?.enabled);
      return hasShoes
        ? [
            { id: "pants", label: "Pants", defaultHex: defs.pants, defaultPalette: "blues" },
            { id: "shoes", label: "Shoes", defaultHex: defs.shoes, defaultPalette: "neutrals" },
          ]
        : [{ id: "pants", label: "Pants", defaultHex: defs.pants, defaultPalette: "blues" }];
    }
    if (part === "leftArm") {
      return [{ id: "sleeveL", label: "Sleeve", defaultHex: defs.sleeveL, defaultPalette: "yellows" }];
    }
    if (part === "rightArm") {
      return [{ id: "sleeveR", label: "Sleeve", defaultHex: defs.sleeveR, defaultPalette: "yellows" }];
    }
    if (part === "leftHand") {
      return pose && STAN_BARE_HAND_INDICES.has(pose.leftHand.spriteIndex)
        ? [{ id: "skin", label: "Hand Skin", defaultHex: defs.skin, defaultPalette: "skin" }]
        : [{ id: "handL", label: "Mitten", defaultHex: defs.handL, defaultPalette: "warm" }];
    }
    if (part === "rightHand") {
      return pose && STAN_BARE_HAND_INDICES.has(pose.rightHand.spriteIndex)
        ? [{ id: "skin", label: "Hand Skin", defaultHex: defs.skin, defaultPalette: "skin" }]
        : [{ id: "handR", label: "Mitten", defaultHex: defs.handR, defaultPalette: "warm" }];
    }
    if (part === "eyes") {
      const idx = pose?.eyes.spriteIndex ?? 12;
      if (STAN_EYE_LINE_ONLY_INDICES.has(idx)) {
        return [{ id: "eyePupil", label: "Eye Line", defaultHex: defs.eyePupil, defaultPalette: "neutrals" }];
      }
      if (STAN_EYE_CLOSED_LID_INDICES.has(idx)) {
        return [
          { id: "skin", label: "Eyelid Skin", defaultHex: defs.skin, defaultPalette: "skin" },
          { id: "eyePupil", label: "Crease Line", defaultHex: defs.eyePupil, defaultPalette: "neutrals" },
        ];
      }
      if (STAN_EYE_HALF_LID_INDICES.has(idx)) {
        return [
          { id: "skin", label: "Eyelid Skin", defaultHex: defs.skin, defaultPalette: "skin" },
          { id: "eyeWhite", label: "Eye White", defaultHex: defs.eyeWhite, defaultPalette: "neutrals" },
          { id: "eyePupil", label: "Pupil", defaultHex: defs.eyePupil, defaultPalette: "neutrals" },
        ];
      }
      return [
        { id: "eyeWhite", label: "Eye White", defaultHex: defs.eyeWhite, defaultPalette: "neutrals" },
        { id: "eyePupil", label: "Pupil", defaultHex: defs.eyePupil, defaultPalette: "neutrals" },
      ];
    }
    return PART_COLOR_ZONES[part] ?? [];
  }

  const isKyle = characterId === "kyle";

  if (isKyle) {
    if (part === "head") {
      return [
        { id: "hatBody", label: "Hat Body", defaultHex: defs.hatBody, defaultPalette: "greens" },
        { id: "hatBrim", label: "Hat Brim", defaultHex: defs.hatBrim, defaultPalette: "greens" },
        { id: "skin", label: "Head Skin", defaultHex: defs.skin, defaultPalette: "skin" },
      ];
    }
    if (part === "collar") {
      return [{ id: "collar", label: "Collar", defaultHex: defs.collar, defaultPalette: "greens" }];
    }
    if (part === "torso") {
      const idx = pose?.torso.spriteIndex ?? 2;
      if (idx === 3) {
        return [
          { id: "coat", label: "Sleeves", defaultHex: defs.coat, defaultPalette: "warm" },
          { id: "handL", label: "Mittens", defaultHex: defs.handL, defaultPalette: "greens" },
        ];
      }
      if (idx === 4) {
        return [
          { id: "coat", label: "Sleeves", defaultHex: defs.coat, defaultPalette: "warm" },
          { id: "skin", label: "Hands Skin", defaultHex: defs.skin, defaultPalette: "skin" },
        ];
      }
      return [{ id: "coat", label: "Jacket", defaultHex: defs.coat, defaultPalette: "warm" }];
    }
    if (part === "crossedArms") {
      const isBare = pose?.crossedArms.spriteIndex === 4;
      return [
        { id: "coat", label: "Sleeves", defaultHex: defs.coat, defaultPalette: "warm" },
        isBare
          ? { id: "skin", label: "Hands Skin", defaultHex: defs.skin, defaultPalette: "skin" }
          : { id: "handL", label: "Mittens", defaultHex: defs.handL, defaultPalette: "greens" },
      ];
    }
    if (part === "legs") {
      const idx = pose?.legs.spriteIndex ?? 5;
      const hasShoes = idx === 2 || idx === 3 || idx === 4 || idx === 5 || Boolean(pose?.frontShoes?.enabled);
      return hasShoes
        ? [
            { id: "pants", label: "Pants", defaultHex: defs.pants, defaultPalette: "greens" },
            { id: "shoes", label: "Shoes", defaultHex: defs.shoes, defaultPalette: "neutrals" },
          ]
        : [{ id: "pants", label: "Pants", defaultHex: defs.pants, defaultPalette: "greens" }];
    }
    if (part === "leftArm") {
      return [{ id: "sleeveL", label: "Sleeve", defaultHex: defs.sleeveL, defaultPalette: "warm" }];
    }
    if (part === "rightArm") {
      return [{ id: "sleeveR", label: "Sleeve", defaultHex: defs.sleeveR, defaultPalette: "warm" }];
    }
    if (part === "leftHand") {
      return pose && KYLE_BARE_HAND_INDICES.has(pose.leftHand.spriteIndex)
        ? [{ id: "skin", label: "Hand Skin", defaultHex: defs.skin, defaultPalette: "skin" }]
        : [{ id: "handL", label: "Mitten", defaultHex: defs.handL, defaultPalette: "greens" }];
    }
    if (part === "rightHand") {
      return pose && KYLE_BARE_HAND_INDICES.has(pose.rightHand.spriteIndex)
        ? [{ id: "skin", label: "Hand Skin", defaultHex: defs.skin, defaultPalette: "skin" }]
        : [{ id: "handR", label: "Mitten", defaultHex: defs.handR, defaultPalette: "greens" }];
    }
    if (part === "eyes") {
      const idx = pose?.eyes.spriteIndex ?? 12;
      if (KYLE_EYE_LINE_ONLY_INDICES.has(idx)) {
        return [{ id: "eyePupil", label: "Eye Line", defaultHex: defs.eyePupil, defaultPalette: "neutrals" }];
      }
      if (KYLE_EYE_CLOSED_LID_INDICES.has(idx)) {
        return [
          { id: "skin", label: "Eyelid Skin", defaultHex: defs.skin, defaultPalette: "skin" },
          { id: "eyePupil", label: "Crease Line", defaultHex: defs.eyePupil, defaultPalette: "neutrals" },
        ];
      }
      if (KYLE_EYE_HALF_LID_INDICES.has(idx)) {
        return [
          { id: "skin", label: "Eyelid Skin", defaultHex: defs.skin, defaultPalette: "skin" },
          { id: "eyeWhite", label: "Eye White", defaultHex: defs.eyeWhite, defaultPalette: "neutrals" },
          { id: "eyePupil", label: "Pupil", defaultHex: defs.eyePupil, defaultPalette: "neutrals" },
        ];
      }
      return [
        { id: "eyeWhite", label: "Eye White", defaultHex: defs.eyeWhite, defaultPalette: "neutrals" },
        { id: "eyePupil", label: "Pupil", defaultHex: defs.eyePupil, defaultPalette: "neutrals" },
      ];
    }
    return PART_COLOR_ZONES[part] ?? [];
  }

  const isKenny = characterId === "kenny";

  if (isKenny) {
    if (part === "head") {
      const idx = pose?.head.spriteIndex ?? 0;
      if (idx === 1) {
        return [{ id: "hatBody", label: "Parka Hood", defaultHex: defs.hatBody, defaultPalette: "warm" }];
      }
      if (idx === 2) {
        return [
          { id: "hatBody", label: "Parka Hood", defaultHex: defs.hatBody, defaultPalette: "warm" },
          { id: "hatBrim", label: "Hood Fur", defaultHex: defs.hatBrim, defaultPalette: "yellows" },
        ];
      }
      return [
        { id: "hatBody", label: "Parka Hood", defaultHex: defs.hatBody, defaultPalette: "warm" },
        { id: "skin", label: "Face Skin", defaultHex: defs.skin, defaultPalette: "skin" },
      ];
    }
    if (part === "hat") {
      return [{ id: "hatBrim", label: "Hood Fur", defaultHex: defs.hatBrim, defaultPalette: "yellows" }];
    }
    if (part === "torso") {
      const idx = pose?.torso.spriteIndex ?? 2;
      if (idx === 3) {
        return [
          { id: "coat", label: "Sleeves", defaultHex: defs.coat, defaultPalette: "warm" },
          { id: "handL", label: "Mittens", defaultHex: defs.handL, defaultPalette: "yellows" },
        ];
      }
      if (idx === 4) {
        return [
          { id: "coat", label: "Sleeves", defaultHex: defs.coat, defaultPalette: "warm" },
          { id: "skin", label: "Hands Skin", defaultHex: defs.skin, defaultPalette: "skin" },
        ];
      }
      return [{ id: "coat", label: "Parka Coat", defaultHex: defs.coat, defaultPalette: "warm" }];
    }
    if (part === "crossedArms") {
      const isBare = pose?.crossedArms.spriteIndex === 4;
      return [
        { id: "coat", label: "Sleeves", defaultHex: defs.coat, defaultPalette: "warm" },
        isBare
          ? { id: "skin", label: "Hands Skin", defaultHex: defs.skin, defaultPalette: "skin" }
          : { id: "handL", label: "Mittens", defaultHex: defs.handL, defaultPalette: "yellows" },
      ];
    }
    if (part === "legs") {
      const idx = pose?.legs.spriteIndex ?? 5;
      const hasShoes = idx === 2 || idx === 3 || idx === 5 || Boolean(pose?.frontShoes?.enabled);
      return hasShoes
        ? [
            { id: "pants", label: "Pants", defaultHex: defs.pants, defaultPalette: "warm" },
            { id: "shoes", label: "Shoes", defaultHex: defs.shoes, defaultPalette: "neutrals" },
          ]
        : [{ id: "pants", label: "Pants", defaultHex: defs.pants, defaultPalette: "warm" }];
    }
    if (part === "leftArm") {
      return [{ id: "sleeveL", label: "Sleeve", defaultHex: defs.sleeveL, defaultPalette: "warm" }];
    }
    if (part === "rightArm") {
      return [{ id: "sleeveR", label: "Sleeve", defaultHex: defs.sleeveR, defaultPalette: "warm" }];
    }
    if (part === "leftHand") {
      return pose && KENNY_BARE_HAND_INDICES.has(pose.leftHand.spriteIndex)
        ? [{ id: "skin", label: "Hand Skin", defaultHex: defs.skin, defaultPalette: "skin" }]
        : [{ id: "handL", label: "Mitten", defaultHex: defs.handL, defaultPalette: "yellows" }];
    }
    if (part === "rightHand") {
      return pose && KENNY_BARE_HAND_INDICES.has(pose.rightHand.spriteIndex)
        ? [{ id: "skin", label: "Hand Skin", defaultHex: defs.skin, defaultPalette: "skin" }]
        : [{ id: "handR", label: "Mitten", defaultHex: defs.handR, defaultPalette: "yellows" }];
    }
    if (part === "eyes") {
      const idx = pose?.eyes.spriteIndex ?? 12;
      if (KENNY_EYE_LINE_ONLY_INDICES.has(idx)) {
        return [{ id: "eyePupil", label: "Eye Line", defaultHex: defs.eyePupil, defaultPalette: "neutrals" }];
      }
      if (KENNY_EYE_CLOSED_LID_INDICES.has(idx)) {
        return [
          { id: "skin", label: "Eyelid Skin", defaultHex: defs.skin, defaultPalette: "skin" },
          { id: "eyePupil", label: "Crease Line", defaultHex: defs.eyePupil, defaultPalette: "neutrals" },
        ];
      }
      if (KENNY_EYE_HALF_LID_INDICES.has(idx)) {
        return [
          { id: "skin", label: "Eyelid Skin", defaultHex: defs.skin, defaultPalette: "skin" },
          { id: "eyeWhite", label: "Eye White", defaultHex: defs.eyeWhite, defaultPalette: "neutrals" },
          { id: "eyePupil", label: "Pupil", defaultHex: defs.eyePupil, defaultPalette: "neutrals" },
        ];
      }
      return [
        { id: "eyeWhite", label: "Eye White", defaultHex: defs.eyeWhite, defaultPalette: "neutrals" },
        { id: "eyePupil", label: "Pupil", defaultHex: defs.eyePupil, defaultPalette: "neutrals" },
      ];
    }
    return PART_COLOR_ZONES[part] ?? [];
  }

  const isChef = characterId === "chef";

  if (isChef) {
    if (part === "head") {
      return [
        { id: "hatBody", label: "Chef Hat", defaultHex: defs.hatBody, defaultPalette: "neutrals" },
        { id: "skin", label: "Skin", defaultHex: defs.skin, defaultPalette: "skin" },
        { id: "hatBrim", label: "Hair & Beard", defaultHex: defs.hatBrim, defaultPalette: "neutrals" },
      ];
    }
    if (part === "torso") {
      const idx = pose?.torso.spriteIndex ?? 3;
      const hasApron = idx === 0 || idx === 1 || idx === 3 || idx === 4;
      return hasApron
        ? [
            { id: "coat", label: "Shirt", defaultHex: defs.coat, defaultPalette: "warm" },
            { id: "collar", label: "Apron", defaultHex: defs.collar, defaultPalette: "neutrals" },
          ]
        : [{ id: "coat", label: "Shirt", defaultHex: defs.coat, defaultPalette: "warm" }];
    }
    if (part === "spatula") {
      return [{ id: "hatPom", label: "Blade", defaultHex: defs.hatPom, defaultPalette: "neutrals" }];
    }
    if (part === "legs") {
      const idx = pose?.legs.spriteIndex ?? 2;
      const hasShoes = idx === 0 || idx === 1 || idx === 2;
      return hasShoes
        ? [
            { id: "pants", label: "Pants", defaultHex: defs.pants, defaultPalette: "blues" },
            { id: "shoes", label: "Shoes", defaultHex: defs.shoes, defaultPalette: "neutrals" },
          ]
        : [{ id: "pants", label: "Pants", defaultHex: defs.pants, defaultPalette: "blues" }];
    }
    if (part === "leftArm") {
      const idx = pose?.leftArm.spriteIndex ?? 0;
      return idx >= 5
        ? [{ id: "skin", label: "Arm Skin", defaultHex: defs.skin, defaultPalette: "skin" }]
        : [
            { id: "sleeveL", label: "Sleeve", defaultHex: defs.sleeveL, defaultPalette: "warm" },
            { id: "skin", label: "Arm Skin", defaultHex: defs.skin, defaultPalette: "skin" },
          ];
    }
    if (part === "rightArm") {
      const idx = pose?.rightArm.spriteIndex ?? 0;
      return idx >= 5
        ? [{ id: "skin", label: "Arm Skin", defaultHex: defs.skin, defaultPalette: "skin" }]
        : [
            { id: "sleeveR", label: "Sleeve", defaultHex: defs.sleeveR, defaultPalette: "warm" },
            { id: "skin", label: "Arm Skin", defaultHex: defs.skin, defaultPalette: "skin" },
          ];
    }
    if (part === "leftHand") {
      return [{ id: "handL", label: "Hand Skin", defaultHex: defs.handL, defaultPalette: "skin" }];
    }
    if (part === "rightHand") {
      return [{ id: "handR", label: "Hand Skin", defaultHex: defs.handR, defaultPalette: "skin" }];
    }
    if (part === "eyes") {
      const idx = pose?.eyes.spriteIndex ?? 12;
      if (CHEF_EYE_LINE_ONLY_INDICES.has(idx)) {
        return [{ id: "eyePupil", label: "Eye Line", defaultHex: defs.eyePupil, defaultPalette: "neutrals" }];
      }
      if (CHEF_EYE_CLOSED_LID_INDICES.has(idx)) {
        return [
          { id: "skin", label: "Eyelid Skin", defaultHex: defs.skin, defaultPalette: "skin" },
          { id: "eyePupil", label: "Crease Line", defaultHex: defs.eyePupil, defaultPalette: "neutrals" },
        ];
      }
      if (CHEF_EYE_HALF_LID_INDICES.has(idx)) {
        return [
          { id: "skin", label: "Eyelid Skin", defaultHex: defs.skin, defaultPalette: "skin" },
          { id: "eyeWhite", label: "Eye White", defaultHex: defs.eyeWhite, defaultPalette: "neutrals" },
          { id: "eyePupil", label: "Pupil", defaultHex: defs.eyePupil, defaultPalette: "neutrals" },
        ];
      }
      return [
        { id: "eyeWhite", label: "Eye White", defaultHex: defs.eyeWhite, defaultPalette: "neutrals" },
        { id: "eyePupil", label: "Pupil", defaultHex: defs.eyePupil, defaultPalette: "neutrals" },
      ];
    }
    return PART_COLOR_ZONES[part] ?? [];
  }

  if (!pose) return PART_COLOR_ZONES[part] ?? [];

  if (part === "head") {
    const skinLabel = pose.head.spriteIndex === 2 ? "Head Skin" : "Face Skin";
    return [
      { id: "hatBody", label: "Hat Body", defaultHex: DEFAULT_PART_COLORS.hatBody, defaultPalette: "greens" },
      { id: "hatBrim", label: "Hat Brim", defaultHex: DEFAULT_PART_COLORS.hatBrim, defaultPalette: "yellows" },
      { id: "hatPom", label: "Pom-Pom", defaultHex: DEFAULT_PART_COLORS.hatPom, defaultPalette: "yellows" },
      { id: "skin", label: skinLabel, defaultHex: DEFAULT_PART_COLORS.skin, defaultPalette: "skin" },
    ];
  }

  if (part === "torso") {
    const idx = pose.torso.spriteIndex;
    if (idx === 3) {
      return [
        { id: "coat", label: "Sleeves", defaultHex: DEFAULT_PART_COLORS.coat, defaultPalette: "warm" },
        { id: "handL", label: "Gloves", defaultHex: DEFAULT_PART_COLORS.handL, defaultPalette: "yellows" },
      ];
    }
    if (idx === 4) {
      return [
        { id: "coat", label: "Sleeves", defaultHex: DEFAULT_PART_COLORS.coat, defaultPalette: "warm" },
        { id: "skin", label: "Hands Skin", defaultHex: DEFAULT_PART_COLORS.skin, defaultPalette: "skin" },
      ];
    }
    return [
      { id: "coat", label: "Parka Coat", defaultHex: DEFAULT_PART_COLORS.coat, defaultPalette: "warm" },
    ];
  }

  if (part === "crossedArms") {
    const isBare = pose.crossedArms.spriteIndex === 4;
    return [
      { id: "coat", label: "Sleeves", defaultHex: DEFAULT_PART_COLORS.coat, defaultPalette: "warm" },
      isBare
        ? { id: "skin", label: "Hands Skin", defaultHex: DEFAULT_PART_COLORS.skin, defaultPalette: "skin" }
        : { id: "handL", label: "Gloves", defaultHex: DEFAULT_PART_COLORS.handL, defaultPalette: "yellows" },
    ];
  }

  if (part === "legs") {
    const idx = pose.legs.spriteIndex;
    const hasShoesOnSprite = idx === 2 || idx === 3 || idx === 4 || Boolean(pose.frontShoes?.enabled);
    return hasShoesOnSprite
      ? [
          { id: "pants", label: "Pants", defaultHex: DEFAULT_PART_COLORS.pants, defaultPalette: "yellows" },
          { id: "shoes", label: "Shoes", defaultHex: DEFAULT_PART_COLORS.shoes, defaultPalette: "neutrals" },
        ]
      : [
          { id: "pants", label: "Pants", defaultHex: DEFAULT_PART_COLORS.pants, defaultPalette: "yellows" },
        ];
  }

  if (part === "leftHand") {
    return BARE_HAND_INDICES.has(pose.leftHand.spriteIndex)
      ? [{ id: "skin", label: "Hand Skin", defaultHex: DEFAULT_PART_COLORS.skin, defaultPalette: "skin" }]
      : [{ id: "handL", label: "Mitten", defaultHex: DEFAULT_PART_COLORS.handL, defaultPalette: "yellows" }];
  }

  if (part === "rightHand") {
    return BARE_HAND_INDICES.has(pose.rightHand.spriteIndex)
      ? [{ id: "skin", label: "Hand Skin", defaultHex: DEFAULT_PART_COLORS.skin, defaultPalette: "skin" }]
      : [{ id: "handR", label: "Mitten", defaultHex: DEFAULT_PART_COLORS.handR, defaultPalette: "yellows" }];
  }

  if (part === "eyes") {
    const idx = pose.eyes.spriteIndex;
    if (EYE_LINE_ONLY_INDICES.has(idx)) {
      return [
        { id: "eyePupil", label: "Eye Line", defaultHex: DEFAULT_PART_COLORS.eyePupil, defaultPalette: "neutrals" },
      ];
    }
    if (EYE_CLOSED_LID_INDICES.has(idx)) {
      return [
        { id: "skin", label: "Eyelid Skin", defaultHex: DEFAULT_PART_COLORS.skin, defaultPalette: "skin" },
        { id: "eyePupil", label: "Crease Line", defaultHex: DEFAULT_PART_COLORS.eyePupil, defaultPalette: "neutrals" },
      ];
    }
    if (EYE_HALF_LID_INDICES.has(idx)) {
      return [
        { id: "skin", label: "Eyelid Skin", defaultHex: DEFAULT_PART_COLORS.skin, defaultPalette: "skin" },
        { id: "eyeWhite", label: "Eye White", defaultHex: DEFAULT_PART_COLORS.eyeWhite, defaultPalette: "neutrals" },
        { id: "eyePupil", label: "Pupil", defaultHex: DEFAULT_PART_COLORS.eyePupil, defaultPalette: "neutrals" },
      ];
    }
    return [
      { id: "eyeWhite", label: "Eye White", defaultHex: DEFAULT_PART_COLORS.eyeWhite, defaultPalette: "neutrals" },
      { id: "eyePupil", label: "Pupil", defaultHex: DEFAULT_PART_COLORS.eyePupil, defaultPalette: "neutrals" },
    ];
  }

  return PART_COLOR_ZONES[part] ?? [];
}

export interface ColorPaletteGroup {
  id: string;
  label: string;
  colors: string[];
}

// Diverse preset color palettes covering neutrals, skin tones, primaries, pastels, earth tones, and accents
export const COLOR_PALETTE_GROUPS: ColorPaletteGroup[] = [
  {
    id: "neutrals",
    label: "Neutrals",
    colors: ["#ffffff", "#f4f4f2", "#d4d4d8", "#a1a1aa", "#71717a", "#3f3f46", "#27272a", "#0f0f10"],
  },
  {
    id: "skin",
    label: "Skin",
    colors: ["#fde6d2", "#f8d8b8", "#f1c29b", "#e0ab80", "#c68c53", "#a0683c", "#744729", "#4b2c1a"],
  },
  {
    id: "warm",
    label: "Reds & Oranges",
    colors: ["#fda4af", "#f43f5e", "#d82242", "#b91c1c", "#7f1d1d", "#ea580c", "#ff6b1a", "#fb923c"],
  },
  {
    id: "yellows",
    label: "Yellows",
    colors: ["#fef9c3", "#fde047", "#f8e010", "#eab308", "#ca8a04", "#a16207", "#d4b483", "#704230"],
  },
  {
    id: "greens",
    label: "Greens & Teals",
    colors: ["#bbf7d0", "#4ade80", "#389838", "#15803d", "#3f6212", "#2dd4bf", "#4eb8c1", "#0f766e"],
  },
  {
    id: "blues",
    label: "Blues",
    colors: ["#e0f2fe", "#7dd3fc", "#38bdf8", "#0284c7", "#2f63a8", "#2563eb", "#1d4ed8", "#1e293b"],
  },
  {
    id: "purples",
    label: "Purples & Pinks",
    colors: ["#f5d0fe", "#e879f9", "#f472b6", "#db2777", "#c4b5fd", "#8b5cf6", "#6d28d9", "#4c1d95"],
  },
];

export const PAPER_COLOR_SWATCHES: string[] = COLOR_PALETTE_GROUPS.flatMap((g) => g.colors);

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace("#", "");
  const full =
    clean.length === 3
      ? clean[0] + clean[0] + clean[1] + clean[1] + clean[2] + clean[2]
      : clean;
  const num = parseInt(full, 16);
  if (Number.isNaN(num)) return [255, 255, 255];
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function clampByte(n: number): number {
  return n < 0 ? 0 : n > 255 ? 255 : Math.round(n);
}

function clamp01(n: number): number {
  return n < 0 ? 0 : n > 1 ? 1 : n;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  if (edge0 === edge1) return x < edge0 ? 0 : 1;
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

/** Smooth circular hue weight (h and center in degrees 0..360) */
function hueWeight(h: number, center: number, innerDeg: number, outerDeg: number): number {
  let d = Math.abs(h - center) % 360;
  if (d > 180) d = 360 - d;
  if (d <= innerDeg) return 1;
  if (d >= outerDeg) return 0;
  return 1 - smoothstep(innerDeg, outerDeg, d);
}

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) * 0.5;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0);
  else if (max === gn) h = (bn - rn) / d + 2;
  else h = (rn - gn) / d + 4;
  return [h * 60, s, l];
}

function hueToRgb(p: number, q: number, t: number): number {
  let tt = t;
  if (tt < 0) tt += 1;
  if (tt > 1) tt -= 1;
  if (tt < 1 / 6) return p + (q - p) * 6 * tt;
  if (tt < 1 / 2) return q;
  if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
  return p;
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  const hn = (((h % 360) + 360) % 360) / 360;
  const sn = clamp01(s);
  const ln = clamp01(l);
  if (sn === 0) {
    const v = clampByte(ln * 255);
    return [v, v, v];
  }
  const q = ln < 0.5 ? ln * (1 + sn) : ln + sn - ln * sn;
  const p = 2 * ln - q;
  return [
    clampByte(hueToRgb(p, q, hn + 1 / 3) * 255),
    clampByte(hueToRgb(p, q, hn) * 255),
    clampByte(hueToRgb(p, q, hn - 1 / 3) * 255),
  ];
}

interface TargetHsl {
  h: number;
  s: number;
  l: number;
  baseS: number;
  baseL: number;
}

function makeTargetHsl(hexRgb: [number, number, number], baseS: number, baseL: number): TargetHsl {
  const [h, s, l] = rgbToHsl(hexRgb[0], hexRgb[1], hexRgb[2]);
  return { h, s, l, baseS, baseL };
}

/** Smooth soft-knee compression so highlights/shadows retain texture without flat clipping steps */
function softCompress(delta: number, headroom: number): number {
  const safeRoom = Math.max(0.06, headroom);
  return safeRoom * Math.tanh(delta / safeRoom);
}

/**
 * Shifts a pixel's hue, saturation, and lightness toward a target HSL while
 * preserving smooth paper-grain micro-variance without hard clipping or stepped banding.
 */
function shiftPixelHsl(
  _origH: number,
  origS: number,
  origL: number,
  t: TargetHsl
): [number, number, number] {
  // Preserve construction-paper texture variance with smooth rolloff near black/white
  const rawDeltaL = (origL - t.baseL) * 0.9;
  const headroom = rawDeltaL >= 0 ? 1 - t.l : t.l;
  const newL = clamp01(t.l + softCompress(rawDeltaL, headroom));

  // Preserve subtle saturation variance with smooth rolloff toward 0 and 1
  const sFactor = t.baseS > 0.08 ? origS / t.baseS : 1;
  const rawGrainS = (sFactor - 1) * 0.35;
  const grainS = 1 + Math.tanh(rawGrainS * 1.4) / 1.4;
  const newS = clamp01(t.s * grainS);

  return hslToRgb(t.h, newS, newL);
}

const recolorCache = new Map<string, HTMLCanvasElement>();
const MAX_CACHE_ENTRIES = 160;

function detectSpriteSingleZone(
  sheet: SpriteSheetKey,
  spriteIndex: number,
  data: Uint8ClampedArray,
  w: number,
  h: number
): "hand" | "skin" | null {
  if (sheet !== "hand1" && sheet !== "hand2") return null;
  let sumL = 0;
  let count = 0;
  const step = Math.max(1, Math.floor((w * h) / 600));
  for (let p = 0; p < w * h; p += step) {
    const i = p * 4;
    if (data[i + 3] > 180) {
      const r = data[i] / 255;
      const g = data[i + 1] / 255;
      const b = data[i + 2] / 255;
      sumL += (Math.max(r, g, b) + Math.min(r, g, b)) * 0.5;
      count++;
    }
  }
  if (count === 0) return null;
  const avgL = sumL / count;
  // Bare peach hands have med L ~0.86; yellow mittens have med L ~0.51
  if (avgL > 0.68) return "skin";
  void spriteIndex;
  return "hand";
}

/**
 * Normalizes a set of raw zone weights so every pixel inside the character
 * receives 100% total target coverage (zero leftover original color fringe).
 */
function normalizeWeights(ws: number[]): number[] {
  let sum = 0;
  for (let i = 0; i < ws.length; i++) sum += ws[i];
  if (sum <= 0.0001) return ws;
  return ws.map((v) => v / sum);
}

/**
 * Returns the original sprite canvas when no relevant color override is active,
 * otherwise returns a cached recolored offscreen canvas using measured HSL medians,
 * 100% coverage on single-zone sprites, and normalized masks on multi-zone sprites.
 */
export function getColoredSpriteCanvas(
  sheet: SpriteSheetKey,
  spriteIndex: number,
  sprite: LoadedSprite,
  partColors?: PartColorMap,
  zoneOverride?: { browZone?: "leftBrow" | "rightBrow"; characterId?: CharacterId }
): HTMLCanvasElement {
  if (!partColors) return sprite.canvas;

  const characterId: CharacterId = zoneOverride?.characterId ?? "cartman";
  const isStan = characterId === "stan";
  const isKyle = characterId === "kyle";
  const isKenny = characterId === "kenny";
  const isChef = characterId === "chef";
  const defaultColors = getDefaultPartColors(characterId);

  const relevantKeys: ColorZoneId[] = [];
  if (sheet === "head") {
    if (isStan) relevantKeys.push("skin");
    else if (isKyle) relevantKeys.push("hatBody", "hatBrim", "skin");
    else if (isKenny) relevantKeys.push("hatBody", "hatBrim", "skin");
    else if (isChef) relevantKeys.push("hatBody", "hatBrim", "skin");
    else relevantKeys.push("hatBody", "hatBrim", "hatPom", "skin");
  } else if (sheet === "hat") {
    if (isKenny) relevantKeys.push("hatBrim");
    else relevantKeys.push("hatBody", "hatBrim", "hatPom");
  } else if (sheet === "collar") relevantKeys.push("collar");
  else if (sheet === "spatula") relevantKeys.push("hatPom");
  else if (sheet === "torso") {
    if (isChef) relevantKeys.push("coat", "collar");
    else relevantKeys.push("coat", "handL", "skin");
  } else if (sheet === "legs") relevantKeys.push("pants", "shoes");
  else if (sheet === "arm1") {
    if (isChef) relevantKeys.push("sleeveL", "skin");
    else relevantKeys.push("sleeveL");
  } else if (sheet === "arm2") {
    if (isChef) relevantKeys.push("sleeveR", "skin");
    else relevantKeys.push("sleeveR");
  } else if (sheet === "hand1") relevantKeys.push("handL", "skin");
  else if (sheet === "hand2") relevantKeys.push("handR", "skin");
  else if (sheet === "eyes") relevantKeys.push("eyeWhite", "eyePupil", "skin");
  else if (sheet === "eyebrows") {
    relevantKeys.push(zoneOverride?.browZone ?? "leftBrow");
  } else if (sheet === "mouth") relevantKeys.push("mouth");

  // Exact median saturation & lightness measured from the real Cartman, Stan & Kyle sprite sheets
  const ZONE_BASES: Record<ColorZoneId, [number, number]> = isStan
    ? {
        hatBody: [0.34, 0.47],
        hatBrim: [0.74, 0.48],
        hatPom: [0.74, 0.48],
        collar: [0.74, 0.48],
        skin: [1.0, 0.86],
        coat: [0.30, 0.47],
        pants: [0.34, 0.47],
        shoes: [0.11, 0.16],
        sleeveL: [0.30, 0.47],
        sleeveR: [0.30, 0.47],
        handL: [0.74, 0.48],
        handR: [0.74, 0.48],
        eyeWhite: [0.0, 0.99],
        eyePupil: [0.0, 0.09],
        leftBrow: [0.0, 0.13],
        rightBrow: [0.0, 0.13],
        mouth: [0.0, 0.13],
      }
    : isKyle
    ? {
        hatBody: [0.67, 0.45],
        hatBrim: [0.63, 0.37],
        hatPom: [0.63, 0.37],
        collar: [0.63, 0.37],
        skin: [1.0, 0.86],
        coat: [0.97, 0.53],
        pants: [0.26, 0.32],
        shoes: [0.10, 0.16],
        sleeveL: [0.97, 0.53],
        sleeveR: [0.97, 0.53],
        handL: [0.69, 0.46],
        handR: [0.69, 0.46],
        eyeWhite: [0.0, 0.99],
        eyePupil: [0.0, 0.09],
        leftBrow: [0.0, 0.13],
        rightBrow: [0.0, 0.13],
        mouth: [0.0, 0.13],
      }
    : isKenny
    ? {
        hatBody: [1.0, 0.55],
        hatBrim: [0.39, 0.32],
        hatPom: [0.39, 0.32],
        collar: [0.39, 0.32],
        skin: [1.0, 0.86],
        coat: [1.0, 0.55],
        pants: [1.0, 0.55],
        shoes: [0.11, 0.15],
        sleeveL: [0.99, 0.54],
        sleeveR: [0.99, 0.54],
        handL: [0.40, 0.32],
        handR: [0.40, 0.32],
        eyeWhite: [0.0, 0.99],
        eyePupil: [0.0, 0.09],
        leftBrow: [0.0, 0.13],
        rightBrow: [0.0, 0.13],
        mouth: [0.0, 0.13],
      }
    : isChef
    ? {
        hatBody: [0.0, 1.0],
        hatBrim: [0.11, 0.15],
        hatPom: [0.01, 0.63],
        collar: [0.0, 1.0],
        skin: [0.19, 0.37],
        coat: [0.74, 0.48],
        pants: [0.34, 0.47],
        shoes: [0.11, 0.15],
        sleeveL: [0.74, 0.48],
        sleeveR: [0.74, 0.48],
        handL: [0.19, 0.37],
        handR: [0.19, 0.37],
        eyeWhite: [0.0, 0.99],
        eyePupil: [0.0, 0.09],
        leftBrow: [0.0, 0.13],
        rightBrow: [0.0, 0.13],
        mouth: [0.0, 0.13],
      }
    : {
        hatBody: [0.46, 0.51],
        hatBrim: [0.96, 0.51],
        hatPom: [0.96, 0.51],
        collar: [0.74, 0.48],
        skin: [1.0, 0.86],
        coat: [0.74, 0.49],
        pants: [0.40, 0.32],
        shoes: [0.06, 0.19],
        sleeveL: [0.74, 0.49],
        sleeveR: [0.74, 0.49],
        handL: [0.96, 0.51],
        handR: [0.96, 0.51],
        eyeWhite: [0.0, 0.99],
        eyePupil: [0.0, 0.09],
        leftBrow: [0.0, 0.13],
        rightBrow: [0.0, 0.13],
        mouth: [0.0, 0.13],
      };

  const targets: Partial<Record<ColorZoneId, TargetHsl>> = {};
  let keySig = "";
  for (const k of relevantKeys) {
    const val = partColors[k];
    if (val && val.toLowerCase() !== defaultColors[k].toLowerCase()) {
      const [bs, bl] = ZONE_BASES[k];
      targets[k] = makeTargetHsl(hexToRgb(val), bs, bl);
      keySig += `${k}:${val.toLowerCase()};`;
    }
  }
  if (!keySig) return sprite.canvas;

  const cacheKey = `${characterId}:${sheet}:${spriteIndex}:${keySig}:hsl6`;
  const hit = recolorCache.get(cacheKey);
  if (hit) return hit;

  const w = sprite.canvas.width;
  const h = sprite.canvas.height;
  const out = document.createElement("canvas");
  out.width = w;
  out.height = h;
  const ctx = out.getContext("2d");
  if (!ctx) return sprite.canvas;

  ctx.drawImage(sprite.canvas, 0, 0);
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;

  // Measured gap separates pom-pom from brim on hat / head sprites
  const pomCutoffY = isStan ? h * 0.46 : h * 0.24;
  const pomSoft = isStan ? h * 0.06 : h * 0.045;

  const closedSet = isStan
    ? STAN_EYE_CLOSED_LID_INDICES
    : isKyle
    ? KYLE_EYE_CLOSED_LID_INDICES
    : isKenny
    ? KENNY_EYE_CLOSED_LID_INDICES
    : isChef
    ? CHEF_EYE_CLOSED_LID_INDICES
    : EYE_CLOSED_LID_INDICES;
  const halfSet = isStan
    ? STAN_EYE_HALF_LID_INDICES
    : isKyle
    ? KYLE_EYE_HALF_LID_INDICES
    : isKenny
    ? KENNY_EYE_HALF_LID_INDICES
    : isChef
    ? CHEF_EYE_HALF_LID_INDICES
    : EYE_HALF_LID_INDICES;
  const lineSet = isStan
    ? STAN_EYE_LINE_ONLY_INDICES
    : isKyle
    ? KYLE_EYE_LINE_ONLY_INDICES
    : isKenny
    ? KENNY_EYE_LINE_ONLY_INDICES
    : isChef
    ? CHEF_EYE_LINE_ONLY_INDICES
    : EYE_LINE_ONLY_INDICES;

  // Identify single-zone sprites so 100% of every opaque pixel shifts with zero leftover color
  const handKind = isStan
    ? sheet === "hand1" || sheet === "hand2"
      ? STAN_BARE_HAND_INDICES.has(spriteIndex)
        ? "skin"
        : "hand"
      : null
    : isKyle
    ? sheet === "hand1" || sheet === "hand2"
      ? KYLE_BARE_HAND_INDICES.has(spriteIndex)
        ? "skin"
        : "hand"
      : null
    : isKenny
    ? sheet === "hand1" || sheet === "hand2"
      ? KENNY_BARE_HAND_INDICES.has(spriteIndex)
        ? "skin"
        : "hand"
      : null
    : isChef
    ? sheet === "hand1" || sheet === "hand2"
      ? "hand"
      : null
    : detectSpriteSingleZone(sheet, spriteIndex, d, w, h);
  const isPureCoatTorso =
    sheet === "torso" &&
    (isChef
      ? spriteIndex === 2 || spriteIndex === 5 || spriteIndex === 6
      : isStan
      ? spriteIndex <= 2 || spriteIndex >= 5
      : spriteIndex <= 2);
  const isPureShoeSprite =
    !isChef && sheet === "legs" && (spriteIndex === 0 || spriteIndex === 1);

  for (let y = 0; y < h; y++) {
    const rowOff = y * w * 4;
    const isPomW = 1 - smoothstep(pomCutoffY - pomSoft, pomCutoffY + pomSoft, y);

    for (let x = 0; x < w; x++) {
      const i = rowOff + x * 4;
      const a = d[i + 3];
      if (a < 8) continue;

      const r = d[i];
      const g = d[i + 1];
      const b = d[i + 2];
      const [ph, ps, pl] = rgbToHsl(r, g, b);

      // Pure single-zone accessories/limbs: recolor 100% of pixels cleanly (zero original fringe!)
      if (sheet === "collar") {
        if (targets.collar) {
          const [nr, ng, nb] = shiftPixelHsl(ph, ps, pl, targets.collar);
          d[i] = nr; d[i + 1] = ng; d[i + 2] = nb;
        }
        continue;
      }
      if (sheet === "head" && isStan) {
        if (targets.skin) {
          const [nr, ng, nb] = shiftPixelHsl(ph, ps, pl, targets.skin);
          d[i] = nr; d[i + 1] = ng; d[i + 2] = nb;
        }
        continue;
      }
      if (sheet === "arm1" && !isChef) {
        if (targets.sleeveL) {
          const [nr, ng, nb] = shiftPixelHsl(ph, ps, pl, targets.sleeveL);
          d[i] = nr; d[i + 1] = ng; d[i + 2] = nb;
        }
        continue;
      }
      if (sheet === "arm2" && !isChef) {
        if (targets.sleeveR) {
          const [nr, ng, nb] = shiftPixelHsl(ph, ps, pl, targets.sleeveR);
          d[i] = nr; d[i + 1] = ng; d[i + 2] = nb;
        }
        continue;
      }
      if (sheet === "spatula") {
        // Recolor grey metal blade/shaft while preserving the dark handle
        const isBlade = smoothstep(0.32, 0.44, pl);
        if (isBlade > 0.01 && targets.hatPom) {
          const [nr, ng, nb] = shiftPixelHsl(ph, ps, pl, targets.hatPom);
          d[i] = clampByte(r * (1 - isBlade) + nr * isBlade);
          d[i + 1] = clampByte(g * (1 - isBlade) + ng * isBlade);
          d[i + 2] = clampByte(b * (1 - isBlade) + nb * isBlade);
        }
        continue;
      }
      if (sheet === "eyebrows") {
        const t = targets[zoneOverride?.browZone ?? "leftBrow"];
        if (t) {
          const [nr, ng, nb] = shiftPixelHsl(ph, ps, pl, t);
          d[i] = nr; d[i + 1] = ng; d[i + 2] = nb;
        }
        continue;
      }
      if (sheet === "eyes" && lineSet.has(spriteIndex)) {
        if (targets.eyePupil) {
          const [nr, ng, nb] = shiftPixelHsl(ph, ps, pl, targets.eyePupil);
          d[i] = nr; d[i + 1] = ng; d[i + 2] = nb;
        }
        continue;
      }
      if (isPureCoatTorso) {
        if (targets.coat) {
          const [nr, ng, nb] = shiftPixelHsl(ph, ps, pl, targets.coat);
          d[i] = nr; d[i + 1] = ng; d[i + 2] = nb;
        }
        continue;
      }
      if (isPureShoeSprite) {
        if (targets.shoes) {
          const [nr, ng, nb] = shiftPixelHsl(ph, ps, pl, targets.shoes);
          d[i] = nr; d[i + 1] = ng; d[i + 2] = nb;
        }
        continue;
      }
      if (sheet === "hand1" || sheet === "hand2") {
        const t =
          handKind === "skin"
            ? targets.skin
            : sheet === "hand1"
            ? targets.handL
            : targets.handR;
        if (t) {
          const [nr, ng, nb] = shiftPixelHsl(ph, ps, pl, t);
          d[i] = nr; d[i + 1] = ng; d[i + 2] = nb;
        }
        continue;
      }

      // Multi-zone sprites: normalize zone weights so total coverage = 1.0 on every colored pixel
      let outR = r;
      let outG = g;
      let outB = b;

      const applyZones = (
        zones: Array<{ w: number; t: TargetHsl | undefined }>
      ) => {
        const norm = normalizeWeights(zones.map((z) => z.w));
        let sumW = 0;
        let accR = 0;
        let accG = 0;
        let accB = 0;
        for (let k = 0; k < zones.length; k++) {
          const wgt = norm[k];
          if (wgt <= 0.002) continue;
          const tgt = zones[k].t;
          if (tgt) {
            const [tr, tg, tb] = shiftPixelHsl(ph, ps, pl, tgt);
            accR += tr * wgt;
            accG += tg * wgt;
            accB += tb * wgt;
          } else {
            accR += r * wgt;
            accG += g * wgt;
            accB += b * wgt;
          }
          sumW += wgt;
        }
        if (sumW > 0.002) {
          outR = accR;
          outG = accG;
          outB = accB;
        }
      };

      if (sheet === "hat" && isKenny) {
        // Kenny hood fur ring & drawstrings (brown H~15, S~0.39, L~0.32) — preserve black string strokes
        const creaseKeep =
          (1 - smoothstep(0.08, 0.22, pl)) * (1 - smoothstep(0.14, 0.28, ps));
        if (creaseKeep > 0.996) continue;
        if (targets.hatBrim) {
          const [nr, ng, nb] = shiftPixelHsl(ph, ps, pl, targets.hatBrim);
          const blend = 1 - creaseKeep;
          outR = r * creaseKeep + nr * blend;
          outG = g * creaseKeep + ng * blend;
          outB = b * creaseKeep + nb * blend;
        }
      } else if (sheet === "hat") {
        // Stan hat: blue dome (H~224, S~0.34, L~0.47) vs red pom-pom/brim (H~348, S~0.74, L~0.48)
        const creaseKeep =
          (1 - smoothstep(0.08, 0.22, pl)) * (1 - smoothstep(0.14, 0.30, ps));
        if (creaseKeep > 0.996) continue;
        const rawBlue = hueWeight(ph, 224, 34, 72) * smoothstep(0.08, 0.22, ps);
        const rawRed = hueWeight(ph, 349, 28, 66) * smoothstep(0.24, 0.48, ps);
        let bW = rawBlue;
        let rW = rawRed;
        if (bW + rW < 0.05) {
          bW = hueWeight(ph, 224, 60, 120);
          rW = hueWeight(ph, 349, 45, 110);
          if (bW + rW < 0.001) bW = 1;
        }
        applyZones([
          { w: bW, t: targets.hatBody },
          { w: rW * isPomW, t: targets.hatPom },
          { w: rW * (1 - isPomW), t: targets.hatBrim },
        ]);
        if (creaseKeep > 0.002) {
          const blend = 1 - creaseKeep;
          outR = r * creaseKeep + outR * blend;
          outG = g * creaseKeep + outG * blend;
          outB = b * creaseKeep + outB * blend;
        }
      } else if (sheet === "head" && isKyle) {
        // Kyle head: bright green hat (H~102, L~0.45), dark green brim (H~131, L~0.37), peach skin (H~32, L~0.86)
        const creaseKeep =
          (1 - smoothstep(0.08, 0.22, pl)) * (1 - smoothstep(0.14, 0.30, ps));
        if (creaseKeep > 0.996) continue;
        const rawSkin =
          hueWeight(ph, 32, 16, 36) *
          smoothstep(0.08, 0.26, ps) *
          smoothstep(0.62, 0.78, pl);
        const isGreen = hueWeight(ph, 114, 30, 62) * smoothstep(0.18, 0.36, ps);
        const brimMix = smoothstep(112, 128, ph) * (1 - smoothstep(0.39, 0.44, pl) * 0.6);
        let hW = isGreen * (1 - brimMix);
        let bW = isGreen * brimMix;
        let sW = rawSkin;
        if (hW + bW + sW < 0.08) {
          sW = smoothstep(0.58, 0.76, pl);
          hW = 1 - sW;
        }
        applyZones([
          { w: hW, t: targets.hatBody },
          { w: bW, t: targets.hatBrim },
          { w: sW, t: targets.skin },
        ]);
        if (creaseKeep > 0.002) {
          const blend = 1 - creaseKeep;
          outR = r * creaseKeep + outR * blend;
          outG = g * creaseKeep + outG * blend;
          outB = b * creaseKeep + outB * blend;
        }
      } else if (sheet === "head" && isKenny) {
        // Kenny head: orange parka hood (H~19, S~1.0, L~0.55), brown fur on side (H~15, S~0.39, L~0.32), peach face (H~32, L~0.86)
        const creaseKeep =
          (1 - smoothstep(0.08, 0.20, pl)) * (1 - smoothstep(0.14, 0.28, ps));
        if (creaseKeep > 0.996) continue;
        const rawSkin =
          hueWeight(ph, 32, 16, 36) *
          smoothstep(0.08, 0.26, ps) *
          smoothstep(0.68, 0.80, pl);
        const rawFur =
          (1 - smoothstep(0.62, 0.80, ps)) *
          (1 - smoothstep(0.42, 0.50, pl));
        const rawParka =
          hueWeight(ph, 19, 24, 52) *
          smoothstep(0.60, 0.84, ps) *
          (1 - rawSkin);
        let pW = rawParka;
        let fW = rawFur * (1 - rawSkin);
        let sW = rawSkin;
        if (pW + fW + sW < 0.08) {
          sW = smoothstep(0.68, 0.82, pl);
          fW = (1 - sW) * (1 - smoothstep(0.42, 0.52, pl));
          pW = Math.max(0, 1 - sW - fW);
        }
        applyZones([
          { w: pW, t: targets.hatBody },
          { w: fW, t: targets.hatBrim },
          { w: sW, t: targets.skin },
        ]);
        if (creaseKeep > 0.002) {
          const blend = 1 - creaseKeep;
          outR = r * creaseKeep + outR * blend;
          outG = g * creaseKeep + outG * blend;
          outB = b * creaseKeep + outB * blend;
        }
      } else if (sheet === "head" && isChef) {
        // Chef head: white toque hat (L~1.0), brown skin (H~26, S~0.19, L~0.37), dark hair/beard (L~0.15)
        // Preserve very dark ink outlines only
        const inkKeep = 1 - smoothstep(0.03, 0.09, pl);
        if (inkKeep > 0.995) continue;
        const hatW = smoothstep(0.76, 0.90, pl) * (1 - smoothstep(0.14, 0.28, ps));
        const hairW = (1 - smoothstep(0.21, 0.29, pl)) * (1 - hatW);
        const skinW = Math.max(0, 1 - hatW - hairW);
        applyZones([
          { w: hatW, t: targets.hatBody },
          { w: skinW, t: targets.skin },
          { w: hairW, t: targets.hatBrim },
        ]);
        if (inkKeep > 0.002) {
          const blend = 1 - inkKeep;
          outR = r * inkKeep + outR * blend;
          outG = g * inkKeep + outG * blend;
          outB = b * inkKeep + outB * blend;
        }
      } else if (sheet === "head") {
        // Smooth dark-crease preservation (avoids a hard step at dark ink lines)
        const creaseKeep =
          (1 - smoothstep(0.08, 0.22, pl)) * (1 - smoothstep(0.14, 0.30, ps));
        if (creaseKeep > 0.996) continue;

        // Hat body (teal H~168-187, S~0.46, L~0.51)
        const rawHat = hueWeight(ph, 182, 34, 76) * smoothstep(0.06, 0.22, ps);
        // Yellow brim & pom-pom (H~45-60, S~0.96, L~0.51) — tapered cleanly below peach skin L
        const rawYellow =
          hueWeight(ph, 55, 10, 24) *
          smoothstep(0.28, 0.56, ps) *
          (1 - smoothstep(0.62, 0.78, pl));
        // Peach skin face (H~20-45, L~0.62-0.87)
        const rawSkin =
          hueWeight(ph, 29, 13, 27) *
          smoothstep(0.08, 0.26, ps) *
          smoothstep(0.60, 0.74, pl);

        let hW = rawHat;
        let yW = rawYellow;
        let sW = rawSkin;
        const rawSum = hW + yW + sW;
        if (rawSum < 0.2) {
          const fb = (1 - smoothstep(0.0, 0.2, rawSum)) * 0.5;
          hW += hueWeight(ph, 182, 45, 110) * fb;
          sW += hueWeight(ph, 30, 20, 58) * smoothstep(0.52, 0.76, pl) * fb;
          yW += hueWeight(ph, 54, 18, 52) * (1 - smoothstep(0.60, 0.78, pl)) * fb;
          if (hW + yW + sW < 0.001) {
            const upperHat = 1 - smoothstep(0.24, 0.36, y / Math.max(1, h));
            const lightFace = smoothstep(0.58, 0.76, pl);
            hW = upperHat * (1 - lightFace);
            sW = lightFace;
            yW = Math.max(0, 1 - hW - sW);
          }
        }

        applyZones([
          { w: hW, t: targets.hatBody },
          { w: yW * isPomW, t: targets.hatPom },
          { w: yW * (1 - isPomW), t: targets.hatBrim },
          { w: sW, t: targets.skin },
        ]);

        if (creaseKeep > 0.002) {
          const blend = 1 - creaseKeep;
          outR = r * creaseKeep + outR * blend;
          outG = g * creaseKeep + outG * blend;
          outB = b * creaseKeep + outB * blend;
        }
      } else if ((sheet === "arm1" || sheet === "arm2") && isChef) {
        // Chef arms 0..4 have red sleeve (H~349, S~0.74, L~0.48) + brown arm skin (H~26, S~0.19, L~0.37)
        const sleeveTgt = sheet === "arm1" ? targets.sleeveL : targets.sleeveR;
        if (spriteIndex >= 5) {
          if (targets.skin) {
            const [nr, ng, nb] = shiftPixelHsl(ph, ps, pl, targets.skin);
            outR = nr; outG = ng; outB = nb;
          }
        } else {
          const inkKeep = 1 - smoothstep(0.05, 0.14, pl);
          const sleeveW = hueWeight(ph, 349, 24, 52) * smoothstep(0.35, 0.56, ps);
          const skinW = Math.max(0, 1 - sleeveW);
          applyZones([
            { w: sleeveW, t: sleeveTgt },
            { w: skinW, t: targets.skin },
          ]);
          if (inkKeep > 0.002) {
            const blend = 1 - inkKeep;
            outR = r * inkKeep + outR * blend;
            outG = g * inkKeep + outG * blend;
            outB = b * inkKeep + outB * blend;
          }
        }
      } else if (sheet === "torso" && isChef) {
        // Chef apron torsos (0, 1, 3, 4): white apron vs red shirt vs dark "CHEF" text ink
        const textKeep = (1 - smoothstep(0.08, 0.22, pl)) * (1 - smoothstep(0.14, 0.28, ps));
        if (textKeep > 0.995) continue;
        const apronW = smoothstep(0.76, 0.90, pl) * (1 - smoothstep(0.14, 0.28, ps));
        const shirtW = Math.max(0, 1 - apronW);
        applyZones([
          { w: apronW, t: targets.collar },
          { w: shirtW, t: targets.coat },
        ]);
        if (textKeep > 0.002) {
          const blend = 1 - textKeep;
          outR = r * textKeep + outR * blend;
          outG = g * textKeep + outG * blend;
          outB = b * textKeep + outB * blend;
        }
      } else if (sheet === "torso") {
        // Crossed-arms sprites (torso[3] mittens, torso[4] bare hands)
        const isBareHandsTorso = spriteIndex === 4;
        const coatHue = isKyle || isKenny ? 19 : isStan ? 8 : 349;
        const accHue = isBareHandsTorso ? 31 : isKenny ? 15 : isKyle ? 102 : isStan ? 348 : 54;
        const rawCoat = hueWeight(ph, coatHue, 24, 52) * smoothstep(isKenny ? 0.62 : 0.14, isKenny ? 0.85 : 0.36, ps);
        const rawAcc = isBareHandsTorso
          ? hueWeight(ph, 31, 18, 42) * smoothstep(0.56, 0.74, pl)
          : isKenny
          ? (1 - smoothstep(0.54, 0.74, ps)) * (1 - smoothstep(0.42, 0.50, pl))
          : isKyle
          ? hueWeight(ph, 102, 22, 48) * smoothstep(0.36, 0.60, ps)
          : isStan
          ? hueWeight(ph, 348, 16, 34) * smoothstep(0.45, 0.68, ps)
          : hueWeight(ph, 54, 16, 36) * smoothstep(0.42, 0.66, ps);

        let cW = rawCoat;
        let aW = rawAcc;
        const rawSum = cW + aW;
        if (rawSum < 0.2) {
          const fb = (1 - smoothstep(0.0, 0.2, rawSum)) * 0.5;
          cW += hueWeight(ph, coatHue, 40, 95) * fb;
          aW += hueWeight(ph, accHue, 24, 65) * fb;
          if (cW + aW < 0.001) cW = 1;
        }
        applyZones([
          { w: cW, t: targets.coat },
          { w: aW, t: isBareHandsTorso ? targets.skin : targets.handL },
        ]);
      } else if (sheet === "legs") {
        // Smooth transition across charcoal shoes vs pants (blue on Stan, brown on Cartman)
        const rawShoe = (1 - smoothstep(0.10, 0.26, ps)) * (1 - smoothstep(0.20, 0.32, pl));
        const rawPants = 1 - rawShoe;
        applyZones([
          { w: rawShoe, t: targets.shoes },
          { w: rawPants, t: targets.pants },
        ]);
      } else if (sheet === "eyes") {
        if (closedSet.has(spriteIndex)) {
          // Peach eyelid skin vs dark crease line
          const lidW = smoothstep(0.32, 0.62, pl);
          applyZones([
            { w: lidW, t: targets.skin },
            { w: 1 - lidW, t: targets.eyePupil },
          ]);
        } else if (halfSet.has(spriteIndex)) {
          // Peach eyelid skin vs white sclera vs dark pupil/outline
          const rawPupil = 1 - smoothstep(0.28, 0.56, pl);
          const nonPupil = 1 - rawPupil;
          const lidFactor = smoothstep(0.10, 0.24, ps) * hueWeight(ph, 30, 18, 42);
          applyZones([
            { w: nonPupil * lidFactor, t: targets.skin },
            { w: nonPupil * (1 - lidFactor), t: targets.eyeWhite },
            { w: rawPupil, t: targets.eyePupil },
          ]);
        } else {
          // Open white eyes: wide smooth luminance ramp between pupil and white
          const whiteW = smoothstep(0.32, 0.68, pl);
          applyZones([
            { w: whiteW, t: targets.eyeWhite },
            { w: 1 - whiteW, t: targets.eyePupil },
          ]);
        }
      } else if (sheet === "mouth") {
        // Smoothly feather white teeth & red tongue preservation while shifting dark mouth lines
        const teethKeep = smoothstep(0.64, 0.80, pl) * (1 - smoothstep(0.18, 0.34, ps));
        const tongueKeep =
          smoothstep(0.26, 0.44, ps) *
          hueWeight(ph, 0, 16, 36) *
          smoothstep(0.20, 0.34, pl);
        const mouthW = clamp01(1 - Math.max(teethKeep, tongueKeep));
        if (mouthW > 0.002 && targets.mouth) {
          const [nr, ng, nb] = shiftPixelHsl(ph, ps, pl, targets.mouth);
          outR = r * (1 - mouthW) + nr * mouthW;
          outG = g * (1 - mouthW) + ng * mouthW;
          outB = b * (1 - mouthW) + nb * mouthW;
        }
      }

      d[i] = clampByte(outR);
      d[i + 1] = clampByte(outG);
      d[i + 2] = clampByte(outB);
    }
  }

  ctx.putImageData(img, 0, 0);

  if (recolorCache.size >= MAX_CACHE_ENTRIES) {
    const oldest = recolorCache.keys().next().value;
    if (oldest) recolorCache.delete(oldest);
  }
  recolorCache.set(cacheKey, out);
  return out;
}
