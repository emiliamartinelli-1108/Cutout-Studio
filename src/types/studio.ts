export type CharacterId = "cartman" | "stan" | "kyle" | "kenny" | "chef";

export const CHARACTER_FULL_NAMES: Record<CharacterId, string> = {
  cartman: "Eric Cartman",
  stan: "Stan Marsh",
  kyle: "Kyle Broflovski",
  kenny: "Kenny McCormick",
  chef: 'Jerome "Chef" McElroy',
};

const SHORT_NAME_TO_FULL: Record<string, string> = {
  cartman: CHARACTER_FULL_NAMES.cartman,
  stan: CHARACTER_FULL_NAMES.stan,
  kyle: CHARACTER_FULL_NAMES.kyle,
  kenny: CHARACTER_FULL_NAMES.kenny,
  chef: CHARACTER_FULL_NAMES.chef,
};

/** Upgrades legacy short default character names (e.g. "Cartman", "Stan 2") to full names while leaving custom names intact. */
export function normalizeCharacterDisplayName(name: string): string {
  const match = /^(Cartman|Stan|Kyle|Kenny|Chef)( \d+)?$/i.exec(name.trim());
  if (!match) return name;
  const full = SHORT_NAME_TO_FULL[match[1].toLowerCase()];
  return full ? `${full}${match[2] ?? ""}` : name;
}

export type PartId =
  | "root"
  | "legs"
  | "torso"
  | "collar"
  | "head"
  | "hat"
  | "spatula"
  | "leftArm"
  | "rightArm"
  | "leftHand"
  | "rightHand"
  | "eyes"
  | "leftBrow"
  | "rightBrow"
  | "mouth"
  | "crossedArms";

export type ShadowPartId =
  | "head"
  | "hat"
  | "collar"
  | "spatula"
  | "torso"
  | "legs"
  | "leftArm"
  | "rightArm"
  | "leftHand"
  | "rightHand"
  | "crossedArms"
  | "eyes"
  | "leftBrow"
  | "rightBrow"
  | "mouth";

export type ShadowPartsMap = Record<ShadowPartId, boolean>;

export type ColorZoneId =
  | "hatBody"
  | "hatBrim"
  | "hatPom"
  | "collar"
  | "skin"
  | "coat"
  | "pants"
  | "shoes"
  | "sleeveL"
  | "sleeveR"
  | "handL"
  | "handR"
  | "eyeWhite"
  | "eyePupil"
  | "leftBrow"
  | "rightBrow"
  | "mouth";

export type PartColorMap = Partial<Record<ColorZoneId, string>>;

export type RigMode = "pose" | "move" | "rotate" | "pivot" | "pan";
export type HandleFilter = "all" | "body" | "face";

export type OutlineRefId =
  | "front"
  | "side"
  | "back"
  | "front-sit"
  | "side-sit"
  | "back-sit";

export interface PartTransform {
  spriteIndex: number;
  rotation: number; // degrees
  offsetX: number;
  offsetY: number;
  scale: number; // uniform multiplier
  scaleX: number; // independent horizontal stretch
  scaleY: number; // independent vertical stretch
  pivotX: number; // custom hinge origin offset X (rig px)
  pivotY: number; // custom hinge origin offset Y (rig px)
  flipX: boolean;
  flipY: boolean;
  opacity: number; // 0..1
}

export interface ArmTransform extends PartTransform {
  frontLayer: boolean; // draw in front of torso
  overHead: boolean; // draw in front of head
}

export interface HandTransform extends PartTransform {}

export interface TogglePartTransform extends PartTransform {
  enabled: boolean;
}

export interface EyesTransform extends TogglePartTransform {
  dualSingle?: boolean; // draw single-eye sprites as a matching pair
  spacing?: number; // center-to-center distance when dualSingle is enabled
  mirrorPair?: boolean; // horizontally mirror the second eye when dualSingle is enabled
}

