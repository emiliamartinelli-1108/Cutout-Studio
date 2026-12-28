import {
  type CharacterId,
  type CharacterLayerId,
  type CharacterPose,
  type PartId,
} from "../types/studio";

export const CHARACTER_LAYER_LABELS: Record<CharacterLayerId, string> = {
  legs: "Legs",
  frontShoes: "Sitting Shoes",
  torso: "Torso / Body",
  collar: "Collar",
  spatula: "Spatula",
  leftArm: "Arm 1 & Hand 1",
  rightArm: "Arm 2 & Hand 2",
  head: "Head & Face",
  crossedArms: "Crossed Arms",
};

export const LAYER_TO_PART_ID: Record<CharacterLayerId, PartId> = {
  legs: "legs",
  frontShoes: "legs",
  torso: "torso",
  collar: "collar",
  spatula: "spatula",
  leftArm: "leftArm",
  rightArm: "rightArm",
  head: "head",
  crossedArms: "crossedArms",
};

export function getValidLayersForCharacter(characterId: CharacterId): CharacterLayerId[] {
  if (characterId === "chef") {
    return ["legs", "torso", "spatula", "leftArm", "rightArm", "head"];
  }
  if (characterId === "stan" || characterId === "kyle") {
    return [
      "legs",
      "frontShoes",
      "torso",
      "collar",
      "leftArm",
      "rightArm",
      "head",
      "crossedArms",
    ];
  }
  // Eric Cartman & Kenny McCormick
  return [
    "legs",
    "frontShoes",
    "torso",
    "leftArm",
    "rightArm",
    "head",
    "crossedArms",
  ];
}

/**
 * Computes the exact automatic back-to-front layer stack that matches each rig's
 * legacy boolean flags (headBehindTorso, legsInFront, arm frontLayer/overHead, collar.overHead).
 */
export function getAutoLayerOrder(
  characterId: CharacterId,
  pose: CharacterPose
): CharacterLayerId[] {
  const order: CharacterLayerId[] = [];
  const hasCollar = characterId === "stan" || characterId === "kyle";
  const hasSpatula = characterId === "chef";
  const hasShoes = characterId !== "chef";
  const hasCrossedArms = characterId !== "chef";

  const pushArms = (bucket: "behind" | "front" | "over") => {
    const match = (arm: CharacterPose["leftArm"]) => {
      if (bucket === "over") return Boolean(arm.overHead);
      if (bucket === "front") return Boolean(arm.frontLayer) && !arm.overHead;
      return !arm.frontLayer && !arm.overHead;
    };
    if (match(pose.leftArm)) order.push("leftArm");
    if (match(pose.rightArm)) order.push("rightArm");
  };

  if (!pose.legsInFront) order.push("legs");
  if (pose.headBehindTorso) order.push("head");
  if (hasSpatula && pose.headBehindTorso) order.push("spatula");
  pushArms("behind");
  order.push("torso");
  if (hasSpatula && !pose.headBehindTorso) order.push("spatula");
  pushArms("front");
  if (hasCollar && !pose.collar?.overHead) order.push("collar");
  if (!pose.headBehindTorso) order.push("head");
  if (hasCollar && pose.collar?.overHead) order.push("collar");
  pushArms("over");
  if (pose.legsInFront) order.push("legs");
  if (hasShoes) order.push("frontShoes");
  if (hasCrossedArms) order.push("crossedArms");

  return order;
}

/**
 * Returns the effective back-to-front layer array (index 0 = behind, last = in front).
 * Always contains every valid layer ID for the character exactly once.
 */
export function resolveCharacterLayerOrder(
  characterId: CharacterId,
  pose: CharacterPose
): CharacterLayerId[] {
  const valid = getValidLayersForCharacter(characterId);
  if (!pose.layerOrder || pose.layerOrder.length === 0) {
    return getAutoLayerOrder(characterId, pose);
  }
  const validSet = new Set(valid);
  const seen = new Set<CharacterLayerId>();
  const result: CharacterLayerId[] = [];
  for (const id of pose.layerOrder) {
    if (validSet.has(id) && !seen.has(id)) {
      result.push(id);
      seen.add(id);
    }
  }
  // Ensure any newly introduced or missing layers are appended gracefully
  const auto = getAutoLayerOrder(characterId, pose);
  for (const id of auto) {
    if (!seen.has(id)) {
      result.push(id);
      seen.add(id);
    }
  }
  return result;
}

