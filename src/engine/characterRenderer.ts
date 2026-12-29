import {
  type CharacterInstance,
  type CharacterPose,
  DEFAULT_SHADOW_PARTS,
  type HandleFilter,
  type JointPoint,
  type LightingSettings,
  type PartId,
  type RigMode,
  type ShadowPartId,
  STAGE_HEIGHT,
  STAGE_WIDTH,
} from "../types/studio";
import { SINGLE_EYE_INDICES, type SpriteSheetKey } from "../data/cartmanSprites";
import { drawImageMipmapped, type LoadedSprite, spriteAtlas } from "./spriteAtlas";
import { getColoredSpriteCanvas } from "./partColorizer";
import { getDirectionalShadow } from "./lightingRenderer";
import { renderStanCharacter, type ShadowRenderMode } from "./stanRig";
import { renderKyleCharacter } from "./kyleRig";
import { renderKennyCharacter } from "./kennyRig";
import { renderChefCharacter } from "./chefRig";
import {
  getHeadFaceMirrorX,
  resolveCharacterLayerOrder,
  withHeadFaceMirror,
  withTorsoTransform,
} from "./layerOrder";

// Master scale converting raw 2000x2000 sprite coordinates to 1280x720 stage pixels
// Sized proportionally from c7znzjhsxaqc1_f5abb134.jpeg (~219.5px tall vs Chef 560px)
export const RIG_UNIT = 0.3551;
const DEG = Math.PI / 180;

// Exact front-facing offsets measured from Cartman_outlined_8a2ae78b.png (scale ratio 0.30714)
export const FRONT_REF = {
  legsOffsetX: -2,
  legsBottomY: 29,
  headOffsetX: -2,
  headBottomY: -155,

  // Left Arm (arm1[0], 0.87px err) & Hand 1 (hand1[18], IoU 0.955)
  leftShoulderX: -204,
  leftShoulderY: -278,
  leftHandCenterX: -274,
  leftHandCenterY: -159,

  // Right Arm (arm2[2], 0.83px err) & Hand 2 (hand2[18], IoU 0.953)
  rightShoulderX: 218,
  rightShoulderY: -275,
  rightHandCenterX: 281,
  rightHandCenterY: -170,

  // Face features relative to Head bottom center (0, 0)
  eyesX: 14,
  eyesY: -207,
  leftBrowX: -33,
  leftBrowY: -284,
  rightBrowX: 61,
  rightBrowY: -282,
  mouthX: 16,
  mouthY: -63,
};

interface ArmAnchors {
  shoulder: [number, number];
  wrist: [number, number];
}

const ARM1_ANCHORS: ArmAnchors[] = [
  { shoulder: [0.613, 0.296], wrist: [0.288, 0.826] },
  { shoulder: [0.80, 0.16], wrist: [0.26, 0.86] },
  { shoulder: [0.80, 0.18], wrist: [0.22, 0.82] },
  { shoulder: [0.74, 0.18], wrist: [0.24, 0.82] },
  { shoulder: [0.72, 0.20], wrist: [0.28, 0.82] },
];

const ARM2_ANCHORS: ArmAnchors[] = [
  { shoulder: [0.20, 0.16], wrist: [0.74, 0.86] },
  { shoulder: [0.20, 0.18], wrist: [0.80, 0.82] },
  { shoulder: [0.312, 0.181], wrist: [0.675, 0.753] },
  { shoulder: [0.26, 0.18], wrist: [0.76, 0.82] },
  { shoulder: [0.28, 0.20], wrist: [0.72, 0.82] },
];

function getHandWristAnchor(side: "left" | "right", spriteIndex: number): [number, number] {
  if (spriteIndex === 18 || spriteIndex === 19) {
    return side === "left" ? [0.55, 0.336] : [0.393, 0.264];
  }
  return [0.5, 0.5];
}

let onionCanvas: HTMLCanvasElement | null = null;
function getOnionCanvas(): HTMLCanvasElement {
  if (!onionCanvas) {
    onionCanvas = document.createElement("canvas");
    onionCanvas.width = STAGE_WIDTH;
    onionCanvas.height = STAGE_HEIGHT;
  }
  return onionCanvas;
}

export function isPartShadowEnabled(pose: CharacterPose, part: ShadowPartId): boolean {
  if (!pose.showPaperShadow) return false;
  if (pose.shadowParts && typeof pose.shadowParts[part] === "boolean") {
    return pose.shadowParts[part]!;
  }
  return DEFAULT_SHADOW_PARTS[part];
}

function applyPaperShadow(
  ctx: CanvasRenderingContext2D,
  enabled: boolean,
  lighting?: LightingSettings,
  strong = false,
  shadowScale = 1
) {
  const sh = getDirectionalShadow(lighting, enabled, strong, shadowScale);
  ctx.shadowColor = sh.color;
  ctx.shadowBlur = sh.blur;
  ctx.shadowOffsetX = sh.offsetX;
  ctx.shadowOffsetY = sh.offsetY;
}

function getWorldPoint(ctx: CanvasRenderingContext2D, lx = 0, ly = 0): [number, number] {
  const m = ctx.getTransform();
  return [m.a * lx + m.c * ly + m.e, m.b * lx + m.d * ly + m.f];
}

function drawSpriteAt(
  ctx: CanvasRenderingContext2D,
  sourceCanvas: HTMLCanvasElement | null,
  dw: number,
  dh: number,
  drawX: number,
  drawY: number,
  scaleX = 1,
  scaleY = 1,
  flipX = false,
  flipY = false
) {
  if (!sourceCanvas) return;
  ctx.save();
  ctx.translate(drawX + dw / 2, drawY + dh / 2);
  ctx.scale((flipX ? -1 : 1) * scaleX, (flipY ? -1 : 1) * scaleY);
  drawImageMipmapped(ctx, sourceCanvas, -dw / 2, -dh / 2, dw, dh);
  ctx.restore();
}

function getRecolored(
  sheet: SpriteSheetKey,
  spriteIndex: number,
  sprite: LoadedSprite | null,
  pose: CharacterPose,
  browZone?: "leftBrow" | "rightBrow"
): HTMLCanvasElement | null {
  if (!sprite) return null;
  return getColoredSpriteCanvas(
    sheet,
    spriteIndex,
    sprite,
    pose.partColors,
    browZone ? { browZone } : undefined
  );
}

export interface RenderCharacterOptions {
  character: CharacterInstance;
  collectJoints?: JointPoint[];
  selectedPart?: PartId | null;
  isSelectedCharacter?: boolean;
  isOnion?: boolean;
  lighting?: LightingSettings;
  shadowMode?: ShadowRenderMode;
}