export interface FrontShoesState {
  enabled: boolean;
  leftX: number;
  leftY?: number;
  rightX: number;
  rightY?: number;
  y: number;
  scale: number;
}

export interface CollarTransform extends TogglePartTransform {
  overHead?: boolean; // draw collar in front of bottom edge of head (back views)
  secondarySpriteIndex?: number; // optional second flap for side views
  secondaryOffsetX?: number;
  secondaryOffsetY?: number;
}

export type CharacterLayerId =
  | "legs"
  | "frontShoes"
  | "torso"
  | "collar"
  | "spatula"
  | "leftArm"
  | "rightArm"
  | "head"
  | "crossedArms";

export interface CharacterPose {
  x: number; // stage coordinates (1280x720)
  y: number;
  scale: number;
  rotation: number;
  flipX: boolean;
  showPaperShadow: boolean;
  shadowParts?: Partial<ShadowPartsMap>;
  partColors?: PartColorMap;
  // Layer ordering controls for Front / Side / Back / Sit poses
  headBehindTorso?: boolean;
  legsInFront?: boolean;
  layerOrder?: CharacterLayerId[]; // explicit back-to-front order (index 0 = behind, last = in front)
  frontShoes?: FrontShoesState;
  legs: PartTransform;
  torso: PartTransform;
  collar?: CollarTransform;
  head: PartTransform;
  hat?: TogglePartTransform;
  spatula?: TogglePartTransform;
  leftArm: ArmTransform;
  rightArm: ArmTransform;
  leftHand: HandTransform;
  rightHand: HandTransform;
  crossedArms: TogglePartTransform;
  eyes: EyesTransform;
  leftBrow: TogglePartTransform;
  rightBrow: TogglePartTransform;
  mouth: TogglePartTransform;
}

export interface CharacterInstance {
  id: string;
  characterId?: CharacterId; // defaults to "cartman" for backward compatibility
  name: string;
  locked?: boolean;
  pose: CharacterPose;
}

export type EasingId = "linear" | "ease-in" | "ease-out" | "ease-in-out" | "bounce";

export interface CameraSettings {
  panX: number; // stage px offset (-640..640)
  panY: number; // stage px offset (-360..360)
  zoom: number; // 0.5..3.0
  shake: number; // 0..30 px handheld shake amplitude
}

export const DEFAULT_CAMERA: CameraSettings = {
  panX: 0,
  panY: 0,
  zoom: 1,
  shake: 0,
};

export interface CustomPosePreset {
  id: string;
  name: string;
  characterId: CharacterId;
  scope: "pose" | "face";
  pose: CharacterPose;
  createdAt: number;
}

export type CustomAssetKind = "background" | "prop";

export type VectorTextureId =
  | "none"
  | "felt-fine"
  | "twill-paper"
  | "pebble-card"
  | "brushed-fiber"
  | "crinkle-grain"
  | "dark-speck";

export const VECTOR_TEXTURES: {
  id: Exclude<VectorTextureId, "none">;
  label: string;
  src: string;
}[] = [
  { id: "felt-fine", label: "Fine Felt", src: "/assets/textures/felt-fine.png" },
  { id: "twill-paper", label: "Diagonal Weave", src: "/assets/textures/twill-paper.png" },
  { id: "pebble-card", label: "Pebble Card", src: "/assets/textures/pebble-card.png" },
  { id: "brushed-fiber", label: "Brushed Fiber", src: "/assets/textures/brushed-fiber.png" },
  { id: "crinkle-grain", label: "Crinkle Grain", src: "/assets/textures/crinkle-grain.png" },
  { id: "dark-speck", label: "Fine Speck", src: "/assets/textures/dark-speck.png" },
];

export type CustomShapeKind =
  | "rect"
  | "ellipse"
  | "triangle"
  | "star"
  | "line"
  | "brush"
  | "polygon"
  | "text";

export interface VectorGradientStop {
  offset: number; // 0..1
  color: string; // hex, rgba(), or "transparent"
}

