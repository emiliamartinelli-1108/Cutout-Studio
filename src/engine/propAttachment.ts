import {
  type CharacterInstance,
  type JointPoint,
  type LightingSettings,
  type PropAttachment,
  type PropInstance,
  STAGE_HEIGHT,
  STAGE_WIDTH,
} from "../types/studio";
import { renderCharactersWithUnifiedShadows } from "./characterRenderer";
import { resolvePropForStage } from "./customAssets";

let scratchCanvas: HTMLCanvasElement | null = null;

/** Compute exact world-space stage joints for a frame's characters (for hand-attached props). */
export function computeStageCharacterJoints(
  characters: CharacterInstance[],
  lighting?: LightingSettings
): JointPoint[] {
  if (characters.length === 0 || typeof document === "undefined") return [];
  if (!scratchCanvas) {
    scratchCanvas = document.createElement("canvas");
    scratchCanvas.width = STAGE_WIDTH;
    scratchCanvas.height = STAGE_HEIGHT;
  }
  const ctx = scratchCanvas.getContext("2d");
  if (!ctx) return [];
  ctx.clearRect(0, 0, STAGE_WIDTH, STAGE_HEIGHT);
  const joints: JointPoint[] = [];
  renderCharactersWithUnifiedShadows(ctx, characters, {
    lighting,
    collectJoints: joints,
  });
  return joints;
}

/**
 * Attach a prop to a character's left or right hand (like Chef's spatula).
 * Preserves the prop's current visual position if it is already near the hand,
 * or snaps it neatly right onto the hand pivot when snapping is requested.
 */
export function buildHandAttachment(
  prop: PropInstance,
  character: CharacterInstance,
  hand: "leftHand" | "rightHand",
  joints: JointPoint[],
  snapToHand = true
): PropAttachment {
  const joint = joints.find(
    (j) => j.characterId === character.id && j.partId === hand
  );
  const handWorldAngle =
    joint && joint.endX !== undefined && joint.endY !== undefined
      ? (Math.atan2(joint.endY - joint.y, joint.endX - joint.x) * 180) / Math.PI
      : 0;

  if (!joint || snapToHand) {
    return {
      characterId: character.id,
      hand,
      offsetX: 0,
      offsetY: 0,
      rotationOffset: 0,
      handBaseAngle: handWorldAngle,
      flipXOnAttach: Boolean(character.pose.flipX),
    };
  }

  return {
    characterId: character.id,
    hand,
    offsetX: Math.round(prop.x - joint.x),
    offsetY: Math.round(prop.y - joint.y),
    rotationOffset: Math.round(prop.rotation),
    handBaseAngle: handWorldAngle,
    flipXOnAttach: Boolean(character.pose.flipX),
  };
}

/** Detach a prop from a character's hand while keeping its exact current stage position & rotation. */
export function detachPropFromHand(
  prop: PropInstance,
  characters: CharacterInstance[],
  joints: JointPoint[]
): PropInstance {
  const resolved = resolvePropForStage(prop, joints, characters);
  return {
    ...prop,
    x: Math.round(resolved.x),
    y: Math.round(resolved.y),
    rotation: Math.round(resolved.rotation),
    flipX: resolved.flipX,
    attachedTo: null,
  };
}