function drawArmChain(
  ctx: CanvasRenderingContext2D,
  side: "left" | "right",
  pose: CharacterPose,
  characterId: string,
  shoulderX: number,
  shoulderY: number,
  isOnion: boolean,
  lighting: LightingSettings | undefined,
  collectJoints: JointPoint[] | undefined,
  shadowScale: number,
  shadowMode: ShadowRenderMode
) {
  const isLeft = side === "left";
  const arm = isLeft ? pose.leftArm : pose.rightArm;
  const hand = isLeft ? pose.leftHand : pose.rightHand;
  if ((arm.opacity ?? 1) <= 0 && (hand.opacity ?? 1) <= 0) return;

  const armSheet: SpriteSheetKey = isLeft ? "arm1" : "arm2";
  const handSheet: SpriteSheetKey = isLeft ? "hand1" : "hand2";
  const anchorsList = isLeft ? ARM1_ANCHORS : ARM2_ANCHORS;
  const armPartId: PartId = isLeft ? "leftArm" : "rightArm";
  const handPartId: PartId = isLeft ? "leftHand" : "rightHand";
  const armShadowId: ShadowPartId = isLeft ? "leftArm" : "rightArm";
  const handShadowId: ShadowPartId = isLeft ? "leftHand" : "rightHand";

  const armSprite = spriteAtlas.getSprite(armSheet, arm.spriteIndex);
  const handSprite = spriteAtlas.getSprite(handSheet, hand.spriteIndex);
  const anchors = anchorsList[arm.spriteIndex % anchorsList.length] ?? anchorsList[0];

  const sW = armSprite ? armSprite.w : isLeft ? 194 : 138;
  const sH = armSprite ? armSprite.h : isLeft ? 196 : 141;

  const basePivotX = anchors.shoulder[0] * sW;
  const basePivotY = anchors.shoulder[1] * sH;
  const pivotX = basePivotX + (arm.pivotX ?? 0);
  const pivotY = basePivotY + (arm.pivotY ?? 0);

  const wristLocalX = anchors.wrist[0] * sW - pivotX;
  const wristLocalY = anchors.wrist[1] * sH - pivotY;

  ctx.save();
  ctx.translate(
    shoulderX + arm.offsetX + (arm.pivotX ?? 0),
    shoulderY + arm.offsetY + (arm.pivotY ?? 0)
  );
  ctx.rotate(arm.rotation * DEG);
  ctx.scale(
    (arm.scale ?? 1) * (arm.scaleX ?? 1),
    (arm.scale ?? 1) * (arm.scaleY ?? 1)
  );

  if (collectJoints) {
    const [wx, wy] = getWorldPoint(ctx, 0, 0);
    const [ex, ey] = getWorldPoint(ctx, wristLocalX, wristLocalY);
    collectJoints.push({
      characterId,
      partId: armPartId,
      x: wx,
      y: wy,
      endX: ex,
      endY: ey,
      kind: "pivot",
      label: isLeft ? "Arm 1 Shoulder" : "Arm 2 Shoulder",
    });
  }

  const prevAlpha = ctx.globalAlpha;
  const drawArmSprite =
    shadowMode !== "shadow-casters-arm" || isPartShadowEnabled(pose, armShadowId);
  if (drawArmSprite) {
    ctx.globalAlpha = prevAlpha * (arm.opacity ?? 1);
    const armInlineShadow =
      shadowMode === "normal" && !isOnion && isPartShadowEnabled(pose, armShadowId);
    applyPaperShadow(ctx, armInlineShadow, lighting, false, shadowScale);
    drawSpriteAt(
      ctx,
      getRecolored(armSheet, arm.spriteIndex, armSprite, pose),
      sW,
      sH,
      -pivotX,
      -pivotY,
      1,
      1,
      arm.flipX,
      arm.flipY
    );
    ctx.globalAlpha = prevAlpha;
  }

  // Hand child attached to wrist cuff (mirror cuff anchor when hand is flipped!)
  ctx.save();
  ctx.translate(
    wristLocalX + hand.offsetX + (hand.pivotX ?? 0),
    wristLocalY + hand.offsetY + (hand.pivotY ?? 0)
  );
  ctx.rotate(hand.rotation * DEG);
  ctx.scale(
    (hand.scale ?? 1) * (hand.scaleX ?? 1),
    (hand.scale ?? 1) * (hand.scaleY ?? 1)
  );

  const hW = handSprite ? handSprite.w : 120;
  const hH = handSprite ? handSprite.h : 95;
  const [hwx, hwy] = getHandWristAnchor(side, hand.spriteIndex);
  const hwxEff = hand.flipX ? 1 - hwx : hwx;
  const hwyEff = hand.flipY ? 1 - hwy : hwy;
  const handPivotX = hwxEff * hW + (hand.pivotX ?? 0);
  const handPivotY = hwyEff * hH + (hand.pivotY ?? 0);

  if (collectJoints) {
    const [hx, hy] = getWorldPoint(ctx, 0, 0);
    const [hex, hey] = getWorldPoint(ctx, isLeft ? (hand.flipX ? 44 : -44) : (hand.flipX ? -44 : 44), 18);
    collectJoints.push({
      characterId,
      partId: handPartId,
      x: hx,
      y: hy,
      endX: hex,
      endY: hey,
      kind: "pivot",
      label: isLeft ? "Hand 1 Wrist" : "Hand 2 Wrist",
    });
  }

  const drawHandSprite =
    shadowMode !== "shadow-casters-arm" || isPartShadowEnabled(pose, handShadowId);
  if (drawHandSprite) {
    ctx.globalAlpha = prevAlpha * (hand.opacity ?? 1);
    const handInlineShadow =
      shadowMode === "normal" && !isOnion && isPartShadowEnabled(pose, handShadowId);
    applyPaperShadow(ctx, handInlineShadow, lighting, false, shadowScale);
    drawSpriteAt(
      ctx,
      getRecolored(handSheet, hand.spriteIndex, handSprite, pose),
      hW,
      hH,
      -handPivotX,
      -handPivotY,
      1,
      1,
      hand.flipX,
      hand.flipY
    );
  }
  ctx.restore();

  ctx.restore();
}