/** Replays the torso hierarchical transform so torso-attached layers can draw in any Z-order. */
export function withTorsoTransform(
  ctx: CanvasRenderingContext2D,
  pose: CharacterPose,
  tpX: number,
  tpY: number,
  fn: () => void
): void {
  ctx.save();
  ctx.translate(pose.torso.offsetX + tpX, pose.torso.offsetY + tpY);
  ctx.rotate((pose.torso.rotation * Math.PI) / 180);
  ctx.scale(
    (pose.torso.scale ?? 1) * (pose.torso.scaleX ?? 1),
    (pose.torso.scale ?? 1) * (pose.torso.scaleY ?? 1)
  );
  fn();
  ctx.restore();
}

/** Moves a layer to be immediately behind (`dir = -1`) or in front of (`dir = 1`) its neighbor. */
export function moveLayerStep(
  order: CharacterLayerId[],
  layerId: CharacterLayerId,
  dir: -1 | 1
): CharacterLayerId[] {
  const idx = order.indexOf(layerId);
  if (idx === -1) return order;
  const target = idx + dir;
  if (target < 0 || target >= order.length) return order;
  const next = [...order];
  const [item] = next.splice(idx, 1);
  next.splice(target, 0, item);
  return next;
}

/** Moves a layer from `fromIndex` to `toIndex` within a back-to-front array. */
export function reorderLayerArray(
  order: CharacterLayerId[],
  fromIndex: number,
  toIndex: number
): CharacterLayerId[] {
  if (
    fromIndex === toIndex ||
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= order.length ||
    toIndex >= order.length
  ) {
    return order;
  }
  const next = [...order];
  const [item] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, item);
  return next;
}

/** Keeps an explicit custom layerOrder aligned when a legacy quick toggle (e.g. Behind Torso / Over Head / Legs in Front) is pressed. */
export function moveLayerRelativeTo(
  order: CharacterLayerId[],
  layerId: CharacterLayerId,
  anchorId: CharacterLayerId,
  position: "before" | "after"
): CharacterLayerId[] {
  const next = order.filter((id) => id !== layerId);
  const anchorIdx = next.indexOf(anchorId);
  if (anchorIdx === -1) return order;
  const insertAt = position === "before" ? anchorIdx : anchorIdx + 1;
  next.splice(insertAt, 0, layerId);
  return next;
}

/**
 * Determines whether a character's face features (eyes, eyebrows, mouth, and hat/hood)
 * should be horizontally mirrored inside the head assembly transform so they stay aligned
 * with the head sprite when flipped.
 *
 * - Eric Cartman's sideways head (head[1]) is authored facing LEFT with flipX=true, so
 *   unflipping it (flipX=false) mirrors the face features to face RIGHT.
 * - Stan Marsh uses a symmetric head sphere with a directional sideways hat (hat[0]), so
 *   flipping either head.flipX or hat.flipX mirrors the sideways face and hat together.
 * - All other characters author sideways face offsets for flipX=false.
 */
export function getHeadFaceMirrorX(characterId: CharacterId, pose: CharacterPose): boolean {
  if (characterId === "cartman" && pose.head.spriteIndex === 1) {
    return !pose.head.flipX;
  }
  if (characterId === "stan" && pose.hat?.enabled && pose.hat.spriteIndex === 0) {
    return Boolean(pose.head.flipX) !== Boolean(pose.hat.flipX);
  }
  return Boolean(pose.head.flipX);
}

/**
 * Applies horizontal/vertical mirroring around the head sprite center axis so face features
 * (and hat/hood) flip identically to the head sprite itself.
 */
export function withHeadFaceMirror(
  ctx: CanvasRenderingContext2D,
  mirrorX: boolean,
  mirrorY: boolean,
  hpX: number,
  hpY: number,
  headH: number,
  fn: () => void
): void {
  if (!mirrorX && !mirrorY) {
    fn();
    return;
  }
  ctx.save();
  const centerX = -hpX;
  const centerY = -headH / 2 - hpY;
  ctx.translate(centerX, centerY);
  ctx.scale(mirrorX ? -1 : 1, mirrorY ? -1 : 1);
  ctx.translate(-centerX, -centerY);
  fn();
  ctx.restore();
}