export interface VectorGradient {
  type: "linear" | "radial";
  angle: number; // degrees for linear (0 = left->right, 90 = top->bottom)
  stops: VectorGradientStop[]; // >= 2 stops
}

export interface VectorPathPoint {
  x: number;
  y: number;
  /** Incoming cubic Bezier handle offset relative to (x, y) */
  hIn?: { x: number; y: number };
  /** Outgoing cubic Bezier handle offset relative to (x, y) */
  hOut?: { x: number; y: number };
  /** Node handle symmetry mode (Scratch-style Curved vs Pointed) */
  mode?: "curved" | "pointed" | "free";
}

export interface CustomAssetShape {
  id: string;
  kind: CustomShapeKind;
  x: number; // local asset center X (or origin X for path-based shapes)
  y: number; // local asset center Y
  width: number; // base width (for rect/ellipse/triangle/star/text bbox)
  height: number; // base height
  rotation: number; // degrees
  fill: string; // hex, rgba(), or "transparent"
  fillGradient?: VectorGradient | null; // optional linear/radial fill gradient
  stroke: string; // hex, rgba(), or "transparent"
  strokeGradient?: VectorGradient | null; // optional linear/radial stroke gradient
  strokeWidth: number;
  opacity: number; // 0..1
  flipX?: boolean;
  flipY?: boolean;
  cornerRadius?: number; // for rect
  points?: VectorPathPoint[]; // local offsets relative to (x, y) for line/brush/polygon
  closed?: boolean; // for polygon
  text?: string; // for text
  fontSize?: number; // for text
  fontWeight?: "normal" | "bold";
  textureId?: VectorTextureId; // optional uncolored grayscale paper texture overlay
  textureStrength?: number; // 0.05..1 (default 0.55)
  textureScale?: number; // 0.4..3 (default 1.0)
}

export type AssetQualityPresetId = "draft" | "standard" | "high" | "ultra";

export interface AssetQualityPreset {
  id: AssetQualityPresetId;
  label: string;
  shortLabel: string;
  description: string;
  bgScale: number; // multiplier on 1280x720 background logical size
  propScale: number; // multiplier on 512x512 prop logical size
  smoothing: ImageSmoothingQuality;
}

export const ASSET_QUALITY_PRESETS: AssetQualityPreset[] = [
  {
    id: "draft",
    label: "Draft",
    shortLabel: "Draft",
    description: "Fast lightweight preview",
    bgScale: 0.5, // 640 x 360
    propScale: 0.5, // 256 x 256
    smoothing: "low",
  },
  {
    id: "standard",
    label: "Standard",
    shortLabel: "Std",
    description: "Balanced stage resolution",
    bgScale: 1, // 1280 x 720
    propScale: 1, // 512 x 512
    smoothing: "medium",
  },
  {
    id: "high",
    label: "High",
    shortLabel: "High",
    description: "Sharp HD zoom & close-ups",
    bgScale: 2, // 2560 x 1440
    propScale: 2, // 1024 x 1024
    smoothing: "high",
  },
  {
    id: "ultra",
    label: "Ultra",
    shortLabel: "Ultra",
    description: "Maximum 4K vector crispness",
    bgScale: 3, // 3840 x 2160
    propScale: 4, // 2048 x 2048
    smoothing: "high",
  },
];

export function getAssetQualityPreset(id?: AssetQualityPresetId): AssetQualityPreset {
  return (
    ASSET_QUALITY_PRESETS.find((p) => p.id === id) ?? ASSET_QUALITY_PRESETS[1]
  );
}

export function getAssetQualityScale(
  asset: Pick<CustomAsset, "kind" | "qualityPreset">
): number {
  const preset = getAssetQualityPreset(asset.qualityPreset);
  return asset.kind === "background" ? preset.bgScale : preset.propScale;
}