function drawLegsPart(
  ctx: CanvasRenderingContext2D,
  characterId: string,
  pose: CharacterPose,
  legsSprite: LoadedSprite | null,
  legsW: number,
  legsH: number,
  isOnion: boolean,
  lighting: LightingSettings | undefined,
  collectJoints: JointPoint[] | undefined,
  shadowScale: number,
  shadowMode: ShadowRenderMode
) {
  ctx.save();
  const legsPivotX = FRONT_REF.legsOffsetX + pose.legs.offsetX + (pose.legs.pivotX ?? 0);
  const legsPivotY =
    FRONT_REF.legsBottomY - legsH / 2 + pose.legs.offsetY + (pose.legs.pivotY ?? 0);
  ctx.translate(legsPivotX, legsPivotY);
  ctx.rotate(pose.legs.rotation * DEG);
  ctx.scale(
    (pose.legs.scale ?? 1) * (pose.legs.scaleX ?? 1),
    (pose.legs.scale ?? 1) * (pose.legs.scaleY ?? 1)
  );
  if (collectJoints) {
    const [lx, ly] = getWorldPoint(ctx, 0, 0);
    const [lex, ley] = getWorldPoint(ctx, 0, legsH * 0.45);
    collectJoints.push({
      characterId,
      partId: "legs",
      x: lx,
      y: ly,
      endX: lex,
      endY: ley,
      kind: "pivot",
      label: "Hips / Legs",
    });
  }
  ctx.globalAlpha = pose.legs.opacity ?? 1;
  const legsInlineShadow =
    shadowMode === "normal" && !isOnion && isPartShadowEnabled(pose, "legs");
  applyPaperShadow(ctx, legsInlineShadow, lighting, true, shadowScale);
  drawSpriteAt(
    ctx,
    getRecolored("legs", pose.legs.spriteIndex, legsSprite, pose),
    legsW,
    legsH,
    -legsW / 2 - (pose.legs.pivotX ?? 0),
    -legsH / 2 - (pose.legs.pivotY ?? 0),
    1,
    1,
    pose.legs.flipX,
    pose.legs.flipY
  );
  ctx.restore();
}

function drawFrontShoesOverlay(
  ctx: CanvasRenderingContext2D,
  pose: CharacterPose,
  isOnion: boolean,
  lighting: LightingSettings | undefined,
  shadowScale: number,
  shadowMode: ShadowRenderMode
) {
  const fs = pose.frontShoes;
  if (!fs || !fs.enabled) return;
  const shoeL = spriteAtlas.getSprite("legs", 0);
  const shoeR = spriteAtlas.getSprite("legs", 1);
  ctx.save();
  ctx.globalAlpha = pose.legs.opacity ?? 1;
  const shoeInlineShadow =
    shadowMode === "normal" && !isOnion && isPartShadowEnabled(pose, "legs");
  applyPaperShadow(ctx, shoeInlineShadow, lighting, true, shadowScale);
  if (shoeL) {
    const cy = fs.leftY ?? fs.y;
    drawSpriteAt(
      ctx,
      getRecolored("legs", 0, shoeL, pose),
      shoeL.w,
      shoeL.h,
      fs.leftX - shoeL.w / 2,
      cy - shoeL.h / 2,
      fs.scale,
      fs.scale
    );
  }
  if (shoeR) {
    const cy = fs.rightY ?? fs.y;
    drawSpriteAt(
      ctx,
      getRecolored("legs", 1, shoeR, pose),
      shoeR.w,
      shoeR.h,
      fs.rightX - shoeR.w / 2,
      cy - shoeR.h / 2,
      fs.scale,
      fs.scale
    );
  }
  ctx.restore();
}

