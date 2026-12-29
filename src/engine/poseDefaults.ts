import {
  type AnimationFrame,
  type CameraSettings,
  type CharacterId,
  type CharacterInstance,
  type CharacterLayerId,
  type CharacterPose,
  DEFAULT_SHADOW_PARTS,
  type EasingId,
  type OutlineRefId,
  type PartTransform,
  STAGE_HEIGHT,
  STAGE_WIDTH,
} from "../types/studio";
import {
  buildStanBackPose,
  buildStanSidePose,
  createStanDefaultPose,
} from "./stanRig";
import {
  buildKyleBackPose,
  buildKyleSidePose,
  createKyleDefaultPose,
} from "./kyleRig";
import {
  buildKennyBackPose,
  buildKennySidePose,
  createKennyDefaultPose,
} from "./kennyRig";
import {
  buildChefBackPose,
  buildChefSidePose,
  createChefDefaultPose,
} from "./chefRig";

export function uid(prefix = "id"): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}`;
}

export function makePart(
  spriteIndex: number,
  overrides: Partial<PartTransform> = {}
): PartTransform {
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

/**
 * Default front-facing pose — exact match to Cartman_outlined_8a2ae78b.png.
 */
export function createDefaultPose(): CharacterPose {
  return {
    x: STAGE_WIDTH / 2,
    y: STAGE_HEIGHT - 100.3, // feet on shared floor line y=630.0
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
      leftX: -150,
      rightX: 146,
      y: -33,
      scale: 0.98,
    },
    legs: makePart(4),
    torso: makePart(2),
    head: makePart(0),
    leftArm: {
      ...makePart(0),
      frontLayer: true,
      overHead: false,
    },
    rightArm: {
      ...makePart(2),
      frontLayer: true,
      overHead: false,
    },
    leftHand: makePart(18),
    rightHand: makePart(18),
    crossedArms: {
      ...makePart(3),
      enabled: false,
    },
    eyes: {
      ...makePart(12),
      enabled: true,
    },
    // Independent eyebrows (exact match to salmon outlines, ±29°)
    leftBrow: {
      ...makePart(5, { flipX: true }),
      enabled: true,
    },
    rightBrow: {
      ...makePart(5, { flipX: false }),
      enabled: true,
    },
    mouth: {
      ...makePart(31),
      enabled: true,
    },
  };
}

export function clonePose(pose: CharacterPose): CharacterPose {
  return {
    ...pose,
    shadowParts: pose.shadowParts ? { ...pose.shadowParts } : { ...DEFAULT_SHADOW_PARTS },
    partColors: pose.partColors ? { ...pose.partColors } : {},
    layerOrder: pose.layerOrder ? [...pose.layerOrder] : undefined,
    frontShoes: pose.frontShoes ? { ...pose.frontShoes } : undefined,
    legs: { ...pose.legs },
    torso: { ...pose.torso },
    collar: pose.collar ? { ...pose.collar } : undefined,
    head: { ...pose.head },
    hat: pose.hat ? { ...pose.hat } : undefined,
    spatula: pose.spatula ? { ...pose.spatula } : undefined,
    leftArm: { ...pose.leftArm },
    rightArm: { ...pose.rightArm },
    leftHand: { ...pose.leftHand },
    rightHand: { ...pose.rightHand },
    crossedArms: { ...pose.crossedArms },
    eyes: { ...pose.eyes },
    leftBrow: { ...pose.leftBrow },
    rightBrow: { ...pose.rightBrow },
    mouth: { ...pose.mouth },
  };
}

export function applyEasing(t: number, easing: EasingId = "linear"): number {
  const x = Math.max(0, Math.min(1, t));
  switch (easing) {
    case "ease-in":
      return x * x * x;
    case "ease-out":
      return 1 - Math.pow(1 - x, 3);
    case "ease-in-out":
      return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
    case "bounce": {
      const n1 = 7.5625;
      const d1 = 2.75;
      let k = x;
      if (k < 1 / d1) return n1 * k * k;
      if (k < 2 / d1) return n1 * (k -= 1.5 / d1) * k + 0.75;
      if (k < 2.5 / d1) return n1 * (k -= 2.25 / d1) * k + 0.9375;
      return n1 * (k -= 2.625 / d1) * k + 0.984375;
    }
    default:
      return x;
  }
}

export function interpolateCamera(
  a: CameraSettings | undefined,
  b: CameraSettings | undefined,
  t: number
): CameraSettings | undefined {
  if (!a && !b) return undefined;
  const ca: CameraSettings = a ?? { panX: 0, panY: 0, zoom: 1, shake: 0 };
  const cb: CameraSettings = b ?? { panX: 0, panY: 0, zoom: 1, shake: 0 };
  return {
    panX: lerp(ca.panX, cb.panX, t),
    panY: lerp(ca.panY, cb.panY, t),
    zoom: lerp(ca.zoom, cb.zoom, t),
    shake: lerp(ca.shake, cb.shake, t),
  };
}

export function cloneFrame(frame: AnimationFrame): AnimationFrame {
  return {
    id: uid("frm"),
    durationMultiplier: frame.durationMultiplier,
    marker: frame.marker,
    camera: frame.camera ? { ...frame.camera } : undefined,
    props: frame.props
      ? frame.props.map((p) => ({
          ...p,
          attachedTo: p.attachedTo ? { ...p.attachedTo } : p.attachedTo,
        }))
      : undefined,
    characters: frame.characters.map((c) => ({
      id: c.id,
      characterId: c.characterId,
      name: c.name,
      locked: c.locked,
      pose: clonePose(c.pose),
    })),
  };
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function lerpPart(a: PartTransform, b: PartTransform, out: PartTransform, t: number) {
  out.rotation = lerp(a.rotation, b.rotation, t);
  out.offsetX = lerp(a.offsetX, b.offsetX, t);
  out.offsetY = lerp(a.offsetY, b.offsetY, t);
  out.scale = lerp(a.scale ?? 1, b.scale ?? 1, t);
  out.scaleX = lerp(a.scaleX ?? 1, b.scaleX ?? 1, t);
  out.scaleY = lerp(a.scaleY ?? 1, b.scaleY ?? 1, t);
  out.opacity = lerp(a.opacity ?? 1, b.opacity ?? 1, t);
}

export function interpolatePose(
  a: CharacterPose,
  b: CharacterPose,
  rawT: number,
  easing: EasingId = "linear"
): CharacterPose {
  const t = applyEasing(rawT, easing);
  const base = clonePose(t < 0.5 ? a : b);
  base.x = lerp(a.x, b.x, t);
  base.y = lerp(a.y, b.y, t);
  base.scale = lerp(a.scale, b.scale, t);
  base.rotation = lerp(a.rotation, b.rotation, t);
  lerpPart(a.legs, b.legs, base.legs, t);
  lerpPart(a.torso, b.torso, base.torso, t);
  if (a.collar && b.collar && base.collar) lerpPart(a.collar, b.collar, base.collar, t);
  lerpPart(a.head, b.head, base.head, t);
  if (a.hat && b.hat && base.hat) lerpPart(a.hat, b.hat, base.hat, t);
  if (a.spatula && b.spatula && base.spatula) lerpPart(a.spatula, b.spatula, base.spatula, t);
  lerpPart(a.leftArm, b.leftArm, base.leftArm, t);
  lerpPart(a.rightArm, b.rightArm, base.rightArm, t);
  lerpPart(a.leftHand, b.leftHand, base.leftHand, t);
  lerpPart(a.rightHand, b.rightHand, base.rightHand, t);
  lerpPart(a.eyes, b.eyes, base.eyes, t);
  if (a.eyes.spacing !== undefined || b.eyes.spacing !== undefined) {
    base.eyes.spacing = lerp(a.eyes.spacing ?? 78, b.eyes.spacing ?? 78, t);
  }
  lerpPart(a.leftBrow, b.leftBrow, base.leftBrow, t);
  lerpPart(a.rightBrow, b.rightBrow, base.rightBrow, t);
  lerpPart(a.mouth, b.mouth, base.mouth, t);
  return base;
}

export interface PosePreset {
  id: OutlineRefId;
  label: string;
  apply: (p: CharacterPose) => CharacterPose;
}

function withPreservedTransform(target: CharacterPose, prev: CharacterPose): CharacterPose {
  return {
    ...target,
    x: prev.x,
    y: prev.y,
    scale: prev.scale,
    flipX: prev.flipX,
    showPaperShadow: prev.showPaperShadow,
    shadowParts: prev.shadowParts ? { ...prev.shadowParts } : undefined,
    partColors: prev.partColors ? { ...prev.partColors } : undefined,
  };
}

function buildSideBasePose(): CharacterPose {
  const n = createDefaultPose();
  n.torso = makePart(0, { flipX: true });
  n.head = makePart(1, { offsetX: 3, offsetY: -8, flipX: true });
  n.legs = makePart(3, { offsetX: 18, offsetY: -1 });
  n.leftArm = {
    ...makePart(0, { offsetX: 204, offsetY: 91, flipY: true }),
    frontLayer: true,
    overHead: false,
  };
  // Exact wrist-cuff-aligned offset after flipped-hand anchor fix
  n.leftHand = makePart(18, { offsetX: 83, offsetY: -34, flipX: true });
  n.rightArm = { ...makePart(2, { opacity: 0 }), frontLayer: false, overHead: false };
  n.rightHand = makePart(18, { opacity: 0 });
  n.eyes = { ...makePart(44, { offsetX: -183, offsetY: 22 }), enabled: true };
  n.leftBrow = {
    ...makePart(16, { offsetX: -152, offsetY: 28, rotation: -25 }),
    enabled: true,
  };
  n.rightBrow = { ...makePart(5), enabled: false };
  n.mouth = {
    ...makePart(31, { offsetX: -146, offsetY: -9, flipX: true, rotation: -10 }),
    enabled: true,
  };
  return n;
}

function buildBackBasePose(): CharacterPose {
  const n = createDefaultPose();
  n.headBehindTorso = true;
  n.legsInFront = false;
  n.torso = makePart(1);
  n.head = makePart(2, { offsetX: 13, offsetY: 1 });
  n.legs = makePart(4, { offsetX: 4, offsetY: 8 });
  n.leftArm = {
    ...makePart(0, { offsetX: 10, offsetY: -1 }),
    frontLayer: false,
    overHead: false,
  };
  n.rightArm = {
    ...makePart(2, { offsetX: -9, offsetY: -3 }),
    frontLayer: false,
    overHead: false,
  };
  n.leftHand = makePart(18, { offsetX: 4, offsetY: -1 });
  n.rightHand = makePart(18, { offsetX: -7, offsetY: 0 });
  n.eyes = { ...n.eyes, enabled: false };
  n.leftBrow = { ...n.leftBrow, enabled: false };
  n.rightBrow = { ...n.rightBrow, enabled: false };
  n.mouth = { ...n.mouth, enabled: false };
  return n;
}

/**
 * Exact pixel-matched reference poses built solely from the user's 6 outlined PNGs.
 */
export const POSE_PRESETS: PosePreset[] = [
  {
    id: "front",
    label: "Front",
    apply: (p) => withPreservedTransform(createDefaultPose(), p),
  },
  {
    id: "side",
    label: "Side",
    apply: (p) => withPreservedTransform(buildSideBasePose(), p),
  },
  {
    id: "back",
    label: "Back",
    apply: (p) => withPreservedTransform(buildBackBasePose(), p),
  },
  {
    id: "front-sit",
    label: "Front Sit",
    apply: (p) => {
      const n = createDefaultPose();
      // Exact match to Cartman_frame5_outlined_af321684.png:
      // pants bottom is at y=20.6 (29 - 8 = 21), shoes sit in front of coat & hands
      n.head = makePart(0, { offsetY: 6 });
      n.legs = makePart(6, { offsetX: 3, offsetY: -8 });
      n.legsInFront = false;
      n.frontShoes = {
        enabled: true,
        leftX: -154,
        leftY: -33,
        rightX: 156,
        rightY: -33,
        y: -33,
        scale: 1.0,
      };
      return withPreservedTransform(n, p);
    },
  },
  {
    id: "side-sit",
    label: "Side Sit",
    apply: (p) => {
      const n = buildSideBasePose();
      // In Cartman_frame6_outlined.png legs[2] is flipped horizontally so the shoe
      // sticks out to the left while the coat hem overlaps the top of the brown pants
      n.legsInFront = false;
      n.legs = makePart(2, { offsetX: -58, offsetY: 18, flipX: true });
      return withPreservedTransform(n, p);
    },
  },
  {
    id: "back-sit",
    label: "Back Sit",
    apply: (p) => {
      const n = buildBackBasePose();
      n.legsInFront = false;
      n.legs = makePart(5, { offsetX: -8, offsetY: -3 });
      return withPreservedTransform(n, p);
    },
  },
];

/**
 * Exact pixel-matched Stan reference poses built solely from the 6 Stan outlined PNGs.
 */
export const STAN_POSE_PRESETS: PosePreset[] = [
  {
    id: "front",
    label: "Front",
    apply: (p) => withPreservedTransform(createStanDefaultPose(), p),
  },
  {
    id: "side",
    label: "Side",
    apply: (p) => withPreservedTransform(buildStanSidePose(), p),
  },
  {
    id: "back",
    label: "Back",
    apply: (p) => withPreservedTransform(buildStanBackPose(), p),
  },
  {
    id: "front-sit",
    label: "Front Sit",
    apply: (p) => {
      const n = createStanDefaultPose();
      // Exact match to Stan_frame5_outlined_8c4b6093.png: blue seat behind dual black shoes
      n.legs = makePart(8, { offsetX: 0, offsetY: -15 });
      n.legsInFront = false;
      n.frontShoes = {
        enabled: true,
        leftX: -86,
        leftY: -19.5,
        rightX: 79,
        rightY: -19.3,
        y: -19.4,
        scale: 1,
      };
      return withPreservedTransform(n, p);
    },
  },
  {
    id: "side-sit",
    label: "Side Sit",
    apply: (p) => {
      const n = buildStanSidePose();
      // Exact match to Stan_frame6_outlined_d19ce70f.png
      n.legsInFront = false;
      n.legs = makePart(3, { offsetX: -55.4, offsetY: 4.7 });
      return withPreservedTransform(n, p);
    },
  },
  {
    id: "back-sit",
    label: "Back Sit",
    apply: (p) => {
      const n = buildStanBackPose();
      // Exact match to Stan_frame8_outlined_40bcbfe0.png
      n.legsInFront = false;
      n.legs = makePart(8, { offsetX: -0.6, offsetY: -13.6 });
      return withPreservedTransform(n, p);
    },
  },
];

/**
 * Exact pixel-matched Kyle reference poses built from the 6 Kyle outlined PNGs.
 */
export const KYLE_POSE_PRESETS: PosePreset[] = [
  {
    id: "front",
    label: "Front",
    apply: (p) => withPreservedTransform(createKyleDefaultPose(), p),
  },
  {
    id: "side",
    label: "Side",
    apply: (p) => withPreservedTransform(buildKyleSidePose(), p),
  },
  {
    id: "back",
    label: "Back",
    apply: (p) => withPreservedTransform(buildKyleBackPose(), p),
  },
  {
    id: "front-sit",
    label: "Front Sit",
    apply: (p) => {
      const n = createKyleDefaultPose();
      // Exact match to Kyle_frame5_outlined_ab8f8fe8.png: teal seat behind dual black shoes
      n.legs = makePart(6, { offsetX: -2, offsetY: -19 });
      n.legsInFront = false;
      n.frontShoes = {
        enabled: true,
        leftX: -71.5,
        leftY: -2.5,
        rightX: 67.4,
        rightY: -2.3,
        y: -2.4,
        scale: 1.01,
      };
      return withPreservedTransform(n, p);
    },
  },
  {
    id: "side-sit",
    label: "Side Sit",
    apply: (p) => {
      const n = buildKyleSidePose();
      // Exact match to Kyle_frame6_outlined_a4d7b4f8.png
      n.legsInFront = false;
      n.legs = makePart(2, { offsetX: -63.7, offsetY: -0.4 });
      return withPreservedTransform(n, p);
    },
  },
  {
    id: "back-sit",
    label: "Back Sit",
    apply: (p) => {
      const n = buildKyleBackPose();
      // Exact match to Kyle_frame8_outlined_dddebcaf.png
      n.legsInFront = false;
      n.legs = makePart(4, { offsetX: -4.0, offsetY: -25.5 });
      return withPreservedTransform(n, p);
    },
  },
];

/**
 * Exact pixel-matched Kenny reference poses built from the 6 Kenny outlined PNGs.
 */
export const KENNY_POSE_PRESETS: PosePreset[] = [
  {
    id: "front",
    label: "Front",
    apply: (p) => withPreservedTransform(createKennyDefaultPose(), p),
  },
  {
    id: "side",
    label: "Side",
    apply: (p) => withPreservedTransform(buildKennySidePose(), p),
  },
  {
    id: "back",
    label: "Back",
    apply: (p) => withPreservedTransform(buildKennyBackPose(), p),
  },
  {
    id: "front-sit",
    label: "Front Sit",
    apply: (p) => {
      const n = createKennyDefaultPose();
      // Exact match to Kenny_frame5_outlined_57a74942.png: orange seat strip behind dual black shoes
      n.legs = makePart(6, { offsetX: -6.0, offsetY: -13.8 });
      n.legsInFront = false;
      n.frontShoes = {
        enabled: true,
        leftX: -81.8,
        leftY: 0.7,
        rightX: 66.6,
        rightY: 0.7,
        y: 0.7,
        scale: 1.0,
      };
      return withPreservedTransform(n, p);
    },
  },
  {
    id: "side-sit",
    label: "Side Sit",
    apply: (p) => {
      const n = buildKennySidePose();
      // Exact match to Kenny_frame6_outlined_fc98cf6a.png
      n.legsInFront = false;
      n.legs = makePart(2, { offsetX: -51.3, offsetY: -1.5 });
      return withPreservedTransform(n, p);
    },
  },
  {
    id: "back-sit",
    label: "Back Sit",
    apply: (p) => {
      const n = buildKennyBackPose();
      // Exact match to Kenny_frame8_outlined_f8fa641e.png
      n.legsInFront = false;
      n.legs = makePart(4, { offsetX: -6.0, offsetY: -16.6 });
      return withPreservedTransform(n, p);
    },
  },
];

/**
 * Exact pixel-matched Chef reference poses built from the Chef outlined PNGs.
 * Chef has apron (default) and plain red shirt torso sprites plus toggleable spatula.
 */
export const CHEF_POSE_PRESETS: PosePreset[] = [
  {
    id: "front",
    label: "Front",
    apply: (p) => withPreservedTransform(createChefDefaultPose(), p),
  },
  {
    id: "side",
    label: "Side",
    apply: (p) => withPreservedTransform(buildChefSidePose(), p),
  },
  {
    id: "back",
    label: "Back",
    apply: (p) => withPreservedTransform(buildChefBackPose(), p),
  },
  {
    id: "front-sit",
    label: "Front Sit",
    apply: (p) => {
      const n = createChefDefaultPose();
      // Chef_frame5_outlined_487dde63.png: sitting knees rise IN FRONT of apron/shirt
      n.legsInFront = true;
      n.legs = makePart(1, { offsetX: 0.5, offsetY: -4.0 });
      n.spatula = { ...makePart(0, { flipX: true }), enabled: false };
      return withPreservedTransform(n, p);
    },
  },
  {
    id: "side-sit",
    label: "Side Sit",
    apply: (p) => {
      const n = buildChefSidePose();
      // Seated side pose using Chef's side-left legs tucked under belly
      n.legsInFront = false;
      n.legs = makePart(0, { offsetX: -14.0, offsetY: 0 });
      return withPreservedTransform(n, p);
    },
  },
  {
    id: "back-sit",
    label: "Back Sit",
    apply: (p) => {
      const n = buildChefBackPose();
      // Chef_frame6_outlined_8dbe757b.png: rounded blue seat/legs behind back apron tie bow
      n.legsInFront = false;
      n.legs = makePart(3, { offsetX: 1.5, offsetY: 0 });
      n.spatula = { ...makePart(0, { flipX: true }), enabled: false };
      return withPreservedTransform(n, p);
    },
  },
];

export function createPoseForCharacter(characterId: CharacterId = "cartman"): CharacterPose {
  if (characterId === "stan") return createStanDefaultPose();
  if (characterId === "kyle") return createKyleDefaultPose();
  if (characterId === "kenny") return createKennyDefaultPose();
  if (characterId === "chef") return createChefDefaultPose();
  return createDefaultPose();
}

export function getPresetsForCharacter(characterId: CharacterId = "cartman"): PosePreset[] {
  if (characterId === "stan") return STAN_POSE_PRESETS;
  if (characterId === "kyle") return KYLE_POSE_PRESETS;
  if (characterId === "kenny") return KENNY_POSE_PRESETS;
  if (characterId === "chef") return CHEF_POSE_PRESETS;
  return POSE_PRESETS;
}

const HEAD_FACING_SPRITES: Record<
  CharacterId,
  { part: "head" | "hat"; front: number; side: number; back: number }
> = {
  cartman: { part: "head", front: 0, side: 1, back: 2 },
  stan: { part: "hat", front: 2, side: 0, back: 1 },
  kyle: { part: "head", front: 0, side: 2, back: 1 },
  kenny: { part: "head", front: 0, side: 2, back: 1 },
  chef: { part: "head", front: 0, side: 2, back: 1 },
};

/**
 * When selecting a character's front, sideways, or backwards head sprite (or hat sprite for Stan Marsh),
 * automatically configures face visibility, offsets, layer order, and hood/hat placement using that
 * character's corresponding Front/Side/Back pose builder while leaving body limbs and transforms intact.
 */
export function applyHeadFacingFromPose(
  characterId: CharacterId,
  part: "head" | "hat",
  spriteIndex: number,
  currentPose: CharacterPose
): CharacterPose | null {
  const map = HEAD_FACING_SPRITES[characterId];
  if (!map || map.part !== part) return null;

  const facing: "front" | "side" | "back" | null =
    spriteIndex === map.front
      ? "front"
      : spriteIndex === map.side
      ? "side"
      : spriteIndex === map.back
      ? "back"
      : null;
  if (!facing) return null;

  const preset = getPresetsForCharacter(characterId).find((pr) => pr.id === facing);
  if (!preset) return null;
  const ref = preset.apply(currentPose);

  const next: CharacterPose = {
    ...currentPose,
    headBehindTorso: Boolean(ref.headBehindTorso),
    layerOrder: currentPose.layerOrder
      ? (() => {
          const withoutHead: CharacterLayerId[] = currentPose.layerOrder.filter(
            (id) => id !== "head"
          );
          const torsoIdx = withoutHead.indexOf("torso");
          if (torsoIdx === -1) return currentPose.layerOrder;
          const insertAt = ref.headBehindTorso ? torsoIdx : torsoIdx + 1;
          withoutHead.splice(insertAt, 0, "head");
          return withoutHead;
        })()
      : undefined,
    head:
      part === "head"
        ? {
            ...currentPose.head,
            spriteIndex,
            flipX: ref.head.flipX,
          }
        : currentPose.head,
    eyes: { ...ref.eyes },
    leftBrow: { ...ref.leftBrow },
    rightBrow: { ...ref.rightBrow },
    mouth: { ...ref.mouth },
  };

  // Sync hat/hood placement for characters whose hat/hood changes with facing
  if (part === "hat" && ref.hat) {
    next.hat = { ...ref.hat };
  } else if (characterId === "kenny" && ref.hat) {
    next.hat = {
      ...(currentPose.hat ?? ref.hat),
      enabled: ref.hat.enabled,
    };
  }

  return next;
}

export function createStarterFrames(): AnimationFrame[] {
  const charId = "cartman_1";
  const makeChar = (pose: CharacterPose): CharacterInstance => ({
    id: charId,
    characterId: "cartman",
    name: "Eric Cartman",
    locked: false,
    pose,
  });

  const base = createDefaultPose();
  const poses = POSE_PRESETS.map((preset) => preset.apply(base));

  return poses.map((pose, idx) => ({
    id: `starter_${idx + 1}`,
    durationMultiplier: 2,
    characters: [makeChar(pose)],
  }));
}
