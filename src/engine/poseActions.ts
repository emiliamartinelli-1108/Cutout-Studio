import {
  type AnimationFrame,
  type CharacterId,
  type CharacterPose,
  type CustomPosePreset,
  type PartId,
  type PartTransform,
} from "../types/studio";
import { clonePose, uid } from "./poseDefaults";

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