export function getAssetRenderDimensions(
  asset: Pick<CustomAsset, "kind" | "width" | "height" | "qualityPreset">
): { width: number; height: number; scale: number } {
  const scale = getAssetQualityScale(asset);
  return {
    width: Math.max(1, Math.round(asset.width * scale)),
    height: Math.max(1, Math.round(asset.height * scale)),
    scale,
  };
}

export interface CustomAsset {
  id: string;
  name: string;
  kind: CustomAssetKind;
  width: number; // 1280 for background, 512 for prop
  height: number; // 720 for background, 512 for prop
  qualityPreset?: AssetQualityPresetId; // supersampling preset (default "standard")
  backgroundColor: string; // solid/rgba base fill for backgrounds, "transparent" for props
  backgroundGradient?: VectorGradient | null; // optional gradient base for backgrounds
  backgroundTextureId?: VectorTextureId;
  backgroundTextureStrength?: number;
  backgroundTextureScale?: number;
  shapes: CustomAssetShape[];
  createdAt: number;
  updatedAt: number;
}

export interface PropAttachment {
  characterId: string; // CharacterInstance.id
  hand: "leftHand" | "rightHand";
  offsetX: number; // local offset relative to hand pivot (unscaled by hand rotation)
  offsetY: number;
  rotationOffset: number; // degrees relative to hand world rotation
  handBaseAngle?: number; // initial world hand angle when attached so prop stays oriented naturally
  flipXOnAttach?: boolean; // character flipX state when attached so mirroring flips cleanly
}

export interface PropInstance {
  id: string;
  assetId: string;
  name: string;
  x: number; // stage X (1280x720)
  y: number; // stage Y
  scale: number; // uniform multiplier (0.05..6)
  scaleX?: number; // optional horizontal stretch (default 1)
  scaleY?: number; // optional vertical stretch (default 1)
  rotation: number; // degrees
  flipX: boolean;
  flipY: boolean;
  opacity: number; // 0..1
  layer: "behind" | "front"; // behind all characters or in front of all characters
  showShadow?: boolean; // optional paper-cutout drop shadow
  locked?: boolean;
  attachedTo?: PropAttachment | null; // optional character hand attachment
}

export interface AnimationFrame {
  id: string;
  durationMultiplier: number; // 1 = normal, 2 = hold 2x, etc.
  characters: CharacterInstance[];
  props?: PropInstance[]; // custom stage props placed on this frame
  marker?: string; // optional note/label pinned to frame
  camera?: CameraSettings; // optional per-frame camera pan/zoom/shake
}

export interface AudioTrackData {
  name: string;
  storageId?: string | null; // IndexedDB key for persistent audio/video blob retrieval
  dataUrl: string | null; // saved in localStorage when small (<1.5MB) as portable fallback
  durationSec: number;
  volume: number; // 0..1
  offsetSec: number; // start time offset relative to frame 1
  muted: boolean;
  trimStartSec?: number; // source in-point in seconds
  trimEndSec?: number; // source out-point in seconds (0 / undefined = full duration)
  linkedToVideo?: boolean; // when true, stays synced with reference video trim & offset
}

export interface ReferenceVideoData {
  name: string;
  storageId: string | null;
  durationSec: number;
  settings: ReferenceVideoSettings;
}

export type BackdropId = "paper-white" | "green-screen" | "custom" | "custom-asset";

export interface BackdropTransform {
  scale: number; // 0.3..3.0 (1 = cover fit)
  offsetX: number; // stage px
  offsetY: number; // stage px
  cropTop: number; // 0..0.45
  cropRight: number; // 0..0.45
  cropBottom: number; // 0..0.45
  cropLeft: number; // 0..0.45
}

export const DEFAULT_BACKDROP_TRANSFORM: BackdropTransform = {
  scale: 1,
  offsetX: 0,
  offsetY: 0,
  cropTop: 0,
  cropRight: 0,
  cropBottom: 0,
  cropLeft: 0,
};

