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
import { KENNY_SINGLE_EYE_INDICES } from "../data/kennySprites";
import { drawImageMipmapped, type LoadedSprite, spriteAtlas } from "./spriteAtlas";
import { getColoredSpriteCanvas } from "./partColorizer";
import { getDirectionalShadow } from "./lightingRenderer";
import { type ShadowRenderMode } from "./stanRig";
import {
  getHeadFaceMirrorX,
  resolveCharacterLayerOrder,
  withHeadFaceMirror,
  withTorsoTransform,
} from "./layerOrder";

// Proportional scale measured from c7znzjhsxaqc1_f5abb134.jpeg:
// At 0.3386, Kenny stands ~223.0px tall (0.398x Chef 560px) with feet on y=630.0.
export const KENNY_RIG_UNIT = 0.3386;
const DEG = Math.PI / 180;

// Exact front-facing offsets measured from Kenny_frame1_outlined_9e4db9de.png (S = 2.83 ref px / sprite px)
export const KENNY_FRONT_REF = {
  legsOffsetX: -1.4,
  legsBottomY: 48.8,
  headOffsetX: 1.8,
  headBottomY: -131.8,

  // Relative to head bottom center (0, 0)
  hoodOffsetX: -9.4,
  hoodCenterY: -191.0,
  eyesX: -8.7,
  eyesY: -241.2,
  leftBrowX: -110.2,
  leftBrowY: -328.3,
  rightBrowX: 101.4,
  rightBrowY: -326.7,

  // Relative to torso bottom center (0, 0)
  leftShoulderX: -156,
  leftShoulderY: -196,
  rightShoulderX: 150,
  rightShoulderY: -190,
};

interface ArmAnchors {
  shoulder: [number, number];
  wrist: [number, number];
}

// Sorted left-to-right to match Kenny_Arm1_sheet / Kenny_Arm2_sheet (0..8)
const KENNY_ARM_ANCHORS: ArmAnchors[] = [
  { shoulder: [0.27, 0.16], wrist: [0.59, 0.88] }, // 0: long angled sleeve (121x224)
  { shoulder: [0.50, 0.12], wrist: [0.50, 0.90] }, // 1: vertical pill sleeve (78x184)
  { shoulder: [0.27, 0.16], wrist: [0.60, 0.88] }, // 2: angled sleeve (141x180)
  { shoulder: [0.27, 0.16], wrist: [0.64, 0.89] }, // 3: front/back angled sleeve (101x178)
  { shoulder: [0.32, 0.18], wrist: [0.64, 0.88] }, // 4: mid sleeve (129x166)
  { shoulder: [0.31, 0.18], wrist: [0.66, 0.88] }, // 5: short sleeve (108x144)
  { shoulder: [0.32, 0.18], wrist: [0.63, 0.88] }, // 6: short sleeve (105x143)
  { shoulder: [0.78, 0.22], wrist: [0.39, 0.86] }, // 7: bent sleeve (173x135)
  { shoulder: [0.51, 0.14], wrist: [0.49, 0.92] }, // 8: vertical side dome sleeve (78x105)
];

function isShadowOn(pose: CharacterPose, part: ShadowPartId): boolean {
  if (!pose.showPaperShadow) return false;
  if (pose.shadowParts && typeof pose.shadowParts[part] === "boolean") {
    return pose.shadowParts[part]!;
  }
  return DEFAULT_SHADOW_PARTS[part];
}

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

function getRecoloredKenny(
  sheet: SpriteSheetKey,
  spriteIndex: number,
  sprite: LoadedSprite | null,
  pose: CharacterPose,
  browZone?: "leftBrow" | "rightBrow"
): HTMLCanvasElement | null {
  if (!sprite) return null;
  return getColoredSpriteCanvas(sheet, spriteIndex, sprite, pose.partColors, {
    characterId: "kenny",
    ...(browZone ? { browZone } : {}),
  });
}

