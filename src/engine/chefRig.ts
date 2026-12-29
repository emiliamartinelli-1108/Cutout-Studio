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
import { CHEF_SINGLE_EYE_INDICES } from "../data/chefSprites";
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

// Adult height matched to c7znzjhsxaqc1_f5abb134.jpeg:
// At 0.9878, Chef stands 560.0px tall (y=70.0..630.0) on the 1280x720 stage,
// while Cartman (~219.5px), Kenny (~223.0px), Kyle (~231.0px), and Stan (~239.6px)
// are scaled proportionally smaller so Chef fits comfortably on screen.
export const CHEF_RIG_UNIT = 0.9878;
const DEG = Math.PI / 180;

// Exact front-facing offsets measured from Chef_frame1_outlined_50570d33.png (S = 3.175 ref px / sprite px)
export const CHEF_FRONT_REF = {
  legsOffsetX: 0.5,
  legsBottomY: 57.3,
  headOffsetX: 1.7,
  headBottomY: -254.6,

  // Relative to head bottom center (0, 0)
  eyesX: -0.2,
  eyesY: -106.7,
  leftBrowX: -44.0,
  leftBrowY: -131.9,
  rightBrowX: 44.6,
  rightBrowY: -131.9,
  mouthX: -4.1,
  mouthY: -43.5,

  // Relative to torso bottom center (0, 0)
  leftShoulderX: -108,
  leftShoulderY: -268,
  rightShoulderX: 102,
  rightShoulderY: -268,

  // Spatula default center relative to torso bottom center (Front w/ apron)
  spatulaX: -114.0,
  spatulaY: -136.1,
};

interface ArmAnchors {
  shoulder: [number, number];
  wrist: [number, number];
}