function drawHeadAssembly(
  ctx: CanvasRenderingContext2D,
  characterId: string,
  pose: CharacterPose,
  headSprite: LoadedSprite | null,
  headW: number,
  headH: number,
  tpX: number,
  tpY: number,
  isOnion: boolean,
  lighting: LightingSettings | undefined,
  collectJoints: JointPoint[] | undefined,
  shadowScale: number,
  shadowMode: ShadowRenderMode
) {
  const hpX = pose.head.pivotX ?? 0;
  const hpY = pose.head.pivotY ?? 0;
  ctx.save();
  ctx.translate(
    FRONT_REF.headOffsetX + pose.head.offsetX + hpX - tpX,
    FRONT_REF.headBottomY + pose.head.offsetY + hpY - tpY
  );
  ctx.rotate(pose.head.rotation * DEG);
  ctx.scale(
    (pose.head.scale ?? 1) * (pose.head.scaleX ?? 1),
    (pose.head.scale ?? 1) * (pose.head.scaleY ?? 1)
  );

  if (collectJoints) {
    const [hx, hy] = getWorldPoint(ctx, 0, 0);
    const [hex, hey] = getWorldPoint(ctx, 0, -headH * 0.88);
    collectJoints.push({
      characterId,
      partId: "head",
      x: hx,
      y: hy,
      endX: hex,
      endY: hey,
      kind: "pivot",
      label: "Neck / Head",
    });
  }

  const drawHeadSprite =
    shadowMode !== "shadow-casters-non-arm" || isPartShadowEnabled(pose, "head");
  if (drawHeadSprite) {
    ctx.save();
    ctx.globalAlpha = pose.head.opacity ?? 1;
    const headInlineShadow =
      shadowMode === "normal" && !isOnion && isPartShadowEnabled(pose, "head");
    applyPaperShadow(ctx, headInlineShadow, lighting, true, shadowScale);
    drawSpriteAt(
      ctx,
      getRecolored("head", pose.head.spriteIndex, headSprite, pose),
      headW,
      headH,
      -headW / 2 - hpX,
      -headH - hpY,
      1,
      1,
      pose.head.flipX,
      pose.head.flipY
    );
    ctx.restore();
  }

  const drawFaceDetails =
    shadowMode === "normal" || shadowMode === "no-outer-shadow";
  const mirrorFaceX = getHeadFaceMirrorX("cartman", pose);

  withHeadFaceMirror(ctx, mirrorFaceX, false, hpX, hpY, headH, () => {
  // Eyes
  if (drawFaceDetails && pose.eyes.enabled) {
    const eyeSprite = spriteAtlas.getSprite("eyes", pose.eyes.spriteIndex);
    if (eyeSprite) {
      ctx.save();
      ctx.translate(
        FRONT_REF.eyesX + pose.eyes.offsetX - hpX,
        FRONT_REF.eyesY + pose.eyes.offsetY - hpY
      );
      ctx.rotate(pose.eyes.rotation * DEG);
      ctx.scale(
        (pose.eyes.scale ?? 1) * (pose.eyes.scaleX ?? 1),
        (pose.eyes.scale ?? 1) * (pose.eyes.scaleY ?? 1)
      );
      ctx.globalAlpha = pose.eyes.opacity ?? 1;
      applyPaperShadow(ctx, !isOnion && isPartShadowEnabled(pose, "eyes"), lighting, false, shadowScale);
      if (collectJoints) {
        const [ex, ey] = getWorldPoint(ctx, 0, 0);
        collectJoints.push({
          characterId,
          partId: "eyes",
          x: ex,
          y: ey,
          kind: "face",
          label: "Eyes",
        });
      }
      const isSingleEye = SINGLE_EYE_INDICES.includes(pose.eyes.spriteIndex);
      const drawDualSingle = isSingleEye && Boolean(pose.eyes.dualSingle);
      const eyeCanvas = getRecolored("eyes", pose.eyes.spriteIndex, eyeSprite, pose);
      if (drawDualSingle) {
        const halfSpan = (pose.eyes.spacing ?? 78) * 0.5;
        drawSpriteAt(
          ctx,
          eyeCanvas,
          eyeSprite.w,
          eyeSprite.h,
          -halfSpan - eyeSprite.w / 2,
          -eyeSprite.h / 2,
          1,
          1,
          pose.eyes.flipX,
          pose.eyes.flipY
        );
        drawSpriteAt(
          ctx,
          eyeCanvas,
          eyeSprite.w,
          eyeSprite.h,
          halfSpan - eyeSprite.w / 2,
          -eyeSprite.h / 2,
          1,
          1,
          pose.eyes.mirrorPair ? !pose.eyes.flipX : pose.eyes.flipX,
          pose.eyes.flipY
        );
      } else {
        drawSpriteAt(
          ctx,
          eyeCanvas,
          eyeSprite.w,
          eyeSprite.h,
          -eyeSprite.w / 2,
          -eyeSprite.h / 2,
          1,
          1,
          pose.eyes.flipX,
          pose.eyes.flipY
        );
      }
      ctx.restore();
    }
  }

  // Independent Left Eyebrow
  if (drawFaceDetails && pose.leftBrow.enabled) {
    const browSprite = spriteAtlas.getSprite("eyebrows", pose.leftBrow.spriteIndex);
    if (browSprite) {
      ctx.save();
      ctx.translate(
        FRONT_REF.leftBrowX + pose.leftBrow.offsetX - hpX,
        FRONT_REF.leftBrowY + pose.leftBrow.offsetY - hpY
      );
      ctx.rotate(pose.leftBrow.rotation * DEG);
      ctx.scale(
        (pose.leftBrow.scale ?? 1) * (pose.leftBrow.scaleX ?? 1),
        (pose.leftBrow.scale ?? 1) * (pose.leftBrow.scaleY ?? 1)
      );
      ctx.globalAlpha = pose.leftBrow.opacity ?? 1;
      applyPaperShadow(ctx, !isOnion && isPartShadowEnabled(pose, "leftBrow"), lighting, false, shadowScale);
      if (collectJoints) {
        const [bx, by] = getWorldPoint(ctx, 0, 0);
        collectJoints.push({
          characterId,
          partId: "leftBrow",
          x: bx,
          y: by,
          kind: "face",
          label: "Left Eyebrow",
        });
      }
      drawSpriteAt(
        ctx,
        getRecolored("eyebrows", pose.leftBrow.spriteIndex, browSprite, pose, "leftBrow"),
        browSprite.w,
        browSprite.h,
        -browSprite.w / 2,
        -browSprite.h / 2,
        1,
        1,
        pose.leftBrow.flipX,
        pose.leftBrow.flipY
      );
      ctx.restore();
    }
  }

  // Independent Right Eyebrow
  if (drawFaceDetails && pose.rightBrow.enabled) {
    const browSprite = spriteAtlas.getSprite("eyebrows", pose.rightBrow.spriteIndex);
    if (browSprite) {
      ctx.save();
      ctx.translate(
        FRONT_REF.rightBrowX + pose.rightBrow.offsetX - hpX,
        FRONT_REF.rightBrowY + pose.rightBrow.offsetY - hpY
      );
      ctx.rotate(pose.rightBrow.rotation * DEG);
      ctx.scale(
        (pose.rightBrow.scale ?? 1) * (pose.rightBrow.scaleX ?? 1),
        (pose.rightBrow.scale ?? 1) * (pose.rightBrow.scaleY ?? 1)
      );
      ctx.globalAlpha = pose.rightBrow.opacity ?? 1;
      applyPaperShadow(ctx, !isOnion && isPartShadowEnabled(pose, "rightBrow"), lighting, false, shadowScale);
      if (collectJoints) {
        const [bx, by] = getWorldPoint(ctx, 0, 0);
        collectJoints.push({
          characterId,
          partId: "rightBrow",
          x: bx,
          y: by,
          kind: "face",
          label: "Right Eyebrow",
        });
      }
      drawSpriteAt(
        ctx,
        getRecolored("eyebrows", pose.rightBrow.spriteIndex, browSprite, pose, "rightBrow"),
        browSprite.w,
        browSprite.h,
        -browSprite.w / 2,
        -browSprite.h / 2,
        1,
        1,
        pose.rightBrow.flipX,
        pose.rightBrow.flipY
      );
      ctx.restore();
    }
  }

  // Mouth
  if (drawFaceDetails && pose.mouth.enabled) {
    const mouthSprite = spriteAtlas.getSprite("mouth", pose.mouth.spriteIndex);
    if (mouthSprite) {
      ctx.save();
      ctx.translate(
        FRONT_REF.mouthX + pose.mouth.offsetX - hpX,
        FRONT_REF.mouthY + pose.mouth.offsetY - hpY
      );
      ctx.rotate(pose.mouth.rotation * DEG);
      ctx.scale(
        (pose.mouth.scale ?? 1) * (pose.mouth.scaleX ?? 1),
        (pose.mouth.scale ?? 1) * (pose.mouth.scaleY ?? 1)
      );
      ctx.globalAlpha = pose.mouth.opacity ?? 1;
      applyPaperShadow(ctx, !isOnion && isPartShadowEnabled(pose, "mouth"), lighting, false, shadowScale);
      if (collectJoints) {
        const [mx, my] = getWorldPoint(ctx, 0, 0);
        collectJoints.push({
          characterId,
          partId: "mouth",
          x: mx,
          y: my,
          kind: "face",
          label: "Mouth",
        });
      }
      drawSpriteAt(
        ctx,
        getRecolored("mouth", pose.mouth.spriteIndex, mouthSprite, pose),
        mouthSprite.w,
        mouthSprite.h,
        -mouthSprite.w / 2,
        -mouthSprite.h / 2,
        1,
        1,
        pose.mouth.flipX,
        pose.mouth.flipY
      );
      ctx.restore();
    }
  }
  });

  ctx.restore();
}