export interface LightingSettings {
  presetId: string;
  angleDeg: number; // 0..360 light source direction (drives shadow angle)
  brightness: number; // 0.4..1.6
  exposure: number; // -1..1 EV
  contrast: number; // 0.4..2.0
  saturation: number; // 0..2.0
  temperature: number; // -100..100 cool..warm
  hueShift: number; // -180..180 deg
  sepia: number; // 0..1
  fade: number; // 0..0.6 matte lifted blacks
  shadowDistance: number; // 0..18
  shadowBlur: number; // 0..24
  shadowOpacity: number; // 0..0.75
  shadowColor: string;
  tintColor: string;
  tintIntensity: number; // 0..0.65
  vignette?: number; // 0..0.85 rostrum-camera optical corner falloff
  paperGrain?: number; // 0..0.5 construction-paper & 16mm film grain
  softness?: number; // 0..1 subtle animation-stand lens softness
}

export interface OnionSkinSettings {
  enabled: boolean;
  prevCount: number;
  nextCount: number;
  opacity: number;
  tintEnabled: boolean;
}

export interface ReferenceVideoSettings {
  visible: boolean;
  opacity: number; // 0.05..1
  layer: "behind" | "overlay";
  offsetSec: number; // start offset relative to frame 1
  trimStartSec: number; // source in-point in seconds
  trimEndSec: number; // source out-point in seconds (0 = full duration)
  linkAudio: boolean; // keep linked audio track trim & offset synced to video
  invertColors?: boolean;
  includeInExport: boolean;
}

export const DEFAULT_REF_VIDEO_SETTINGS: ReferenceVideoSettings = {
  visible: true,
  opacity: 0.45,
  layer: "overlay",
  offsetSec: 0,
  trimStartSec: 0,
  trimEndSec: 0,
  linkAudio: true,
  invertColors: false,
  includeInExport: false,
};

export function resolveMediaTrim(
  durationSec: number,
  trimStartSec?: number,
  trimEndSec?: number
): { start: number; end: number; length: number } {
  const safeDur = Number.isFinite(durationSec) && durationSec > 0 ? durationSec : 0;
  const start = Math.max(0, Math.min(safeDur > 0 ? Math.max(0, safeDur - 0.05) : 0, trimStartSec ?? 0));
  const rawEnd = trimEndSec && trimEndSec > 0 ? trimEndSec : safeDur;
  const end = safeDur > 0 ? Math.max(start, Math.min(safeDur, rawEnd)) : Math.max(start, rawEnd);
  return { start, end, length: Math.max(0, end - start) };
}

/**
 * Unified timeline -> source media timestamp mapping shared by video preview,
 * Web Audio playback, and MP4/WebM/GIF export so audio and video always lock.
 * Returns null when animTimeSec falls outside the trimmed clip window.
 */
export function getSyncedMediaTime(
  animTimeSec: number,
  offsetSec: number,
  durationSec: number,
  trimStartSec?: number,
  trimEndSec?: number
): number | null {
  const { start, length } = resolveMediaTrim(durationSec, trimStartSec, trimEndSec);
  if (length <= 0) return null;
  const rel = animTimeSec - offsetSec;
  if (rel < 0 || rel >= length) return null;
  return start + rel;
}

export interface PlaybackClockState {
  active: boolean;
  animSec: number;
  startAnimSec: number;
  perfAnchorMs: number;
  audioStartCtxSec: number | null;
  usesAudioClock: boolean;
}

export interface StudioProject {
  id?: string;
  name: string;
  fps: number;
  stageWidth: number;
  stageHeight: number;
  backdrop: BackdropId;
  customBackdropUrl: string | null;
  customBackdropAssetId?: string | null;
  customBackdropTransform?: BackdropTransform;
  customAssets?: CustomAsset[];
  frames: AnimationFrame[];
  audio?: AudioTrackData | null;
  referenceVideo?: ReferenceVideoData | null;
  lighting?: LightingSettings;
}

export interface JointPoint {
  characterId: string;
  partId: PartId;
  x: number; // world stage X
  y: number; // world stage Y
  endX?: number; // bone tip X
  endY?: number;
  kind: "root" | "pivot" | "face";
  label: string;
}