// Chef_Arms_sheet_4000x4000 (0..7) — both left and right arms share this sheet.
// Sprite 0 leans '/' (red sleeve top-right, brown arm down-left):
// leftArm uses flipX:false; rightArm uses flipX:true.
const CHEF_ARM_ANCHORS: ArmAnchors[] = [
  { shoulder: [0.76, 0.14], wrist: [0.22, 0.86] }, // 0: long front/back arm (134x225)
  { shoulder: [0.50, 0.14], wrist: [0.46, 0.88] }, // 1: vertical side arm (85x181)
  { shoulder: [0.74, 0.16], wrist: [0.26, 0.84] }, // 2: angled arm (103x167)
  { shoulder: [0.74, 0.16], wrist: [0.28, 0.84] }, // 3: angled arm (119x164)
  { shoulder: [0.78, 0.22], wrist: [0.22, 0.80] }, // 4: raised angled arm (143x149)
  { shoulder: [0.50, 0.20], wrist: [0.50, 0.82] }, // 5: bare forearm (76x92)
  { shoulder: [0.50, 0.20], wrist: [0.50, 0.80] }, // 6: bare forearm (95x75)
  { shoulder: [0.22, 0.50], wrist: [0.80, 0.50] }, // 7: horizontal forearm (150x70)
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

function getRecoloredChef(
  sheet: SpriteSheetKey,
  spriteIndex: number,
  sprite: LoadedSprite | null,
  pose: CharacterPose,
  browZone?: "leftBrow" | "rightBrow"
): HTMLCanvasElement | null {
  if (!sprite) return null;
  return getColoredSpriteCanvas(sheet, spriteIndex, sprite, pose.partColors, {
    characterId: "chef",
    ...(browZone ? { browZone } : {}),
  });
}

function drawChefArmChain(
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

  const armSprite = spriteAtlas.getSprite(armSheet, arm.spriteIndex, "chef");
  const handSprite = spriteAtlas.getSprite(handSheet, hand.spriteIndex, "chef");
  const anchors = CHEF_ARM_ANCHORS[arm.spriteIndex % CHEF_ARM_ANCHORS.length] ?? CHEF_ARM_ANCHORS[0];

  const sW = armSprite ? armSprite.w : 134;
  const sH = armSprite ? armSprite.h : 225;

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
      getRecoloredChef(armSheet, arm.spriteIndex, armSprite, pose),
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

  const hW = handSprite ? handSprite.w : 67;
  const hH = handSprite ? handSprite.h : 57;
  const handPivotX = hW * 0.5 + (hand.pivotX ?? 0);
  const handPivotY = hH * 0.5 + (hand.pivotY ?? 0);

  if (collectJoints) {
    const [hx, hy] = getWorldPoint(ctx, 0, 0);
    const [hex, hey] = getWorldPoint(ctx, isLeft ? -24 : 24, 18);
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
      getRecoloredChef(handSheet, hand.spriteIndex, handSprite, pose),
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

function drawChefSpatula(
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
  const sp = pose.spatula;
  if (!sp || !sp.enabled || (sp.opacity ?? 1) <= 0) return;
  const drawSp =
    shadowMode === "normal" ||
    shadowMode === "no-outer-shadow" ||
    shadowMode === "body-mask" ||
    (shadowMode === "shadow-casters-non-arm" && isShadowOn(pose, "spatula"));
  if (!drawSp) return;

  const spSprite = spriteAtlas.getSprite("spatula", sp.spriteIndex, "chef");
  if (!spSprite) return;

  ctx.save();
  ctx.translate(
    CHEF_FRONT_REF.spatulaX + sp.offsetX + (sp.pivotX ?? 0) - tpX,
    CHEF_FRONT_REF.spatulaY + sp.offsetY + (sp.pivotY ?? 0) - tpY
  );
  ctx.rotate(sp.rotation * DEG);
  ctx.scale(
    (sp.scale ?? 1) * (sp.scaleX ?? 1),
    (sp.scale ?? 1) * (sp.scaleY ?? 1)
  );

  if (collectJoints) {
    const [sx, sy] = getWorldPoint(ctx, 0, 0);
    const [ex, ey] = getWorldPoint(ctx, 45, -45);
    collectJoints.push({
      characterId: charInstanceId,
      partId: "spatula",
      x: sx,
      y: sy,
      endX: ex,
      endY: ey,
      kind: "pivot",
      label: "Spatula",
    });
  }

  ctx.globalAlpha = sp.opacity ?? 1;
  const spShadow =
    shadowMode === "normal" && !isOnion && isShadowOn(pose, "spatula");
  applyShadow(ctx, spShadow, lighting, false, shadowScale);
  drawSpriteAt(
    ctx,
    getRecoloredChef("spatula", sp.spriteIndex, spSprite, pose),
    spSprite.w,
    spSprite.h,
    -spSprite.w / 2 - (sp.pivotX ?? 0),
    -spSprite.h / 2 - (sp.pivotY ?? 0),
    1,
    1,
    sp.flipX,
    sp.flipY
  );
  ctx.restore();
}

function drawChefLegs(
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
  const lx0 = CHEF_FRONT_REF.legsOffsetX + pose.legs.offsetX + (pose.legs.pivotX ?? 0);
  const ly0 = CHEF_FRONT_REF.legsBottomY - legsH / 2 + pose.legs.offsetY + (pose.legs.pivotY ?? 0);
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
    getRecoloredChef("legs", pose.legs.spriteIndex, legsSprite, pose),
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

function drawChefHeadAssembly(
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
    CHEF_FRONT_REF.headOffsetX + pose.head.offsetX + hpX - tpX,
    CHEF_FRONT_REF.headBottomY + pose.head.offsetY + hpY - tpY
  );
  ctx.rotate(pose.head.rotation * DEG);
  ctx.scale(
    (pose.head.scale ?? 1) * (pose.head.scaleX ?? 1),
    (pose.head.scale ?? 1) * (pose.head.scaleY ?? 1)
  );

  if (collectJoints) {
    const [hx, hy] = getWorldPoint(ctx, 0, 0);
    const [hex, hey] = getWorldPoint(ctx, 0, -headH * 0.9);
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
      getRecoloredChef("head", pose.head.spriteIndex, headSprite, pose),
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
  const mirrorFaceX = getHeadFaceMirrorX("chef", pose);

  withHeadFaceMirror(ctx, mirrorFaceX, false, hpX, hpY, headH, () => {
  // Eyes
  if (drawFaceDetails && pose.eyes.enabled) {
    const eyeSprite = spriteAtlas.getSprite("eyes", pose.eyes.spriteIndex, "chef");
    if (eyeSprite) {
      ctx.save();
      ctx.translate(
        CHEF_FRONT_REF.eyesX + pose.eyes.offsetX - hpX,
        CHEF_FRONT_REF.eyesY + pose.eyes.offsetY - hpY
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
      const isSingleEye = CHEF_SINGLE_EYE_INDICES.includes(pose.eyes.spriteIndex);
      const drawDualSingle = isSingleEye && Boolean(pose.eyes.dualSingle);
      const eyeCanvas = getRecoloredChef("eyes", pose.eyes.spriteIndex, eyeSprite, pose);
      if (drawDualSingle) {
        const halfSpan = (pose.eyes.spacing ?? 54) * 0.5;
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

  // Left Eyebrow
  if (drawFaceDetails && pose.leftBrow.enabled) {
    const browSprite = spriteAtlas.getSprite("eyebrows", pose.leftBrow.spriteIndex, "chef");
    if (browSprite) {
      ctx.save();
      ctx.translate(
        CHEF_FRONT_REF.leftBrowX + pose.leftBrow.offsetX - hpX,
        CHEF_FRONT_REF.leftBrowY + pose.leftBrow.offsetY - hpY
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
        getRecoloredChef("eyebrows", pose.leftBrow.spriteIndex, browSprite, pose, "leftBrow"),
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

  // Right Eyebrow
  if (drawFaceDetails && pose.rightBrow.enabled) {
    const browSprite = spriteAtlas.getSprite("eyebrows", pose.rightBrow.spriteIndex, "chef");
    if (browSprite) {
      ctx.save();
      ctx.translate(
        CHEF_FRONT_REF.rightBrowX + pose.rightBrow.offsetX - hpX,
        CHEF_FRONT_REF.rightBrowY + pose.rightBrow.offsetY - hpY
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
        getRecoloredChef("eyebrows", pose.rightBrow.spriteIndex, browSprite, pose, "rightBrow"),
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
    const mouthSprite = spriteAtlas.getSprite("mouth", pose.mouth.spriteIndex, "chef");
    if (mouthSprite) {
      ctx.save();
      ctx.translate(
        CHEF_FRONT_REF.mouthX + pose.mouth.offsetX - hpX,
        CHEF_FRONT_REF.mouthY + pose.mouth.offsetY - hpY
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
        getRecoloredChef("mouth", pose.mouth.spriteIndex, mouthSprite, pose),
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

export function renderChefCharacter(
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

  const torsoSprite = spriteAtlas.getSprite("torso", pose.torso.spriteIndex, "chef");
  const headSprite = spriteAtlas.getSprite("head", pose.head.spriteIndex, "chef");
  const legsSprite = spriteAtlas.getSprite("legs", pose.legs.spriteIndex, "chef");

  const torsoW = torsoSprite ? torsoSprite.w : 337;
  const torsoH = torsoSprite ? torsoSprite.h : 320;
  const headW = headSprite ? headSprite.w : 223;
  const headH = headSprite ? headSprite.h : 255;
  const legsW = legsSprite ? legsSprite.w : 367;
  const legsH = legsSprite ? legsSprite.h : 152;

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

  ctx.save();
  ctx.translate(pose.x, pose.y);
  ctx.rotate(pose.rotation * DEG);
  ctx.scale(
    (pose.flipX ? -1 : 1) * pose.scale * CHEF_RIG_UNIT,
    pose.scale * CHEF_RIG_UNIT
  );

  if (joints) {
    const [rx, ry] = getWorldPoint(ctx, 0, CHEF_FRONT_REF.legsBottomY + 20);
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
  const lSX = CHEF_FRONT_REF.leftShoulderX - tpX;
  const lSY = CHEF_FRONT_REF.leftShoulderY - tpY;
  const rSX = CHEF_FRONT_REF.rightShoulderX - tpX;
  const rSY = CHEF_FRONT_REF.rightShoulderY - tpY;

  const layers = resolveCharacterLayerOrder("chef", pose);
  for (const layer of layers) {
    if (layer === "legs") {
      if (drawLegs) {
        drawChefLegs(ctx, character.id, pose, legsSprite, legsW, legsH, isOnion, lighting, joints, shadowScale, shadowMode);
      }
    } else if (layer === "torso") {
      withTorsoTransform(ctx, pose, tpX, tpY, () => {
        if (joints) {
          const [tx, ty] = getWorldPoint(ctx, 0, 0);
          const [tex, tey] = getWorldPoint(ctx, 0, -torsoH * 0.5);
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
            getRecoloredChef("torso", pose.torso.spriteIndex, torsoSprite, pose),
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
    } else if (layer === "spatula") {
      withTorsoTransform(ctx, pose, tpX, tpY, () => {
        drawChefSpatula(ctx, character.id, pose, tpX, tpY, isOnion, lighting, joints, shadowScale, shadowMode);
      });
    } else if (layer === "head") {
      if (drawHead) {
        withTorsoTransform(ctx, pose, tpX, tpY, () => {
          drawChefHeadAssembly(ctx, character.id, pose, headSprite, headW, headH, tpX, tpY, isOnion, lighting, joints, shadowScale, shadowMode);
        });
      }
    } else if (layer === "leftArm") {
      if (drawArms) {
        withTorsoTransform(ctx, pose, tpX, tpY, () => {
          drawChefArmChain(ctx, "left", pose, character.id, lSX, lSY, isOnion, lighting, joints, shadowScale, shadowMode);
        });
      }
    } else if (layer === "rightArm") {
      if (drawArms) {
        withTorsoTransform(ctx, pose, tpX, tpY, () => {
          drawChefArmChain(ctx, "right", pose, character.id, rSX, rSY, isOnion, lighting, joints, shadowScale, shadowMode);
        });
      }
    }
  }

  ctx.restore(); // end root
}

// ---------- Pose Factories matching Chef_frame{1..12}_outlined.png ----------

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

/** Exact front-facing Chef pose matched to Chef_frame1_outlined_50570d33.png */
export function createChefDefaultPose(): CharacterPose {
  return {
    x: STAGE_WIDTH / 2,
    y: STAGE_HEIGHT - 90.0 - CHEF_FRONT_REF.legsBottomY * CHEF_RIG_UNIT, // feet on y=630.0
    scale: 1,
    rotation: 0,
    flipX: false,
    showPaperShadow: false,
    shadowParts: { ...DEFAULT_SHADOW_PARTS },
    partColors: {},
    headBehindTorso: false,
    legsInFront: false,
    legs: makePart(2),
    torso: makePart(3), // white CHEF apron
    head: makePart(0),
    spatula: {
      ...makePart(0, { flipX: true }),
      enabled: true,
    },
    leftArm: {
      ...makePart(0, { flipX: false, offsetX: -8, offsetY: -6 }),
      frontLayer: true,
      overHead: false,
    },
    rightArm: {
      ...makePart(0, { flipX: true, offsetX: 8, offsetY: -6 }),
      frontLayer: true,
      overHead: false,
    },
    leftHand: makePart(6, { flipX: false, offsetX: -6, offsetY: -2 }),
    rightHand: makePart(6, { flipX: true, offsetX: 6, offsetY: -2 }),
    crossedArms: {
      ...makePart(0),
      enabled: false,
    },
    eyes: {
      ...makePart(12),
      enabled: true,
    },
    leftBrow: {
      ...makePart(0, { flipX: false }),
      enabled: true,
    },
    rightBrow: {
      ...makePart(1, { flipX: false }),
      enabled: true,
    },
    mouth: {
      ...makePart(31),
      enabled: true,
    },
  };
}

/** Side facing LEFT matched to Chef_frame2_outlined_f53f670d.png */
export function buildChefSidePose(): CharacterPose {
  const n = createChefDefaultPose();
  n.torso = makePart(1, { offsetX: 0, offsetY: 0 }); // side left w/ CHEF apron
  n.head = makePart(2, { offsetX: 25.0, offsetY: -4.7 });
  n.legs = makePart(0, { offsetX: 5.8, offsetY: 0 });
  n.spatula = { ...makePart(0, { flipX: true }), enabled: false };
  n.leftArm = {
    ...makePart(1, { opacity: 0 }),
    frontLayer: false,
    overHead: false,
  };
  n.leftHand = makePart(6, { opacity: 0 });
  n.rightArm = {
    ...makePart(1, { flipX: false, offsetX: -2, offsetY: 16 }),
    frontLayer: true,
    overHead: false,
  };
  n.rightHand = makePart(6, { flipX: true, offsetX: -14, offsetY: -6 });
  n.eyes = {
    ...makePart(44, { offsetX: -69.2, offsetY: 0 }),
    enabled: true,
  };
  n.leftBrow = {
    ...makePart(0, { offsetX: -5.3, offsetY: 4, flipX: true }),
    enabled: true,
  };
  n.rightBrow = { ...makePart(1), enabled: false };
  n.mouth = {
    ...makePart(31, { offsetX: -82.8, offsetY: 3.3, scaleX: 0.65 }),
    enabled: true,
  };
  return n;
}

/** Back pose matched to Chef_frame4_outlined_fcc7f0f1.png (apron bow + spatula) */
export function buildChefBackPose(): CharacterPose {
  const n = createChefDefaultPose();
  n.headBehindTorso = true;
  n.legsInFront = false;
  n.torso = makePart(4, { offsetY: 0 }); // back w/ apron bow
  n.head = makePart(1, { offsetX: -3.9, offsetY: 1.9 });
  n.legs = makePart(2, { offsetX: 3.4, offsetY: 8.8 });
  n.spatula = {
    ...makePart(0, { flipX: true, offsetX: 380.5, offsetY: -14.2, scale: 0.85 }),
    enabled: true,
  };
  n.leftArm = {
    ...makePart(0, { flipX: false, offsetX: -14, offsetY: 4 }),
    frontLayer: false,
    overHead: false,
  };
  n.rightArm = {
    ...makePart(0, { flipX: true, offsetX: 16, offsetY: 4 }),
    frontLayer: false,
    overHead: false,
  };
  n.leftHand = makePart(6, { flipX: false, offsetX: -4, offsetY: 2 });
  n.rightHand = makePart(6, { flipX: true, offsetX: 4, offsetY: 2 });
  n.eyes = { ...n.eyes, enabled: false };
  n.leftBrow = { ...n.leftBrow, enabled: false };
  n.rightBrow = { ...n.rightBrow, enabled: false };
  n.mouth = { ...n.mouth, enabled: false };
  return n;
}