export function renderCharacter(
  ctx: CanvasRenderingContext2D,
  opts: RenderCharacterOptions
): void {
  const {
    character,
    collectJoints,
    isOnion = false,
    lighting,
    shadowMode = "normal",
  } = opts;
  if (character.characterId === "stan") {
    renderStanCharacter(ctx, {
      character,
      collectJoints,
      isOnion,
      lighting,
      shadowMode,
    });
    return;
  }
  if (character.characterId === "kyle") {
    renderKyleCharacter(ctx, {
      character,
      collectJoints,
      isOnion,
      lighting,
      shadowMode,
    });
    return;
  }
  if (character.characterId === "kenny") {
    renderKennyCharacter(ctx, {
      character,
      collectJoints,
      isOnion,
      lighting,
      shadowMode,
    });
    return;
  }
  if (character.characterId === "chef") {
    renderChefCharacter(ctx, {
      character,
      collectJoints,
      isOnion,
      lighting,
      shadowMode,
    });
    return;
  }
  const { pose } = character;
  const baseM = ctx.getTransform();
  const shadowScale = Math.hypot(baseM.a, baseM.b) || 1;
  const joints =
    shadowMode === "normal" || shadowMode === "no-outer-shadow"
      ? collectJoints
      : undefined;

  const torsoSprite = spriteAtlas.getSprite("torso", pose.torso.spriteIndex);
  const headSprite = spriteAtlas.getSprite("head", pose.head.spriteIndex);
  const legsSprite = spriteAtlas.getSprite("legs", pose.legs.spriteIndex);

  const torsoW = torsoSprite ? torsoSprite.w : 608;
  const torsoH = torsoSprite ? torsoSprite.h : 287;
  const headW = headSprite ? headSprite.w : 502;
  const headH = headSprite ? headSprite.h : 434;
  const legsW = legsSprite ? legsSprite.w : 571;
  const legsH = legsSprite ? legsSprite.h : 120;

  const drawBody = shadowMode !== "shadow-casters-arm";
  const drawLegs =
    drawBody &&
    (shadowMode !== "shadow-casters-non-arm" || isPartShadowEnabled(pose, "legs"));
  const drawTorso =
    drawBody &&
    (shadowMode !== "shadow-casters-non-arm" || isPartShadowEnabled(pose, "torso"));
  const drawHead =
    drawBody &&
    (shadowMode !== "shadow-casters-non-arm" || isPartShadowEnabled(pose, "head"));
  const drawArms =
    shadowMode !== "shadow-casters-non-arm" && shadowMode !== "body-mask";
  const drawFrontShoes =
    drawBody &&
    (shadowMode !== "shadow-casters-non-arm" || isPartShadowEnabled(pose, "legs"));
  const drawCrossedArms =
    drawBody &&
    shadowMode !== "body-mask" &&
    (shadowMode !== "shadow-casters-non-arm" || isPartShadowEnabled(pose, "crossedArms"));

  ctx.save();
  ctx.translate(pose.x, pose.y);
  ctx.rotate(pose.rotation * DEG);
  ctx.scale(
    (pose.flipX ? -1 : 1) * pose.scale * RIG_UNIT,
    pose.scale * RIG_UNIT
  );

  if (joints) {
    const [rx, ry] = getWorldPoint(ctx, 0, FRONT_REF.legsBottomY + 26);
    joints.push({
      characterId: character.id,
      partId: "root",
      x: rx,
      y: ry,
      kind: "root",
      label: "Move Character",
    });
  }

  const tpX = pose.torso.pivotX ?? 0;
  const tpY = pose.torso.pivotY ?? 0;
  const lSX = FRONT_REF.leftShoulderX - tpX;
  const lSY = FRONT_REF.leftShoulderY - tpY;
  const rSX = FRONT_REF.rightShoulderX - tpX;
  const rSY = FRONT_REF.rightShoulderY - tpY;

  const layers = resolveCharacterLayerOrder("cartman", pose);
  for (const layer of layers) {
    if (layer === "legs") {
      if (drawLegs) {
        drawLegsPart(ctx, character.id, pose, legsSprite, legsW, legsH, isOnion, lighting, joints, shadowScale, shadowMode);
      }
    } else if (layer === "frontShoes") {
      if (drawFrontShoes) {
        drawFrontShoesOverlay(ctx, pose, isOnion, lighting, shadowScale, shadowMode);
      }
    } else if (layer === "torso") {
      withTorsoTransform(ctx, pose, tpX, tpY, () => {
        if (joints) {
          const [tx, ty] = getWorldPoint(ctx, 0, 0);
          const [tex, tey] = getWorldPoint(ctx, 0, -torsoH * 0.48);
          joints.push({
            characterId: character.id,
            partId: "torso",
            x: tx,
            y: ty,
            endX: tex,
            endY: tey,
            kind: "pivot",
            label: "Waist / Torso",
          });
        }
        if (drawTorso) {
          ctx.save();
          ctx.globalAlpha = pose.torso.opacity ?? 1;
          const torsoInlineShadow =
            shadowMode === "normal" && !isOnion && isPartShadowEnabled(pose, "torso");
          applyPaperShadow(ctx, torsoInlineShadow, lighting, true, shadowScale);
          drawSpriteAt(
            ctx,
            getRecolored("torso", pose.torso.spriteIndex, torsoSprite, pose),
            torsoW,
            torsoH,
            -torsoW / 2 - tpX,
            -torsoH - tpY,
            1,
            1,
            pose.torso.flipX,
            pose.torso.flipY
          );
          ctx.restore();
        }
      });
    } else if (layer === "head") {
      if (drawHead) {
        withTorsoTransform(ctx, pose, tpX, tpY, () => {
          drawHeadAssembly(ctx, character.id, pose, headSprite, headW, headH, tpX, tpY, isOnion, lighting, joints, shadowScale, shadowMode);
        });
      }
    } else if (layer === "leftArm") {
      if (drawArms && !pose.crossedArms.enabled) {
        withTorsoTransform(ctx, pose, tpX, tpY, () => {
          drawArmChain(ctx, "left", pose, character.id, lSX, lSY, isOnion, lighting, joints, shadowScale, shadowMode);
        });
      }
    } else if (layer === "rightArm") {
      if (drawArms && !pose.crossedArms.enabled) {
        withTorsoTransform(ctx, pose, tpX, tpY, () => {
          drawArmChain(ctx, "right", pose, character.id, rSX, rSY, isOnion, lighting, joints, shadowScale, shadowMode);
        });
      }
    } else if (layer === "crossedArms") {
      if (drawCrossedArms && pose.crossedArms.enabled) {
        const caSprite = spriteAtlas.getSprite("torso", pose.crossedArms.spriteIndex);
        withTorsoTransform(ctx, pose, tpX, tpY, () => {
          ctx.translate(
            pose.crossedArms.offsetX - tpX,
            -torsoH * 0.36 + pose.crossedArms.offsetY - tpY
          );
          ctx.rotate(pose.crossedArms.rotation * DEG);
          ctx.scale(
            (pose.crossedArms.scale ?? 1) * (pose.crossedArms.scaleX ?? 1),
            (pose.crossedArms.scale ?? 1) * (pose.crossedArms.scaleY ?? 1)
          );
          if (joints) {
            const [cx, cy] = getWorldPoint(ctx, 0, 0);
            const [cex, cey] = getWorldPoint(ctx, 0, -torsoH * 0.28);
            joints.push({
              characterId: character.id,
              partId: "crossedArms",
              x: cx,
              y: cy,
              endX: cex,
              endY: cey,
              kind: "pivot",
              label: "Crossed Arms",
            });
          }
          if (caSprite) {
            ctx.globalAlpha = pose.crossedArms.opacity ?? 1;
            const caInlineShadow =
              shadowMode === "normal" && !isOnion && isPartShadowEnabled(pose, "crossedArms");
            applyPaperShadow(ctx, caInlineShadow, lighting, true, shadowScale);
            drawSpriteAt(
              ctx,
              getRecolored("torso", pose.crossedArms.spriteIndex, caSprite, pose),
              caSprite.w,
              caSprite.h,
              -caSprite.w / 2,
              -caSprite.h / 2,
              1.02,
              1.02,
              pose.crossedArms.flipX,
              pose.crossedArms.flipY
            );
          }
        });
      }
    }
  }

  ctx.restore(); // end root
}