export const STAGE_WIDTH = 1280;
export const STAGE_HEIGHT = 720;

export const PART_LABELS: Record<PartId, string> = {
  root: "Whole Body",
  legs: "Legs & Pants",
  torso: "Torso / Coat",
  collar: "Collar",
  head: "Head & Hat",
  hat: "Hat",
  spatula: "Spatula",
  leftArm: "Arm 1 (Left)",
  rightArm: "Arm 2 (Right)",
  leftHand: "Hand 1 (Left)",
  rightHand: "Hand 2 (Right)",
  crossedArms: "Crossed Arms",
  eyes: "Eyes",
  leftBrow: "Left Eyebrow",
  rightBrow: "Right Eyebrow",
  mouth: "Mouth",
};

export const SHADOW_PART_LIST: { id: ShadowPartId; label: string }[] = [
  { id: "head", label: "Head" },
  { id: "hat", label: "Hat" },
  { id: "collar", label: "Collar" },
  { id: "spatula", label: "Spatula" },
  { id: "torso", label: "Torso" },
  { id: "legs", label: "Legs" },
  { id: "leftArm", label: "Arm 1" },
  { id: "rightArm", label: "Arm 2" },
  { id: "leftHand", label: "Hand 1" },
  { id: "rightHand", label: "Hand 2" },
  { id: "crossedArms", label: "Crossed" },
  { id: "eyes", label: "Eyes" },
  { id: "leftBrow", label: "Brow L" },
  { id: "rightBrow", label: "Brow R" },
  { id: "mouth", label: "Mouth" },
];

export const DEFAULT_SHADOW_PARTS: ShadowPartsMap = {
  head: true,
  hat: false,
  collar: false,
  spatula: true,
  torso: true,
  legs: true,
  leftArm: true,
  rightArm: true,
  leftHand: true,
  rightHand: true,
  crossedArms: true,
  eyes: false,
  leftBrow: false,
  rightBrow: false,
  mouth: false,
};

export const DEFAULT_LIGHTING: LightingSettings = {
  presetId: "soft",
  angleDeg: 135,
  brightness: 1.0,
  exposure: 0,
  contrast: 1.0,
  saturation: 1.0,
  temperature: 0,
  hueShift: 0,
  sepia: 0,
  fade: 0,
  shadowDistance: 4,
  shadowBlur: 4,
  shadowOpacity: 0.2,
  shadowColor: "#141210",
  tintColor: "#fff4d6",
  tintIntensity: 0,
  vignette: 0,
  paperGrain: 0,
  softness: 0,
};