function drawKennyArmChain(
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
  const armPartId: PartId = isLeft ? "leftArm" : "rightArm";
  const handPartId: PartId = isLeft ? "leftHand" : "rightHand";
  const armShadowId: ShadowPartId = isLeft ? "leftArm" : "rightArm";
  const handShadowId: ShadowPartId = isLeft ? "leftHand" : "rightHand";

  const armSprite = spriteAtlas.getSprite(armSheet, arm.spriteIndex, "kenny");
  const handSprite = spriteAtlas.getSprite(handSheet, hand.spriteIndex, "kenny");
  const anchors = KENNY_ARM_ANCHORS[arm.spriteIndex % KENNY_ARM_ANCHORS.length] ?? KENNY_ARM_ANCHORS[3];

  const sW = armSprite ? armSprite.w : 101;
  const sH = armSprite ? armSprite.h : 178;

  // Mirror horizontal anchors when flipX is enabled so wrist & shoulder track accurately
  const shAnchorX = arm.flipX ? 1 - anchors.shoulder[0] : anchors.shoulder[0];
  const wrAnchorX = arm.flipX ? 1 - anchors.wrist[0] : anchors.wrist[0];
  const pivotX = shAnchorX * sW + (arm.pivotX ?? 0);
  const pivotY = anchors.shoulder[1] * sH + (arm.pivotY ?? 0);

  const wristLocalX = wrAnchorX * sW - pivotX;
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
      getRecoloredKenny(armSheet, arm.spriteIndex, armSprite, pose),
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

  const hW = handSprite ? handSprite.w : 83;
  const hH = handSprite ? handSprite.h : 77;
  const handPivotX = hW * 0.5 + (hand.pivotX ?? 0);
  const handPivotY = hH * 0.5 + (hand.pivotY ?? 0);

  if (collectJoints) {
    const [hx, hy] = getWorldPoint(ctx, 0, 0);
    const [hex, hey] = getWorldPoint(ctx, isLeft ? -26 : 26, 20);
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
      getRecoloredKenny(handSheet, hand.spriteIndex, handSprite, pose),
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

function drawKennyLegs(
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
  const lx0 = KENNY_FRONT_REF.legsOffsetX + pose.legs.offsetX + (pose.legs.pivotX ?? 0);
  const ly0 = KENNY_FRONT_REF.legsBottomY - legsH / 2 + pose.legs.offsetY + (pose.legs.pivotY ?? 0);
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
    getRecoloredKenny("legs", pose.legs.spriteIndex, legsSprite, pose),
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

function drawKennyFrontShoes(
  ctx: CanvasRenderingContext2D,
  pose: CharacterPose,
  isOnion: boolean,
  lighting: LightingSettings | undefined,
  shadowScale: number,
  shadowMode: ShadowRenderMode
) {
  const fs = pose.frontShoes;
  if (!fs || !fs.enabled) return;
  const shoeL = spriteAtlas.getSprite("legs", 0, "kenny");
  const shoeR = spriteAtlas.getSprite("legs", 1, "kenny");
  ctx.save();
  ctx.globalAlpha = pose.legs.opacity ?? 1;
  const shoeInlineShadow =
    shadowMode === "normal" && !isOnion && isShadowOn(pose, "legs");
  applyShadow(ctx, shoeInlineShadow, lighting, true, shadowScale);
  if (shoeL) {
    const cy = fs.leftY ?? fs.y;
    drawSpriteAt(
      ctx,
      getRecoloredKenny("legs", 0, shoeL, pose),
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
      getRecoloredKenny("legs", 1, shoeR, pose),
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

function drawKennyHeadAssembly(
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
    KENNY_FRONT_REF.headOffsetX + pose.head.offsetX + hpX - tpX,
    KENNY_FRONT_REF.headBottomY + pose.head.offsetY + hpY - tpY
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

  // 1) Orange parka head + inner peach face cutout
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
      getRecoloredKenny("head", pose.head.spriteIndex, headSprite, pose),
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
  const mirrorFaceX = getHeadFaceMirrorX("kenny", pose);

  withHeadFaceMirror(ctx, mirrorFaceX, false, hpX, hpY, headH, () => {
  // 2) Eyes (drawn behind the brown hood fur ring so the fur frames the outer eye edges)
  if (drawFaceDetails && pose.eyes.enabled) {
    const eyeSprite = spriteAtlas.getSprite("eyes", pose.eyes.spriteIndex, "kenny");
    if (eyeSprite) {
      ctx.save();
      ctx.translate(
        KENNY_FRONT_REF.eyesX + pose.eyes.offsetX - hpX,
        KENNY_FRONT_REF.eyesY + pose.eyes.offsetY - hpY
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
      const isSingleEye = KENNY_SINGLE_EYE_INDICES.includes(pose.eyes.spriteIndex);
      const drawDualSingle = isSingleEye && Boolean(pose.eyes.dualSingle);
      const eyeCanvas = getRecoloredKenny("eyes", pose.eyes.spriteIndex, eyeSprite, pose);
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

  // 3) Hood fur ring + dangling drawstrings (uses pose.hat slot)
  const hood = pose.hat;
  const drawHoodSprite =
    Boolean(hood?.enabled) &&
    (shadowMode === "normal" ||
      shadowMode === "no-outer-shadow" ||
      shadowMode === "body-mask" ||
      (shadowMode === "shadow-casters-non-arm" && isShadowOn(pose, "hat")));
  if (hood && drawHoodSprite) {
    const hoodSprite = spriteAtlas.getSprite("hat", hood.spriteIndex, "kenny");
    if (hoodSprite) {
      ctx.save();
      ctx.translate(
        KENNY_FRONT_REF.hoodOffsetX + hood.offsetX + (hood.pivotX ?? 0) - hpX,
        KENNY_FRONT_REF.hoodCenterY + hood.offsetY + (hood.pivotY ?? 0) - hpY
      );
      ctx.rotate(hood.rotation * DEG);
      ctx.scale(
        (hood.scale ?? 1) * (hood.scaleX ?? 1),
        (hood.scale ?? 1) * (hood.scaleY ?? 1)
      );
      if (collectJoints) {
        const [wx, wy] = getWorldPoint(ctx, 0, 0);
        const [ex, ey] = getWorldPoint(ctx, 0, -hoodSprite.h * 0.45);
        collectJoints.push({
          characterId: charInstanceId,
          partId: "hat",
          x: wx,
          y: wy,
          endX: ex,
          endY: ey,
          kind: "pivot",
          label: "Hood",
        });
      }
      ctx.globalAlpha = hood.opacity ?? 1;
      const hoodInlineShadow =
        shadowMode === "normal" && !isOnion && isShadowOn(pose, "hat");
      applyShadow(ctx, hoodInlineShadow, lighting, false, shadowScale);
      drawSpriteAt(
        ctx,
        getRecoloredKenny("hat", hood.spriteIndex, hoodSprite, pose),
        hoodSprite.w,
        hoodSprite.h,
        -hoodSprite.w / 2 - (hood.pivotX ?? 0),
        -hoodSprite.h / 2 - (hood.pivotY ?? 0),
        1,
        1,
        hood.flipX,
        hood.flipY
      );
      ctx.restore();
    }
  }

  // 4) Eyebrows drawn ON TOP of the brown hood fur ring (matching Kenny_frame1_outlined)
  if (drawFaceDetails && pose.leftBrow.enabled) {
    const browSprite = spriteAtlas.getSprite("eyebrows", pose.leftBrow.spriteIndex, "kenny");
    if (browSprite) {
      ctx.save();
      ctx.translate(
        KENNY_FRONT_REF.leftBrowX + pose.leftBrow.offsetX - hpX,
        KENNY_FRONT_REF.leftBrowY + pose.leftBrow.offsetY - hpY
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
        getRecoloredKenny("eyebrows", pose.leftBrow.spriteIndex, browSprite, pose, "leftBrow"),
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
    const browSprite = spriteAtlas.getSprite("eyebrows", pose.rightBrow.spriteIndex, "kenny");
    if (browSprite) {
      ctx.save();
      ctx.translate(
        KENNY_FRONT_REF.rightBrowX + pose.rightBrow.offsetX - hpX,
        KENNY_FRONT_REF.rightBrowY + pose.rightBrow.offsetY - hpY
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
        getRecoloredKenny("eyebrows", pose.rightBrow.spriteIndex, browSprite, pose, "rightBrow"),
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

export function renderKennyCharacter(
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

  const torsoSprite = spriteAtlas.getSprite("torso", pose.torso.spriteIndex, "kenny");
  const headSprite = spriteAtlas.getSprite("head", pose.head.spriteIndex, "kenny");
  const legsSprite = spriteAtlas.getSprite("legs", pose.legs.spriteIndex, "kenny");

  const torsoW = torsoSprite ? torsoSprite.w : 339;
  const torsoH = torsoSprite ? torsoSprite.h : 225;
  const headW = headSprite ? headSprite.w : 472;
  const headH = headSprite ? headSprite.h : 478;
  const legsW = legsSprite ? legsSprite.w : 321;
  const legsH = legsSprite ? legsSprite.h : 81;

  const drawBody = shadowMode !== "shadow-casters-arm";
  const drawLegs =
    drawBody &&
    (shadowMode !== "shadow-casters-non-arm" || isShadowOn(pose, "legs"));
  const drawTorso =
    drawBody &&
    (shadowMode !== "shadow-casters-non-arm" || isShadowOn(pose, "torso"));
  const drawHead =
    drawBody &&
    (shadowMode !== "shadow-casters-non-arm" || isShadowOn(pose, "head"));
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
    (pose.flipX ? -1 : 1) * pose.scale * KENNY_RIG_UNIT,
    pose.scale * KENNY_RIG_UNIT
  );

  if (joints) {
    const [rx, ry] = getWorldPoint(ctx, 0, KENNY_FRONT_REF.legsBottomY + 26);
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
  const lSX = KENNY_FRONT_REF.leftShoulderX - tpX;
  const lSY = KENNY_FRONT_REF.leftShoulderY - tpY;
  const rSX = KENNY_FRONT_REF.rightShoulderX - tpX;
  const rSY = KENNY_FRONT_REF.rightShoulderY - tpY;

  const layers = resolveCharacterLayerOrder("kenny", pose);
  for (const layer of layers) {
    if (layer === "legs") {
      if (drawLegs) {
        drawKennyLegs(ctx, character.id, pose, legsSprite, legsW, legsH, isOnion, lighting, joints, shadowScale, shadowMode);
      }
    } else if (layer === "frontShoes") {
      if (drawFrontShoes) {
        drawKennyFrontShoes(ctx, pose, isOnion, lighting, shadowScale, shadowMode);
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
            getRecoloredKenny("torso", pose.torso.spriteIndex, torsoSprite, pose),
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
          drawKennyHeadAssembly(ctx, character.id, pose, headSprite, headW, headH, tpX, tpY, isOnion, lighting, joints, shadowScale, shadowMode);
        });
      }
    } else if (layer === "leftArm") {
      if (drawArms && !pose.crossedArms.enabled) {
        withTorsoTransform(ctx, pose, tpX, tpY, () => {
          drawKennyArmChain(ctx, "left", pose, character.id, lSX, lSY, isOnion, lighting, joints, shadowScale, shadowMode);
        });
      }
    } else if (layer === "rightArm") {
      if (drawArms && !pose.crossedArms.enabled) {
        withTorsoTransform(ctx, pose, tpX, tpY, () => {
          drawKennyArmChain(ctx, "right", pose, character.id, rSX, rSY, isOnion, lighting, joints, shadowScale, shadowMode);
        });
      }
    } else if (layer === "crossedArms") {
      if (drawCrossedArms && pose.crossedArms.enabled) {
        const caSprite = spriteAtlas.getSprite("torso", pose.crossedArms.spriteIndex, "kenny");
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
              getRecoloredKenny("torso", pose.crossedArms.spriteIndex, caSprite, pose),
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

// ---------- Pose Factories matching Kenny_frame{1,2,4,5,6,8}_outlined.png ----------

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

/** Exact front-facing Kenny pose matched to Kenny_frame1_outlined_9e4db9de.png */
export function createKennyDefaultPose(): CharacterPose {
  return {
    x: STAGE_WIDTH / 2,
    y: STAGE_HEIGHT - 106.5, // puts Kenny's feet on shared floor line y=630.0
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
      leftX: -81.8,
      leftY: 0.7,
      rightX: 66.6,
      rightY: 0.7,
      y: 0.7,
      scale: 1.0,
    },
    legs: makePart(5),
    torso: makePart(2),
    head: makePart(0),
    hat: {
      ...makePart(0),
      enabled: true,
    },
    leftArm: {
      ...makePart(3, { flipX: true, offsetX: 8, offsetY: -6 }),
      frontLayer: true,
      overHead: false,
    },
    rightArm: {
      ...makePart(3, { flipX: false, offsetX: -10, offsetY: -4 }),
      frontLayer: true,
      overHead: false,
    },
    leftHand: makePart(38, { flipX: true, offsetX: 4, offsetY: -6 }),
    rightHand: makePart(42, { flipX: false, offsetX: -4, offsetY: -6 }),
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
      ...makePart(0),
      enabled: false,
    },
  };
}

export function buildKennySidePose(): CharacterPose {
  const n = createKennyDefaultPose();
  n.torso = makePart(1, { offsetX: 0, offsetY: 0 });
  n.head = makePart(2, { offsetX: -20.9, offsetY: -33.6 });
  n.hat = { ...makePart(0), enabled: false };
  n.legs = makePart(3, { offsetX: 1.0, offsetY: 9.2 });
  n.leftArm = {
    ...makePart(3, { opacity: 0 }),
    frontLayer: false,
    overHead: false,
  };
  n.leftHand = makePart(38, { opacity: 0 });
  n.rightArm = {
    ...makePart(8, { offsetX: -145.2, offsetY: 61.5 }),
    frontLayer: true,
    overHead: false,
  };
  n.rightHand = makePart(44, {
    offsetX: -1.2,
    offsetY: 16.0,
    scaleX: 1.24,
    scaleY: 1.02,
  });
  n.eyes = { ...n.eyes, enabled: false };
  n.leftBrow = { ...n.leftBrow, enabled: false };
  n.rightBrow = { ...n.rightBrow, enabled: false };
  n.mouth = { ...n.mouth, enabled: false };
  return n;
}

export function buildKennyBackPose(): CharacterPose {
  const n = createKennyDefaultPose();
  n.headBehindTorso = true;
  n.legsInFront = false;
  n.torso = makePart(0, { offsetY: 0 });
  // Matches Kenny_frame4_outlined / Kenny_frame8_outlined: head[1] is 0.946x scale so top aligns with Front (-603.5)
  n.head = makePart(1, { offsetX: -6.4, offsetY: -19.5, scale: 0.946 });
  n.hat = { ...makePart(0), enabled: false };
  n.legs = makePart(5, { offsetX: -8.0, offsetY: 1.4 });
  n.leftArm = {
    ...makePart(3, { flipX: true, offsetX: 0, offsetY: 14 }),
    frontLayer: false,
    overHead: false,
  };
  n.rightArm = {
    ...makePart(3, { flipX: false, offsetX: 1, offsetY: 6 }),
    frontLayer: false,
    overHead: false,
  };
  n.leftHand = makePart(44, { offsetX: 2, offsetY: -14 });
  n.rightHand = makePart(44, { offsetX: -2, offsetY: -12 });
  n.eyes = { ...n.eyes, enabled: false };
  n.leftBrow = { ...n.leftBrow, enabled: false };
  n.rightBrow = { ...n.rightBrow, enabled: false };
  n.mouth = { ...n.mouth, enabled: false };
  return n;
}