let shadowRawCanvas: HTMLCanvasElement | null = null;
let shadowFinalCanvas: HTMLCanvasElement | null = null;
let shadowArmCanvas: HTMLCanvasElement | null = null;
let shadowBodyMaskCanvas: HTMLCanvasElement | null = null;

function ensureShadowScratch(
  existing: HTMLCanvasElement | null,
  w: number,
  h: number
): HTMLCanvasElement {
  const c = existing ?? document.createElement("canvas");
  if (c.width !== w || c.height !== h) {
    c.width = w;
    c.height = h;
  }
  return c;
}

/**
 * Renders all characters on a frame with a single unified drop-shadow layer:
 * 1) Shadows are scaled by the active canvas transform so they never drift or resize on zoom.
 * 2) Arms and hands are masked against each character's body silhouette so they only cast
 *    shadows outside the body (never across the coat/torso/head).
 * 3) All outer shadow silhouettes merge into one opaque buffer before blurring and tinting,
 *    so intersecting shadows (between parts or between characters) never double-darken.
 */
export function renderCharactersWithUnifiedShadows(
  ctx: CanvasRenderingContext2D,
  characters: CharacterInstance[],
  options: {
    lighting?: LightingSettings;
    collectJoints?: JointPoint[];
    selectedPart?: PartId | null;
    selectedCharacterId?: string | null;
  } = {}
): void {
  const { lighting, collectJoints, selectedPart, selectedCharacterId } = options;

  const hasShadowSettings =
    lighting !== undefined &&
    lighting.shadowOpacity > 0.001 &&
    (lighting.shadowDistance > 0 || lighting.shadowBlur > 0);
  const anyShadowChar =
    hasShadowSettings && characters.some((ch) => ch.pose.showPaperShadow);

  if (anyShadowChar && lighting) {
    const baseM = ctx.getTransform();
    const shadowScale = Math.hypot(baseM.a, baseM.b) || 1;
    const sh = getDirectionalShadow(lighting, true, true, shadowScale);
    const cw = ctx.canvas.width;
    const ch = ctx.canvas.height;

    shadowRawCanvas = ensureShadowScratch(shadowRawCanvas, cw, ch);
    shadowFinalCanvas = ensureShadowScratch(shadowFinalCanvas, cw, ch);
    shadowArmCanvas = ensureShadowScratch(shadowArmCanvas, cw, ch);
    shadowBodyMaskCanvas = ensureShadowScratch(shadowBodyMaskCanvas, cw, ch);

    const rctx = shadowRawCanvas.getContext("2d");
    const fctx = shadowFinalCanvas.getContext("2d");
    const actx = shadowArmCanvas.getContext("2d");
    const mctx = shadowBodyMaskCanvas.getContext("2d");

    if (rctx && fctx && actx && mctx) {
      for (const sctx of [rctx, fctx, actx, mctx]) {
        sctx.imageSmoothingEnabled = true;
        sctx.imageSmoothingQuality = "high";
      }
      rctx.setTransform(1, 0, 0, 1, 0, 0);
      rctx.clearRect(0, 0, cw, ch);
      rctx.globalCompositeOperation = "source-over";

      for (const char of characters) {
        if (!char.pose.showPaperShadow) continue;
        const p = char.pose;

        const hasNonArmShadow =
          isPartShadowEnabled(p, "legs") ||
          isPartShadowEnabled(p, "torso") ||
          isPartShadowEnabled(p, "head") ||
          (p.crossedArms.enabled && isPartShadowEnabled(p, "crossedArms")) ||
          ((char.characterId === "stan" || char.characterId === "kenny") &&
            Boolean(p.hat?.enabled) &&
            isPartShadowEnabled(p, "hat")) ||
          ((char.characterId === "stan" || char.characterId === "kyle") &&
            Boolean(p.collar?.enabled) &&
            isPartShadowEnabled(p, "collar")) ||
          (char.characterId === "chef" &&
            Boolean(p.spatula?.enabled) &&
            isPartShadowEnabled(p, "spatula"));

        if (hasNonArmShadow) {
          rctx.setTransform(
            baseM.a,
            baseM.b,
            baseM.c,
            baseM.d,
            baseM.e + sh.offsetX,
            baseM.f + sh.offsetY
          );
          renderCharacter(rctx, {
            character: char,
            isOnion: false,
            lighting,
            shadowMode: "shadow-casters-non-arm",
          });
        }

        const hasArmShadow =
          !p.crossedArms.enabled &&
          (isPartShadowEnabled(p, "leftArm") ||
            isPartShadowEnabled(p, "rightArm") ||
            isPartShadowEnabled(p, "leftHand") ||
            isPartShadowEnabled(p, "rightHand"));

        if (hasArmShadow) {
          actx.setTransform(1, 0, 0, 1, 0, 0);
          actx.clearRect(0, 0, cw, ch);
          actx.globalCompositeOperation = "source-over";
          actx.setTransform(
            baseM.a,
            baseM.b,
            baseM.c,
            baseM.d,
            baseM.e + sh.offsetX,
            baseM.f + sh.offsetY
          );
          renderCharacter(actx, {
            character: char,
            isOnion: false,
            lighting,
            shadowMode: "shadow-casters-arm",
          });

          mctx.setTransform(1, 0, 0, 1, 0, 0);
          mctx.clearRect(0, 0, cw, ch);
          mctx.globalCompositeOperation = "source-over";
          mctx.setTransform(baseM.a, baseM.b, baseM.c, baseM.d, baseM.e, baseM.f);
          renderCharacter(mctx, {
            character: char,
            isOnion: false,
            lighting,
            shadowMode: "body-mask",
          });

          // Erase any arm/hand shadow overlapping the character's own body silhouette
          actx.setTransform(1, 0, 0, 1, 0, 0);
          actx.globalCompositeOperation = "destination-out";
          actx.drawImage(shadowBodyMaskCanvas, 0, 0);
          actx.globalCompositeOperation = "source-over";

          rctx.setTransform(1, 0, 0, 1, 0, 0);
          rctx.drawImage(shadowArmCanvas, 0, 0);
        }
      }

      // Convert merged silhouette to uniform color and apply a single blur pass
      fctx.setTransform(1, 0, 0, 1, 0, 0);
      fctx.clearRect(0, 0, cw, ch);
      fctx.globalCompositeOperation = "source-over";
      fctx.filter = sh.blur > 0.05 ? `blur(${sh.blur.toFixed(2)}px)` : "none";
      fctx.drawImage(shadowRawCanvas, 0, 0);
      fctx.filter = "none";
      fctx.globalCompositeOperation = "source-in";
      fctx.fillStyle = lighting.shadowColor || "#141210";
      fctx.fillRect(0, 0, cw, ch);
      fctx.globalCompositeOperation = "source-over";

      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalAlpha = lighting.shadowOpacity;
      ctx.drawImage(shadowFinalCanvas, 0, 0);
      ctx.restore();
    }
  }

  for (const ch of characters) {
    renderCharacter(ctx, {
      character: ch,
      collectJoints,
      selectedPart,
      isSelectedCharacter: ch.id === selectedCharacterId,
      isOnion: false,
      lighting,
      shadowMode: anyShadowChar ? "no-outer-shadow" : "normal",
    });
  }
}