export const LIGHTING_PRESETS: { id: string; label: string; settings: LightingSettings }[] = [
  // Row 1 — Neutral & Daylight
  {
    id: "flat",
    label: "Flat",
    settings: {
      ...DEFAULT_LIGHTING,
      presetId: "flat",
      shadowDistance: 0,
      shadowBlur: 0,
      shadowOpacity: 0,
      tintColor: "#ffffff",
    },
  },
  {
    id: "soft",
    label: "Soft",
    settings: { ...DEFAULT_LIGHTING },
  },
  {
    id: "daylight",
    label: "Daylight",
    settings: {
      ...DEFAULT_LIGHTING,
      presetId: "daylight",
      angleDeg: 110,
      brightness: 1.02,
      contrast: 1.03,
      saturation: 1.03,
      temperature: -5,
      shadowDistance: 5,
      shadowBlur: 3,
      shadowOpacity: 0.22,
      shadowColor: "#1d2430",
      tintColor: "#f0f6ff",
      tintIntensity: 0.03,
    },
  },
  {
    id: "bright",
    label: "High Key",
    settings: {
      ...DEFAULT_LIGHTING,
      presetId: "bright",
      angleDeg: 90,
      brightness: 1.06,
      exposure: 0.08,
      contrast: 0.96,
      saturation: 0.97,
      shadowDistance: 3,
      shadowBlur: 6,
      shadowOpacity: 0.13,
      shadowColor: "#1e1e1e",
      tintColor: "#ffffff",
    },
  },

  // Row 2 — Warm & Cozy
  {
    id: "dawn",
    label: "Dawn",
    settings: {
      ...DEFAULT_LIGHTING,
      presetId: "dawn",
      angleDeg: 145,
      brightness: 1.02,
      contrast: 0.98,
      saturation: 0.98,
      temperature: 10,
      fade: 0.03,
      shadowDistance: 6,
      shadowBlur: 7,
      shadowOpacity: 0.19,
      shadowColor: "#33262e",
      tintColor: "#ffdcd2",
      tintIntensity: 0.07,
    },
  },
  {
    id: "warm",
    label: "Warm",
    settings: {
      ...DEFAULT_LIGHTING,
      presetId: "warm",
      angleDeg: 120,
      brightness: 1.01,
      contrast: 1.03,
      saturation: 1.04,
      temperature: 18,
      shadowDistance: 6,
      shadowBlur: 7,
      shadowOpacity: 0.25,
      shadowColor: "#332217",
      tintColor: "#ffe0b8",
      tintIntensity: 0.07,
    },
  },
  {
    id: "golden",
    label: "Golden",
    settings: {
      ...DEFAULT_LIGHTING,
      presetId: "golden",
      angleDeg: 150,
      brightness: 1.01,
      contrast: 1.05,
      saturation: 1.06,
      temperature: 24,
      shadowDistance: 8,
      shadowBlur: 6,
      shadowOpacity: 0.28,
      shadowColor: "#3d2414",
      tintColor: "#ffd19c",
      tintIntensity: 0.09,
    },
  },
  {
    id: "sunset",
    label: "Sunset",
    settings: {
      ...DEFAULT_LIGHTING,
      presetId: "sunset",
      angleDeg: 160,
      brightness: 0.97,
      exposure: -0.04,
      contrast: 1.06,
      saturation: 1.04,
      temperature: 20,
      shadowDistance: 9,
      shadowBlur: 6,
      shadowOpacity: 0.3,
      shadowColor: "#3a1e24",
      tintColor: "#ffb8a6",
      tintIntensity: 0.1,
    },
  },

  // Row 3 — Cool & Night
  {
    id: "overcast",
    label: "Overcast",
    settings: {
      ...DEFAULT_LIGHTING,
      presetId: "overcast",
      angleDeg: 95,
      brightness: 0.99,
      contrast: 0.96,
      saturation: 0.89,
      temperature: -12,
      shadowDistance: 3,
      shadowBlur: 9,
      shadowOpacity: 0.18,
      shadowColor: "#202833",
      tintColor: "#dbe5f0",
      tintIntensity: 0.06,
    },
  },
  {
    id: "cool",
    label: "Cool",
    settings: {
      ...DEFAULT_LIGHTING,
      presetId: "cool",
      angleDeg: 75,
      brightness: 0.99,
      contrast: 1.03,
      saturation: 0.95,
      temperature: -18,
      shadowDistance: 6,
      shadowBlur: 6,
      shadowOpacity: 0.25,
      shadowColor: "#172538",
      tintColor: "#c7ddf5",
      tintIntensity: 0.08,
    },
  },
  {
    id: "twilight",
    label: "Twilight",
    settings: {
      ...DEFAULT_LIGHTING,
      presetId: "twilight",
      angleDeg: 65,
      brightness: 0.94,
      exposure: -0.06,
      contrast: 1.04,
      saturation: 0.9,
      temperature: -18,
      shadowDistance: 7,
      shadowBlur: 8,
      shadowOpacity: 0.3,
      shadowColor: "#161d30",
      tintColor: "#9fb6e0",
      tintIntensity: 0.11,
    },
  },
  {
    id: "night",
    label: "Night",
    settings: {
      ...DEFAULT_LIGHTING,
      presetId: "night",
      angleDeg: 60,
      brightness: 0.89,
      exposure: -0.14,
      contrast: 1.06,
      saturation: 0.86,
      temperature: -26,
      shadowDistance: 8,
      shadowBlur: 8,
      shadowOpacity: 0.36,
      shadowColor: "#0d1629",
      tintColor: "#7ba3d9",
      tintIntensity: 0.15,
    },
  },

  // Row 4 — Stylized & Stage
  {
    id: "crisp",
    label: "Crisp",
    settings: {
      ...DEFAULT_LIGHTING,
      presetId: "crisp",
      angleDeg: 155,
      brightness: 1.01,
      contrast: 1.09,
      saturation: 1.04,
      temperature: 4,
      shadowDistance: 8,
      shadowBlur: 1.5,
      shadowOpacity: 0.34,
      shadowColor: "#14100d",
      tintColor: "#f7e6c8",
      tintIntensity: 0.03,
    },
  },
  {
    id: "faded",
    label: "Faded",
    settings: {
      ...DEFAULT_LIGHTING,
      presetId: "faded",
      angleDeg: 130,
      brightness: 1.02,
      contrast: 0.94,
      saturation: 0.8,
      sepia: 0.11,
      fade: 0.07,
      temperature: 9,
      shadowDistance: 4,
      shadowBlur: 8,
      shadowOpacity: 0.18,
      shadowColor: "#2d2520",
    },
  },
  {
    id: "sepia",
    label: "Sepia",
    settings: {
      ...DEFAULT_LIGHTING,
      presetId: "sepia",
      angleDeg: 135,
      brightness: 1.01,
      contrast: 1.02,
      saturation: 0.86,
      sepia: 0.42,
      fade: 0.04,
      temperature: 12,
      shadowDistance: 6,
      shadowBlur: 6,
      shadowOpacity: 0.26,
      shadowColor: "#2e2116",
      tintColor: "#f0d8b6",
      tintIntensity: 0.06,
    },
  },
  {
    id: "noir",
    label: "Noir",
    settings: {
      ...DEFAULT_LIGHTING,
      presetId: "noir",
      angleDeg: 165,
      brightness: 1.03,
      contrast: 1.13,
      saturation: 0,
      shadowDistance: 9,
      shadowBlur: 4,
      shadowOpacity: 0.4,
      shadowColor: "#0a0a0a",
      tintColor: "#ffffff",
    },
  },
];

