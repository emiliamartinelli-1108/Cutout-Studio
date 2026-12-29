import {
  type CharacterInstance,
  type CharacterPose,
  DEFAULT_SHADOW_PARTS,
  type JointPoint,
  type LightingSettings,
  type PartId,
  type ShadowPartId,
  STAGE_HEIGHT,
  STAGE_WIDTH,
} from "../types/studio";
import { type SpriteSheetKey } from "../data/cartmanSprites";
import { STAN_SINGLE_EYE_INDICES } from "../data/stanSprites";
import { drawImageMipmapped, type LoadedSprite, spriteAtlas } from "./spriteAtlas";
import { getColoredSpriteCanvas } from "./partColorizer";
import { getDirectionalShadow } from "./lightingRenderer";
import {
  getHeadFaceMirrorX,
  resolveCharacterLayerOrder,
  withHeadFaceMirror,
  withTorsoTransform,
} from "./layerOrder";

// Proportional scale measured from c7znzjhsxaqc1_f5abb134.jpeg:
// At 0.3170, Stan stands ~239.6px tall (0.428x Chef 560px) with feet on y=630.0.
export const STAN_RIG_UNIT = 0.317;
const DEG = Math.PI / 180;

// Exact front-facing offsets measured from Stan_frame1_outlined_33486492.png (S = 2.586 ref px / sprite px)
export const STAN_FRONT_REF = {
  legsOffsetX: 0,
  legsBottomY: 49,
  collarOffsetX: 1,
  collarCenterY: -193,
  headOffsetX: 2.5,
  headBottomY: -171.5,

  // Relative to head bottom center (0, 0)
  hatOffsetX: 1.8,
  hatCenterY: -390.3,
  eyesX: 2.8,
  eyesY: -209.5,
  leftBrowX: -110.4,
  leftBrowY: -291.4,
  rightBrowX: 111.3,
  rightBrowY: -289.9,
  mouthX: 0.1,
  mouthY: -63.5,

  // Relative to torso bottom center (0, 0)
  leftShoulderX: -150,
  leftShoulderY: -230.5,
  rightShoulderX: 148.5,
  rightShoulderY: -222.5,
};

interface ArmAnchors {
  shoulder: [number, number];
  wrist: [number, number];
}

const STAN_ARM1_ANCHORS: ArmAnchors[] = [
  { shoulder: [0.70, 0.16], wrist: [0.35, 0.90] },
  { shoulder: [0.72, 0.16], wrist: [0.36, 0.989] }, // exact f1 arm1[1] (flipX=true)
  { shoulder: [0.55, 0.14], wrist: [0.45, 0.92] },
  { shoulder: [0.72, 0.18], wrist: [0.28, 0.88] },
  { shoulder: [0.72, 0.18], wrist: [0.28, 0.88] },
  { shoulder: [0.72, 0.18], wrist: [0.28, 0.88] },
  { shoulder: [0.72, 0.18], wrist: [0.28, 0.88] },
  { shoulder: [0.74, 0.22], wrist: [0.24, 0.86] },
  { shoulder: [0.50, 0.12], wrist: [0.50, 0.96] },
];

const STAN_ARM2_ANCHORS: ArmAnchors[] = [
  { shoulder: [0.30, 0.16], wrist: [0.65, 0.90] },
  { shoulder: [0.28, 0.16], wrist: [0.592, 1.045] }, // exact f1 arm2[1]
  { shoulder: [0.45, 0.14], wrist: [0.55, 0.92] },
  { shoulder: [0.28, 0.18], wrist: [0.72, 0.88] },
  { shoulder: [0.28, 0.18], wrist: [0.72, 0.88] },
  { shoulder: [0.28, 0.18], wrist: [0.72, 0.88] },
  { shoulder: [0.28, 0.18], wrist: [0.72, 0.88] },
  { shoulder: [0.26, 0.22], wrist: [0.76, 0.86] },
  { shoulder: [0.50, 0.12], wrist: [0.50, 0.96] }, // exact f2 arm2[8] vertical side sleeve
];

function isShadowOn(pose: CharacterPose, part: ShadowPartId): boolean {
  if (!pose.showPaperShadow) return false;
  if (pose.shadowParts && typeof pose.shadowParts[part] === "boolean") {
    return pose.shadowParts[part]!;
  }
  return DEFAULT_SHADOW_PARTS[part];
}