export function renderOnionSkinFrame(
  targetCtx: CanvasRenderingContext2D,
  characters: CharacterInstance[],
  tintColor: string | null,
  opacity: number
): void {
  if (characters.length === 0 || opacity <= 0) return;
  const oc = getOnionCanvas();
  const octx = oc.getContext("2d");
  if (!octx) return;

  octx.clearRect(0, 0, STAGE_WIDTH, STAGE_HEIGHT);
  octx.globalCompositeOperation = "source-over";
  for (const ch of characters) {
    renderCharacter(octx, { character: ch, isOnion: true });
  }

  if (tintColor) {
    octx.globalCompositeOperation = "source-atop";
    octx.fillStyle = tintColor;
    octx.globalAlpha = 0.55;
    octx.fillRect(0, 0, STAGE_WIDTH, STAGE_HEIGHT);
    octx.globalAlpha = 1;
    octx.globalCompositeOperation = "source-over";
  }

  targetCtx.save();
  targetCtx.globalAlpha = opacity;
  targetCtx.drawImage(oc, 0, 0);
  targetCtx.restore();
}

export function isJointVisibleForMode(
  j: JointPoint,
  rigMode: RigMode,
  handleFilter: HandleFilter = "all"
): boolean {
  if (rigMode === "pan") return false;
  if (rigMode === "pivot") return j.kind === "pivot";
  if (handleFilter === "body") return j.kind !== "face";
  if (handleFilter === "face") return j.kind === "face";
  return true;
}

export function getRotateDialGeometry(
  j: JointPoint,
  selectedRotationDeg: number,
  effectiveScale = 1,
  flipDirection = false
): { ringR: number; kx: number; ky: number; invZ: number } {
  const invZ = 1 / Math.max(0.45, Math.min(3.5, effectiveScale));
  const ringR = (j.kind === "root" ? 48 : j.kind === "face" ? 28 : 40) * invZ;
  const displayDeg = flipDirection ? -selectedRotationDeg : selectedRotationDeg;
  const knobAng = (displayDeg - 90) * (Math.PI / 180);
  return {
    ringR,
    kx: j.x + Math.cos(knobAng) * ringR,
    ky: j.y + Math.sin(knobAng) * ringR,
    invZ,
  };
}