export const OUTLINE_REFS: Record<
  OutlineRefId,
  { label: string; src: string; scaleRatio: number; ox: number; oy: number }
> = {
  front: {
    label: "Front",
    src: "/assets/aistudio/Cartman_outlined_8a2ae78b.png",
    scaleRatio: 0.30714,
    ox: 1194,
    oy: 2015,
  },
  side: {
    label: "Side",
    src: "/assets/aistudio/Cartman_frame2_outlined_7c40e140.png",
    scaleRatio: 0.30595,
    ox: 1134.5,
    oy: 2010,
  },
  back: {
    label: "Back",
    src: "/assets/aistudio/Cartman_frame4_outlined_4c006971.png",
    scaleRatio: 0.30649,
    ox: 1183.5,
    oy: 1990,
  },
  "front-sit": {
    label: "Front Sit",
    src: "/assets/aistudio/Cartman_frame5_outlined_af321684.png",
    scaleRatio: 0.30816,
    ox: 1194.5,
    oy: 2014,
  },
  "side-sit": {
    label: "Side Sit",
    src: "/assets/aistudio/Cartman_frame6_outlined_55c86ecd.png",
    scaleRatio: 0.30632,
    ox: 1134.5,
    oy: 2010,
  },
  "back-sit": {
    label: "Back Sit",
    src: "/assets/aistudio/Cartman_frame8_outlined_3f4dd3c2.png",
    scaleRatio: 0.30649,
    ox: 1183.5,
    oy: 2044,
  },
};