export type ShadowRenderMode =
  | "normal"
  | "no-outer-shadow"
  | "shadow-casters-non-arm"
  | "shadow-casters-arm"
  | "body-mask";

function applyShadow(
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

function getRecoloredStan(
  sheet: SpriteSheetKey,
  spriteIndex: number,
  sprite: LoadedSprite | null,
  pose: CharacterPose,
  browZone?: "leftBrow" | "rightBrow"
): HTMLCanvasElement | null {
  if (!sprite) return null;
  return getColoredSpriteCanvas(sheet, spriteIndex, sprite, pose.partColors, {
    characterId: "stan",
    ...(browZone ? { browZone } : {}),
  });
}

function drawStanArmChain(
  ctx: CanvasRenderingContext2D,
  side: "left" | "right",
  pose: CharacterPose,
  charInstanceId: string,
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
  const anchorsList = isLeft ? STAN_ARM1_ANCHORS : STAN_ARM2_ANCHORS;
  const armPartId: PartId = isLeft ? "leftArm" : "rightArm";
  const handPartId: PartId = isLeft ? "leftHand" : "rightHand";
  const armShadowId: ShadowPartId = isLeft ? "leftArm" : "rightArm";
  const handShadowId: ShadowPartId = isLeft ? "leftHand" : "rightHand";

  const armSprite = spriteAtlas.getSprite(armSheet, arm.spriteIndex, "stan");
  const handSprite = spriteAtlas.getSprite(handSheet, hand.spriteIndex, "stan");
  const anchors = anchorsList[arm.spriteIndex % anchorsList.length] ?? anchorsList[1];

  const sW = armSprite ? armSprite.w : 108;
  const sH = armSprite ? armSprite.h : 190;

  const pivotX = anchors.shoulder[0] * sW + (arm.pivotX ?? 0);
  const pivotY = anchors.shoulder[1] * sH + (arm.pivotY ?? 0);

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
      characterId: charInstanceId,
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
    shadowMode !== "shadow-casters-arm" || isShadowOn(pose, armShadowId);
  if (drawArmSprite) {
    ctx.globalAlpha = prevAlpha * (arm.opacity ?? 1);
    const armInlineShadow =
      shadowMode === "normal" && !isOnion && isShadowOn(pose, armShadowId);
    applyShadow(ctx, armInlineShadow, lighting, false, shadowScale);
    drawSpriteAt(
      ctx,
      getRecoloredStan(armSheet, arm.spriteIndex, armSprite, pose),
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

  // Hand child centered cleanly on wrist cuff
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

  const hW = handSprite ? handSprite.w : 84;
  const hH = handSprite ? handSprite.h : 80;
  const handPivotX = hW * 0.5 + (hand.pivotX ?? 0);
  const handPivotY = hH * 0.5 + (hand.pivotY ?? 0);

  if (collectJoints) {
    const [hx, hy] = getWorldPoint(ctx, 0, 0);
    const [hex, hey] = getWorldPoint(ctx, isLeft ? -28 : 28, 22);
    collectJoints.push({
      characterId: charInstanceId,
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
    shadowMode !== "shadow-casters-arm" || isShadowOn(pose, handShadowId);
  if (drawHandSprite) {
    ctx.globalAlpha = prevAlpha * (hand.opacity ?? 1);
    const handInlineShadow =
      shadowMode === "normal" && !isOnion && isShadowOn(pose, handShadowId);
    applyShadow(ctx, handInlineShadow, lighting, false, shadowScale);
    drawSpriteAt(
      ctx,
      getRecoloredStan(handSheet, hand.spriteIndex, handSprite, pose),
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

function drawStanCollar(
  ctx: CanvasRenderingContext2D,
  charInstanceId: string,
  pose: CharacterPose,
  tpX: number,
  tpY: number,
  isOnion: boolean,
  lighting: LightingSettings | undefined,
  collectJoints: JointPoint[] | undefined,
  shadowScale: number,
  shadowMode: ShadowRenderMode
) {
  const collar = pose.collar;
  if (!collar || !collar.enabled) return;
  const spr = spriteAtlas.getSprite("collar", collar.spriteIndex, "stan");
  if (!spr) return;

  ctx.save();
  ctx.translate(
    STAN_FRONT_REF.collarOffsetX + collar.offsetX + (collar.pivotX ?? 0) - tpX,
    STAN_FRONT_REF.collarCenterY + collar.offsetY + (collar.pivotY ?? 0) - tpY
  );
  ctx.rotate(collar.rotation * DEG);
  ctx.scale(
    (collar.scale ?? 1) * (collar.scaleX ?? 1),
    (collar.scale ?? 1) * (collar.scaleY ?? 1)
  );
  if (collectJoints) {
    const [cx, cy] = getWorldPoint(ctx, 0, 0);
    const [cex, cey] = getWorldPoint(ctx, 0, -Math.max(40, spr.h * 0.65));
    collectJoints.push({
      characterId: charInstanceId,
      partId: "collar",
      x: cx,
      y: cy,
      endX: cex,
      endY: cey,
      kind: "pivot",
      label: "Collar",
    });
  }
  ctx.globalAlpha = collar.opacity ?? 1;
  const collarInlineShadow =
    (shadowMode === "normal" || shadowMode === "no-outer-shadow") &&
    !isOnion &&
    isShadowOn(pose, "collar");
  applyShadow(ctx, collarInlineShadow, lighting, false, shadowScale);
  drawSpriteAt(
    ctx,
    getRecoloredStan("collar", collar.spriteIndex, spr, pose),
    spr.w,
    spr.h,
    -spr.w / 2 - (collar.pivotX ?? 0),
    -spr.h / 2 - (collar.pivotY ?? 0),
    1,
    1,
    collar.flipX,
    collar.flipY
  );

  // Optional secondary collar flap (used in Side & Side Sit to match collar[1] + collar[2])
  if (collar.secondarySpriteIndex !== undefined) {
    const spr2 = spriteAtlas.getSprite("collar", collar.secondarySpriteIndex, "stan");
    if (spr2) {
      drawSpriteAt(
        ctx,
        getRecoloredStan("collar", collar.secondarySpriteIndex, spr2, pose),
        spr2.w,
        spr2.h,
        (collar.secondaryOffsetX ?? 0) - spr2.w / 2 - (collar.pivotX ?? 0),
        (collar.secondaryOffsetY ?? 0) - spr2.h / 2 - (collar.pivotY ?? 0),
        1,
        1,
        collar.flipX,
        collar.flipY
      );
    }
  }
  ctx.restore();
}

function drawStanLegs(
  ctx: CanvasRenderingContext2D,
  charInstanceId: string,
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
  const lx0 = STAN_FRONT_REF.legsOffsetX + pose.legs.offsetX + (pose.legs.pivotX ?? 0);
  const ly0 = STAN_FRONT_REF.legsBottomY - legsH / 2 + pose.legs.offsetY + (pose.legs.pivotY ?? 0);
  ctx.translate(lx0, ly0);
  ctx.rotate(pose.legs.rotation * DEG);
  ctx.scale(
    (pose.legs.scale ?? 1) * (pose.legs.scaleX ?? 1),
    (pose.legs.scale ?? 1) * (pose.legs.scaleY ?? 1)
  );
  if (collectJoints) {
    const [lx, ly] = getWorldPoint(ctx, 0, 0);
    const [lex, ley] = getWorldPoint(ctx, 0, legsH * 0.45);
    collectJoints.push({
      characterId: charInstanceId,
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
    shadowMode === "normal" && !isOnion && isShadowOn(pose, "legs");
  applyShadow(ctx, legsInlineShadow, lighting, true, shadowScale);
  drawSpriteAt(
    ctx,
    getRecoloredStan("legs", pose.legs.spriteIndex, legsSprite, pose),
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

function drawStanFrontShoes(
  ctx: CanvasRenderingContext2D,
  pose: CharacterPose,
  isOnion: boolean,
  lighting: LightingSettings | undefined,
  shadowScale: number,
  shadowMode: ShadowRenderMode
) {
  const fs = pose.frontShoes;
  if (!fs || !fs.enabled) return;
  const shoeL = spriteAtlas.getSprite("legs", 0, "stan");
  const shoeR = spriteAtlas.getSprite("legs", 1, "stan");
  ctx.save();
  ctx.globalAlpha = pose.legs.opacity ?? 1;
  const shoeInlineShadow =
    shadowMode === "normal" && !isOnion && isShadowOn(pose, "legs");
  applyShadow(ctx, shoeInlineShadow, lighting, true, shadowScale);
  if (shoeL) {
    const cy = fs.leftY ?? fs.y;
    drawSpriteAt(
      ctx,
      getRecoloredStan("legs", 0, shoeL, pose),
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
      getRecoloredStan("legs", 1, shoeR, pose),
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

function drawStanHeadAssembly(
  ctx: CanvasRenderingContext2D,
  charInstanceId: string,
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
    STAN_FRONT_REF.headOffsetX + pose.head.offsetX + hpX - tpX,
    STAN_FRONT_REF.headBottomY + pose.head.offsetY + hpY - tpY
  );
  ctx.rotate(pose.head.rotation * DEG);
  ctx.scale(
    (pose.head.scale ?? 1) * (pose.head.scaleX ?? 1),
    (pose.head.scale ?? 1) * (pose.head.scaleY ?? 1)
  );

  if (collectJoints) {
    const [hx, hy] = getWorldPoint(ctx, 0, 0);
    const [hex, hey] = getWorldPoint(ctx, 0, -headH * 0.92);
    collectJoints.push({
      characterId: charInstanceId,
      partId: "head",
      x: hx,
      y: hy,
      endX: hex,
      endY: hey,
      kind: "pivot",
      label: "Neck / Head",
    });
  }

  // Head skin sphere
  const drawHeadSprite =
    shadowMode !== "shadow-casters-non-arm" || isShadowOn(pose, "head");
  if (drawHeadSprite) {
    ctx.save();
    ctx.globalAlpha = pose.head.opacity ?? 1;
    const headInlineShadow =
      shadowMode === "normal" && !isOnion && isShadowOn(pose, "head");
    applyShadow(ctx, headInlineShadow, lighting, true, shadowScale);
    drawSpriteAt(
      ctx,
      getRecoloredStan("head", pose.head.spriteIndex, headSprite, pose),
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
  const isStanSideHat = Boolean(pose.hat?.enabled && pose.hat.spriteIndex === 0);
  const mirrorFaceX = getHeadFaceMirrorX("stan", pose);

  withHeadFaceMirror(ctx, mirrorFaceX, false, hpX, hpY, headH, () => {
  // Eyes (drawn on face behind hat brim, matching Stan references)
  if (drawFaceDetails && pose.eyes.enabled) {
    const eyeSprite = spriteAtlas.getSprite("eyes", pose.eyes.spriteIndex, "stan");
    if (eyeSprite) {
      ctx.save();
      ctx.translate(
        STAN_FRONT_REF.eyesX + pose.eyes.offsetX - hpX,
        STAN_FRONT_REF.eyesY + pose.eyes.offsetY - hpY
      );
      ctx.rotate(pose.eyes.rotation * DEG);
      ctx.scale(
        (pose.eyes.scale ?? 1) * (pose.eyes.scaleX ?? 1),
        (pose.eyes.scale ?? 1) * (pose.eyes.scaleY ?? 1)
      );
      ctx.globalAlpha = pose.eyes.opacity ?? 1;
      applyShadow(ctx, !isOnion && isShadowOn(pose, "eyes"), lighting, false, shadowScale);
      if (collectJoints) {
        const [ex, ey] = getWorldPoint(ctx, 0, 0);
        collectJoints.push({
          characterId: charInstanceId,
          partId: "eyes",
          x: ex,
          y: ey,
          kind: "face",
          label: "Eyes",
        });
      }
      const isSingleEye = STAN_SINGLE_EYE_INDICES.includes(pose.eyes.spriteIndex);
      const drawDualSingle = isSingleEye && Boolean(pose.eyes.dualSingle);
      const eyeCanvas = getRecoloredStan("eyes", pose.eyes.spriteIndex, eyeSprite, pose);
      if (drawDualSingle) {
        const halfSpan = (pose.eyes.spacing ?? 116) * 0.5;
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

  // Mouth (on face)
  if (drawFaceDetails && pose.mouth.enabled) {
    const mouthSprite = spriteAtlas.getSprite("mouth", pose.mouth.spriteIndex, "stan");
    if (mouthSprite) {
      ctx.save();
      ctx.translate(
        STAN_FRONT_REF.mouthX + pose.mouth.offsetX - hpX,
        STAN_FRONT_REF.mouthY + pose.mouth.offsetY - hpY
      );
      ctx.rotate(pose.mouth.rotation * DEG);
      ctx.scale(
        (pose.mouth.scale ?? 1) * (pose.mouth.scaleX ?? 1),
        (pose.mouth.scale ?? 1) * (pose.mouth.scaleY ?? 1)
      );
      ctx.globalAlpha = pose.mouth.opacity ?? 1;
      applyShadow(ctx, !isOnion && isShadowOn(pose, "mouth"), lighting, false, shadowScale);
      if (collectJoints) {
        const [mx, my] = getWorldPoint(ctx, 0, 0);
        collectJoints.push({
          characterId: charInstanceId,
          partId: "mouth",
          x: mx,
          y: my,
          kind: "face",
          label: "Mouth",
        });
      }
      drawSpriteAt(
        ctx,
        getRecoloredStan("mouth", pose.mouth.spriteIndex, mouthSprite, pose),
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

  // Stan's Knit Hat (separate sprite drawn over head & behind eyebrows!)
  const drawHatSprite =
    shadowMode !== "shadow-casters-non-arm" || isShadowOn(pose, "hat");
  if (drawHatSprite && pose.hat && pose.hat.enabled) {
    const hatSprite = spriteAtlas.getSprite("hat", pose.hat.spriteIndex, "stan");
    if (hatSprite) {
      ctx.save();
      const hatPX = pose.hat.pivotX ?? 0;
      const hatPY = pose.hat.pivotY ?? 0;
      ctx.translate(
        STAN_FRONT_REF.hatOffsetX + pose.hat.offsetX + hatPX - hpX,
        STAN_FRONT_REF.hatCenterY + pose.hat.offsetY + hatPY - hpY
      );
      ctx.rotate(pose.hat.rotation * DEG);
      ctx.scale(
        (pose.hat.scale ?? 1) * (pose.hat.scaleX ?? 1),
        (pose.hat.scale ?? 1) * (pose.hat.scaleY ?? 1)
      );
      if (collectJoints) {
        const [hx, hy] = getWorldPoint(ctx, 0, 0);
        const [hex, hey] = getWorldPoint(ctx, 0, -hatSprite.h * 0.44);
        collectJoints.push({
          characterId: charInstanceId,
          partId: "hat",
          x: hx,
          y: hy,
          endX: hex,
          endY: hey,
          kind: "pivot",
          label: "Hat",
        });
      }
      ctx.globalAlpha = pose.hat.opacity ?? 1;
      const hatInlineShadow =
        shadowMode === "normal" && !isOnion && isShadowOn(pose, "hat");
      applyShadow(ctx, hatInlineShadow, lighting, true, shadowScale);
      drawSpriteAt(
        ctx,
        getRecoloredStan("hat", pose.hat.spriteIndex, hatSprite, pose),
        hatSprite.w,
        hatSprite.h,
        -hatSprite.w / 2 - hatPX,
        -hatSprite.h / 2 - hatPY,
        1,
        1,
        isStanSideHat ? false : pose.hat.flipX,
        pose.hat.flipY
      );
      ctx.restore();
    }
  }

  // Independent Eyebrows (drawn ON TOP of Stan's hat brim, matching all 4 face references!)
  if (drawFaceDetails && pose.leftBrow.enabled) {
    const browSprite = spriteAtlas.getSprite("eyebrows", pose.leftBrow.spriteIndex, "stan");
    if (browSprite) {
      ctx.save();
      ctx.translate(
        STAN_FRONT_REF.leftBrowX + pose.leftBrow.offsetX - hpX,
        STAN_FRONT_REF.leftBrowY + pose.leftBrow.offsetY - hpY
      );
      ctx.rotate(pose.leftBrow.rotation * DEG);
      ctx.scale(
        (pose.leftBrow.scale ?? 1) * (pose.leftBrow.scaleX ?? 1),
        (pose.leftBrow.scale ?? 1) * (pose.leftBrow.scaleY ?? 1)
      );
      ctx.globalAlpha = pose.leftBrow.opacity ?? 1;
      applyShadow(ctx, !isOnion && isShadowOn(pose, "leftBrow"), lighting, false, shadowScale);
      if (collectJoints) {
        const [bx, by] = getWorldPoint(ctx, 0, 0);
        collectJoints.push({
          characterId: charInstanceId,
          partId: "leftBrow",
          x: bx,
          y: by,
          kind: "face",
          label: "Left Eyebrow",
        });
      }
      drawSpriteAt(
        ctx,
        getRecoloredStan("eyebrows", pose.leftBrow.spriteIndex, browSprite, pose, "leftBrow"),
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

  if (drawFaceDetails && pose.rightBrow.enabled) {
    const browSprite = spriteAtlas.getSprite("eyebrows", pose.rightBrow.spriteIndex, "stan");
    if (browSprite) {
      ctx.save();
      ctx.translate(
        STAN_FRONT_REF.rightBrowX + pose.rightBrow.offsetX - hpX,
        STAN_FRONT_REF.rightBrowY + pose.rightBrow.offsetY - hpY
      );
      ctx.rotate(pose.rightBrow.rotation * DEG);
      ctx.scale(
        (pose.rightBrow.scale ?? 1) * (pose.rightBrow.scaleX ?? 1),
        (pose.rightBrow.scale ?? 1) * (pose.rightBrow.scaleY ?? 1)
      );
      ctx.globalAlpha = pose.rightBrow.opacity ?? 1;
      applyShadow(ctx, !isOnion && isShadowOn(pose, "rightBrow"), lighting, false, shadowScale);
      if (collectJoints) {
        const [bx, by] = getWorldPoint(ctx, 0, 0);
        collectJoints.push({
          characterId: charInstanceId,
          partId: "rightBrow",
          x: bx,
          y: by,
          kind: "face",
          label: "Right Eyebrow",
        });
      }
      drawSpriteAt(
        ctx,
        getRecoloredStan("eyebrows", pose.rightBrow.spriteIndex, browSprite, pose, "rightBrow"),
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
  });

  ctx.restore();
}

export function renderStanCharacter(
  ctx: CanvasRenderingContext2D,
  opts: {
    character: CharacterInstance;
    collectJoints?: JointPoint[];
    isOnion?: boolean;
    lighting?: LightingSettings;
    shadowMode?: ShadowRenderMode;
  }
): void {
  const {
    character,
    collectJoints,
    isOnion = false,
    lighting,
    shadowMode = "normal",
  } = opts;
  const { pose } = character;
  const baseM = ctx.getTransform();
  const shadowScale = Math.hypot(baseM.a, baseM.b) || 1;
  const joints =
    shadowMode === "normal" || shadowMode === "no-outer-shadow"
      ? collectJoints
      : undefined;

  const torsoSprite = spriteAtlas.getSprite("torso", pose.torso.spriteIndex, "stan");
  const headSprite = spriteAtlas.getSprite("head", pose.head.spriteIndex, "stan");
  const legsSprite = spriteAtlas.getSprite("legs", pose.legs.spriteIndex, "stan");

  const torsoW = torsoSprite ? torsoSprite.w : 370;
  const torsoH = torsoSprite ? torsoSprite.h : 246;
  const headW = headSprite ? headSprite.w : 464;
  const headH = headSprite ? headSprite.h : 472;
  const legsW = legsSprite ? legsSprite.w : 392;
  const legsH = legsSprite ? legsSprite.h : 121;

  const drawBody = shadowMode !== "shadow-casters-arm";
  const drawLegs =
    drawBody &&
    (shadowMode !== "shadow-casters-non-arm" || isShadowOn(pose, "legs"));
  const drawTorso =
    drawBody &&
    (shadowMode !== "shadow-casters-non-arm" || isShadowOn(pose, "torso"));
  const drawCollar =
    shadowMode === "normal" ||
    shadowMode === "no-outer-shadow" ||
    shadowMode === "body-mask";
  const drawHead =
    drawBody &&
    (shadowMode !== "shadow-casters-non-arm" ||
      isShadowOn(pose, "head") ||
      isShadowOn(pose, "hat"));
  const drawArms =
    shadowMode !== "shadow-casters-non-arm" && shadowMode !== "body-mask";
  const drawFrontShoes =
    drawBody &&
    (shadowMode !== "shadow-casters-non-arm" || isShadowOn(pose, "legs"));
  const drawCrossedArms =
    drawBody &&
    shadowMode !== "body-mask" &&
    (shadowMode !== "shadow-casters-non-arm" || isShadowOn(pose, "crossedArms"));

  ctx.save();
  ctx.translate(pose.x, pose.y);
  ctx.rotate(pose.rotation * DEG);
  ctx.scale(
    (pose.flipX ? -1 : 1) * pose.scale * STAN_RIG_UNIT,
    pose.scale * STAN_RIG_UNIT
  );

  if (joints) {
    const [rx, ry] = getWorldPoint(ctx, 0, STAN_FRONT_REF.legsBottomY + 26);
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
  const lSX = STAN_FRONT_REF.leftShoulderX - tpX;
  const lSY = STAN_FRONT_REF.leftShoulderY - tpY;
  const rSX = STAN_FRONT_REF.rightShoulderX - tpX;
  const rSY = STAN_FRONT_REF.rightShoulderY - tpY;

  const layers = resolveCharacterLayerOrder("stan", pose);
  for (const layer of layers) {
    if (layer === "legs") {
      if (drawLegs) {
        drawStanLegs(ctx, character.id, pose, legsSprite, legsW, legsH, isOnion, lighting, joints, shadowScale, shadowMode);
      }
    } else if (layer === "frontShoes") {
      if (drawFrontShoes) {
        drawStanFrontShoes(ctx, pose, isOnion, lighting, shadowScale, shadowMode);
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
            shadowMode === "normal" && !isOnion && isShadowOn(pose, "torso");
          applyShadow(ctx, torsoInlineShadow, lighting, true, shadowScale);
          drawSpriteAt(
            ctx,
            getRecoloredStan("torso", pose.torso.spriteIndex, torsoSprite, pose),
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
    } else if (layer === "collar") {
      if (drawCollar) {
        withTorsoTransform(ctx, pose, tpX, tpY, () => {
          drawStanCollar(ctx, character.id, pose, tpX, tpY, isOnion, lighting, joints, shadowScale, shadowMode);
        });
      }
    } else if (layer === "head") {
      if (drawHead) {
        withTorsoTransform(ctx, pose, tpX, tpY, () => {
          drawStanHeadAssembly(ctx, character.id, pose, headSprite, headW, headH, tpX, tpY, isOnion, lighting, joints, shadowScale, shadowMode);
        });
      }
    } else if (layer === "leftArm") {
      if (drawArms && !pose.crossedArms.enabled) {
        withTorsoTransform(ctx, pose, tpX, tpY, () => {
          drawStanArmChain(ctx, "left", pose, character.id, lSX, lSY, isOnion, lighting, joints, shadowScale, shadowMode);
        });
      }
    } else if (layer === "rightArm") {
      if (drawArms && !pose.crossedArms.enabled) {
        withTorsoTransform(ctx, pose, tpX, tpY, () => {
          drawStanArmChain(ctx, "right", pose, character.id, rSX, rSY, isOnion, lighting, joints, shadowScale, shadowMode);
        });
      }
    } else if (layer === "crossedArms") {
      if (drawCrossedArms && pose.crossedArms.enabled) {
        const caSprite = spriteAtlas.getSprite("torso", pose.crossedArms.spriteIndex, "stan");
        withTorsoTransform(ctx, pose, tpX, tpY, () => {
          ctx.translate(
            pose.crossedArms.offsetX - tpX,
            -torsoH * 0.42 + pose.crossedArms.offsetY - tpY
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
              shadowMode === "normal" && !isOnion && isShadowOn(pose, "crossedArms");
            applyShadow(ctx, caInlineShadow, lighting, true, shadowScale);
            drawSpriteAt(
              ctx,
              getRecoloredStan("torso", pose.crossedArms.spriteIndex, caSprite, pose),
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

// ---------- Pose Factories matching Stan_frame{1,2,4,5,6,8}_outlined.png identically ----------

function makePart(
  spriteIndex: number,
  overrides: Partial<CharacterPose["legs"]> = {}
): CharacterPose["legs"] {
  return {
    spriteIndex,
    rotation: 0,
    offsetX: 0,
    offsetY: 0,
    scale: 1,
    scaleX: 1,
    scaleY: 1,
    pivotX: 0,
    pivotY: 0,
    flipX: false,
    flipY: false,
    opacity: 1,
    ...overrides,
  };
}

/** Exact front-facing Stan pose matched to Stan_frame1_outlined_33486492.png */
export function createStanDefaultPose(): CharacterPose {
  return {
    x: STAGE_WIDTH / 2,
    y: STAGE_HEIGHT - 105.5, // puts Stan's feet on shared floor line y=630.0
    scale: 1,
    rotation: 0,
    flipX: false,
    showPaperShadow: false,
    shadowParts: { ...DEFAULT_SHADOW_PARTS },
    partColors: {},
    headBehindTorso: false,
    legsInFront: false,
    frontShoes: {
      enabled: false,
      leftX: -86,
      leftY: -19.5,
      rightX: 79,
      rightY: -19.3,
      y: -19.4,
      scale: 1,
    },
    legs: makePart(4),
    torso: makePart(0),
    collar: {
      ...makePart(0),
      enabled: true,
      overHead: false,
    },
    head: makePart(0),
    hat: {
      ...makePart(2),
      enabled: true,
    },
    leftArm: {
      ...makePart(1, { flipX: true }),
      frontLayer: true,
      overHead: false,
    },
    rightArm: {
      ...makePart(1, { flipX: false }),
      frontLayer: true,
      overHead: false,
    },
    leftHand: makePart(38, { flipX: true }),
    rightHand: makePart(42, { flipX: false }),
    crossedArms: {
      ...makePart(3),
      enabled: false,
    },
    eyes: {
      ...makePart(12),
      enabled: true,
    },
    leftBrow: {
      ...makePart(0),
      enabled: true,
    },
    rightBrow: {
      ...makePart(1),
      enabled: true,
    },
    mouth: {
      ...makePart(31),
      enabled: true,
    },
  };
}

export function buildStanSidePose(): CharacterPose {
  const n = createStanDefaultPose();
  n.torso = makePart(2);
  n.head = makePart(0, { offsetX: 5, offsetY: -1 });
  n.hat = { ...makePart(0, { offsetX: 2, offsetY: 57 }), enabled: true };
  n.collar = {
    ...makePart(1, { offsetX: -51, offsetY: 3.5 }),
    enabled: true,
    overHead: false,
    secondarySpriteIndex: 2,
    secondaryOffsetX: 137,
    secondaryOffsetY: 4,
  };
  n.legs = makePart(6, { offsetX: 5, offsetY: 3 });
  // Vertical side sleeve in front of coat
  n.leftArm = {
    ...makePart(1, { opacity: 0 }),
    frontLayer: false,
    overHead: false,
  };
  n.leftHand = makePart(38, { opacity: 0 });
  n.rightArm = {
    ...makePart(8, { offsetX: -128.5, offsetY: 55 }),
    frontLayer: true,
    overHead: false,
  };
  // Plain round red mitten matching Stan_frame2_outlined.png
  n.rightHand = makePart(44, {
    offsetX: -1,
    offsetY: 19,
    scaleX: 1.24,
    scaleY: 1.06,
  });
  n.eyes = {
    ...makePart(32, { offsetX: -172, offsetY: -13.5 }),
    enabled: true,
  };
  n.leftBrow = {
    ...makePart(6, { offsetX: -20, offsetY: -5.5, flipX: true }),
    enabled: true,
  };
  n.rightBrow = { ...makePart(1), enabled: false };
  n.mouth = {
    ...makePart(30, { offsetX: -120.3, offsetY: -9 }),
    enabled: true,
  };
  return n;
}

export function buildStanBackPose(): CharacterPose {
  const n = createStanDefaultPose();
  n.headBehindTorso = true;
  n.legsInFront = false;
  n.torso = makePart(1);
  n.head = makePart(0, { offsetX: -6, offsetY: -7 });
  n.hat = { ...makePart(1, { offsetX: -1.7, offsetY: 65 }), enabled: true };
  n.collar = {
    ...makePart(3, { offsetX: -6.7, offsetY: -36 }),
    enabled: true,
    overHead: true,
  };
  n.legs = makePart(5, { offsetX: -2.6, offsetY: 7 });
  n.leftArm = {
    ...makePart(1, { offsetX: -11, offsetY: 10, flipX: true }),
    frontLayer: false,
    overHead: false,
  };
  n.rightArm = {
    ...makePart(1, { offsetX: 6, offsetY: -2, flipX: false }),
    frontLayer: false,
    overHead: false,
  };
  n.leftHand = makePart(44, { offsetX: -11, offsetY: 10 });
  n.rightHand = makePart(44, { offsetX: 12, offsetY: 8 });
  n.eyes = { ...n.eyes, enabled: false };
  n.leftBrow = { ...n.leftBrow, enabled: false };
  n.rightBrow = { ...n.rightBrow, enabled: false };
  n.mouth = { ...n.mouth, enabled: false };
  return n;
}