export function drawRigGizmos(
  ctx: CanvasRenderingContext2D,
  joints: JointPoint[],
  selectedCharacterId: string | null,
  selectedPart: PartId,
  hoveredJoint: JointPoint | null,
  rigMode: RigMode = "pose",
  selectedRotationDeg = 0,
  options?: {
    handleFilter?: HandleFilter;
    isDragging?: boolean;
    effectiveScale?: number;
    flipDirection?: boolean;
  }
): void {
  if (rigMode === "pan") return;
  const handleFilter = options?.handleFilter ?? "all";
  const isDragging = Boolean(options?.isDragging);
  const effectiveScale = options?.effectiveScale ?? 1;
  const flipDirection = Boolean(options?.flipDirection);
  // Keep gizmo handles crisp & comfortably sized regardless of zoom level
  const invZ = 1 / Math.max(0.45, Math.min(3.5, effectiveScale));
  const strokeThin = 1.25 * invZ;
  const strokeBold = 1.75 * invZ;

  ctx.save();
  for (const j of joints) {
    if (j.characterId !== selectedCharacterId) continue;
    if (!isJointVisibleForMode(j, rigMode, handleFilter)) continue;

    const isSel = j.partId === selectedPart;
    const isHov =
      hoveredJoint &&
      hoveredJoint.characterId === j.characterId &&
      hoveredJoint.partId === j.partId;

    // While actively dragging, hide all unrelated handles for an unobstructed view
    if (isDragging && !isSel) continue;

    const isActive = isSel || isHov;

    // 1. Sleek rotation dial in Rotate mode (active part only)
    if (rigMode === "rotate" && isSel) {
      const { ringR, kx, ky } = getRotateDialGeometry(
        j,
        selectedRotationDeg,
        effectiveScale,
        flipDirection
      );
      ctx.save();
      ctx.beginPath();
      ctx.arc(j.x, j.y, ringR, 0, Math.PI * 2);
      ctx.strokeStyle = "rgba(15, 15, 18, 0.55)";
      ctx.lineWidth = strokeThin;
      ctx.setLineDash([4 * invZ, 4 * invZ]);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.beginPath();
      ctx.moveTo(j.x, j.y);
      ctx.lineTo(kx, ky);
      ctx.strokeStyle = "rgba(15, 15, 18, 0.4)";
      ctx.lineWidth = strokeThin;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(kx, ky, 5.2 * invZ, 0, Math.PI * 2);
      ctx.fillStyle = "#0a0a0a";
      ctx.fill();
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = strokeBold * 0.85;
      ctx.stroke();
      ctx.restore();
    }

    // 2. Bone line & tip knob ONLY for the selected or hovered limb (no overlapping spiderweb!)
    if (rigMode === "pose" && isActive && j.endX !== undefined && j.endY !== undefined) {
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(j.x, j.y);
      ctx.lineTo(j.endX, j.endY);
      ctx.strokeStyle = isSel ? "rgba(10, 10, 14, 0.82)" : "rgba(10, 10, 14, 0.5)";
      ctx.lineWidth = (isSel ? 2.1 : 1.5) * invZ;
      ctx.stroke();

      // Subtle rotation halo around pivot when selected
      if (isSel && !isDragging) {
        ctx.beginPath();
        ctx.arc(j.x, j.y, 13 * invZ, 0, Math.PI * 2);
        ctx.strokeStyle = "rgba(10, 10, 14, 0.22)";
        ctx.lineWidth = strokeThin;
        ctx.stroke();
      }

      // Tip knob
      ctx.beginPath();
      ctx.arc(j.endX, j.endY, (isSel ? 5.2 : 4.2) * invZ, 0, Math.PI * 2);
      ctx.fillStyle = isSel ? "#0a0a0a" : "#ffffff";
      ctx.fill();
      ctx.strokeStyle = isSel ? "#ffffff" : "#0a0a0a";
      ctx.lineWidth = strokeBold * 0.85;
      ctx.stroke();
      ctx.restore();
    }

    // 3. Root position diamond
    if (j.kind === "root") {
      const r = (isActive ? 8.2 : 6.2) * invZ;
      ctx.save();
      ctx.globalAlpha = isActive ? 1 : 0.62;
      ctx.beginPath();
      ctx.moveTo(j.x, j.y - r);
      ctx.lineTo(j.x + r, j.y);
      ctx.lineTo(j.x, j.y + r);
      ctx.lineTo(j.x - r, j.y);
      ctx.closePath();
      ctx.fillStyle = isSel ? "#0a0a0a" : "#ffffff";
      ctx.fill();
      ctx.strokeStyle = isSel ? "#ffffff" : "#0a0a0a";
      ctx.lineWidth = (isActive ? strokeBold : strokeThin);
      ctx.stroke();
      ctx.restore();
    } else if (rigMode === "pivot" && j.kind === "pivot") {
      const r = (isActive ? 8.5 : 6.2) * invZ;
      ctx.save();
      ctx.globalAlpha = isActive ? 1 : 0.68;
      ctx.beginPath();
      ctx.arc(j.x, j.y, r, 0, Math.PI * 2);
      ctx.fillStyle = isSel ? "#0a0a0a" : "#ffffff";
      ctx.fill();
      ctx.strokeStyle = isSel ? "#ffffff" : "#0a0a0a";
      ctx.lineWidth = strokeBold * 0.9;
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(j.x - 4 * invZ, j.y);
      ctx.lineTo(j.x + 4 * invZ, j.y);
      ctx.moveTo(j.x, j.y - 4 * invZ);
      ctx.lineTo(j.x, j.y + 4 * invZ);
      ctx.strokeStyle = isSel ? "#ffffff" : "#0a0a0a";
      ctx.lineWidth = strokeThin;
      ctx.stroke();
      ctx.restore();
    } else if (rigMode === "move") {
      const r = (isActive ? 6.2 : 4.2) * invZ;
      ctx.save();
      ctx.globalAlpha = isActive ? 1 : j.kind === "face" ? 0.35 : 0.55;
      ctx.beginPath();
      ctx.rect(j.x - r, j.y - r, r * 2, r * 2);
      ctx.fillStyle = isSel ? "#0a0a0a" : "#ffffff";
      ctx.fill();
      ctx.strokeStyle = isSel ? "#ffffff" : "#0a0a0a";
      ctx.lineWidth = isActive ? strokeBold * 0.9 : strokeThin;
      ctx.stroke();
      ctx.restore();
    } else if (j.kind === "face") {
      // Keep face dots very subtle unless hovered, selected, or in Face filter mode
      const quietAlpha = handleFilter === "face" ? 0.65 : 0.28;
      const r = (isActive ? 5.6 : handleFilter === "face" ? 4.4 : 3.2) * invZ;
      ctx.save();
      ctx.globalAlpha = isActive ? 1 : quietAlpha;
      ctx.beginPath();
      ctx.arc(j.x, j.y, r, 0, Math.PI * 2);
      ctx.fillStyle = isSel ? "#0a0a0a" : "#ffffff";
      ctx.fill();
      ctx.strokeStyle = isSel ? "#ffffff" : "#0a0a0a";
      ctx.lineWidth = isActive ? strokeBold * 0.85 : strokeThin;
      ctx.stroke();
      ctx.restore();
    } else {
      // Body pivot dot: quiet until hovered/selected so artwork reads clearly
      const r = (isActive ? 6.8 : 4.4) * invZ;
      ctx.save();
      ctx.globalAlpha = isActive ? 1 : 0.52;
      ctx.beginPath();
      ctx.arc(j.x, j.y, r, 0, Math.PI * 2);
      ctx.fillStyle = isSel ? "#0a0a0a" : "#ffffff";
      ctx.fill();
      ctx.strokeStyle = isSel ? "#ffffff" : "#0a0a0a";
      ctx.lineWidth = isActive ? strokeBold * 0.9 : strokeThin;
      ctx.stroke();
      ctx.restore();
    }
  }
  ctx.restore();
}
