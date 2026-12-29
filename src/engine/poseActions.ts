import {
  type AnimationFrame,
  type CharacterId,
  type CharacterPose,
  type CustomPosePreset,
  type PartId,
  type PartTransform,
} from "../types/studio";
import { RIG_UNIT } from "./characterRenderer";
import { CHEF_RIG_UNIT } from "./chefRig";
import { KENNY_RIG_UNIT } from "./kennyRig";
import { KYLE_RIG_UNIT } from "./kyleRig";
import { getHeadFaceMirrorX } from "./layerOrder";
import { clonePose, uid } from "./poseDefaults";
import { STAN_RIG_UNIT } from "./stanRig";

const CUSTOM_POSES_KEY = "cutout_studio_custom_poses_v1";

export function loadCustomPosePresets(): CustomPosePreset[] {
  try {
    const raw = localStorage.getItem(CUSTOM_POSES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as CustomPosePreset[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveCustomPosePresets(presets: CustomPosePreset[]): void {
  try {
    localStorage.setItem(CUSTOM_POSES_KEY, JSON.stringify(presets));
  } catch {
    // Ignore storage quota errors
  }
}

export function createCustomPosePreset(
  name: string,
  characterId: CharacterId,
  scope: "pose" | "face",
  pose: CharacterPose
): CustomPosePreset {
  return {
    id: uid("cpose"),
    name: name.trim() || (scope === "face" ? "Custom Face" : "Custom Pose"),
    characterId,
    scope,
    pose: clonePose(pose),
    createdAt: Date.now(),
  };
}

export function applyCustomPresetToPose(
  target: CharacterPose,
  preset: CustomPosePreset
): CharacterPose {
  if (preset.scope === "face") {
    return {
      ...target,
      eyes: { ...preset.pose.eyes },
      leftBrow: { ...preset.pose.leftBrow },
      rightBrow: { ...preset.pose.rightBrow },
      mouth: { ...preset.pose.mouth },
    };
  }
  const cloned = clonePose(preset.pose);
  return {
    ...cloned,
    x: target.x,
    y: target.y,
    scale: target.scale,
    flipX: target.flipX,
    showPaperShadow: target.showPaperShadow,
    shadowParts: target.shadowParts ? { ...target.shadowParts } : cloned.shadowParts,
    partColors: target.partColors ? { ...target.partColors } : cloned.partColors,
  };
}

export function getPosePartTransform(pose: CharacterPose, part: PartId): PartTransform | null {
  switch (part) {
    case "legs":
      return { ...pose.legs };
    case "torso":
      return { ...pose.torso };
    case "collar":
      return pose.collar ? { ...pose.collar } : null;
    case "head":
      return { ...pose.head };
    case "hat":
      return pose.hat ? { ...pose.hat } : null;
    case "spatula":
      return pose.spatula ? { ...pose.spatula } : null;
    case "leftArm":
      return { ...pose.leftArm };
    case "rightArm":
      return { ...pose.rightArm };
    case "leftHand":
      return { ...pose.leftHand };
    case "rightHand":
      return { ...pose.rightHand };
    case "crossedArms":
      return { ...pose.crossedArms };
    case "eyes":
      return { ...pose.eyes };
    case "leftBrow":
      return { ...pose.leftBrow };
    case "rightBrow":
      return { ...pose.rightBrow };
    case "mouth":
      return { ...pose.mouth };
    default:
      return null;
  }
}

export function setPosePartTransform(
  pose: CharacterPose,
  part: PartId,
  transform: PartTransform
): CharacterPose {
  const next = { ...transform };
  switch (part) {
    case "legs":
      return { ...pose, legs: next };
    case "torso":
      return { ...pose, torso: next };
    case "collar":
      return pose.collar ? { ...pose, collar: { ...pose.collar, ...next } } : pose;
    case "head":
      return { ...pose, head: next };
    case "hat":
      return pose.hat ? { ...pose, hat: { ...pose.hat, ...next } } : pose;
    case "spatula":
      return pose.spatula ? { ...pose, spatula: { ...pose.spatula, ...next } } : pose;
    case "leftArm":
      return { ...pose, leftArm: { ...pose.leftArm, ...next } };
    case "rightArm":
      return { ...pose, rightArm: { ...pose.rightArm, ...next } };
    case "leftHand":
      return { ...pose, leftHand: next };
    case "rightHand":
      return { ...pose, rightHand: next };
    case "crossedArms":
      return { ...pose, crossedArms: { ...pose.crossedArms, ...next } };
    case "eyes":
      return { ...pose, eyes: { ...pose.eyes, ...next } };
    case "leftBrow":
      return { ...pose, leftBrow: { ...pose.leftBrow, ...next } };
    case "rightBrow":
      return { ...pose, rightBrow: { ...pose.rightBrow, ...next } };
    case "mouth":
      return { ...pose, mouth: { ...pose.mouth, ...next } };
    default:
      return pose;
  }
}

/**
 * Inserts periodic closed-lid blinks on the target character across the specified frame indices.
 */
export function applyAutoBlinkToFrames(
  frames: AnimationFrame[],
  characterId: string,
  frameIndices: number[],
  options: { intervalFrames: number; blinkLength: number; blinkSpriteIndex?: number }
): AnimationFrame[] {
  const targetSet = new Set(frameIndices);
  const interval = Math.max(2, Math.round(options.intervalFrames));
  const length = Math.max(1, Math.min(3, Math.round(options.blinkLength)));
  const spriteIdx = options.blinkSpriteIndex ?? 0;

  let pos = 0;
  return frames.map((frame, fIdx) => {
    if (!targetSet.has(fIdx)) return frame;
    const localPos = pos++;
    const mod = localPos % interval;
    const shouldBlink = localPos > 0 && mod < length;
    if (!shouldBlink) return frame;
    return {
      ...frame,
      characters: frame.characters.map((c) => {
        if (c.id !== characterId || !c.pose.eyes.enabled) return c;
        return {
          ...c,
          pose: {
            ...c.pose,
            eyes: {
              ...c.pose.eyes,
              spriteIndex: spriteIdx,
            },
          },
        };
      }),
    };
  });
}

type Mat2 = [number, number, number, number];
const DEG_TO_RAD = Math.PI / 180;

function mulRot2(m: Mat2, deg: number): Mat2 {
  const rad = deg * DEG_TO_RAD;
  const cs = Math.cos(rad);
  const sn = Math.sin(rad);
  return [
    m[0] * cs + m[2] * sn,
    m[1] * cs + m[3] * sn,
    -m[0] * sn + m[2] * cs,
    -m[1] * sn + m[3] * cs,
  ];
}

function mulScale2(m: Mat2, sx: number, sy: number): Mat2 {
  return [m[0] * sx, m[1] * sx, m[2] * sy, m[3] * sy];
}

function getPartParentMatrix(
  pose: CharacterPose,
  partId: PartId,
  characterId: CharacterId = "cartman"
): Mat2 {
  const unit =
    characterId === "stan"
      ? STAN_RIG_UNIT
      : characterId === "kyle"
      ? KYLE_RIG_UNIT
      : characterId === "kenny"
      ? KENNY_RIG_UNIT
      : characterId === "chef"
      ? CHEF_RIG_UNIT
      : RIG_UNIT;
  const rootM = mulScale2(
    mulRot2([1, 0, 0, 1], pose.rotation),
    (pose.flipX ? -1 : 1) * pose.scale * unit,
    pose.scale * unit
  );

  if (partId === "legs" || partId === "torso") return rootM;

  const torsoM = mulScale2(
    mulRot2(rootM, pose.torso.rotation),
    (pose.torso.scale ?? 1) * (pose.torso.scaleX ?? 1),
    (pose.torso.scale ?? 1) * (pose.torso.scaleY ?? 1)
  );

  if (
    partId === "head" ||
    partId === "collar" ||
    partId === "spatula" ||
    partId === "leftArm" ||
    partId === "rightArm" ||
    partId === "crossedArms"
  ) {
    return torsoM;
  }

  if (partId === "leftHand") {
    return mulScale2(
      mulRot2(torsoM, pose.leftArm.rotation),
      (pose.leftArm.scale ?? 1) * (pose.leftArm.scaleX ?? 1),
      (pose.leftArm.scale ?? 1) * (pose.leftArm.scaleY ?? 1)
    );
  }

  if (partId === "rightHand") {
    return mulScale2(
      mulRot2(torsoM, pose.rightArm.rotation),
      (pose.rightArm.scale ?? 1) * (pose.rightArm.scaleX ?? 1),
      (pose.rightArm.scale ?? 1) * (pose.rightArm.scaleY ?? 1)
    );
  }

  const faceMirrorSign = getHeadFaceMirrorX(characterId, pose) ? -1 : 1;
  return mulScale2(
    mulRot2(torsoM, pose.head.rotation),
    faceMirrorSign * (pose.head.scale ?? 1) * (pose.head.scaleX ?? 1),
    (pose.head.scale ?? 1) * (pose.head.scaleY ?? 1)
  );
}

function stageDeltaToLocal2(dx: number, dy: number, m: Mat2): [number, number] {
  const det = m[0] * m[3] - m[1] * m[2];
  if (Math.abs(det) < 1e-6) return [0, 0];
  return [
    (m[3] * dx - m[2] * dy) / det,
    (-m[1] * dx + m[0] * dy) / det,
  ];
}

const PART_ANCESTORS: Record<PartId, PartId[]> = {
  root: [],
  legs: ["root"],
  torso: ["root"],
  head: ["root", "torso"],
  collar: ["root", "torso"],
  spatula: ["root", "torso"],
  crossedArms: ["root", "torso"],
  leftArm: ["root", "torso"],
  rightArm: ["root", "torso"],
  leftHand: ["root", "torso", "leftArm"],
  rightHand: ["root", "torso", "rightArm"],
  eyes: ["root", "torso", "head"],
  leftBrow: ["root", "torso", "head"],
  rightBrow: ["root", "torso", "head"],
  mouth: ["root", "torso", "head"],
  hat: ["root", "torso", "head"],
};

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export interface MultiFramePartShiftOptions {
  /** Stage-space delta X in pixels (or end delta X when mode === "gradual") */
  dx: number;
  /** Stage-space delta Y in pixels (positive = down, negative = up) */
  dy: number;
  /** Optional relative rotation delta in degrees */
  dRot?: number;
  /** "uniform" shifts all target frames equally; "gradual" ramps from start -> end over the frames */
  mode?: "uniform" | "gradual";
  startDx?: number;
  startDy?: number;
  startDRot?: number;
  easing?: "linear" | "smooth";
}

/**
 * Applies a relative stage-space shift (preserving existing per-frame animation) to one or more
 * chosen rig parts on a character instance across the target frames.
 */
export function offsetCharacterPartsAcrossFrames(
  frames: AnimationFrame[],
  instanceId: string,
  frameIndices: number[],
  parts: PartId[],
  options: MultiFramePartShiftOptions
): AnimationFrame[] {
  const partList = Array.from(new Set(parts));
  const partSet = new Set<PartId>(partList);
  if (partList.length === 0 || frameIndices.length === 0) return frames;

  const sortedTargets = Array.from(
    new Set(frameIndices.filter((i) => i >= 0 && i < frames.length))
  ).sort((a, b) => a - b);
  if (sortedTargets.length === 0) return frames;

  const targetPos = new Map<number, number>();
  sortedTargets.forEach((idx, pos) => targetPos.set(idx, pos));

  const mode = options.mode ?? "uniform";
  const startDx = options.startDx ?? 0;
  const startDy = options.startDy ?? 0;
  const startDRot = options.startDRot ?? 0;
  const endDx = options.dx;
  const endDy = options.dy;
  const endDRot = options.dRot ?? 0;
  const count = sortedTargets.length;

  return frames.map((frame, fIdx) => {
    const pos = targetPos.get(fIdx);
    if (pos === undefined) return frame;

    let stepDx = endDx;
    let stepDy = endDy;
    let stepRot = endDRot;

    if (mode === "gradual") {
      let u = count <= 1 ? 1 : pos / (count - 1);
      if (options.easing === "smooth") {
        u = u * u * (3 - 2 * u);
      }
      stepDx = startDx + (endDx - startDx) * u;
      stepDy = startDy + (endDy - startDy) * u;
      stepRot = startDRot + (endDRot - startDRot) * u;
    }

    if (
      Math.abs(stepDx) < 1e-6 &&
      Math.abs(stepDy) < 1e-6 &&
      Math.abs(stepRot) < 1e-6
    ) {
      return frame;
    }

    return {
      ...frame,
      characters: frame.characters.map((ch) => {
        if (ch.id !== instanceId) return ch;
        const basePose = ch.pose;
        const charType: CharacterId = ch.characterId ?? "cartman";
        let nextPose = basePose;

        if (partSet.has("root")) {
          nextPose = {
            ...nextPose,
            x: round2(nextPose.x + stepDx),
            y: round2(nextPose.y + stepDy),
            rotation: round2(nextPose.rotation + stepRot),
          };
        }

        for (const partId of partList) {
          if (partId === "root") continue;
          const cur = getPosePartTransform(basePose, partId);
          if (!cur) continue;

          const ancestorAlreadyShifted = PART_ANCESTORS[partId].some((anc) =>
            partSet.has(anc)
          );
          let ldx = 0;
          let ldy = 0;
          if (!ancestorAlreadyShifted && (Math.abs(stepDx) >= 1e-6 || Math.abs(stepDy) >= 1e-6)) {
            [ldx, ldy] = stageDeltaToLocal2(
              stepDx,
              stepDy,
              getPartParentMatrix(basePose, partId, charType)
            );
          }

          nextPose = setPosePartTransform(nextPose, partId, {
            ...cur,
            offsetX: round2(cur.offsetX + ldx),
            offsetY: round2(cur.offsetY + ldy),
            rotation: round2(cur.rotation + stepRot),
          });
        }

        return { ...ch, pose: nextPose };
      }),
    };
  });
}
