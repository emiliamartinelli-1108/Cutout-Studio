import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowDownToLine,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ArrowUpToLine,
  BookmarkPlus,
  Camera,
  Check,
  ChevronDown,
  ChevronRight,
  ClipboardCopy,
  ClipboardPaste,
  Copy,
  Eye,
  EyeOff,
  Film,
  FlipHorizontal2,
  FlipVertical2,
  Grid,
  GripVertical,
  HardDrive,
  Layers,
  Link2,
  Lock,
  Music,
  PanelRightClose,
  PanelRightOpen,
  Pencil,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  Sun,
  SunMedium,
  Trash2,
  Unlink2,
  Unlock,
  Upload,
  X,
} from "lucide-react";
import {
  CROSSED_ARMS_INDICES,
  DOUBLE_EYE_INDICES,
  LEGS_PANTS_INDICES,
  SHOES_INDICES,
  SINGLE_EYE_INDICES,
  type SpriteSheetKey,
  TORSO_COAT_INDICES,
} from "../data/cartmanSprites";
import {
  STAN_CROSSED_ARMS_INDICES,
  STAN_DOUBLE_EYE_INDICES,
  STAN_LEGS_PANTS_INDICES,
  STAN_SHOES_INDICES,
  STAN_SINGLE_EYE_INDICES,
  STAN_TORSO_COAT_INDICES,
} from "../data/stanSprites";
import {
  KYLE_CROSSED_ARMS_INDICES,
  KYLE_DOUBLE_EYE_INDICES,
  KYLE_LEGS_PANTS_INDICES,
  KYLE_SHOES_INDICES,
  KYLE_SINGLE_EYE_INDICES,
  KYLE_TORSO_COAT_INDICES,
} from "../data/kyleSprites";
import {
  KENNY_CROSSED_ARMS_INDICES,
  KENNY_DOUBLE_EYE_INDICES,
  KENNY_LEGS_PANTS_INDICES,
  KENNY_SHOES_INDICES,
  KENNY_SINGLE_EYE_INDICES,
  KENNY_TORSO_COAT_INDICES,
} from "../data/kennySprites";
import {
  CHEF_CROSSED_ARMS_INDICES,
  CHEF_DOUBLE_EYE_INDICES,
  CHEF_LEGS_PANTS_INDICES,
  CHEF_SHOES_INDICES,
  CHEF_SINGLE_EYE_INDICES,
  CHEF_TORSO_COAT_INDICES,
} from "../data/chefSprites";
import {
  applyHeadFacingFromPose,
  getPresetsForCharacter,
  makePart,
} from "../engine/poseDefaults";
import {
  COLOR_PALETTE_GROUPS,
  getColorZonesForPart,
  getDefaultPartColors,
} from "../engine/partColorizer";
import { getCharacterRects, spriteAtlas } from "../engine/spriteAtlas";
import { BACKDROP_OPTIONS } from "../engine/backdropRenderer";
import {
  CHARACTER_LAYER_LABELS,
  LAYER_TO_PART_ID,
  moveLayerRelativeTo,
  moveLayerStep,
  reorderLayerArray,
  resolveCharacterLayerOrder,
} from "../engine/layerOrder";
import { getAssetThumbnailUrl, subscribeAssetImageLoads } from "../engine/customAssets";
import {
  buildHandAttachment,
  computeStageCharacterJoints,
  detachPropFromHand,
} from "../engine/propAttachment";
import { type MultiFramePartShiftOptions } from "../engine/poseActions";
import {
  ASSET_QUALITY_PRESETS,
  type AssetQualityPresetId,
  type BackdropId,
  type BackdropTransform,
  type CharacterId,
  type CharacterInstance,
  type CharacterLayerId,
  type CameraSettings,
  type CharacterPose,
  type ColorZoneId,
  type CustomAsset,
  type CustomAssetKind,
  type CustomPosePreset,
  getAssetQualityPreset,
  getAssetRenderDimensions,
  DEFAULT_CAMERA,
  DEFAULT_SHADOW_PARTS,
  LIGHTING_PRESETS,
  type LightingSettings,
  CHARACTER_FULL_NAMES,
  PART_LABELS,
  type PartId,
  type PartTransform,
  type PropInstance,
  type ReferenceVideoSettings,
  resolveMediaTrim,
  SHADOW_PART_LIST,
  type ShadowPartId,
} from "../types/studio";
import { NumericValueInput } from "./NumericValueInput";

interface PartInspectorProps {
  atlasReady: boolean;
  characters: CharacterInstance[];
  selectedCharacter: CharacterInstance | null;
  selectedPart: PartId;
  backdrop: BackdropId;
  lighting: LightingSettings;
  projectName: string;
  width: number;
  collapsed: boolean;
  onResizeWidth: (width: number) => void;
  onResetWidth: () => void;
  onToggleCollapse: () => void;
  onSelectPart: (part: PartId) => void;
  onSelectCharacter: (id: string) => void;
  onAddCharacter: (characterId: CharacterId) => void;
  onDeleteCharacter: (id: string) => void;
  onRenameCharacter: (id: string, name: string) => void;
  onToggleLockCharacter: (id: string) => void;
  onScaleCharacter: (id: string, scale: number, commitHistory?: boolean) => void;
  onScaleAllCharacters: (
    targetScale: number,
    allFrames?: boolean,
    commitHistory?: boolean
  ) => void;
  onResetCharacterScales: (scope: "one" | "all", allFrames?: boolean) => void;
  onUpdatePose: (
    characterId: string,
    updater: (prev: CharacterPose) => CharacterPose,
    commitHistory?: boolean
  ) => void;
  onApplyPreset: (presetId: string) => void;
  onChangeBackdrop: (id: BackdropId) => void;
  onUploadBackdrop: (file: File) => void;
  hasCustomBackdrop: boolean;
  backdropTransform: BackdropTransform;
  onChangeBackdropTransform: (patch: Partial<BackdropTransform>) => void;
  onResetBackdropTransform: () => void;
  refVideoMeta?: { name: string; durationSec: number } | null;
  refVideoSettings?: ReferenceVideoSettings;
  currentFrameTimeSec?: number;
  onUploadReferenceVideo?: (file: File) => void;
  onChangeRefVideoSettings?: (patch: Partial<ReferenceVideoSettings>) => void;
  onExtractVideoAudio?: () => void;
  onRemoveReferenceVideo?: () => void;
  hasMissingRefVideo?: boolean;
  missingRefVideoName?: string | null;
  onChangeLighting: (patch: Partial<LightingSettings>) => void;
  onSelectLightingPreset: (presetId: string) => void;
  shadowStatus?: { onCount: number; totalCount: number; lightingVisible: boolean };
  onApplyShadowsAll?: (
    action:
      | { type: "on" }
      | { type: "off" }
      | { type: "defaultParts" }
      | { type: "togglePart"; part: ShadowPartId; value: boolean }
      | { type: "copyCurrentParts" }
  ) => void;
  onChangeProjectName: (name: string) => void;
  // Pose tools & custom library
  customPresets: CustomPosePreset[];
  hasCopiedPose: boolean;
  hasCopiedPart: boolean;
  totalFrames?: number;
  currentFrameIndex?: number;
  selectedFrameCount: number;
  onCopyPose: () => void;
  onPastePose: (scope: "current" | "selected") => void;
  onCopyPart: () => void;
  onPastePart: (scope: "current" | "selected") => void;
  onOffsetPartsAcrossFrames?: (
    parts: PartId[],
    scope: "all" | "selected" | "fromCurrent",
    options: MultiFramePartShiftOptions
  ) => void;
  onSaveCustomPreset: (name: string, scope: "pose" | "face") => void;
  onApplyCustomPreset: (preset: CustomPosePreset) => void;
  onDeleteCustomPreset: (id: string) => void;
  // Character depth sorting
  onMoveCharacterLayer: (id: string, dir: -1 | 1) => void;
  // Camera keyframes
  frameCamera: CameraSettings;
  onChangeCamera: (patch: Partial<CameraSettings>) => void;
  onApplyCameraToAll: () => void;
  onInterpolateCameraSelected: () => void;
  onOpenStoragePanel?: () => void;
  // Custom vector backgrounds & props
  customAssets?: CustomAsset[];
  customBackdropAssetId?: string | null;
  frameProps?: PropInstance[];
  selectedPropId?: string | null;
  onSelectProp?: (id: string | null) => void;
  onCreateCustomAsset?: (kind: CustomAssetKind) => void;
  onEditCustomAsset?: (assetId: string) => void;
  onDuplicateCustomAsset?: (assetId: string) => void;
  onDeleteCustomAsset?: (assetId: string) => void;
  onSelectCustomBackdropAsset?: (assetId: string) => void;
  onChangeCustomAssetQuality?: (assetId: string, quality: AssetQualityPresetId) => void;
  onAddPropToStage?: (assetId: string) => void;
  onUpdateProp?: (
    propId: string,
    updater: (prev: PropInstance) => PropInstance,
    commitHistory?: boolean,
    actionLabel?: string
  ) => void;
  onDeleteProp?: (propId: string) => void;
  onDuplicateProp?: (propId: string) => void;
  onMovePropOrder?: (propId: string, dir: -1 | 1) => void;
  onApplyPropToAllFrames?: (propId: string) => void;
}

type SpriteCategoryId =
  | "head"
  | "hat"
  | "collar"
  | "spatula"
  | "torso"
  | "crossedArms"
  | "legs"
  | "shoes"
  | "leftArm"
  | "rightArm"
  | "leftHand"
  | "rightHand"
  | "eyes"
  | "leftBrow"
  | "rightBrow"
  | "mouth";

const BODY_PART_BUTTONS: {
  id: PartId;
  short: string;
  hasHatOnly?: boolean;
  hasCollarOnly?: boolean;
  hasSpatulaOnly?: boolean;
  hideForChef?: boolean;
}[] = [
  { id: "root", short: "Body" },
  { id: "head", short: "Head" },
  { id: "hat", short: "Hat", hasHatOnly: true },
  { id: "collar", short: "Collar", hasCollarOnly: true },
  { id: "spatula", short: "Spatula", hasSpatulaOnly: true },
  { id: "torso", short: "Torso" },
  { id: "legs", short: "Legs" },
  { id: "crossedArms", short: "Crossed", hideForChef: true },
  { id: "leftArm", short: "Arm 1" },
  { id: "rightArm", short: "Arm 2" },
  { id: "leftHand", short: "Hand 1" },
  { id: "rightHand", short: "Hand 2" },
];

const FACE_PART_BUTTONS: { id: PartId; short: string; hideForKenny?: boolean }[] = [
  { id: "eyes", short: "Eyes" },
  { id: "leftBrow", short: "Brow L" },
  { id: "rightBrow", short: "Brow R" },
  { id: "mouth", short: "Mouth", hideForKenny: true },
];

const SPRITE_CATEGORY_TABS: {
  id: SpriteCategoryId;
  short: string;
  label: string;
  hasHatOnly?: boolean;
  hasCollarOnly?: boolean;
  hasSpatulaOnly?: boolean;
  hideForKenny?: boolean;
  hideForChef?: boolean;
}[] = [
  { id: "head", short: "Head", label: "Head" },
  { id: "hat", short: "Hat", label: "Hat", hasHatOnly: true },
  { id: "collar", short: "Collar", label: "Collar", hasCollarOnly: true },
  { id: "spatula", short: "Spatula", label: "Spatula", hasSpatulaOnly: true },
  { id: "torso", short: "Torso", label: "Coats" },
  { id: "crossedArms", short: "Crossed", label: "Crossed Arms", hideForChef: true },
  { id: "legs", short: "Legs", label: "Legs & Pants" },
  { id: "shoes", short: "Shoes", label: "Front Shoes", hideForChef: true },
  { id: "leftArm", short: "Arm 1", label: "Arm 1" },
  { id: "rightArm", short: "Arm 2", label: "Arm 2" },
  { id: "leftHand", short: "Hand 1", label: "Hand 1" },
  { id: "rightHand", short: "Hand 2", label: "Hand 2" },
  { id: "eyes", short: "Eyes", label: "Eyes" },
  { id: "leftBrow", short: "Brow L", label: "Left Eyebrow" },
  { id: "rightBrow", short: "Brow R", label: "Right Eyebrow" },
  { id: "mouth", short: "Mouth", label: "Mouths", hideForKenny: true },
];

const PIVOT_PARTS: PartId[] = [
  "head",
  "hat",
  "collar",
  "spatula",
  "torso",
  "legs",
  "leftArm",
  "rightArm",
  "leftHand",
  "rightHand",
];

const SHADOW_PART_IDS: Set<PartId> = new Set(SHADOW_PART_LIST.map((x) => x.id));

function getSheetForCategory(cat: SpriteCategoryId): SpriteSheetKey {
  switch (cat) {
    case "head": return "head";
    case "hat": return "hat";
    case "collar": return "collar";
    case "spatula": return "spatula";
    case "torso":
    case "crossedArms": return "torso";
    case "legs":
    case "shoes": return "legs";
    case "leftArm": return "arm1";
    case "rightArm": return "arm2";
    case "leftHand": return "hand1";
    case "rightHand": return "hand2";
    case "eyes": return "eyes";
    case "leftBrow":
    case "rightBrow": return "eyebrows";
    case "mouth": return "mouth";
  }
}

function getAllowedIndices(
  cat: SpriteCategoryId,
  eyesFilter: "all" | "double" | "single" = "all",
  characterId: CharacterId = "cartman"
): number[] {
  const isStan = characterId === "stan";
  const isKyle = characterId === "kyle";
  const isKenny = characterId === "kenny";
  const isChef = characterId === "chef";
  switch (cat) {
    case "torso":
      return isStan
        ? STAN_TORSO_COAT_INDICES
        : isKyle
        ? KYLE_TORSO_COAT_INDICES
        : isKenny
        ? KENNY_TORSO_COAT_INDICES
        : isChef
        ? CHEF_TORSO_COAT_INDICES
        : TORSO_COAT_INDICES;
    case "crossedArms":
      return isStan
        ? STAN_CROSSED_ARMS_INDICES
        : isKyle
        ? KYLE_CROSSED_ARMS_INDICES
        : isKenny
        ? KENNY_CROSSED_ARMS_INDICES
        : isChef
        ? CHEF_CROSSED_ARMS_INDICES
        : CROSSED_ARMS_INDICES;
    case "legs":
      return isStan
        ? STAN_LEGS_PANTS_INDICES
        : isKyle
        ? KYLE_LEGS_PANTS_INDICES
        : isKenny
        ? KENNY_LEGS_PANTS_INDICES
        : isChef
        ? CHEF_LEGS_PANTS_INDICES
        : LEGS_PANTS_INDICES;
    case "shoes":
      return isStan
        ? STAN_SHOES_INDICES
        : isKyle
        ? KYLE_SHOES_INDICES
        : isKenny
        ? KENNY_SHOES_INDICES
        : isChef
        ? CHEF_SHOES_INDICES
        : SHOES_INDICES;
    case "eyes": {
      if (eyesFilter === "double")
        return isStan
          ? STAN_DOUBLE_EYE_INDICES
          : isKyle
          ? KYLE_DOUBLE_EYE_INDICES
          : isKenny
          ? KENNY_DOUBLE_EYE_INDICES
          : isChef
          ? CHEF_DOUBLE_EYE_INDICES
          : DOUBLE_EYE_INDICES;
      if (eyesFilter === "single")
        return isStan
          ? STAN_SINGLE_EYE_INDICES
          : isKyle
          ? KYLE_SINGLE_EYE_INDICES
          : isKenny
          ? KENNY_SINGLE_EYE_INDICES
          : isChef
          ? CHEF_SINGLE_EYE_INDICES
          : SINGLE_EYE_INDICES;
      return getCharacterRects("eyes", characterId).map((_, idx) => idx);
    }
    default: {
      const sheet = getSheetForCategory(cat);
      return getCharacterRects(sheet, characterId).map((_, idx) => idx);
    }
  }
}

function getPartObject(pose: CharacterPose, part: PartId): PartTransform | null {
  switch (part) {
    case "head": return pose.head;
    case "hat": return pose.hat ?? null;
    case "collar": return pose.collar ?? null;
    case "spatula": return pose.spatula ?? null;
    case "torso": return pose.torso;
    case "legs": return pose.legs;
    case "leftArm": return pose.leftArm;
    case "rightArm": return pose.rightArm;
    case "leftHand": return pose.leftHand;
    case "rightHand": return pose.rightHand;
    case "eyes": return pose.eyes;
    case "leftBrow": return pose.leftBrow;
    case "rightBrow": return pose.rightBrow;
    case "mouth": return pose.mouth;
    case "crossedArms": return pose.crossedArms;
    default: return null;
  }
}

function patchPart(
  pose: CharacterPose,
  part: PartId,
  patch: Partial<PartTransform>
): CharacterPose {
  switch (part) {
    case "head": return { ...pose, head: { ...pose.head, ...patch } };
    case "hat": return pose.hat ? { ...pose, hat: { ...pose.hat, ...patch } } : pose;
    case "collar": return pose.collar ? { ...pose, collar: { ...pose.collar, ...patch } } : pose;
    case "spatula": return pose.spatula ? { ...pose, spatula: { ...pose.spatula, ...patch } } : pose;
    case "torso": return { ...pose, torso: { ...pose.torso, ...patch } };
    case "legs": return { ...pose, legs: { ...pose.legs, ...patch } };
    case "leftArm": return { ...pose, leftArm: { ...pose.leftArm, ...patch } };
    case "rightArm": return { ...pose, rightArm: { ...pose.rightArm, ...patch } };
    case "leftHand": return { ...pose, leftHand: { ...pose.leftHand, ...patch } };
    case "rightHand": return { ...pose, rightHand: { ...pose.rightHand, ...patch } };
    case "eyes": return { ...pose, eyes: { ...pose.eyes, ...patch } };
    case "leftBrow": return { ...pose, leftBrow: { ...pose.leftBrow, ...patch } };
    case "rightBrow": return { ...pose, rightBrow: { ...pose.rightBrow, ...patch } };
    case "mouth": return { ...pose, mouth: { ...pose.mouth, ...patch } };
    case "crossedArms": return { ...pose, crossedArms: { ...pose.crossedArms, ...patch } };
    default: return pose;
  }
}

function SliderRow({
  label,
  value,
  min,
  max,
  step = 1,
  suffix = "",
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  suffix?: string;
  onChange: (val: number) => void;
}) {
  return (
    <div className="flex items-center gap-2">
      <span className="text-[11px] text-neutral-500 w-16 shrink-0 truncate">{label}</span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="studio-slider flex-1 min-w-0"
      />
      <NumericValueInput
        value={value}
        min={min}
        max={max}
        step={step}
        suffix={suffix}
        ariaLabel={label}
        onChange={onChange}
      />
    </div>
  );
}

export function PartInspector({
  atlasReady,
  characters,
  selectedCharacter,
  selectedPart,
  backdrop,
  lighting,
  projectName,
  width,
  collapsed,
  onResizeWidth,
  onResetWidth,
  onToggleCollapse,
  onSelectPart,
  onSelectCharacter,
  onAddCharacter,
  onDeleteCharacter,
  onRenameCharacter,
  onToggleLockCharacter,
  onScaleCharacter,
  onScaleAllCharacters,
  onResetCharacterScales,
  onUpdatePose,
  onApplyPreset,
  onChangeBackdrop,
  onUploadBackdrop,
  hasCustomBackdrop,
  backdropTransform,
  onChangeBackdropTransform,
  onResetBackdropTransform,
  refVideoMeta = null,
  refVideoSettings,
  currentFrameTimeSec = 0,
  onUploadReferenceVideo,
  onChangeRefVideoSettings,
  onExtractVideoAudio,
  onRemoveReferenceVideo,
  hasMissingRefVideo = false,
  missingRefVideoName = null,
  onChangeLighting,
  onSelectLightingPreset,
  shadowStatus,
  onApplyShadowsAll,
  onChangeProjectName,
  customPresets,
  hasCopiedPose,
  hasCopiedPart,
  totalFrames = 1,
  currentFrameIndex = 0,
  selectedFrameCount,
  onCopyPose,
  onPastePose,
  onCopyPart,
  onPastePart,
  onOffsetPartsAcrossFrames,
  onSaveCustomPreset,
  onApplyCustomPreset,
  onDeleteCustomPreset,
  onMoveCharacterLayer,
  frameCamera,
  onChangeCamera,
  onApplyCameraToAll,
  onInterpolateCameraSelected,
  onOpenStoragePanel,
  customAssets = [],
  customBackdropAssetId = null,
  frameProps = [],
  selectedPropId = null,
  onSelectProp,
  onCreateCustomAsset,
  onEditCustomAsset,
  onDuplicateCustomAsset,
  onDeleteCustomAsset,
  onSelectCustomBackdropAsset,
  onChangeCustomAssetQuality,
  onAddPropToStage,
  onUpdateProp,
  onDeleteProp,
  onDuplicateProp,
  onMovePropOrder,
  onApplyPropToAllFrames,
}: PartInspectorProps) {
  const [tab, setTab] = useState<"rig" | "layers" | "library" | "scene">("rig");
  const [draggingLayer, setDraggingLayer] = useState<CharacterLayerId | null>(null);
  const [dragOverLayer, setDragOverLayer] = useState<CharacterLayerId | null>(null);
  const [spriteCat, setSpriteCat] = useState<SpriteCategoryId>("head");
  const [eyesFilter, setEyesFilter] = useState<"all" | "double" | "single">("all");
  const [paletteGroup, setPaletteGroup] = useState<string>("all");
  const [activeColorZoneId, setActiveColorZoneId] = useState<ColorZoneId | null>(null);
  const [linkScale, setLinkScale] = useState(true);
  const [isResizing, setIsResizing] = useState(false);
  const [scaleScope, setScaleScope] = useState<"one" | "all">("one");
  const [scaleAllFrames, setScaleAllFrames] = useState(false);
  const [editingCharId, setEditingCharId] = useState<string | null>(null);
  const [editingCharName, setEditingCharName] = useState("");
  const [showBackdropAdjust, setShowBackdropAdjust] = useState(true);
  const [showLightingTone, setShowLightingTone] = useState(false);
  const [showLightingShadow, setShowLightingShadow] = useState(false);
  const [showShadowParts, setShowShadowParts] = useState(false);
  const [shadowPartsScope, setShadowPartsScope] = useState<"all" | "current">("all");
  const [showPartAdvanced, setShowPartAdvanced] = useState(false);
  const [showSavePoseForm, setShowSavePoseForm] = useState(false);
  const [showColorSwatches, setShowColorSwatches] = useState(false);
  const [newPresetName, setNewPresetName] = useState("");
  const [newPresetScope, setNewPresetScope] = useState<"pose" | "face">("pose");
  const [showCameraSection, setShowCameraSection] = useState(false);
  const [showAddCharMenu, setShowAddCharMenu] = useState(false);
  const [showMultiShift, setShowMultiShift] = useState(false);
  const [shiftParts, setShiftParts] = useState<PartId[]>(["leftHand", "rightHand"]);
  const [shiftScope, setShiftScope] = useState<"all" | "selected" | "fromCurrent">("all");
  const [shiftMode, setShiftMode] = useState<"uniform" | "gradual">("uniform");
  const [shiftStep, setShiftStep] = useState<number>(2);
  const [shiftCustomDx, setShiftCustomDx] = useState<number>(0);
  const [shiftCustomDy, setShiftCustomDy] = useState<number>(0);
  const [gradualStartY, setGradualStartY] = useState<number>(0);
  const [gradualEndY, setGradualEndY] = useState<number>(10);
  const [gradualStartX, setGradualStartX] = useState<number>(0);
  const [gradualEndX, setGradualEndX] = useState<number>(0);
  const [gradualEasing, setGradualEasing] = useState<"linear" | "smooth">("linear");
  const [assetThumbTick, setAssetThumbTick] = useState(0);
  const addCharMenuRef = useRef<HTMLDivElement | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const videoFileRef = useRef<HTMLInputElement | null>(null);
  const resizeStartRef = useRef<{ x: number; startW: number } | null>(null);

  useEffect(() => {
    return subscribeAssetImageLoads(() => setAssetThumbTick((t) => t + 1));
  }, []);

  useEffect(() => {
    if (!showAddCharMenu) return;
    const handlePointerDown = (e: PointerEvent) => {
      if (addCharMenuRef.current && !addCharMenuRef.current.contains(e.target as Node)) {
        setShowAddCharMenu(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setShowAddCharMenu(false);
    };
    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [showAddCharMenu]);

  const startRenameChar = (id: string, currentName: string) => {
    setEditingCharId(id);
    setEditingCharName(currentName);
  };

  const commitRenameChar = (id: string) => {
    const trimmed = editingCharName.trim();
    if (trimmed) {
      onRenameCharacter(id, trimmed);
    }
    setEditingCharId(null);
    setEditingCharName("");
  };

  const cancelRenameChar = () => {
    setEditingCharId(null);
    setEditingCharName("");
  };

  const handleResizePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    resizeStartRef.current = { x: e.clientX, startW: width };
    setIsResizing(true);
  };

  const handleResizePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!resizeStartRef.current) return;
    const dx = resizeStartRef.current.x - e.clientX;
    onResizeWidth(resizeStartRef.current.startW + dx);
  };

  const handleResizePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!resizeStartRef.current) return;
    resizeStartRef.current = null;
    setIsResizing(false);
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore
    }
  };

  const charType: CharacterId = selectedCharacter?.characterId ?? "cartman";
  const isStan = charType === "stan";
  const isKyle = charType === "kyle";
  const isKenny = charType === "kenny";
  const isChef = charType === "chef";
  const hasHat = isStan || isKenny;
  const hasCollar = isStan || isKyle;
  const hasSpatula = isChef;
  const activePresets = getPresetsForCharacter(charType);
  const singleEyeSet = isStan
    ? STAN_SINGLE_EYE_INDICES
    : isKyle
    ? KYLE_SINGLE_EYE_INDICES
    : isKenny
    ? KENNY_SINGLE_EYE_INDICES
    : isChef
    ? CHEF_SINGLE_EYE_INDICES
    : SINGLE_EYE_INDICES;
  const bodyPartButtons = useMemo(
    () =>
      BODY_PART_BUTTONS.filter(
        (pb) =>
          (!pb.hasHatOnly || hasHat) &&
          (!pb.hasCollarOnly || hasCollar) &&
          (!pb.hasSpatulaOnly || hasSpatula) &&
          !(isChef && pb.hideForChef)
      ).map((pb) => (pb.id === "hat" && isKenny ? { ...pb, short: "Hood" } : pb)),
    [hasHat, hasCollar, hasSpatula, isKenny, isChef]
  );
  const facePartButtons = useMemo(
    () => FACE_PART_BUTTONS.filter((pb) => !(isKenny && pb.hideForKenny)),
    [isKenny]
  );
  const allValidPartButtons = useMemo(
    () => [...bodyPartButtons, ...facePartButtons],
    [bodyPartButtons, facePartButtons]
  );
  const validShiftParts = useMemo(() => {
    const allowed = new Set(allValidPartButtons.map((b) => b.id));
    return shiftParts.filter((id) => allowed.has(id));
  }, [allValidPartButtons, shiftParts]);
  const shiftTargetFrameCount =
    shiftScope === "all"
      ? totalFrames
      : shiftScope === "fromCurrent"
      ? Math.max(0, totalFrames - currentFrameIndex)
      : Math.max(1, selectedFrameCount);
  const spriteCategoryTabs = useMemo(
    () =>
      SPRITE_CATEGORY_TABS.filter(
        (c) =>
          (!c.hasHatOnly || hasHat) &&
          (!c.hasCollarOnly || hasCollar) &&
          (!c.hasSpatulaOnly || hasSpatula) &&
          !(isKenny && c.hideForKenny) &&
          !(isChef && c.hideForChef)
      ).map((c) => (c.id === "hat" && isKenny ? { ...c, short: "Hood", label: "Hood" } : c)),
    [hasHat, hasCollar, hasSpatula, isKenny, isChef]
  );

  useEffect(() => {
    if (
      (!hasHat && spriteCat === "hat") ||
      (!hasCollar && spriteCat === "collar") ||
      (!hasSpatula && spriteCat === "spatula") ||
      (isKenny && spriteCat === "mouth") ||
      (isChef && (spriteCat === "crossedArms" || spriteCat === "shoes"))
    ) {
      setSpriteCat("head");
    }
  }, [hasHat, hasCollar, hasSpatula, isKenny, isChef, spriteCat]);

  const pose = selectedCharacter?.pose;
  const activePart = pose ? getPartObject(pose, selectedPart) : null;
  const activeColorZones = useMemo(
    () => getColorZonesForPart(selectedPart, pose, charType),
    [selectedPart, pose, charType]
  );
  const focusedColorZone =
    activeColorZones.find((z) => z.id === activeColorZoneId) ?? activeColorZones[0] ?? null;

  const activeSheet = getSheetForCategory(spriteCat);
  const thumbnails = useMemo(() => {
    if (!atlasReady) return [];
    const allowed = getAllowedIndices(spriteCat, eyesFilter, charType);
    const rects = getCharacterRects(activeSheet, charType);
    return allowed
      .filter((idx) => idx >= 0 && idx < rects.length)
      .map((idx, groupIdx) => ({
        index: idx,
        displayNumber: groupIdx + 1,
        url: spriteAtlas.getThumbnail(activeSheet, idx, charType),
        label: String(groupIdx + 1),
      }));
  }, [atlasReady, spriteCat, activeSheet, eyesFilter, charType]);

  const activeSpriteIndex = useMemo(() => {
    if (!pose) return -1;
    if (spriteCat === "crossedArms") {
      return pose.crossedArms.enabled ? pose.crossedArms.spriteIndex : -1;
    }
    if (spriteCat === "shoes") {
      return pose.frontShoes?.enabled ? 0 : -1;
    }
    const p = getPartObject(pose, spriteCat);
    return p?.spriteIndex ?? 0;
  }, [pose, spriteCat]);

  const visiblePaletteGroups = useMemo(() => {
    if (paletteGroup === "all") return COLOR_PALETTE_GROUPS;
    return COLOR_PALETTE_GROUPS.filter((g) => g.id === paletteGroup);
  }, [paletteGroup]);

  const switchTab = (next: "rig" | "layers" | "library" | "scene") => {
    if (next === "library") {
      const match = SPRITE_CATEGORY_TABS.find((t) => t.id === selectedPart);
      if (match) setSpriteCat(match.id);
    }
    setTab(next);
  };

  const applyCustomLayerOrder = (p: CharacterPose, order: CharacterLayerId[]): CharacterPose => {
    const headIdx = order.indexOf("head");
    const torsoIdx = order.indexOf("torso");
    const legsIdx = order.indexOf("legs");
    return {
      ...p,
      layerOrder: order,
      headBehindTorso: headIdx !== -1 && torsoIdx !== -1 ? headIdx < torsoIdx : p.headBehindTorso,
      legsInFront: legsIdx !== -1 && torsoIdx !== -1 ? legsIdx > torsoIdx : p.legsInFront,
    };
  };

  const selectSprite = (index: number) => {
    if (!selectedCharacter) return;
    onUpdatePose(
      selectedCharacter.id,
      (p) => {
        if (spriteCat === "crossedArms") {
          return {
            ...p,
            crossedArms: { ...p.crossedArms, enabled: true, spriteIndex: index },
          };
        }
        if (spriteCat === "shoes") {
          const defLeftX = isStan ? -86 : isKyle ? -71.5 : isKenny ? -81.8 : -154;
          const defRightX = isStan ? 79 : isKyle ? 67.4 : isKenny ? 66.6 : 156;
          const defLeftY = isStan ? -19.5 : isKyle ? -2.5 : isKenny ? 0.7 : -33;
          const defRightY = isStan ? -19.3 : isKyle ? -2.3 : isKenny ? 0.7 : -33;
          const defY = isStan ? -19.4 : isKyle ? -2.4 : isKenny ? 0.7 : -33;
          return {
            ...p,
            frontShoes: {
              enabled: true,
              leftX: p.frontShoes?.leftX ?? defLeftX,
              leftY: p.frontShoes?.leftY ?? defLeftY,
              rightX: p.frontShoes?.rightX ?? defRightX,
              rightY: p.frontShoes?.rightY ?? defRightY,
              y: p.frontShoes?.y ?? defY,
              scale: p.frontShoes?.scale ?? 1.0,
            },
          };
        }
        if (spriteCat === "torso") {
          return { ...p, torso: { ...p.torso, spriteIndex: index } };
        }
        if (spriteCat === "leftArm" || spriteCat === "rightArm") {
          const next = patchPart(p, spriteCat, { spriteIndex: index });
          return { ...next, crossedArms: { ...next.crossedArms, enabled: false } };
        }
        if (spriteCat === "eyes") {
          return { ...p, eyes: { ...p.eyes, enabled: true, spriteIndex: index } };
        }
        if (spriteCat === "leftBrow") {
          return { ...p, leftBrow: { ...p.leftBrow, enabled: true, spriteIndex: index } };
        }
        if (spriteCat === "rightBrow") {
          return { ...p, rightBrow: { ...p.rightBrow, enabled: true, spriteIndex: index } };
        }
        if (spriteCat === "mouth") {
          return { ...p, mouth: { ...p.mouth, enabled: true, spriteIndex: index } };
        }
        if (spriteCat === "hat") {
          const facingPose = applyHeadFacingFromPose(charType, "hat", index, p);
          if (facingPose) return facingPose;
          return p.hat ? { ...p, hat: { ...p.hat, enabled: true, spriteIndex: index } } : p;
        }
        if (spriteCat === "collar") {
          return p.collar
            ? {
                ...p,
                collar: {
                  ...p.collar,
                  enabled: true,
                  spriteIndex: index,
                  secondarySpriteIndex: undefined,
                },
              }
            : p;
        }
        if (spriteCat === "spatula") {
          return p.spatula
            ? { ...p, spatula: { ...p.spatula, enabled: true, spriteIndex: index } }
            : p;
        }
        if (spriteCat === "head") {
          const facingPose = applyHeadFacingFromPose(charType, "head", index, p);
          if (facingPose) return facingPose;
        }
        return patchPart(p, spriteCat, { spriteIndex: index });
      },
      true
    );
  };

  const setZoneColor = (zone: ColorZoneId, hex: string | undefined) => {
    if (!selectedCharacter) return;
    const defaults = getDefaultPartColors(charType);
    onUpdatePose(
      selectedCharacter.id,
      (p) => {
        const nextColors = { ...(p.partColors ?? {}) };
        if (!hex || hex.toLowerCase() === defaults[zone].toLowerCase()) {
          delete nextColors[zone];
        } else {
          nextColors[zone] = hex;
        }
        return { ...p, partColors: nextColors };
      },
      true
    );
  };

  const toggleShadowPart = (part: ShadowPartId) => {
    if (!selectedCharacter) return;
    const cur =
      selectedCharacter.pose.shadowParts?.[part] ?? DEFAULT_SHADOW_PARTS[part];
    const nextVal = !cur;
    if (shadowPartsScope === "all" && onApplyShadowsAll) {
      onApplyShadowsAll({ type: "togglePart", part, value: nextVal });
      return;
    }
    onUpdatePose(
      selectedCharacter.id,
      (p) => {
        const nextParts = {
          ...DEFAULT_SHADOW_PARTS,
          ...(p.shadowParts ?? {}),
          [part]: nextVal,
        };
        const anyOn = (Object.keys(nextParts) as ShadowPartId[]).some(
          (k) => Boolean(nextParts[k])
        );
        return {
          ...p,
          showPaperShadow: anyOn,
          shadowParts: nextParts,
        };
      },
      true
    );
  };

  const resetShadowPartsToDefault = () => {
    if (shadowPartsScope === "all" && onApplyShadowsAll) {
      onApplyShadowsAll({ type: "defaultParts" });
      return;
    }
    if (!selectedCharacter) return;
    onUpdatePose(
      selectedCharacter.id,
      (p) => ({
        ...p,
        showPaperShadow: true,
        shadowParts: { ...DEFAULT_SHADOW_PARTS },
      }),
      true
    );
  };

  const clearShadowParts = () => {
    if (shadowPartsScope === "all" && onApplyShadowsAll) {
      onApplyShadowsAll({ type: "off" });
      return;
    }
    if (!selectedCharacter) return;
    onUpdatePose(
      selectedCharacter.id,
      (p) => ({ ...p, showPaperShadow: false }),
      true
    );
  };

  const resetActivePart = () => {
    if (!selectedCharacter) return;
    onUpdatePose(
      selectedCharacter.id,
      (p) => {
        if (selectedPart === "root") {
          return { ...p, rotation: 0, scale: 1, flipX: false };
        }
        const cur = getPartObject(p, selectedPart);
        if (!cur) return p;
        return patchPart(p, selectedPart, makePart(cur.spriteIndex));
      },
      true
    );
  };

  const isTogglePart =
    selectedPart === "hat" ||
    selectedPart === "collar" ||
    selectedPart === "spatula" ||
    selectedPart === "eyes" ||
    selectedPart === "leftBrow" ||
    selectedPart === "rightBrow" ||
    selectedPart === "mouth" ||
    selectedPart === "crossedArms";

  const isPartVisible = pose
    ? (selectedPart === "hat" && Boolean(pose.hat?.enabled)) ||
      (selectedPart === "collar" && Boolean(pose.collar?.enabled)) ||
      (selectedPart === "spatula" && Boolean(pose.spatula?.enabled)) ||
      (selectedPart === "eyes" && pose.eyes.enabled) ||
      (selectedPart === "leftBrow" && pose.leftBrow.enabled) ||
      (selectedPart === "rightBrow" && pose.rightBrow.enabled) ||
      (selectedPart === "mouth" && pose.mouth.enabled) ||
      (selectedPart === "crossedArms" && pose.crossedArms.enabled)
    : false;

  const isArmPart = selectedPart === "leftArm" || selectedPart === "rightArm";
  const activeArm =
    pose && isArmPart
      ? selectedPart === "leftArm"
        ? pose.leftArm
        : pose.rightArm
      : null;

  const canToggleSelectedShadow = SHADOW_PART_IDS.has(selectedPart);
  const selectedShadowOn =
    pose && canToggleSelectedShadow
      ? Boolean(
          pose.showPaperShadow &&
            (pose.shadowParts?.[selectedPart as ShadowPartId] ??
              DEFAULT_SHADOW_PARTS[selectedPart as ShadowPartId])
        )
      : false;

  if (collapsed) {
    return (
      <aside
        aria-label="Inspector collapsed rail"
        className="w-10 shrink-0 h-full border-l border-neutral-200 bg-white flex flex-col items-center py-2.5 gap-2"
      >
        <button
          type="button"
          onClick={onToggleCollapse}
          className="p-1.5 rounded-md text-neutral-600 hover:text-neutral-950 hover:bg-neutral-100 transition-colors cursor-pointer"
          title="Expand Rig, Sprites & Scene panel"
          aria-label="Expand inspector panel"
        >
          <PanelRightOpen className="w-4 h-4" />
        </button>

        <div className="w-5 h-px bg-neutral-200" />

        {(
          [
            { id: "rig", label: "Rig", icon: SlidersHorizontal },
            { id: "layers", label: "Layers", icon: Layers },
            { id: "library", label: "Sprites", icon: Grid },
            { id: "scene", label: "Scene", icon: Sun },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                switchTab(item.id);
                onToggleCollapse();
              }}
              className={`p-1.5 rounded-md transition-colors cursor-pointer border ${
                active
                  ? "bg-neutral-950 text-white border-neutral-950"
                  : "bg-white text-neutral-500 border-transparent hover:text-neutral-950 hover:border-neutral-200"
              }`}
              title={`Open ${item.label}`}
              aria-label={`Open ${item.label} tab`}
            >
              <Icon className="w-3.5 h-3.5" />
            </button>
          );
        })}
      </aside>
    );
  }

  return (
    <aside
      style={{ width }}
      className="relative shrink-0 h-full border-l border-neutral-200 bg-white flex flex-col min-h-0"
    >
      {/* Drag Resize Handle */}
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label="Resize Rig, Sprites, and Scene panel"
        aria-valuenow={Math.round(width)}
        aria-valuemin={260}
        aria-valuemax={560}
        onPointerDown={handleResizePointerDown}
        onPointerMove={handleResizePointerMove}
        onPointerUp={handleResizePointerUp}
        onPointerCancel={handleResizePointerUp}
        onDoubleClick={onResetWidth}
        title="Drag to resize · Double-click to reset"
        className={`group absolute top-0 bottom-0 -left-1.5 w-3 z-20 cursor-col-resize touch-none flex items-center justify-center`}
      >
        <div
          className={`w-[3px] h-12 rounded-full transition-colors ${
            isResizing
              ? "bg-neutral-950"
              : "bg-transparent group-hover:bg-neutral-400"
          }`}
        />
      </div>

      {/* Minimal 4-tab Switcher + Collapse Button */}
      <div className="p-2.5 border-b border-neutral-200 shrink-0 flex items-center gap-1.5">
        <div className="flex-1 min-w-0 grid grid-cols-4 gap-0.5 p-0.5 rounded-md bg-neutral-100 border border-neutral-200">
          {(
            [
              { id: "rig", label: "Rig" },
              { id: "layers", label: "Layers" },
              { id: "library", label: "Sprites" },
              { id: "scene", label: "Scene" },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => switchTab(item.id)}
              className={`py-1.5 text-xs font-medium rounded transition-colors cursor-pointer truncate ${
                tab === item.id
                  ? "bg-neutral-950 text-white"
                  : "text-neutral-600 hover:text-neutral-950"
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={onToggleCollapse}
          className="p-1.5 shrink-0 rounded-md text-neutral-500 hover:text-neutral-950 hover:bg-neutral-100 border border-transparent hover:border-neutral-200 transition-colors cursor-pointer"
          title="Minimize panel"
          aria-label="Minimize Rig, Sprites, and Scene panel"
        >
          <PanelRightClose className="w-4 h-4" />
        </button>
      </div>

      {/* RIG TAB */}
      {tab === "rig" && (
        <div className="flex-1 min-h-0 overflow-y-auto p-3.5 space-y-4">
          {characters.length > 1 && (
            <section className="space-y-1.5">
              <h2 className="text-[11px] font-semibold uppercase tracking-[0.04em] text-neutral-500">
                Active Rig
              </h2>
              <div className="flex flex-wrap gap-1">
                {characters.map((ch) => {
                  const isSel = ch.id === selectedCharacter?.id;
                  return (
                    <button
                      key={ch.id}
                      type="button"
                      onClick={() => onSelectCharacter(ch.id)}
                      className={`h-7 px-2.5 rounded-md text-xs font-medium border transition-colors duration-150 truncate max-w-[140px] cursor-pointer ${
                        isSel
                          ? "bg-neutral-950 text-white border-neutral-950"
                          : "bg-white text-neutral-700 border-neutral-200 hover:text-neutral-950 hover:border-neutral-400"
                      }`}
                      title={ch.name}
                    >
                      {ch.name}
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          {/* Reference Poses & Clipboard */}
          <section className={`space-y-2.5 ${characters.length > 1 ? "pt-3.5 border-t border-neutral-200" : ""}`}>
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-[11px] font-semibold uppercase tracking-[0.04em] text-neutral-500">
                Reference Poses
              </h2>
              <button
                type="button"
                onClick={() => setShowSavePoseForm((v) => !v)}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-neutral-600 hover:text-neutral-950 cursor-pointer"
              >
                <BookmarkPlus className="w-3 h-3" />
                Save Pose
              </button>
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {activePresets.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => onApplyPreset(preset.id)}
                  className="px-2 py-1.5 rounded-md text-xs font-medium bg-white text-neutral-800 border border-neutral-200 hover:border-neutral-950 hover:bg-neutral-50 transition-colors duration-150 truncate cursor-pointer"
                >
                  {preset.label}
                </button>
              ))}
            </div>

            {/* Copy / Paste Pose & Part */}
            {selectedCharacter && (
              <div className="grid grid-cols-2 gap-1.5 pt-0.5">
                <div className="inline-flex items-center h-7 rounded-md border border-neutral-200 bg-neutral-50 overflow-hidden divide-x divide-neutral-200">
                  <button
                    type="button"
                    onClick={onCopyPose}
                    className="flex-1 h-full inline-flex items-center justify-center gap-1 px-1.5 text-[10px] font-medium text-neutral-700 hover:text-neutral-950 hover:bg-white cursor-pointer"
                    title="Copy full character pose"
                  >
                    <ClipboardCopy className="w-3 h-3" />
                    Copy Pose
                  </button>
                  <button
                    type="button"
                    disabled={!hasCopiedPose}
                    onClick={() => onPastePose(selectedFrameCount > 1 ? "selected" : "current")}
                    className="flex-1 h-full inline-flex items-center justify-center gap-1 px-1.5 text-[10px] font-medium text-neutral-700 hover:text-neutral-950 hover:bg-white disabled:opacity-35 disabled:pointer-events-none cursor-pointer"
                    title={
                      selectedFrameCount > 1
                        ? `Paste pose onto ${selectedFrameCount} selected frames`
                        : "Paste copied pose onto current frame"
                    }
                  >
                    <ClipboardPaste className="w-3 h-3" />
                    {selectedFrameCount > 1 ? `Paste (${selectedFrameCount})` : "Paste"}
                  </button>
                </div>
                <div className="inline-flex items-center h-7 rounded-md border border-neutral-200 bg-neutral-50 overflow-hidden divide-x divide-neutral-200">
                  <button
                    type="button"
                    onClick={onCopyPart}
                    disabled={selectedPart === "root"}
                    className="flex-1 h-full inline-flex items-center justify-center gap-1 px-1.5 text-[10px] font-medium text-neutral-700 hover:text-neutral-950 hover:bg-white disabled:opacity-35 disabled:pointer-events-none cursor-pointer"
                    title="Copy selected part transform & sprite"
                  >
                    <Copy className="w-3 h-3" />
                    Copy Part
                  </button>
                  <button
                    type="button"
                    disabled={!hasCopiedPart || selectedPart === "root"}
                    onClick={() => onPastePart(selectedFrameCount > 1 ? "selected" : "current")}
                    className="flex-1 h-full inline-flex items-center justify-center gap-1 px-1.5 text-[10px] font-medium text-neutral-700 hover:text-neutral-950 hover:bg-white disabled:opacity-35 disabled:pointer-events-none cursor-pointer"
                  >
                    <ClipboardPaste className="w-3 h-3" />
                    {selectedFrameCount > 1 ? `Paste (${selectedFrameCount})` : "Paste"}
                  </button>
                </div>
              </div>
            )}

            {/* Save Custom Pose / Expression Form */}
            {showSavePoseForm && selectedCharacter && (
              <div className="rounded-md bg-neutral-50 border border-neutral-200 p-2.5 space-y-2">
                <input
                  type="text"
                  value={newPresetName}
                  onChange={(e) => setNewPresetName(e.target.value)}
                  placeholder="Preset name (e.g. Surprised)"
                  className="w-full px-2.5 py-1.5 rounded-md text-xs bg-white border border-neutral-200 focus:outline-none focus:ring-1 focus:ring-neutral-950"
                />
                <div className="flex items-center justify-between gap-1.5">
                  <div className="inline-flex items-center p-0.5 rounded-md bg-neutral-200/70">
                    <button
                      type="button"
                      onClick={() => setNewPresetScope("pose")}
                      className={`px-2 py-0.5 rounded text-[10px] font-medium cursor-pointer ${
                        newPresetScope === "pose"
                          ? "bg-neutral-950 text-white"
                          : "text-neutral-600 hover:text-neutral-950"
                      }`}
                    >
                      Full Pose
                    </button>
                    <button
                      type="button"
                      onClick={() => setNewPresetScope("face")}
                      className={`px-2 py-0.5 rounded text-[10px] font-medium cursor-pointer ${
                        newPresetScope === "face"
                          ? "bg-neutral-950 text-white"
                          : "text-neutral-600 hover:text-neutral-950"
                      }`}
                    >
                      Face Only
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onSaveCustomPreset(newPresetName, newPresetScope);
                      setNewPresetName("");
                      setShowSavePoseForm(false);
                    }}
                    className="h-6 px-2.5 rounded-md text-[11px] font-medium bg-neutral-950 text-white hover:bg-neutral-800 cursor-pointer"
                  >
                    Save
                  </button>
                </div>
              </div>
            )}

            {/* Saved Custom Presets for current character */}
            {customPresets.filter((p) => p.characterId === charType).length > 0 && (
              <div className="space-y-1.5 pt-1">
                <span className="block text-[10px] font-semibold uppercase tracking-[0.04em] text-neutral-400">
                  Saved ({customPresets.filter((p) => p.characterId === charType).length})
                </span>
                <div className="flex flex-wrap gap-1">
                  {customPresets
                    .filter((p) => p.characterId === charType)
                    .map((cp) => (
                      <div
                        key={cp.id}
                        className="inline-flex items-center rounded-md border border-neutral-200 bg-white overflow-hidden"
                      >
                        <button
                          type="button"
                          onClick={() => onApplyCustomPreset(cp)}
                          className="px-2 py-1 text-[10px] font-medium text-neutral-800 hover:bg-neutral-50 cursor-pointer"
                          title={`Apply saved ${cp.scope === "face" ? "expression" : "pose"}: ${cp.name}`}
                        >
                          {cp.name}
                          {cp.scope === "face" && (
                            <span className="text-neutral-400 ml-1">face</span>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteCustomPreset(cp.id)}
                          className="px-1 py-1 text-neutral-400 hover:text-red-600 hover:bg-red-50 border-l border-neutral-100 cursor-pointer"
                          title="Delete saved preset"
                        >
                          <X className="w-2.5 h-2.5" />
                        </button>
                      </div>
                    ))}
                </div>
              </div>
            )}
          </section>

          {/* Body & Face Part Selector */}
          <section className="pt-3.5 border-t border-neutral-200 space-y-3">
            <div>
              <h2 className="text-[11px] font-semibold uppercase tracking-[0.04em] text-neutral-500 mb-1.5">
                Body &amp; Limbs
              </h2>
              <div className="grid grid-cols-3 gap-1">
                {bodyPartButtons.map((pb) => {
                  const active = selectedPart === pb.id;
                  return (
                    <button
                      key={pb.id}
                      type="button"
                      onClick={() => onSelectPart(pb.id)}
                      className={`px-1.5 py-1.5 rounded-md text-[11px] font-medium transition-colors duration-150 whitespace-nowrap truncate cursor-pointer border ${
                        active
                          ? "bg-neutral-950 text-white border-neutral-950"
                          : "bg-white text-neutral-600 border-neutral-200 hover:text-neutral-950 hover:border-neutral-400"
                      }`}
                    >
                      {pb.short}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <h2 className="text-[11px] font-semibold uppercase tracking-[0.04em] text-neutral-500 mb-1.5">
                Face
              </h2>
              <div className={`grid gap-1 ${isKenny ? "grid-cols-3" : "grid-cols-4"}`}>
                {facePartButtons.map((pb) => {
                  const active = selectedPart === pb.id;
                  return (
                    <button
                      key={pb.id}
                      type="button"
                      onClick={() => onSelectPart(pb.id)}
                      className={`px-1 py-1.5 rounded-md text-[10px] font-medium transition-colors whitespace-nowrap truncate cursor-pointer border ${
                        active
                          ? "bg-neutral-950 text-white border-neutral-950"
                          : "bg-white text-neutral-600 border-neutral-200 hover:text-neutral-950 hover:border-neutral-400"
                      }`}
                    >
                      {pb.short}
                    </button>
                  );
                })}
              </div>
            </div>
          </section>

          {/* Selected Part Transform & Color */}
          {pose && selectedCharacter && (
            <section className="pt-3.5 border-t border-neutral-200 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-semibold text-neutral-950 truncate">
                  {selectedPart === "hat" && isKenny ? "Hood" : PART_LABELS[selectedPart]}
                </h3>
                <div className="flex items-center gap-1 shrink-0">
                  {isTogglePart && (
                    <button
                      type="button"
                      onClick={() =>
                        onUpdatePose(
                          selectedCharacter.id,
                          (p) => {
                            if (selectedPart === "hat" && p.hat)
                              return { ...p, hat: { ...p.hat, enabled: !p.hat.enabled } };
                            if (selectedPart === "collar" && p.collar)
                              return { ...p, collar: { ...p.collar, enabled: !p.collar.enabled } };
                            if (selectedPart === "spatula" && p.spatula)
                              return { ...p, spatula: { ...p.spatula, enabled: !p.spatula.enabled } };
                            if (selectedPart === "eyes")
                              return { ...p, eyes: { ...p.eyes, enabled: !p.eyes.enabled } };
                            if (selectedPart === "leftBrow")
                              return { ...p, leftBrow: { ...p.leftBrow, enabled: !p.leftBrow.enabled } };
                            if (selectedPart === "rightBrow")
                              return { ...p, rightBrow: { ...p.rightBrow, enabled: !p.rightBrow.enabled } };
                            if (selectedPart === "mouth")
                              return { ...p, mouth: { ...p.mouth, enabled: !p.mouth.enabled } };
                            if (selectedPart === "crossedArms")
                              return {
                                ...p,
                                crossedArms: { ...p.crossedArms, enabled: !p.crossedArms.enabled },
                              };
                            return p;
                          },
                          true
                        )
                      }
                      className={`p-1 rounded border cursor-pointer ${
                        isPartVisible
                          ? "bg-white text-neutral-700 border-neutral-200 hover:border-neutral-400"
                          : "bg-neutral-950 text-white border-neutral-950"
                      }`}
                      title="Show or hide part"
                      aria-label="Toggle visibility"
                    >
                      {isPartVisible ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
                    </button>
                  )}

                  {canToggleSelectedShadow && (
                    <button
                      type="button"
                      onClick={() => toggleShadowPart(selectedPart as ShadowPartId)}
                      className={`p-1 rounded border cursor-pointer ${
                        selectedShadowOn
                          ? "bg-neutral-950 text-white border-neutral-950"
                          : "bg-white text-neutral-500 border-neutral-200 hover:text-neutral-950"
                      }`}
                      title="Toggle shadow on this part"
                      aria-label="Toggle part shadow"
                    >
                      <SunMedium className="w-3 h-3" />
                    </button>
                  )}

                  {activePart && (
                    <>
                      <button
                        type="button"
                        onClick={() =>
                          onUpdatePose(
                            selectedCharacter.id,
                            (p) => patchPart(p, selectedPart, { flipX: !activePart.flipX }),
                            true
                          )
                        }
                        className={`p-1 rounded border cursor-pointer ${
                          activePart.flipX
                            ? "bg-neutral-950 text-white border-neutral-950"
                            : "bg-white text-neutral-700 border-neutral-200 hover:border-neutral-400"
                        }`}
                        title="Flip horizontally"
                      >
                        <FlipHorizontal2 className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onUpdatePose(
                            selectedCharacter.id,
                            (p) => patchPart(p, selectedPart, { flipY: !activePart.flipY }),
                            true
                          )
                        }
                        className={`p-1 rounded border cursor-pointer ${
                          activePart.flipY
                            ? "bg-neutral-950 text-white border-neutral-950"
                            : "bg-white text-neutral-700 border-neutral-200 hover:border-neutral-400"
                        }`}
                        title="Flip vertically"
                      >
                        <FlipVertical2 className="w-3 h-3" />
                      </button>
                    </>
                  )}

                  <button
                    type="button"
                    onClick={resetActivePart}
                    className="p-1 rounded border bg-white text-neutral-700 border-neutral-200 hover:border-neutral-400 cursor-pointer"
                    title="Reset this part"
                  >
                    <RotateCcw className="w-3 h-3" />
                  </button>
                </div>
              </div>

              {selectedPart === "root" && (
                <div className="space-y-2">
                  <SliderRow
                    label="X Pos"
                    value={pose.x}
                    min={0}
                    max={1280}
                    onChange={(v) => onUpdatePose(selectedCharacter.id, (p) => ({ ...p, x: v }))}
                  />
                  <SliderRow
                    label="Y Pos"
                    value={pose.y}
                    min={60}
                    max={720}
                    onChange={(v) => onUpdatePose(selectedCharacter.id, (p) => ({ ...p, y: v }))}
                  />
                  <div className="space-y-1">
                    {characters.length > 1 && (
                      <div className="flex items-center justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => setScaleScope("one")}
                          className={`px-1.5 py-0.5 rounded text-[10px] font-medium border cursor-pointer transition-colors ${
                            scaleScope === "one"
                              ? "bg-neutral-950 text-white border-neutral-950"
                              : "bg-white text-neutral-500 border-neutral-200 hover:border-neutral-400"
                          }`}
                        >
                          One
                        </button>
                        <button
                          type="button"
                          onClick={() => setScaleScope("all")}
                          className={`px-1.5 py-0.5 rounded text-[10px] font-medium border cursor-pointer transition-colors ${
                            scaleScope === "all"
                              ? "bg-neutral-950 text-white border-neutral-950"
                              : "bg-white text-neutral-500 border-neutral-200 hover:border-neutral-400"
                          }`}
                        >
                          All ({characters.length})
                        </button>
                      </div>
                    )}
                    <SliderRow
                      label={scaleScope === "all" && characters.length > 1 ? "Scale All" : "Scale"}
                      value={pose.scale}
                      min={0.25}
                      max={2.5}
                      step={0.05}
                      suffix="x"
                      onChange={(v) =>
                        scaleScope === "all" && characters.length > 1
                          ? onScaleAllCharacters(v, scaleAllFrames)
                          : onScaleCharacter(selectedCharacter.id, v)
                      }
                    />
                  </div>
                  <SliderRow
                    label="Tilt"
                    value={pose.rotation}
                    min={-180}
                    max={180}
                    suffix="°"
                    onChange={(v) => onUpdatePose(selectedCharacter.id, (p) => ({ ...p, rotation: v }))}
                  />
                </div>
              )}

              {activePart && (
                <div className="space-y-2">
                  <SliderRow
                    label="Rotate"
                    value={activePart.rotation}
                    min={-180}
                    max={180}
                    suffix="°"
                    onChange={(v) =>
                      onUpdatePose(selectedCharacter.id, (p) =>
                        patchPart(p, selectedPart, { rotation: v })
                      )
                    }
                  />
                  <SliderRow
                    label="Offset X"
                    value={activePart.offsetX}
                    min={-260}
                    max={260}
                    onChange={(v) =>
                      onUpdatePose(selectedCharacter.id, (p) =>
                        patchPart(p, selectedPart, { offsetX: v })
                      )
                    }
                  />
                  <SliderRow
                    label="Offset Y"
                    value={activePart.offsetY}
                    min={-260}
                    max={260}
                    onChange={(v) =>
                      onUpdatePose(selectedCharacter.id, (p) =>
                        patchPart(p, selectedPart, { offsetY: v })
                      )
                    }
                  />

                  <div className="pt-2 border-t border-neutral-200">
                    <button
                      type="button"
                      onClick={() => setShowPartAdvanced((v) => !v)}
                      aria-expanded={showPartAdvanced}
                      className="w-full flex items-center justify-between py-0.5 text-[11px] font-medium text-neutral-600 hover:text-neutral-950 transition-colors cursor-pointer"
                    >
                      <span>Scale, Pivot &amp; Opacity</span>
                      {showPartAdvanced ? (
                        <ChevronDown className="w-3.5 h-3.5 text-neutral-400" />
                      ) : (
                        <ChevronRight className="w-3.5 h-3.5 text-neutral-400" />
                      )}
                    </button>

                    {showPartAdvanced && (
                      <div className="pt-2.5 space-y-2.5">
                        <div className="space-y-2">
                          <div className="flex items-center justify-between">
                            <span className="text-[11px] font-medium text-neutral-700">
                              Scale &amp; Stretch
                            </span>
                            <button
                              type="button"
                              onClick={() => setLinkScale((v) => !v)}
                              className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[10px] font-medium cursor-pointer ${
                                linkScale
                                  ? "bg-white text-neutral-600 border-neutral-200"
                                  : "bg-neutral-950 text-white border-neutral-950"
                              }`}
                            >
                              {linkScale ? (
                                <>
                                  <Link2 className="w-3 h-3" /> Linked
                                </>
                              ) : (
                                <>
                                  <Unlink2 className="w-3 h-3" /> Free
                                </>
                              )}
                            </button>
                          </div>
                          <SliderRow
                            label={linkScale ? "Scale" : "Scale X"}
                            value={activePart.scaleX ?? 1}
                            min={0.3}
                            max={2.0}
                            step={0.02}
                            suffix="x"
                            onChange={(v) =>
                              onUpdatePose(selectedCharacter.id, (p) =>
                                patchPart(
                                  p,
                                  selectedPart,
                                  linkScale ? { scaleX: v, scaleY: v } : { scaleX: v }
                                )
                              )
                            }
                          />
                          {!linkScale && (
                            <SliderRow
                              label="Scale Y"
                              value={activePart.scaleY ?? 1}
                              min={0.3}
                              max={2.0}
                              step={0.02}
                              suffix="x"
                              onChange={(v) =>
                                onUpdatePose(selectedCharacter.id, (p) =>
                                  patchPart(p, selectedPart, { scaleY: v })
                                )
                              }
                            />
                          )}
                        </div>

                        {PIVOT_PARTS.includes(selectedPart) && (
                          <div className="pt-2 border-t border-neutral-200 space-y-2">
                            <span className="block text-[11px] font-medium text-neutral-700">
                              Pivot Origin
                            </span>
                            <SliderRow
                              label="Pivot X"
                              value={activePart.pivotX ?? 0}
                              min={-120}
                              max={120}
                              onChange={(v) =>
                                onUpdatePose(selectedCharacter.id, (p) =>
                                  patchPart(p, selectedPart, { pivotX: v })
                                )
                              }
                            />
                            <SliderRow
                              label="Pivot Y"
                              value={activePart.pivotY ?? 0}
                              min={-120}
                              max={120}
                              onChange={(v) =>
                                onUpdatePose(selectedCharacter.id, (p) =>
                                  patchPart(p, selectedPart, { pivotY: v })
                                )
                              }
                            />
                          </div>
                        )}

                        <div className="pt-2 border-t border-neutral-200">
                          <SliderRow
                            label="Opacity"
                            value={Math.round((activePart.opacity ?? 1) * 100)}
                            min={0}
                            max={100}
                            suffix="%"
                            onChange={(v) =>
                              onUpdatePose(selectedCharacter.id, (p) =>
                                patchPart(p, selectedPart, { opacity: v / 100 })
                              )
                            }
                          />
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {isArmPart && activeArm && (
                <div className="pt-2 border-t border-neutral-200 space-y-1.5">
                  <span className="block text-[11px] font-medium text-neutral-700">
                    Layer Order
                  </span>
                  <div className="grid grid-cols-3 gap-1">
                    {[
                      { label: "Behind", front: false, over: false },
                      { label: "Front", front: true, over: false },
                      { label: "Over Head", front: true, over: true },
                    ].map((opt) => {
                      const isCur =
                        activeArm.overHead === opt.over &&
                        (opt.over || activeArm.frontLayer === opt.front);
                      return (
                        <button
                          key={opt.label}
                          type="button"
                          onClick={() =>
                            onUpdatePose(
                              selectedCharacter.id,
                              (p) => {
                                const armKey =
                                  selectedPart === "leftArm" ? "leftArm" : "rightArm";
                                const updatedArm = {
                                  ...p[armKey],
                                  frontLayer: opt.front,
                                  overHead: opt.over,
                                };
                                const nextOrder = p.layerOrder
                                  ? opt.over
                                    ? moveLayerRelativeTo(
                                        resolveCharacterLayerOrder(charType, p),
                                        armKey,
                                        "head",
                                        "after"
                                      )
                                    : moveLayerRelativeTo(
                                        resolveCharacterLayerOrder(charType, p),
                                        armKey,
                                        "torso",
                                        opt.front ? "after" : "before"
                                      )
                                  : undefined;
                                return {
                                  ...p,
                                  [armKey]: updatedArm,
                                  layerOrder: nextOrder,
                                };
                              },
                              true
                            )
                          }
                          className={`py-1 rounded text-[10px] font-medium border transition-colors cursor-pointer ${
                            isCur
                              ? "bg-neutral-950 text-white border-neutral-950"
                              : "bg-white text-neutral-600 border-neutral-200 hover:text-neutral-950"
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {(selectedPart === "head" || selectedPart === "legs") && (
                <div className="pt-2 border-t border-neutral-200 flex items-center gap-1.5">
                  {selectedPart === "head" && (
                    <button
                      type="button"
                      onClick={() =>
                        onUpdatePose(
                          selectedCharacter.id,
                          (p) => {
                            const nextBehind = !p.headBehindTorso;
                            return {
                              ...p,
                              headBehindTorso: nextBehind,
                              layerOrder: p.layerOrder
                                ? moveLayerRelativeTo(
                                    resolveCharacterLayerOrder(charType, p),
                                    "head",
                                    "torso",
                                    nextBehind ? "before" : "after"
                                  )
                                : undefined,
                            };
                          },
                          true
                        )
                      }
                      className={`flex-1 py-1.5 rounded text-[11px] font-medium border cursor-pointer ${
                        pose.headBehindTorso
                          ? "bg-neutral-950 text-white border-neutral-950"
                          : "bg-white text-neutral-700 border-neutral-200 hover:border-neutral-400"
                      }`}
                    >
                      {pose.headBehindTorso ? "Head Behind Coat" : "Head In Front"}
                    </button>
                  )}
                  {selectedPart === "legs" && (
                    <button
                      type="button"
                      onClick={() =>
                        onUpdatePose(
                          selectedCharacter.id,
                          (p) => {
                            const nextInFront = !p.legsInFront;
                            return {
                              ...p,
                              legsInFront: nextInFront,
                              layerOrder: p.layerOrder
                                ? moveLayerRelativeTo(
                                    resolveCharacterLayerOrder(charType, p),
                                    "legs",
                                    "torso",
                                    nextInFront ? "after" : "before"
                                  )
                                : undefined,
                            };
                          },
                          true
                        )
                      }
                      className={`flex-1 py-1.5 rounded text-[11px] font-medium border cursor-pointer ${
                        pose.legsInFront
                          ? "bg-neutral-950 text-white border-neutral-950"
                          : "bg-white text-neutral-700 border-neutral-200 hover:border-neutral-400"
                      }`}
                    >
                      {pose.legsInFront ? "Legs In Front" : "Legs Behind Coat"}
                    </button>
                  )}
                </div>
              )}

              {selectedPart === "eyes" && singleEyeSet.includes(pose.eyes.spriteIndex) && (
                <div className="pt-2 border-t border-neutral-200 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-medium text-neutral-700">
                      Single Eye Pair
                    </span>
                    <div className="flex gap-1">
                      <button
                        type="button"
                        onClick={() =>
                          onUpdatePose(
                            selectedCharacter.id,
                            (p) => ({ ...p, eyes: { ...p.eyes, dualSingle: false } }),
                            true
                          )
                        }
                        className={`px-2 py-0.5 rounded text-[10px] font-medium border cursor-pointer ${
                          !pose.eyes.dualSingle
                            ? "bg-neutral-950 text-white border-neutral-950"
                            : "bg-white text-neutral-600 border-neutral-200"
                        }`}
                      >
                        1 Eye
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onUpdatePose(
                            selectedCharacter.id,
                            (p) => ({
                              ...p,
                              eyes: {
                                ...p.eyes,
                                dualSingle: true,
                                spacing: p.eyes.spacing ?? 78,
                              },
                            }),
                            true
                          )
                        }
                        className={`px-2 py-0.5 rounded text-[10px] font-medium border cursor-pointer ${
                          pose.eyes.dualSingle
                            ? "bg-neutral-950 text-white border-neutral-950"
                            : "bg-white text-neutral-600 border-neutral-200"
                        }`}
                      >
                        2 Eyes
                      </button>
                    </div>
                  </div>
                  {pose.eyes.dualSingle && (
                    <div className="space-y-1.5">
                      <SliderRow
                        label="Eye Gap"
                        value={pose.eyes.spacing ?? 78}
                        min={36}
                        max={160}
                        onChange={(v) =>
                          onUpdatePose(selectedCharacter.id, (p) => ({
                            ...p,
                            eyes: { ...p.eyes, spacing: v },
                          }))
                        }
                      />
                      <button
                        type="button"
                        onClick={() =>
                          onUpdatePose(
                            selectedCharacter.id,
                            (p) => ({
                              ...p,
                              eyes: { ...p.eyes, mirrorPair: !p.eyes.mirrorPair },
                            }),
                            true
                          )
                        }
                        className={`w-full py-1 rounded text-[10px] font-medium border cursor-pointer ${
                          pose.eyes.mirrorPair
                            ? "bg-neutral-950 text-white border-neutral-950"
                            : "bg-white text-neutral-600 border-neutral-200 hover:text-neutral-950"
                        }`}
                      >
                        {pose.eyes.mirrorPair ? "Mirror 2nd Eye: On" : "Mirror 2nd Eye: Off"}
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* Sprite-Accurate Colors with One Shared Palette Picker */}
              {activeColorZones.length > 0 && focusedColorZone && (
                <div className="pt-2.5 border-t border-neutral-200 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold text-neutral-700">
                      Colors
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        onUpdatePose(
                          selectedCharacter.id,
                          (p) => {
                            const next = { ...(p.partColors ?? {}) };
                            for (const z of activeColorZones) delete next[z.id];
                            return { ...p, partColors: next };
                          },
                          true
                        );
                      }}
                      className="text-[10px] font-medium text-neutral-500 hover:text-neutral-950 underline cursor-pointer"
                    >
                      Reset
                    </button>
                  </div>

                  {/* Compact zone selector rows — click a row to target swatches */}
                  <div className="space-y-1">
                    {activeColorZones.map((zone) => {
                      const currentHex = pose.partColors?.[zone.id] ?? zone.defaultHex;
                      const isCustom =
                        currentHex.toLowerCase() !== zone.defaultHex.toLowerCase();
                      const isFocused = focusedColorZone.id === zone.id;
                      return (
                        <div
                          key={zone.id}
                          onClick={() => {
                            setActiveColorZoneId(zone.id);
                            if (zone.defaultPalette && paletteGroup !== "all") {
                              setPaletteGroup(zone.defaultPalette);
                            }
                          }}
                          className={`flex items-center justify-between gap-2 px-2 py-1.5 rounded-md border transition-colors cursor-pointer ${
                            isFocused
                              ? "bg-neutral-50 border-neutral-950"
                              : "bg-white border-neutral-200 hover:border-neutral-400"
                          }`}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <input
                              type="color"
                              aria-label={`${zone.label} color`}
                              value={currentHex}
                              onClick={(e) => {
                                e.stopPropagation();
                                setActiveColorZoneId(zone.id);
                              }}
                              onChange={(e) => setZoneColor(zone.id, e.target.value)}
                              className="w-5 h-5 p-0 bg-transparent border border-neutral-300 rounded cursor-pointer shrink-0"
                            />
                            <span
                              className={`text-[11px] truncate ${
                                isFocused
                                  ? "font-semibold text-neutral-950"
                                  : "font-medium text-neutral-700"
                              }`}
                            >
                              {zone.label}
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <span className="font-mono-num text-[10px] text-neutral-400 uppercase">
                              {currentHex}
                            </span>
                            {isCustom && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setZoneColor(zone.id, undefined);
                                }}
                                className="p-0.5 rounded bg-white border border-neutral-200 text-neutral-600 hover:text-neutral-950 cursor-pointer"
                                title={`Reset ${zone.label} color`}
                              >
                                <RotateCcw className="w-2.5 h-2.5" />
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Collapsible shared preset palette targeting the active zone */}
                  <div className="pt-0.5">
                    <button
                      type="button"
                      onClick={() => setShowColorSwatches((v) => !v)}
                      aria-expanded={showColorSwatches}
                      className="w-full flex items-center justify-between py-1 text-[11px] font-medium text-neutral-600 hover:text-neutral-950 transition-colors cursor-pointer"
                    >
                      <span>Preset Swatches ({focusedColorZone.label})</span>
                      {showColorSwatches ? (
                        <ChevronDown className="w-3.5 h-3.5 text-neutral-400" />
                      ) : (
                        <ChevronRight className="w-3.5 h-3.5 text-neutral-400" />
                      )}
                    </button>

                    {showColorSwatches && (
                      <div className="space-y-1.5 pt-1.5">
                        <div className="flex flex-wrap gap-1">
                          <button
                            type="button"
                            onClick={() => setPaletteGroup("all")}
                            className={`px-1.5 py-0.5 rounded text-[10px] font-medium border cursor-pointer ${
                              paletteGroup === "all"
                                ? "bg-neutral-950 text-white border-neutral-950"
                                : "bg-white text-neutral-600 border-neutral-200 hover:border-neutral-400"
                            }`}
                          >
                            All
                          </button>
                          {COLOR_PALETTE_GROUPS.map((g) => (
                            <button
                              key={g.id}
                              type="button"
                              onClick={() => setPaletteGroup(g.id)}
                              className={`px-1.5 py-0.5 rounded text-[10px] font-medium border cursor-pointer ${
                                paletteGroup === g.id
                                  ? "bg-neutral-950 text-white border-neutral-950"
                                  : "bg-white text-neutral-600 border-neutral-200 hover:border-neutral-400"
                              }`}
                            >
                              {g.label.split(" ")[0]}
                            </button>
                          ))}
                        </div>

                        <div className="space-y-1">
                          {visiblePaletteGroups.map((grp) => (
                            <div key={grp.id} className="grid grid-cols-8 gap-1">
                              {grp.colors.map((sw) => {
                                const activeHex =
                                  pose.partColors?.[focusedColorZone.id] ??
                                  focusedColorZone.defaultHex;
                                const selected = activeHex.toLowerCase() === sw.toLowerCase();
                                return (
                                  <button
                                    key={sw}
                                    type="button"
                                    onClick={() => setZoneColor(focusedColorZone.id, sw)}
                                    style={{ backgroundColor: sw }}
                                    className={`w-full aspect-square rounded-[3px] cursor-pointer transition-transform hover:scale-110 ${
                                      selected
                                        ? "ring-2 ring-neutral-950 ring-offset-1 scale-105"
                                        : "border border-black/15"
                                    }`}
                                    title={`${focusedColorZone.label}: ${sw}`}
                                    aria-label={`Set ${focusedColorZone.label} to ${sw}`}
                                  />
                                );
                              })}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </section>
          )}

          {pose && selectedCharacter && onOffsetPartsAcrossFrames && (
            <section className="pt-3.5 border-t border-neutral-200 space-y-2.5">
              <button
                type="button"
                onClick={() => setShowMultiShift((v) => !v)}
                aria-expanded={showMultiShift}
                className="w-full flex items-center justify-between gap-2 text-left cursor-pointer group"
              >
                <div className="min-w-0">
                  <h3 className="text-[11px] font-semibold uppercase tracking-[0.04em] text-neutral-500 group-hover:text-neutral-950 truncate">
                    Shift Parts Across Frames
                  </h3>
                  <p className="text-[10px] text-neutral-400 truncate mt-0.5">
                    Keeps per-frame motion ({validShiftParts.length} part
                    {validShiftParts.length === 1 ? "" : "s"} · {shiftTargetFrameCount}f)
                  </p>
                </div>
                {showMultiShift ? (
                  <ChevronDown className="w-3.5 h-3.5 text-neutral-400 shrink-0" />
                ) : (
                  <ChevronRight className="w-3.5 h-3.5 text-neutral-400 shrink-0" />
                )}
              </button>

              {showMultiShift && (
                <div className="space-y-3 pt-1">
                  {/* Quick group presets */}
                  <div className="space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-medium text-neutral-500">
                        Parts to Shift
                      </span>
                      <span className="font-mono-num text-[10px] text-neutral-400">
                        {validShiftParts.length} selected
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {(
                        [
                          { label: "Both Hands", parts: ["leftHand", "rightHand"] as PartId[] },
                          { label: "Both Arms", parts: ["leftArm", "rightArm"] as PartId[] },
                          { label: "Brows", parts: ["leftBrow", "rightBrow"] as PartId[] },
                          {
                            label: "Face",
                            parts: (isKenny
                              ? ["eyes", "leftBrow", "rightBrow"]
                              : ["eyes", "leftBrow", "rightBrow", "mouth"]) as PartId[],
                          },
                          { label: "Current", parts: [selectedPart] as PartId[] },
                        ] as const
                      ).map((preset) => {
                        const isMatch =
                          validShiftParts.length === preset.parts.length &&
                          preset.parts.every((p) => validShiftParts.includes(p));
                        return (
                          <button
                            key={preset.label}
                            type="button"
                            onClick={() => setShiftParts([...preset.parts])}
                            className={`px-1.5 py-0.5 rounded text-[10px] font-medium border cursor-pointer transition-colors ${
                              isMatch
                                ? "bg-neutral-950 text-white border-neutral-950"
                                : "bg-white text-neutral-600 border-neutral-200 hover:border-neutral-400 hover:text-neutral-950"
                            }`}
                          >
                            {preset.label}
                          </button>
                        );
                      })}
                    </div>

                    {/* Multi-select grid of valid rig parts */}
                    <div className="grid grid-cols-4 gap-1 pt-0.5">
                      {allValidPartButtons.map((pb) => {
                        const checked = validShiftParts.includes(pb.id);
                        return (
                          <button
                            key={pb.id}
                            type="button"
                            onClick={() =>
                              setShiftParts((prev) =>
                                prev.includes(pb.id)
                                  ? prev.filter((id) => id !== pb.id)
                                  : [...prev, pb.id]
                              )
                            }
                            className={`px-1 py-1 rounded text-[10px] font-medium border truncate cursor-pointer transition-colors ${
                              checked
                                ? "bg-neutral-950 text-white border-neutral-950"
                                : "bg-white text-neutral-600 border-neutral-200 hover:border-neutral-400 hover:text-neutral-950"
                            }`}
                            title={`Toggle ${PART_LABELS[pb.id]}`}
                          >
                            {pb.short}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Frame scope */}
                  <div className="space-y-1">
                    <span className="block text-[10px] font-medium text-neutral-500">
                      Frames
                    </span>
                    <div className="grid grid-cols-3 gap-1">
                      {(
                        [
                          { id: "all", label: `Every (${totalFrames})` },
                          {
                            id: "selected",
                            label:
                              selectedFrameCount > 1
                                ? `Sel (${selectedFrameCount})`
                                : `Cur (F${currentFrameIndex + 1})`,
                          },
                          { id: "fromCurrent", label: `F${currentFrameIndex + 1}→End` },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setShiftScope(opt.id)}
                          className={`py-1 px-1 rounded text-[10px] font-medium border truncate cursor-pointer transition-colors ${
                            shiftScope === opt.id
                              ? "bg-neutral-950 text-white border-neutral-950"
                              : "bg-white text-neutral-600 border-neutral-200 hover:border-neutral-400"
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Shift Mode: Uniform nudge vs Gradual ramp */}
                  <div className="grid grid-cols-2 gap-1 p-0.5 rounded-md bg-neutral-200/70 border border-neutral-200">
                    <button
                      type="button"
                      onClick={() => setShiftMode("uniform")}
                      className={`py-1 rounded text-[10px] font-medium transition-colors cursor-pointer ${
                        shiftMode === "uniform"
                          ? "bg-neutral-950 text-white"
                          : "text-neutral-600 hover:text-neutral-950"
                      }`}
                    >
                      Same Each Frame
                    </button>
                    <button
                      type="button"
                      onClick={() => setShiftMode("gradual")}
                      className={`py-1 rounded text-[10px] font-medium transition-colors cursor-pointer ${
                        shiftMode === "gradual"
                          ? "bg-neutral-950 text-white"
                          : "text-neutral-600 hover:text-neutral-950"
                      }`}
                    >
                      Gradual Start→End
                    </button>
                  </div>

                  {shiftMode === "uniform" ? (
                    <div className="space-y-2">
                      {/* Step size row */}
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="text-[10px] font-medium text-neutral-500">
                          Step (px)
                        </span>
                        <div className="flex items-center gap-1">
                          {[1, 2, 5, 10].map((val) => (
                            <button
                              key={val}
                              type="button"
                              onClick={() => setShiftStep(val)}
                              className={`px-1.5 py-0.5 rounded font-mono-num text-[10px] font-medium border cursor-pointer ${
                                shiftStep === val
                                  ? "bg-neutral-950 text-white border-neutral-950"
                                  : "bg-white text-neutral-600 border-neutral-200 hover:border-neutral-400"
                              }`}
                            >
                              {val}
                            </button>
                          ))}
                          <NumericValueInput
                            value={shiftStep}
                            min={0.5}
                            max={100}
                            step={0.5}
                            ariaLabel="Shift step pixels"
                            className="w-[52px]"
                            onChange={setShiftStep}
                          />
                        </div>
                      </div>

                      {/* Instant directional nudge buttons */}
                      <div className="grid grid-cols-4 gap-1">
                        <button
                          type="button"
                          disabled={validShiftParts.length === 0}
                          onClick={() =>
                            onOffsetPartsAcrossFrames(validShiftParts, shiftScope, {
                              dx: -shiftStep,
                              dy: 0,
                              mode: "uniform",
                            })
                          }
                          className="inline-flex items-center justify-center gap-1 py-1.5 rounded bg-white border border-neutral-200 text-[10px] font-medium text-neutral-800 hover:border-neutral-950 hover:bg-neutral-100 disabled:opacity-35 disabled:pointer-events-none cursor-pointer"
                          title={`Move left ${shiftStep}px across ${shiftTargetFrameCount} frame(s)`}
                        >
                          <ArrowLeft className="w-3 h-3" /> Left
                        </button>
                        <button
                          type="button"
                          disabled={validShiftParts.length === 0}
                          onClick={() =>
                            onOffsetPartsAcrossFrames(validShiftParts, shiftScope, {
                              dx: 0,
                              dy: -shiftStep,
                              mode: "uniform",
                            })
                          }
                          className="inline-flex items-center justify-center gap-1 py-1.5 rounded bg-white border border-neutral-200 text-[10px] font-medium text-neutral-800 hover:border-neutral-950 hover:bg-neutral-100 disabled:opacity-35 disabled:pointer-events-none cursor-pointer"
                          title={`Move up ${shiftStep}px across ${shiftTargetFrameCount} frame(s)`}
                        >
                          <ArrowUp className="w-3 h-3" /> Up
                        </button>
                        <button
                          type="button"
                          disabled={validShiftParts.length === 0}
                          onClick={() =>
                            onOffsetPartsAcrossFrames(validShiftParts, shiftScope, {
                              dx: 0,
                              dy: shiftStep,
                              mode: "uniform",
                            })
                          }
                          className="inline-flex items-center justify-center gap-1 py-1.5 rounded bg-white border border-neutral-200 text-[10px] font-medium text-neutral-800 hover:border-neutral-950 hover:bg-neutral-100 disabled:opacity-35 disabled:pointer-events-none cursor-pointer"
                          title={`Move down ${shiftStep}px across ${shiftTargetFrameCount} frame(s)`}
                        >
                          <ArrowDown className="w-3 h-3" /> Down
                        </button>
                        <button
                          type="button"
                          disabled={validShiftParts.length === 0}
                          onClick={() =>
                            onOffsetPartsAcrossFrames(validShiftParts, shiftScope, {
                              dx: shiftStep,
                              dy: 0,
                              mode: "uniform",
                            })
                          }
                          className="inline-flex items-center justify-center gap-1 py-1.5 rounded bg-white border border-neutral-200 text-[10px] font-medium text-neutral-800 hover:border-neutral-950 hover:bg-neutral-100 disabled:opacity-35 disabled:pointer-events-none cursor-pointer"
                          title={`Move right ${shiftStep}px across ${shiftTargetFrameCount} frame(s)`}
                        >
                          Right <ArrowRight className="w-3 h-3" />
                        </button>
                      </div>

                      {/* Exact X / Y delta apply row */}
                      <div className="flex items-center gap-1.5 pt-0.5">
                        <span className="text-[10px] text-neutral-500 shrink-0">ΔX</span>
                        <NumericValueInput
                          value={shiftCustomDx}
                          min={-300}
                          max={300}
                          step={1}
                          ariaLabel="Custom X shift"
                          className="w-[58px]"
                          onChange={setShiftCustomDx}
                        />
                        <span className="text-[10px] text-neutral-500 shrink-0">ΔY</span>
                        <NumericValueInput
                          value={shiftCustomDy}
                          min={-300}
                          max={300}
                          step={1}
                          ariaLabel="Custom Y shift"
                          className="w-[58px]"
                          onChange={setShiftCustomDy}
                        />
                        <button
                          type="button"
                          disabled={
                            validShiftParts.length === 0 ||
                            (Math.abs(shiftCustomDx) < 1e-4 &&
                              Math.abs(shiftCustomDy) < 1e-4)
                          }
                          onClick={() =>
                            onOffsetPartsAcrossFrames(validShiftParts, shiftScope, {
                              dx: shiftCustomDx,
                              dy: shiftCustomDy,
                              mode: "uniform",
                            })
                          }
                          className="flex-1 py-1 px-2 rounded bg-neutral-950 text-white text-[10px] font-medium hover:bg-neutral-800 disabled:opacity-35 disabled:pointer-events-none cursor-pointer"
                        >
                          Apply
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <div className="grid grid-cols-2 gap-1.5">
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-[10px] text-neutral-500">Start Y</span>
                          <NumericValueInput
                            value={gradualStartY}
                            min={-300}
                            max={300}
                            step={1}
                            suffix="px"
                            ariaLabel="Gradual start Y offset"
                            className="w-[66px]"
                            onChange={setGradualStartY}
                          />
                        </div>
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-[10px] text-neutral-500">End Y</span>
                          <NumericValueInput
                            value={gradualEndY}
                            min={-300}
                            max={300}
                            step={1}
                            suffix="px"
                            ariaLabel="Gradual end Y offset"
                            className="w-[66px]"
                            onChange={setGradualEndY}
                          />
                        </div>
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-[10px] text-neutral-500">Start X</span>
                          <NumericValueInput
                            value={gradualStartX}
                            min={-300}
                            max={300}
                            step={1}
                            suffix="px"
                            ariaLabel="Gradual start X offset"
                            className="w-[66px]"
                            onChange={setGradualStartX}
                          />
                        </div>
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-[10px] text-neutral-500">End X</span>
                          <NumericValueInput
                            value={gradualEndX}
                            min={-300}
                            max={300}
                            step={1}
                            suffix="px"
                            ariaLabel="Gradual end X offset"
                            className="w-[66px]"
                            onChange={setGradualEndX}
                          />
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-1.5">
                        <div className="flex gap-1">
                          <button
                            type="button"
                            onClick={() => setGradualEasing("linear")}
                            className={`px-2 py-1 rounded text-[10px] font-medium border cursor-pointer ${
                              gradualEasing === "linear"
                                ? "bg-neutral-950 text-white border-neutral-950"
                                : "bg-white text-neutral-600 border-neutral-200"
                            }`}
                          >
                            Linear
                          </button>
                          <button
                            type="button"
                            onClick={() => setGradualEasing("smooth")}
                            className={`px-2 py-1 rounded text-[10px] font-medium border cursor-pointer ${
                              gradualEasing === "smooth"
                                ? "bg-neutral-950 text-white border-neutral-950"
                                : "bg-white text-neutral-600 border-neutral-200"
                            }`}
                          >
                            Smooth
                          </button>
                        </div>
                        <button
                          type="button"
                          disabled={validShiftParts.length === 0}
                          onClick={() =>
                            onOffsetPartsAcrossFrames(validShiftParts, shiftScope, {
                              dx: gradualEndX,
                              dy: gradualEndY,
                              startDx: gradualStartX,
                              startDy: gradualStartY,
                              mode: "gradual",
                              easing: gradualEasing,
                            })
                          }
                          className="flex-1 py-1 px-2 rounded bg-neutral-950 text-white text-[10px] font-medium hover:bg-neutral-800 disabled:opacity-35 disabled:pointer-events-none cursor-pointer"
                        >
                          Apply Across {shiftTargetFrameCount}f
                        </button>
                      </div>
                      <p className="text-[10px] text-neutral-500">
                        +Y moves down, -Y moves up cleanly across the frame range.
                      </p>
                    </div>
                  )}
                </div>
              )}
            </section>
          )}
        </div>
      )}

      {/* SPRITES LIBRARY TAB */}
      {tab === "library" && (
        <div className="flex-1 min-h-0 flex flex-col">
          <div className="px-3.5 py-2.5 border-b border-neutral-200 shrink-0 space-y-1.5">
            <span className="block text-[10px] font-semibold uppercase tracking-[0.04em] text-neutral-500">
              Part Category
            </span>
            <div className="grid grid-cols-4 gap-1">
              {spriteCategoryTabs.map((cat) => {
                const active = spriteCat === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => {
                      setSpriteCat(cat.id);
                      if (cat.id !== "shoes") onSelectPart(cat.id);
                    }}
                    className={`px-1 py-1.5 rounded text-[10px] font-medium transition-colors truncate cursor-pointer border ${
                      active
                        ? "bg-neutral-950 text-white border-neutral-950"
                        : "bg-white text-neutral-600 border-neutral-200 hover:text-neutral-950"
                    }`}
                  >
                    {cat.short}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto p-3 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-neutral-950">
                {spriteCategoryTabs.find((c) => c.id === spriteCat)?.label}
              </span>
              <span className="font-mono-num text-[11px] text-neutral-400">
                {thumbnails.length}
              </span>
            </div>

            {spriteCat === "eyes" && (
              <div className="space-y-2">
                <div className="grid grid-cols-3 gap-1 p-0.5 rounded-md bg-neutral-100 border border-neutral-200">
                  {(
                    [
                      { id: "all", label: "All" },
                      { id: "double", label: "Double" },
                      { id: "single", label: "Single" },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setEyesFilter(opt.id)}
                      className={`py-1 rounded text-[10px] font-medium transition-colors cursor-pointer ${
                        eyesFilter === opt.id
                          ? "bg-neutral-950 text-white"
                          : "text-neutral-600 hover:text-neutral-950"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                {pose && selectedCharacter && singleEyeSet.includes(pose.eyes.spriteIndex) && (
                  <div className="rounded-md bg-neutral-50 border border-neutral-200 p-2 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-medium text-neutral-700">
                        Single Eye Count
                      </span>
                      <div className="flex gap-1">
                        <button
                          type="button"
                          onClick={() =>
                            onUpdatePose(
                              selectedCharacter.id,
                              (p) => ({ ...p, eyes: { ...p.eyes, dualSingle: false } }),
                              true
                            )
                          }
                          className={`px-2 py-0.5 rounded text-[10px] font-medium border cursor-pointer ${
                            !pose.eyes.dualSingle
                              ? "bg-neutral-950 text-white border-neutral-950"
                              : "bg-white text-neutral-600 border-neutral-200"
                          }`}
                        >
                          1 Eye
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onUpdatePose(
                              selectedCharacter.id,
                              (p) => ({
                                ...p,
                                eyes: {
                                  ...p.eyes,
                                  dualSingle: true,
                                  spacing: p.eyes.spacing ?? 78,
                                },
                              }),
                              true
                            )
                          }
                          className={`px-2 py-0.5 rounded text-[10px] font-medium border cursor-pointer ${
                            pose.eyes.dualSingle
                              ? "bg-neutral-950 text-white border-neutral-950"
                              : "bg-white text-neutral-600 border-neutral-200"
                          }`}
                        >
                          2 Eyes
                        </button>
                      </div>
                    </div>
                    {pose.eyes.dualSingle && (
                      <div className="space-y-1.5">
                        <SliderRow
                          label="Eye Gap"
                          value={pose.eyes.spacing ?? 78}
                          min={36}
                          max={160}
                          onChange={(v) =>
                            onUpdatePose(selectedCharacter.id, (p) => ({
                              ...p,
                              eyes: { ...p.eyes, spacing: v },
                            }))
                          }
                        />
                        <button
                          type="button"
                          onClick={() =>
                            onUpdatePose(
                              selectedCharacter.id,
                              (p) => ({
                                ...p,
                                eyes: { ...p.eyes, mirrorPair: !p.eyes.mirrorPair },
                              }),
                              true
                            )
                          }
                          className={`w-full py-1 rounded text-[10px] font-medium border cursor-pointer ${
                            pose.eyes.mirrorPair
                              ? "bg-neutral-950 text-white border-neutral-950"
                              : "bg-white text-neutral-600 border-neutral-200"
                          }`}
                        >
                          {pose.eyes.mirrorPair ? "Mirror 2nd Eye: On" : "Mirror 2nd Eye: Off"}
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {spriteCat === "crossedArms" && pose && selectedCharacter && (
              <button
                type="button"
                onClick={() =>
                  onUpdatePose(
                    selectedCharacter.id,
                    (p) => ({
                      ...p,
                      crossedArms: { ...p.crossedArms, enabled: !p.crossedArms.enabled },
                    }),
                    true
                  )
                }
                className={`w-full py-1.5 rounded-md text-xs font-medium border cursor-pointer ${
                  pose.crossedArms.enabled
                    ? "bg-neutral-950 text-white border-neutral-950"
                    : "bg-white text-neutral-700 border-neutral-200 hover:border-neutral-400"
                }`}
              >
                {pose.crossedArms.enabled ? "Crossed Arms: On" : "Crossed Arms: Off"}
              </button>
            )}

            {spriteCat === "shoes" && pose && selectedCharacter && (
              <div className="rounded-md bg-neutral-50 border border-neutral-200 p-2.5 space-y-2">
                <button
                  type="button"
                  onClick={() =>
                    onUpdatePose(
                      selectedCharacter.id,
                      (p) => {
                        const defLeftX = isStan ? -86 : isKyle ? -71.5 : isKenny ? -81.8 : -154;
                        const defRightX = isStan ? 79 : isKyle ? 67.4 : isKenny ? 66.6 : 156;
                        const defLeftY = isStan ? -19.5 : isKyle ? -2.5 : isKenny ? 0.7 : -33;
                        const defRightY = isStan ? -19.3 : isKyle ? -2.3 : isKenny ? 0.7 : -33;
                        const defY = isStan ? -19.4 : isKyle ? -2.4 : isKenny ? 0.7 : -33;
                        return {
                          ...p,
                          frontShoes: {
                            enabled: !(p.frontShoes?.enabled ?? false),
                            leftX: p.frontShoes?.leftX ?? defLeftX,
                            leftY: p.frontShoes?.leftY ?? defLeftY,
                            rightX: p.frontShoes?.rightX ?? defRightX,
                            rightY: p.frontShoes?.rightY ?? defRightY,
                            y: p.frontShoes?.y ?? defY,
                            scale: p.frontShoes?.scale ?? 1.0,
                          },
                        };
                      },
                      true
                    )
                  }
                  className={`w-full py-1.5 rounded text-xs font-medium border cursor-pointer ${
                    pose.frontShoes?.enabled
                      ? "bg-neutral-950 text-white border-neutral-950"
                      : "bg-white text-neutral-700 border-neutral-200"
                  }`}
                >
                  {pose.frontShoes?.enabled ? "Sitting Shoes: On" : "Sitting Shoes: Off"}
                </button>
                {pose.frontShoes?.enabled && (
                  <div className="space-y-1.5 pt-1">
                    <SliderRow
                      label="Left X"
                      value={pose.frontShoes.leftX}
                      min={-240}
                      max={0}
                      onChange={(v) =>
                        onUpdatePose(selectedCharacter.id, (p) => ({
                          ...p,
                          frontShoes: { ...p.frontShoes!, leftX: v },
                        }))
                      }
                    />
                    <SliderRow
                      label="Right X"
                      value={pose.frontShoes.rightX}
                      min={0}
                      max={240}
                      onChange={(v) =>
                        onUpdatePose(selectedCharacter.id, (p) => ({
                          ...p,
                          frontShoes: { ...p.frontShoes!, rightX: v },
                        }))
                      }
                    />
                    <SliderRow
                      label="Shoe Y"
                      value={pose.frontShoes.y}
                      min={-120}
                      max={80}
                      onChange={(v) =>
                        onUpdatePose(selectedCharacter.id, (p) => ({
                          ...p,
                          frontShoes: { ...p.frontShoes!, y: v, leftY: v, rightY: v },
                        }))
                      }
                    />
                    <SliderRow
                      label="Scale"
                      value={pose.frontShoes.scale}
                      min={0.5}
                      max={1.6}
                      step={0.05}
                      suffix="x"
                      onChange={(v) =>
                        onUpdatePose(selectedCharacter.id, (p) => ({
                          ...p,
                          frontShoes: { ...p.frontShoes!, scale: v },
                        }))
                      }
                    />
                  </div>
                )}
              </div>
            )}

            <div className="grid grid-cols-3 gap-2">
              {thumbnails.map((thumb) => {
                const isActive = thumb.index === activeSpriteIndex;
                return (
                  <button
                    key={thumb.index}
                    type="button"
                    onClick={() => selectSprite(thumb.index)}
                    title={thumb.label}
                    className={`relative aspect-square rounded-md p-1.5 flex items-center justify-center transition-colors cursor-pointer border ${
                      isActive
                        ? "bg-neutral-100 border-neutral-950 ring-1 ring-neutral-950"
                        : "bg-neutral-50 border-neutral-200 hover:border-neutral-400"
                    }`}
                  >
                    <img
                      src={thumb.url}
                      alt={thumb.label}
                      className="max-w-full max-h-full object-contain pointer-events-none"
                      referrerPolicy="no-referrer"
                    />
                    <span className="absolute bottom-1 right-1 font-mono-num text-[9px] px-1 rounded bg-neutral-950/80 text-white">
                      {thumb.displayNumber}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* LAYERS TAB — manual character & part stacking */}
      {tab === "layers" && (
        <div className="flex-1 min-h-0 overflow-y-auto p-3.5 space-y-4">
          {characters.length > 1 && (
            <section className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-[11px] font-semibold uppercase tracking-[0.04em] text-neutral-500">
                  Characters
                </h2>
                <span className="text-[10px] text-neutral-400">
                  Top = in front
                </span>
              </div>
              <div className="space-y-1">
                {[...characters].reverse().map((ch, revIdx) => {
                  const isSel = ch.id === selectedCharacter?.id;
                  const isTop = revIdx === 0;
                  const isBottom = revIdx === characters.length - 1;
                  return (
                    <div
                      key={ch.id}
                      className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border text-xs transition-colors ${
                        isSel
                          ? "bg-neutral-950 text-white border-neutral-950"
                          : "bg-white text-neutral-800 border-neutral-200 hover:border-neutral-400"
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => onSelectCharacter(ch.id)}
                        className="flex-1 min-w-0 text-left font-medium truncate cursor-pointer"
                        title={ch.name}
                      >
                        {ch.name}
                      </button>
                      <button
                        type="button"
                        disabled={isTop}
                        onClick={() => onMoveCharacterLayer(ch.id, 1)}
                        className={`p-1 rounded transition-colors cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed ${
                          isSel ? "hover:bg-white/15" : "hover:bg-neutral-200"
                        }`}
                        title="Bring character forward"
                        aria-label={`Bring ${ch.name} forward`}
                      >
                        <ArrowUp className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        disabled={isBottom}
                        onClick={() => onMoveCharacterLayer(ch.id, -1)}
                        className={`p-1 rounded transition-colors cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed ${
                          isSel ? "hover:bg-white/15" : "hover:bg-neutral-200"
                        }`}
                        title="Send character backward"
                        aria-label={`Send ${ch.name} backward`}
                      >
                        <ArrowDown className="w-3 h-3" />
                      </button>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {selectedCharacter && pose ? (
            <section className={`space-y-2 ${characters.length > 1 ? "pt-3.5 border-t border-neutral-200" : ""}`}>
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <h2 className="text-[11px] font-semibold uppercase tracking-[0.04em] text-neutral-500 truncate">
                    {selectedCharacter.name} Stack
                  </h2>
                  <p className="text-[10px] text-neutral-400">
                    Top = in front · Bottom = behind
                  </p>
                </div>
                {pose.layerOrder && pose.layerOrder.length > 0 ? (
                  <button
                    type="button"
                    onClick={() =>
                      onUpdatePose(
                        selectedCharacter.id,
                        (p) => ({ ...p, layerOrder: undefined }),
                        true
                      )
                    }
                    className="inline-flex items-center gap-1 px-2 py-1 rounded border border-neutral-200 bg-white text-[10px] font-medium text-neutral-700 hover:border-neutral-400 hover:text-neutral-950 transition-colors cursor-pointer shrink-0"
                    title="Reset to automatic layering"
                  >
                    <RotateCcw className="w-2.5 h-2.5" />
                    Reset Auto
                  </button>
                ) : (
                  <span className="text-[10px] font-medium text-neutral-400 shrink-0">
                    Auto
                  </span>
                )}
              </div>

              <div className="space-y-1">
                {(() => {
                  const backToFront = resolveCharacterLayerOrder(charType, pose);
                  const displayOrder = [...backToFront].reverse();
                  return displayOrder.map((layerId, displayIdx) => {
                    const arrayIdx = backToFront.length - 1 - displayIdx;
                    const isTop = displayIdx === 0;
                    const isBottom = displayIdx === displayOrder.length - 1;
                    const partId = LAYER_TO_PART_ID[layerId];
                    const isSelectedPart =
                      selectedPart === partId ||
                      (layerId === "leftArm" && selectedPart === "leftHand") ||
                      (layerId === "rightArm" && selectedPart === "rightHand");
                    const isDraggingThis = draggingLayer === layerId;
                    const isDropTarget = dragOverLayer === layerId && draggingLayer !== layerId;

                    const isHiddenByCrossed =
                      (layerId === "leftArm" || layerId === "rightArm") &&
                      Boolean(pose.crossedArms?.enabled);

                    const isVisible = (() => {
                      if (layerId === "frontShoes") return Boolean(pose.frontShoes?.enabled);
                      if (layerId === "crossedArms") return Boolean(pose.crossedArms?.enabled);
                      if (layerId === "collar") return Boolean(pose.collar?.enabled);
                      if (layerId === "spatula") return Boolean(pose.spatula?.enabled);
                      if (layerId === "legs") return (pose.legs.opacity ?? 1) > 0;
                      if (layerId === "torso") return (pose.torso.opacity ?? 1) > 0;
                      if (layerId === "head") return (pose.head.opacity ?? 1) > 0;
                      if (layerId === "leftArm") {
                        return (pose.leftArm.opacity ?? 1) > 0 || (pose.leftHand.opacity ?? 1) > 0;
                      }
                      return (pose.rightArm.opacity ?? 1) > 0 || (pose.rightHand.opacity ?? 1) > 0;
                    })();

                    const toggleVisibility = () => {
                      onUpdatePose(
                        selectedCharacter.id,
                        (p) => {
                          if (layerId === "frontShoes") {
                            return {
                              ...p,
                              frontShoes: {
                                leftX: p.frontShoes?.leftX ?? -120,
                                rightX: p.frontShoes?.rightX ?? 120,
                                y: p.frontShoes?.y ?? -20,
                                scale: p.frontShoes?.scale ?? 1,
                                ...p.frontShoes,
                                enabled: !p.frontShoes?.enabled,
                              },
                            };
                          }
                          if (layerId === "crossedArms") {
                            return {
                              ...p,
                              crossedArms: {
                                ...p.crossedArms,
                                enabled: !p.crossedArms.enabled,
                              },
                            };
                          }
                          if (layerId === "collar" && p.collar) {
                            return {
                              ...p,
                              collar: { ...p.collar, enabled: !p.collar.enabled },
                            };
                          }
                          if (layerId === "spatula" && p.spatula) {
                            return {
                              ...p,
                              spatula: { ...p.spatula, enabled: !p.spatula.enabled },
                            };
                          }
                          if (layerId === "legs") {
                            return {
                              ...p,
                              legs: { ...p.legs, opacity: (p.legs.opacity ?? 1) > 0 ? 0 : 1 },
                            };
                          }
                          if (layerId === "torso") {
                            return {
                              ...p,
                              torso: { ...p.torso, opacity: (p.torso.opacity ?? 1) > 0 ? 0 : 1 },
                            };
                          }
                          if (layerId === "head") {
                            return {
                              ...p,
                              head: { ...p.head, opacity: (p.head.opacity ?? 1) > 0 ? 0 : 1 },
                            };
                          }
                          if (layerId === "leftArm") {
                            const nextOp =
                              (p.leftArm.opacity ?? 1) > 0 || (p.leftHand.opacity ?? 1) > 0 ? 0 : 1;
                            return {
                              ...p,
                              leftArm: { ...p.leftArm, opacity: nextOp },
                              leftHand: { ...p.leftHand, opacity: nextOp },
                            };
                          }
                          const nextOp =
                            (p.rightArm.opacity ?? 1) > 0 || (p.rightHand.opacity ?? 1) > 0 ? 0 : 1;
                          return {
                            ...p,
                            rightArm: { ...p.rightArm, opacity: nextOp },
                            rightHand: { ...p.rightHand, opacity: nextOp },
                          };
                        },
                        true
                      );
                    };

                    return (
                      <div
                        key={layerId}
                        draggable
                        onDragStart={(e) => {
                          setDraggingLayer(layerId);
                          e.dataTransfer.effectAllowed = "move";
                          e.dataTransfer.setData("text/plain", layerId);
                        }}
                        onDragOver={(e) => {
                          e.preventDefault();
                          e.dataTransfer.dropEffect = "move";
                          if (dragOverLayer !== layerId) setDragOverLayer(layerId);
                        }}
                        onDragLeave={() => {
                          if (dragOverLayer === layerId) setDragOverLayer(null);
                        }}
                        onDrop={(e) => {
                          e.preventDefault();
                          const sourceId = (draggingLayer ??
                            e.dataTransfer.getData("text/plain")) as CharacterLayerId;
                          setDraggingLayer(null);
                          setDragOverLayer(null);
                          if (!sourceId || sourceId === layerId) return;
                          onUpdatePose(
                            selectedCharacter.id,
                            (p) => {
                              const current = resolveCharacterLayerOrder(charType, p);
                              const fromIdx = current.indexOf(sourceId);
                              const toIdx = current.indexOf(layerId);
                              if (fromIdx === -1 || toIdx === -1) return p;
                              return applyCustomLayerOrder(
                                p,
                                reorderLayerArray(current, fromIdx, toIdx)
                              );
                            },
                            true
                          );
                        }}
                        onDragEnd={() => {
                          setDraggingLayer(null);
                          setDragOverLayer(null);
                        }}
                        className={`flex items-center gap-1 px-1.5 py-1.5 rounded-md border transition-colors ${
                          isSelectedPart
                            ? "bg-neutral-950 text-white border-neutral-950"
                            : "bg-white text-neutral-800 border-neutral-200 hover:border-neutral-400"
                        } ${isDraggingThis ? "opacity-45" : ""} ${
                          isDropTarget ? "ring-2 ring-neutral-950 ring-offset-1" : ""
                        }`}
                      >
                        <span
                          className={`p-0.5 cursor-grab active:cursor-grabbing shrink-0 ${
                            isSelectedPart ? "text-white/60" : "text-neutral-400"
                          }`}
                          title="Drag to reorder"
                        >
                          <GripVertical className="w-3.5 h-3.5" />
                        </span>

                        <button
                          type="button"
                          onClick={() => onSelectPart(partId)}
                          className="flex-1 min-w-0 text-left cursor-pointer"
                          title={`Select ${CHARACTER_LAYER_LABELS[layerId]}`}
                        >
                          <div
                            className={`text-[11px] font-medium truncate ${
                              !isVisible || isHiddenByCrossed ? "opacity-55" : ""
                            }`}
                          >
                            {CHARACTER_LAYER_LABELS[layerId]}
                          </div>
                          {isHiddenByCrossed ? (
                            <div
                              className={`text-[9px] leading-tight truncate ${
                                isSelectedPart ? "text-white/60" : "text-neutral-400"
                              }`}
                            >
                              Hidden by crossed arms
                            </div>
                          ) : !isVisible ? (
                            <div
                              className={`text-[9px] leading-tight truncate ${
                                isSelectedPart ? "text-white/60" : "text-neutral-400"
                              }`}
                            >
                              Hidden
                            </div>
                          ) : null}
                        </button>

                        <button
                          type="button"
                          onClick={toggleVisibility}
                          className={`p-1 rounded transition-colors cursor-pointer shrink-0 ${
                            isSelectedPart
                              ? "text-white/80 hover:bg-white/15 hover:text-white"
                              : "text-neutral-500 hover:bg-neutral-100 hover:text-neutral-950"
                          }`}
                          title={isVisible ? "Hide layer" : "Show layer"}
                          aria-label={`${isVisible ? "Hide" : "Show"} ${CHARACTER_LAYER_LABELS[layerId]}`}
                        >
                          {isVisible ? (
                            <Eye className="w-3 h-3" />
                          ) : (
                            <EyeOff className="w-3 h-3 opacity-60" />
                          )}
                        </button>

                        <button
                          type="button"
                          disabled={isTop}
                          onClick={() =>
                            onUpdatePose(
                              selectedCharacter.id,
                              (p) => {
                                const cur = resolveCharacterLayerOrder(charType, p);
                                return applyCustomLayerOrder(
                                  p,
                                  reorderLayerArray(cur, cur.indexOf(layerId), cur.length - 1)
                                );
                              },
                              true
                            )
                          }
                          className={`p-1 rounded transition-colors cursor-pointer shrink-0 disabled:opacity-25 disabled:cursor-not-allowed ${
                            isSelectedPart ? "hover:bg-white/15" : "hover:bg-neutral-100"
                          }`}
                          title="Bring to front"
                          aria-label={`Bring ${CHARACTER_LAYER_LABELS[layerId]} to front`}
                        >
                          <ArrowUpToLine className="w-3 h-3" />
                        </button>

                        <button
                          type="button"
                          disabled={isTop}
                          onClick={() =>
                            onUpdatePose(
                              selectedCharacter.id,
                              (p) => {
                                const cur = resolveCharacterLayerOrder(charType, p);
                                return applyCustomLayerOrder(p, moveLayerStep(cur, layerId, 1));
                              },
                              true
                            )
                          }
                          className={`p-1 rounded transition-colors cursor-pointer shrink-0 disabled:opacity-25 disabled:cursor-not-allowed ${
                            isSelectedPart ? "hover:bg-white/15" : "hover:bg-neutral-100"
                          }`}
                          title="Bring forward"
                          aria-label={`Bring ${CHARACTER_LAYER_LABELS[layerId]} forward`}
                        >
                          <ArrowUp className="w-3 h-3" />
                        </button>

                        <button
                          type="button"
                          disabled={isBottom}
                          onClick={() =>
                            onUpdatePose(
                              selectedCharacter.id,
                              (p) => {
                                const cur = resolveCharacterLayerOrder(charType, p);
                                return applyCustomLayerOrder(p, moveLayerStep(cur, layerId, -1));
                              },
                              true
                            )
                          }
                          className={`p-1 rounded transition-colors cursor-pointer shrink-0 disabled:opacity-25 disabled:cursor-not-allowed ${
                            isSelectedPart ? "hover:bg-white/15" : "hover:bg-neutral-100"
                          }`}
                          title="Send backward"
                          aria-label={`Send ${CHARACTER_LAYER_LABELS[layerId]} backward`}
                        >
                          <ArrowDown className="w-3 h-3" />
                        </button>

                        <button
                          type="button"
                          disabled={isBottom}
                          onClick={() =>
                            onUpdatePose(
                              selectedCharacter.id,
                              (p) => {
                                const cur = resolveCharacterLayerOrder(charType, p);
                                return applyCustomLayerOrder(
                                  p,
                                  reorderLayerArray(cur, cur.indexOf(layerId), 0)
                                );
                              },
                              true
                            )
                          }
                          className={`p-1 rounded transition-colors cursor-pointer shrink-0 disabled:opacity-25 disabled:cursor-not-allowed ${
                            isSelectedPart ? "hover:bg-white/15" : "hover:bg-neutral-100"
                          }`}
                          title="Send to back"
                          aria-label={`Send ${CHARACTER_LAYER_LABELS[layerId]} to back`}
                        >
                          <ArrowDownToLine className="w-3 h-3" />
                        </button>

                        <span className="sr-only">{arrayIdx + 1}</span>
                      </div>
                    );
                  });
                })()}
              </div>
            </section>
          ) : (
            <p className="text-xs text-neutral-500">
              Select a character to arrange layers.
            </p>
          )}
        </div>
      )}

      {/* SCENE TAB — cleanly grouped by Project, Cast, Backdrop, Props, Reference Video, Camera & Lighting */}
      {tab === "scene" && (
        <div className="flex-1 min-h-0 overflow-y-auto p-3.5 space-y-4">
          {/* 1. Project */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="project-name-input"
                className="block text-[11px] font-semibold uppercase tracking-[0.04em] text-neutral-500"
              >
                Project
              </label>
              {onOpenStoragePanel && (
                <button
                  type="button"
                  onClick={onOpenStoragePanel}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-neutral-500 hover:text-neutral-950 cursor-pointer"
                >
                  <HardDrive className="w-3 h-3" />
                  Storage
                </button>
              )}
            </div>
            <input
              id="project-name-input"
              type="text"
              value={projectName}
              onChange={(e) => onChangeProjectName(e.target.value)}
              className="w-full px-3 py-1.5 rounded-md text-xs font-medium bg-white text-neutral-950 border border-neutral-200 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-neutral-950"
              placeholder="My Cutout Skit"
            />
          </div>

          <div className="h-px bg-neutral-200" />

          {/* 2. Characters & Size */}
          <div>
            <div className="flex items-center justify-between gap-2 mb-2">
              <h2 className="text-[11px] font-semibold uppercase tracking-[0.04em] text-neutral-500">
                Cast ({characters.length})
              </h2>
              <div ref={addCharMenuRef} className="relative">
                <button
                  type="button"
                  onClick={() => setShowAddCharMenu((open) => !open)}
                  aria-haspopup="menu"
                  aria-expanded={showAddCharMenu}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-medium bg-neutral-950 text-white hover:bg-neutral-800 transition-colors duration-150 cursor-pointer"
                >
                  <Plus className="w-3 h-3" />
                  <span>Add Character</span>
                  <ChevronDown
                    className={`w-3 h-3 transition-transform duration-150 ${
                      showAddCharMenu ? "rotate-180" : ""
                    }`}
                  />
                </button>
                {showAddCharMenu && (
                  <div
                    role="menu"
                    aria-label="Add character"
                    className="absolute right-0 top-full mt-1.5 w-52 rounded-lg border border-neutral-200 bg-white shadow-lg py-1 z-30"
                  >
                    {(["cartman", "stan", "kyle", "kenny", "chef"] as CharacterId[]).map((id) => ({
                      id,
                      fullName: CHARACTER_FULL_NAMES[id],
                    })).map((entry) => (
                      <button
                        key={entry.id}
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          onAddCharacter(entry.id);
                          setShowAddCharMenu(false);
                        }}
                        className="w-full flex items-center gap-2 px-3 py-1.5 text-left text-xs font-medium text-neutral-800 hover:bg-neutral-950 hover:text-white transition-colors duration-100 cursor-pointer"
                      >
                        <Plus className="w-3 h-3 shrink-0 opacity-70" />
                        <span className="truncate">{entry.fullName}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
            <div className="space-y-1.5">
              {characters.map((ch, chIdx) => {
                const isSel = ch.id === selectedCharacter?.id;
                const isEditing = editingCharId === ch.id;
                return (
                  <div
                    key={ch.id}
                    className={`flex items-center justify-between gap-1 px-2.5 py-1.5 rounded-md border transition-colors duration-150 ${
                      isSel
                        ? "bg-neutral-950 text-white border-neutral-950"
                        : "bg-white text-neutral-700 border-neutral-200"
                    }`}
                  >
                    {isEditing ? (
                      <>
                        <input
                          type="text"
                          value={editingCharName}
                          autoFocus
                          onFocus={(e) => e.currentTarget.select()}
                          onChange={(e) => setEditingCharName(e.target.value)}
                          onBlur={() => commitRenameChar(ch.id)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              commitRenameChar(ch.id);
                            } else if (e.key === "Escape") {
                              e.preventDefault();
                              cancelRenameChar();
                            }
                          }}
                          aria-label="Rename rig"
                          className={`flex-1 min-w-0 text-xs font-medium px-1.5 py-0.5 rounded border outline-none ${
                            isSel
                              ? "bg-white text-neutral-950 border-white/60"
                              : "bg-neutral-50 text-neutral-950 border-neutral-300 focus:border-neutral-950"
                          }`}
                        />
                        <button
                          type="button"
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => commitRenameChar(ch.id)}
                          className={`p-1 cursor-pointer ${
                            isSel
                              ? "text-white hover:text-white/80"
                              : "text-neutral-700 hover:text-neutral-950"
                          }`}
                          title="Save name"
                        >
                          <Check className="w-3.5 h-3.5" />
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => onSelectCharacter(ch.id)}
                          onDoubleClick={() => startRenameChar(ch.id, ch.name)}
                          className="flex-1 min-w-0 text-left text-xs font-medium truncate cursor-pointer pl-0.5"
                          title="Click to select, double-click to rename"
                        >
                          {ch.name}
                        </button>
                        {characters.length > 1 && (
                          <>
                            <button
                              type="button"
                              disabled={chIdx === characters.length - 1}
                              onClick={() => onMoveCharacterLayer(ch.id, 1)}
                              className={`p-0.5 cursor-pointer disabled:opacity-25 ${
                                isSel
                                  ? "text-white/75 hover:text-white"
                                  : "text-neutral-400 hover:text-neutral-950"
                              }`}
                              title="Bring forward (in front)"
                            >
                              <ArrowUp className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              disabled={chIdx === 0}
                              onClick={() => onMoveCharacterLayer(ch.id, -1)}
                              className={`p-0.5 cursor-pointer disabled:opacity-25 ${
                                isSel
                                  ? "text-white/75 hover:text-white"
                                  : "text-neutral-400 hover:text-neutral-950"
                              }`}
                              title="Send backward (behind)"
                            >
                              <ArrowDown className="w-3 h-3" />
                            </button>
                          </>
                        )}
                        {Math.abs(ch.pose.scale - 1) >= 0.01 && (
                          <span
                            className={`font-mono-num text-[10px] px-1 rounded ${
                              isSel ? "text-white/75" : "text-neutral-400"
                            }`}
                          >
                            {ch.pose.scale.toFixed(2)}x
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={() => startRenameChar(ch.id, ch.name)}
                          className={`p-1 cursor-pointer ${
                            isSel
                              ? "text-white/75 hover:text-white"
                              : "text-neutral-400 hover:text-neutral-950"
                          }`}
                          title="Rename rig"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onToggleLockCharacter(ch.id)}
                          className={`p-1 cursor-pointer ${
                            isSel
                              ? "text-white/80 hover:text-white"
                              : "text-neutral-400 hover:text-neutral-950"
                          }`}
                          title={ch.locked ? "Unlock character" : "Lock character"}
                        >
                          {ch.locked ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
                        </button>
                        {characters.length > 1 && (
                          <button
                            type="button"
                            onClick={() => onDeleteCharacter(ch.id)}
                            className={`p-1 cursor-pointer ${
                              isSel
                                ? "text-white/70 hover:text-white"
                                : "text-neutral-400 hover:text-neutral-950"
                            }`}
                            title="Remove character"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </>
                    )}
                  </div>
                );
              })}
            </div>

            {selectedCharacter && pose && (
              <div className="mt-2.5 pt-2.5 border-t border-neutral-100 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-neutral-500">
                    Size
                  </span>
                  <div className="flex items-center gap-1">
                    <div className="flex items-center gap-0.5 p-0.5 rounded-md bg-neutral-100 border border-neutral-200">
                      <button
                        type="button"
                        onClick={() => setScaleScope("one")}
                        className={`px-1.5 py-0.5 rounded text-[10px] font-medium cursor-pointer transition-colors duration-150 ${
                          scaleScope === "one"
                            ? "bg-neutral-950 text-white"
                            : "text-neutral-600 hover:text-neutral-950"
                        }`}
                      >
                        Selected
                      </button>
                      <button
                        type="button"
                        onClick={() => setScaleScope("all")}
                        className={`px-1.5 py-0.5 rounded text-[10px] font-medium cursor-pointer transition-colors duration-150 ${
                          scaleScope === "all"
                            ? "bg-neutral-950 text-white"
                            : "text-neutral-600 hover:text-neutral-950"
                        }`}
                      >
                        All
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => onResetCharacterScales(scaleScope, scaleAllFrames)}
                      className="text-[11px] font-medium text-neutral-500 hover:text-neutral-950 underline pl-1 cursor-pointer"
                    >
                      Reset
                    </button>
                  </div>
                </div>
                <SliderRow
                  label={scaleScope === "all" ? "Scale All" : selectedCharacter.name}
                  value={pose.scale}
                  min={0.25}
                  max={2.5}
                  step={0.05}
                  suffix="x"
                  onChange={(v) =>
                    scaleScope === "all"
                      ? onScaleAllCharacters(v, scaleAllFrames)
                      : onScaleCharacter(selectedCharacter.id, v)
                  }
                />
                {scaleScope === "all" && (
                  <label className="flex items-center gap-1.5 text-[11px] text-neutral-600 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={scaleAllFrames}
                      onChange={(e) => setScaleAllFrames(e.target.checked)}
                      className="accent-neutral-950 cursor-pointer"
                    />
                    Apply across all frames
                  </label>
                )}
              </div>
            )}
          </div>

          <div className="h-px bg-neutral-200" />

          {/* 3. Backdrop */}
          <div className="space-y-2.5">
            <h2 className="text-[11px] font-semibold uppercase tracking-[0.04em] text-neutral-500">
              Backdrop
            </h2>
            <div className="grid grid-cols-2 gap-1.5">
              {BACKDROP_OPTIONS.map((b) => (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => onChangeBackdrop(b.id)}
                  className={`px-2.5 py-1.5 rounded-md text-xs font-medium border transition-colors duration-150 cursor-pointer text-left truncate ${
                    backdrop === b.id
                      ? "bg-neutral-950 text-white border-neutral-950"
                      : "bg-white text-neutral-700 border-neutral-200 hover:border-neutral-400"
                  }`}
                >
                  {b.label}
                </button>
              ))}
            </div>
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) onUploadBackdrop(file);
                e.target.value = "";
              }}
            />
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium bg-white text-neutral-800 border border-neutral-200 hover:border-neutral-950 transition-colors duration-150 cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              {hasCustomBackdrop ? "Replace Background" : "Upload Background"}
            </button>

            {hasCustomBackdrop && (
              <div className="rounded-md bg-neutral-50 border border-neutral-200 overflow-hidden">
                <div className="flex items-center justify-between gap-2 px-2.5 py-2">
                  <button
                    type="button"
                    onClick={() => setShowBackdropAdjust((v) => !v)}
                    className="flex items-center gap-1 text-[11px] font-semibold text-neutral-700 hover:text-neutral-950 cursor-pointer"
                  >
                    {showBackdropAdjust ? (
                      <ChevronDown className="w-3.5 h-3.5" />
                    ) : (
                      <ChevronRight className="w-3.5 h-3.5" />
                    )}
                    Fit &amp; Crop
                  </button>
                  <div className="flex items-center gap-2">
                    {backdrop !== "custom" && (
                      <button
                        type="button"
                        onClick={() => onChangeBackdrop("custom")}
                        className="text-[11px] font-medium text-neutral-950 underline cursor-pointer"
                      >
                        Use Image
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={onResetBackdropTransform}
                      className="text-[11px] font-medium text-neutral-500 hover:text-neutral-950 underline cursor-pointer"
                    >
                      Reset
                    </button>
                  </div>
                </div>
                {showBackdropAdjust && (
                  <div className="px-2.5 pb-2.5 pt-1 border-t border-neutral-200/80 space-y-2">
                    <SliderRow
                      label="Scale"
                      value={backdropTransform.scale}
                      min={0.2}
                      max={4.0}
                      step={0.05}
                      suffix="x"
                      onChange={(v) => onChangeBackdropTransform({ scale: v })}
                    />
                    <SliderRow
                      label="Move X"
                      value={backdropTransform.offsetX}
                      min={-800}
                      max={800}
                      onChange={(v) => onChangeBackdropTransform({ offsetX: v })}
                    />
                    <SliderRow
                      label="Move Y"
                      value={backdropTransform.offsetY}
                      min={-500}
                      max={500}
                      onChange={(v) => onChangeBackdropTransform({ offsetY: v })}
                    />
                    <div className="pt-1.5 border-t border-neutral-200 space-y-2">
                      <SliderRow
                        label="Crop Top"
                        value={Math.round(backdropTransform.cropTop * 100)}
                        min={0}
                        max={45}
                        suffix="%"
                        onChange={(v) => onChangeBackdropTransform({ cropTop: v / 100 })}
                      />
                      <SliderRow
                        label="Crop Btm"
                        value={Math.round(backdropTransform.cropBottom * 100)}
                        min={0}
                        max={45}
                        suffix="%"
                        onChange={(v) => onChangeBackdropTransform({ cropBottom: v / 100 })}
                      />
                      <SliderRow
                        label="Crop Left"
                        value={Math.round(backdropTransform.cropLeft * 100)}
                        min={0}
                        max={45}
                        suffix="%"
                        onChange={(v) => onChangeBackdropTransform({ cropLeft: v / 100 })}
                      />
                      <SliderRow
                        label="Crop Right"
                        value={Math.round(backdropTransform.cropRight * 100)}
                        min={0}
                        max={45}
                        suffix="%"
                        onChange={(v) => onChangeBackdropTransform({ cropRight: v / 100 })}
                      />
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Custom Vector Backgrounds */}
            {onCreateCustomAsset && (
              <div className="pt-1.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-neutral-500">
                    Vector Backgrounds
                  </span>
                  <button
                    type="button"
                    onClick={() => onCreateCustomAsset("background")}
                    className="inline-flex items-center gap-1 h-7 px-2.5 rounded-md bg-neutral-950 text-white text-[11px] font-medium hover:bg-neutral-800 cursor-pointer whitespace-nowrap"
                  >
                    <Plus className="w-3 h-3" />
                    Draw BG
                  </button>
                </div>
                {customAssets.filter((a) => a.kind === "background").length === 0 ? (
                  <p className="text-[11px] text-neutral-400 leading-relaxed">
                    Draw custom vector backgrounds with tracing references and paper textures.
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {customAssets
                      .filter((a) => a.kind === "background")
                      .map((bg) => {
                        const isActive =
                          backdrop === "custom-asset" && customBackdropAssetId === bg.id;
                        void assetThumbTick;
                        const thumbUrl = getAssetThumbnailUrl(bg, 112);
                        return (
                          <div
                            key={bg.id}
                            className={`flex items-center gap-2 p-1.5 rounded-md border transition-colors ${
                              isActive
                                ? "border-neutral-950 bg-neutral-50"
                                : "border-neutral-200 bg-white hover:border-neutral-400"
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => onSelectCustomBackdropAsset?.(bg.id)}
                              className="flex-1 min-w-0 flex items-center gap-2 text-left cursor-pointer"
                              title="Use as stage backdrop"
                            >
                              <img
                                src={thumbUrl}
                                alt={bg.name}
                                className="w-12 h-7 rounded-sm border border-neutral-200 object-cover bg-white shrink-0"
                              />
                              <span className="text-[12px] font-medium text-neutral-900 truncate">
                                {bg.name}
                              </span>
                              {(bg.qualityPreset ?? "standard") !== "standard" && (
                                <span className="text-[9px] font-semibold uppercase tracking-wide px-1 py-0.5 rounded bg-neutral-100 text-neutral-600 border border-neutral-200 shrink-0">
                                  {getAssetQualityPreset(bg.qualityPreset).shortLabel}
                                </span>
                              )}
                            </button>
                            <div className="flex items-center gap-0.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => onEditCustomAsset?.(bg.id)}
                                title="Edit background"
                                aria-label={`Edit ${bg.name}`}
                                className="w-6 h-6 inline-flex items-center justify-center rounded-md text-neutral-500 hover:text-neutral-950 hover:bg-neutral-100 cursor-pointer"
                              >
                                <Pencil className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() => onDuplicateCustomAsset?.(bg.id)}
                                title="Duplicate background"
                                aria-label={`Duplicate ${bg.name}`}
                                className="w-6 h-6 inline-flex items-center justify-center rounded-md text-neutral-500 hover:text-neutral-950 hover:bg-neutral-100 cursor-pointer"
                              >
                                <Copy className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() => onDeleteCustomAsset?.(bg.id)}
                                title="Delete background"
                                aria-label={`Delete ${bg.name}`}
                                className="w-6 h-6 inline-flex items-center justify-center rounded-md text-neutral-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                  </div>
                )}

                {/* Active Vector Background Quality Preset */}
                {backdrop === "custom-asset" &&
                  customBackdropAssetId &&
                  onChangeCustomAssetQuality &&
                  (() => {
                    const activeBg = customAssets.find(
                      (a) => a.id === customBackdropAssetId && a.kind === "background"
                    );
                    if (!activeBg) return null;
                    const activeQ = activeBg.qualityPreset ?? "standard";
                    const activeDims = getAssetRenderDimensions(activeBg);
                    return (
                      <div className="pt-2 border-t border-neutral-100 space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-medium text-neutral-600">
                            Quality
                          </span>
                          <span className="text-[10px] font-mono-num text-neutral-400">
                            {activeDims.width}×{activeDims.height}
                          </span>
                        </div>
                        <div className="grid grid-cols-4 gap-1">
                          {ASSET_QUALITY_PRESETS.map((preset) => {
                            const dims = getAssetRenderDimensions({
                              kind: activeBg.kind,
                              width: activeBg.width,
                              height: activeBg.height,
                              qualityPreset: preset.id,
                            });
                            return (
                              <button
                                key={preset.id}
                                type="button"
                                onClick={() =>
                                  onChangeCustomAssetQuality(activeBg.id, preset.id)
                                }
                                title={`${preset.label} (${dims.width}×${dims.height}) — ${preset.description}`}
                                className={`h-6 rounded border text-[10px] font-medium cursor-pointer transition-colors ${
                                  activeQ === preset.id
                                    ? "bg-neutral-950 text-white border-neutral-950"
                                    : "bg-white text-neutral-700 border-neutral-200 hover:border-neutral-400"
                                }`}
                              >
                                {preset.shortLabel}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })()}
              </div>
            )}
          </div>

          {/* 3b. Custom Vector Props */}
          {onCreateCustomAsset && (
            <>
              <div className="h-px bg-neutral-200" />
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-[11px] font-semibold uppercase tracking-[0.04em] text-neutral-500">
                    Vector Props
                  </h2>
                  <button
                    type="button"
                    onClick={() => onCreateCustomAsset("prop")}
                    className="inline-flex items-center gap-1 h-7 px-2.5 rounded-md bg-neutral-950 text-white text-[11px] font-medium hover:bg-neutral-800 cursor-pointer whitespace-nowrap"
                  >
                    <Plus className="w-3 h-3" />
                    Draw Prop
                  </button>
                </div>

                {/* Prop Library */}
                {customAssets.filter((a) => a.kind === "prop").length === 0 ? (
                  <p className="text-[11px] text-neutral-400 leading-relaxed">
                    Draw vector props to place, scale, and re-edit across your frames.
                  </p>
                ) : (
                  <div className="grid grid-cols-2 gap-2">
                    {customAssets
                      .filter((a) => a.kind === "prop")
                      .map((asset) => {
                        void assetThumbTick;
                        const thumbUrl = getAssetThumbnailUrl(asset, 96);
                        return (
                          <div
                            key={asset.id}
                            className="rounded-md border border-neutral-200 bg-white p-1.5 flex flex-col gap-1.5 hover:border-neutral-400 transition-colors"
                          >
                            <button
                              type="button"
                              onClick={() => onAddPropToStage?.(asset.id)}
                              className="w-full aspect-square rounded bg-neutral-50 overflow-hidden flex items-center justify-center cursor-pointer"
                              title={`Add "${asset.name}" to current frame`}
                            >
                              <img
                                src={thumbUrl}
                                alt={asset.name}
                                className="w-full h-full object-contain p-1.5"
                              />
                            </button>
                            <div className="flex items-center justify-between gap-1 px-0.5">
                              <span className="text-[11px] font-medium text-neutral-800 truncate">
                                {asset.name}
                              </span>
                              {(asset.qualityPreset ?? "standard") !== "standard" && (
                                <span className="text-[9px] font-semibold uppercase tracking-wide px-1 py-0.5 rounded bg-neutral-100 text-neutral-600 border border-neutral-200 shrink-0">
                                  {getAssetQualityPreset(asset.qualityPreset).shortLabel}
                                </span>
                              )}
                            </div>
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => onAddPropToStage?.(asset.id)}
                                className="flex-1 h-6 rounded-md bg-neutral-950 text-white text-[10px] font-medium hover:bg-neutral-800 cursor-pointer"
                              >
                                Add
                              </button>
                              <button
                                type="button"
                                onClick={() => onEditCustomAsset?.(asset.id)}
                                title="Re-edit prop vectors & textures"
                                aria-label={`Edit ${asset.name}`}
                                className="w-6 h-6 inline-flex items-center justify-center rounded-md border border-neutral-200 text-neutral-600 hover:border-neutral-950 cursor-pointer"
                              >
                                <Pencil className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() => onDuplicateCustomAsset?.(asset.id)}
                                title="Duplicate prop"
                                aria-label={`Duplicate ${asset.name}`}
                                className="w-6 h-6 inline-flex items-center justify-center rounded-md border border-neutral-200 text-neutral-600 hover:border-neutral-950 cursor-pointer"
                              >
                                <Copy className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() => onDeleteCustomAsset?.(asset.id)}
                                title="Delete prop"
                                aria-label={`Delete ${asset.name}`}
                                className="w-6 h-6 inline-flex items-center justify-center rounded-md border border-neutral-200 text-neutral-400 hover:text-red-600 hover:border-red-300 cursor-pointer"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                  </div>
                )}

                {/* Props placed on current frame */}
                {frameProps.length > 0 && (
                  <div className="space-y-1.5 pt-2">
                    <div className="text-[11px] font-semibold text-neutral-500">
                      On This Frame{" "}
                      <span className="font-mono-num text-neutral-400">
                        ({frameProps.length})
                      </span>
                    </div>
                    <div className="space-y-1">
                      {[...frameProps].reverse().map((prop, revIdx) => {
                        const idx = frameProps.length - 1 - revIdx;
                        const isSel = prop.id === selectedPropId;
                        return (
                          <div
                            key={prop.id}
                            className={`flex items-center gap-1.5 px-2 py-1.5 rounded-md border text-[12px] transition-colors ${
                              isSel
                                ? "bg-neutral-950 text-white border-neutral-950"
                                : "bg-white text-neutral-800 border-neutral-200 hover:border-neutral-400"
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => onSelectProp?.(prop.id)}
                              className="flex-1 min-w-0 text-left truncate font-medium cursor-pointer"
                            >
                              {prop.name}
                            </button>
                            <span
                              className={`text-[10px] shrink-0 ${
                                isSel ? "text-neutral-300" : "text-neutral-400"
                              }`}
                            >
                              {prop.attachedTo
                                ? prop.attachedTo.hand === "leftHand"
                                  ? "L Hand"
                                  : "R Hand"
                                : prop.layer === "behind"
                                ? "Behind"
                                : "Front"}
                            </span>
                            <button
                              type="button"
                              disabled={idx === frameProps.length - 1}
                              onClick={() => onMovePropOrder?.(prop.id, 1)}
                              aria-label="Bring prop forward"
                              className="p-0.5 rounded opacity-70 hover:opacity-100 disabled:opacity-20 cursor-pointer"
                            >
                              <ArrowUp className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              disabled={idx === 0}
                              onClick={() => onMovePropOrder?.(prop.id, -1)}
                              aria-label="Send prop backward"
                              className="p-0.5 rounded opacity-70 hover:opacity-100 disabled:opacity-20 cursor-pointer"
                            >
                              <ArrowDown className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onDeleteProp?.(prop.id)}
                              aria-label={`Remove ${prop.name}`}
                              className="p-0.5 rounded opacity-70 hover:opacity-100 hover:text-red-400 cursor-pointer"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </div>
                        );
                      })}
                    </div>

                    {/* Selected Prop Transform / Scale Controls */}
                    {(() => {
                      const selProp = frameProps.find((p) => p.id === selectedPropId);
                      if (!selProp || !onUpdateProp) return null;
                      return (
                        <div className="pt-2.5 mt-1 border-t border-neutral-100 space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[12px] font-semibold text-neutral-900 truncate">
                              {selProp.name}
                            </span>
                            <button
                              type="button"
                              onClick={() => onEditCustomAsset?.(selProp.assetId)}
                              className="inline-flex items-center gap-1 h-6 px-2 rounded-md border border-neutral-200 bg-white text-[11px] font-medium text-neutral-700 hover:border-neutral-950 cursor-pointer shrink-0"
                            >
                              <Pencil className="w-3 h-3" />
                              Re-edit
                            </button>
                          </div>
                          {onChangeCustomAssetQuality &&
                            (() => {
                              const srcAsset = customAssets.find(
                                (a) => a.id === selProp.assetId
                              );
                              if (!srcAsset) return null;
                              const activeQ = srcAsset.qualityPreset ?? "standard";
                              const activeDims = getAssetRenderDimensions(srcAsset);
                              return (
                                <div className="space-y-1">
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="text-[11px] font-medium text-neutral-600">
                                      Quality
                                    </span>
                                    <span className="text-[10px] font-mono-num text-neutral-400">
                                      {activeDims.width}×{activeDims.height}
                                    </span>
                                  </div>
                                  <div className="grid grid-cols-4 gap-1">
                                    {ASSET_QUALITY_PRESETS.map((preset) => {
                                      const dims = getAssetRenderDimensions({
                                        kind: srcAsset.kind,
                                        width: srcAsset.width,
                                        height: srcAsset.height,
                                        qualityPreset: preset.id,
                                      });
                                      return (
                                        <button
                                          key={preset.id}
                                          type="button"
                                          onClick={() =>
                                            onChangeCustomAssetQuality(
                                              srcAsset.id,
                                              preset.id
                                            )
                                          }
                                          title={`${preset.label} (${dims.width}×${dims.height}) — ${preset.description}`}
                                          className={`h-6 rounded border text-[10px] font-medium cursor-pointer transition-colors ${
                                            activeQ === preset.id
                                              ? "bg-neutral-950 text-white border-neutral-950"
                                              : "bg-white text-neutral-700 border-neutral-200 hover:border-neutral-400"
                                          }`}
                                        >
                                          {preset.shortLabel}
                                        </button>
                                      );
                                    })}
                                  </div>
                                </div>
                              );
                            })()}
                          <SliderRow
                            label="Scale"
                            value={Number(selProp.scale.toFixed(2))}
                            min={0.05}
                            max={4}
                            step={0.05}
                            suffix="x"
                            onChange={(v) =>
                              onUpdateProp(selProp.id, (p) => ({ ...p, scale: v }), false)
                            }
                          />
                          <SliderRow
                            label="Stretch X"
                            value={Number((selProp.scaleX ?? 1).toFixed(2))}
                            min={0.2}
                            max={3}
                            step={0.05}
                            suffix="x"
                            onChange={(v) =>
                              onUpdateProp(selProp.id, (p) => ({ ...p, scaleX: v }), false)
                            }
                          />
                          <SliderRow
                            label="Stretch Y"
                            value={Number((selProp.scaleY ?? 1).toFixed(2))}
                            min={0.2}
                            max={3}
                            step={0.05}
                            suffix="x"
                            onChange={(v) =>
                              onUpdateProp(selProp.id, (p) => ({ ...p, scaleY: v }), false)
                            }
                          />
                          {/* Hold in Character Hand (like Chef's spatula) */}
                          {characters.length > 0 && (
                            <div className="p-2 rounded-md border border-neutral-200 bg-neutral-50/70 space-y-2">
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-[11px] font-semibold text-neutral-600">
                                  Hold in Hand
                                </span>
                                {selProp.attachedTo && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const joints = computeStageCharacterJoints(
                                        characters,
                                        lighting
                                      );
                                      onUpdateProp(
                                        selProp.id,
                                        (p) => detachPropFromHand(p, characters, joints),
                                        true,
                                        "Release Prop"
                                      );
                                    }}
                                    className="text-[10px] font-medium text-neutral-500 hover:text-neutral-950 cursor-pointer"
                                  >
                                    Release
                                  </button>
                                )}
                              </div>
                              <div className="grid grid-cols-3 gap-1">
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (!selProp.attachedTo) return;
                                    const joints = computeStageCharacterJoints(
                                      characters,
                                      lighting
                                    );
                                    onUpdateProp(
                                      selProp.id,
                                      (p) => detachPropFromHand(p, characters, joints),
                                      true,
                                      "Release Prop"
                                    );
                                  }}
                                  className={`h-6 rounded border text-[10px] font-medium cursor-pointer ${
                                    !selProp.attachedTo
                                      ? "bg-neutral-950 text-white border-neutral-950"
                                      : "bg-white text-neutral-700 border-neutral-200 hover:border-neutral-400"
                                  }`}
                                >
                                  Free
                                </button>
                                {(["leftHand", "rightHand"] as const).map((hand) => {
                                  const isActive = selProp.attachedTo?.hand === hand;
                                  return (
                                    <button
                                      key={hand}
                                      type="button"
                                      onClick={() => {
                                        const targetChar =
                                          characters.find(
                                            (c) =>
                                              c.id ===
                                              (selProp.attachedTo?.characterId ??
                                                selectedCharacter?.id)
                                          ) ?? characters[0];
                                        if (!targetChar) return;
                                        const joints = computeStageCharacterJoints(
                                          characters,
                                          lighting
                                        );
                                        const att = buildHandAttachment(
                                          selProp,
                                          targetChar,
                                          hand,
                                          joints,
                                          selProp.attachedTo?.characterId !==
                                            targetChar.id ||
                                            !selProp.attachedTo
                                        );
                                        onUpdateProp(
                                          selProp.id,
                                          (p) => ({ ...p, attachedTo: att }),
                                          true,
                                          `Hold in ${
                                            hand === "leftHand" ? "Left" : "Right"
                                          } Hand`
                                        );
                                      }}
                                      className={`h-6 rounded border text-[10px] font-medium cursor-pointer ${
                                        isActive
                                          ? "bg-neutral-950 text-white border-neutral-950"
                                          : "bg-white text-neutral-700 border-neutral-200 hover:border-neutral-400"
                                      }`}
                                    >
                                      {hand === "leftHand" ? "Left" : "Right"}
                                    </button>
                                  );
                                })}
                              </div>
                              {selProp.attachedTo && (
                                <div className="space-y-1.5 pt-0.5">
                                  {characters.length > 1 && (
                                    <select
                                      value={selProp.attachedTo.characterId}
                                      onChange={(e) => {
                                        const nextChar = characters.find(
                                          (c) => c.id === e.target.value
                                        );
                                        if (!nextChar || !selProp.attachedTo) return;
                                        const joints = computeStageCharacterJoints(
                                          characters,
                                          lighting
                                        );
                                        const att = buildHandAttachment(
                                          selProp,
                                          nextChar,
                                          selProp.attachedTo.hand,
                                          joints,
                                          true
                                        );
                                        onUpdateProp(
                                          selProp.id,
                                          (p) => ({ ...p, attachedTo: att }),
                                          true,
                                          "Change Prop Holder"
                                        );
                                      }}
                                      className="w-full h-6 px-1.5 rounded border border-neutral-200 bg-white text-[11px] text-neutral-800"
                                      aria-label="Character holding prop"
                                    >
                                      {characters.map((c) => (
                                        <option key={c.id} value={c.id}>
                                          {c.name}
                                        </option>
                                      ))}
                                    </select>
                                  )}
                                  <p className="text-[10px] text-neutral-400 leading-snug">
                                    Drag prop on stage to adjust grip. Moves & rotates with hand.
                                  </p>
                                </div>
                              )}
                            </div>
                          )}

                          <SliderRow
                            label="Rotate"
                            value={Math.round(
                              selProp.attachedTo
                                ? selProp.attachedTo.rotationOffset
                                : selProp.rotation
                            )}
                            min={-180}
                            max={180}
                            suffix="°"
                            onChange={(v) =>
                              onUpdateProp(
                                selProp.id,
                                (p) =>
                                  p.attachedTo
                                    ? {
                                        ...p,
                                        attachedTo: {
                                          ...p.attachedTo,
                                          rotationOffset: v,
                                        },
                                      }
                                    : { ...p, rotation: v },
                                false
                              )
                            }
                          />
                          <SliderRow
                            label="Opacity"
                            value={Math.round((selProp.opacity ?? 1) * 100)}
                            min={5}
                            max={100}
                            suffix="%"
                            onChange={(v) =>
                              onUpdateProp(
                                selProp.id,
                                (p) => ({ ...p, opacity: v / 100 }),
                                false
                              )
                            }
                          />
                          <div className="grid grid-cols-2 gap-1">
                            <button
                              type="button"
                              onClick={() =>
                                onUpdateProp(
                                  selProp.id,
                                  (p) => ({ ...p, layer: "behind" }),
                                  true,
                                  "Prop Behind"
                                )
                              }
                              className={`h-6 rounded border text-[10px] font-medium cursor-pointer ${
                                selProp.layer === "behind"
                                  ? "bg-neutral-950 text-white border-neutral-950"
                                  : "bg-white text-neutral-700 border-neutral-200 hover:border-neutral-400"
                              }`}
                            >
                              Behind Rig
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                onUpdateProp(
                                  selProp.id,
                                  (p) => ({ ...p, layer: "front" }),
                                  true,
                                  "Prop In Front"
                                )
                              }
                              className={`h-6 rounded border text-[10px] font-medium cursor-pointer ${
                                selProp.layer === "front"
                                  ? "bg-neutral-950 text-white border-neutral-950"
                                  : "bg-white text-neutral-700 border-neutral-200 hover:border-neutral-400"
                              }`}
                            >
                              In Front
                            </button>
                          </div>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() =>
                                onUpdateProp(
                                  selProp.id,
                                  (p) => ({ ...p, flipX: !p.flipX }),
                                  true
                                )
                              }
                              title="Flip horizontal"
                              className={`flex-1 h-6 rounded border text-[10px] font-medium inline-flex items-center justify-center gap-1 cursor-pointer ${
                                selProp.flipX
                                  ? "bg-neutral-950 text-white border-neutral-950"
                                  : "bg-white text-neutral-700 border-neutral-200"
                              }`}
                            >
                              <FlipHorizontal2 className="w-3 h-3" />H
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                onUpdateProp(
                                  selProp.id,
                                  (p) => ({ ...p, flipY: !p.flipY }),
                                  true
                                )
                              }
                              title="Flip vertical"
                              className={`flex-1 h-6 rounded border text-[10px] font-medium inline-flex items-center justify-center gap-1 cursor-pointer ${
                                selProp.flipY
                                  ? "bg-neutral-950 text-white border-neutral-950"
                                  : "bg-white text-neutral-700 border-neutral-200"
                              }`}
                            >
                              <FlipVertical2 className="w-3 h-3" />V
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                onUpdateProp(
                                  selProp.id,
                                  (p) => ({ ...p, showShadow: !p.showShadow }),
                                  true
                                )
                              }
                              title="Toggle paper drop shadow"
                              className={`flex-1 h-6 rounded border text-[10px] font-medium cursor-pointer ${
                                selProp.showShadow
                                  ? "bg-neutral-950 text-white border-neutral-950"
                                  : "bg-white text-neutral-700 border-neutral-200"
                              }`}
                            >
                              Shadow
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                onUpdateProp(
                                  selProp.id,
                                  (p) => ({ ...p, locked: !p.locked }),
                                  true
                                )
                              }
                              title={selProp.locked ? "Unlock prop" : "Lock prop"}
                              className={`w-6 h-6 rounded border inline-flex items-center justify-center cursor-pointer ${
                                selProp.locked
                                  ? "bg-neutral-950 text-white border-neutral-950"
                                  : "bg-white text-neutral-700 border-neutral-200"
                              }`}
                            >
                              {selProp.locked ? (
                                <Lock className="w-3 h-3" />
                              ) : (
                                <Unlock className="w-3 h-3" />
                              )}
                            </button>
                          </div>
                          <div className="grid grid-cols-2 gap-1">
                            <button
                              type="button"
                              onClick={() => onApplyPropToAllFrames?.(selProp.id)}
                              className="h-6 rounded border border-neutral-200 bg-white text-[10px] font-medium text-neutral-700 hover:border-neutral-950 cursor-pointer"
                            >
                              Copy to All Frames
                            </button>
                            <button
                              type="button"
                              onClick={() => onDuplicateProp?.(selProp.id)}
                              className="h-6 rounded border border-neutral-200 bg-white text-[10px] font-medium text-neutral-700 hover:border-neutral-950 cursor-pointer"
                            >
                              Duplicate
                            </button>
                          </div>
                        </div>
                      );
                    })()}
                  </div>
                )}
              </div>
            </>
          )}

          {/* 4. Reference Video */}
          {onUploadReferenceVideo && refVideoSettings && onChangeRefVideoSettings && (
            <>
              <div className="h-px bg-neutral-200" />
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5">
                    <Film className="w-3.5 h-3.5 text-neutral-600" />
                    <h2 className="text-[11px] font-semibold uppercase tracking-[0.04em] text-neutral-500">
                      Reference Video
                    </h2>
                  </div>
                  {refVideoMeta && onRemoveReferenceVideo && (
                    <button
                      type="button"
                      onClick={onRemoveReferenceVideo}
                      className="text-[11px] font-medium text-neutral-500 hover:text-neutral-950 underline cursor-pointer"
                    >
                      Remove
                    </button>
                  )}
                </div>

                <input
                  ref={videoFileRef}
                  type="file"
                  accept="video/*,.mp4,.webm,.mov,.m4v"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) onUploadReferenceVideo(file);
                    e.target.value = "";
                  }}
                />

                <button
                  type="button"
                  onClick={() => videoFileRef.current?.click()}
                  className={`w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium border transition-colors duration-150 cursor-pointer ${
                    hasMissingRefVideo && !refVideoMeta
                      ? "bg-amber-100 text-amber-900 border-amber-400 hover:bg-amber-200"
                      : "bg-white text-neutral-800 border-neutral-200 hover:border-neutral-950"
                  }`}
                >
                  <Upload className="w-3.5 h-3.5" />
                  {hasMissingRefVideo && !refVideoMeta
                    ? `Relink "${missingRefVideoName || "Video"}"`
                    : refVideoMeta
                    ? "Replace Video"
                    : "Import Video to Remake"}
                </button>

                {refVideoMeta && (
                  <div className="rounded-md bg-neutral-50 border border-neutral-200 p-2.5 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-neutral-900 truncate" title={refVideoMeta.name}>
                        {refVideoMeta.name}
                      </span>
                      <span className="font-mono-num text-[11px] text-neutral-500 shrink-0">
                        {refVideoMeta.durationSec.toFixed(1)}s
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-1.5">
                      <div className="grid grid-cols-2 gap-0.5 p-0.5 rounded-md bg-neutral-200/70">
                        <button
                          type="button"
                          onClick={() => onChangeRefVideoSettings({ layer: "behind" })}
                          className={`py-1 rounded text-[11px] font-medium cursor-pointer transition-colors duration-150 ${
                            refVideoSettings.layer === "behind"
                              ? "bg-neutral-950 text-white"
                              : "text-neutral-600 hover:text-neutral-950"
                          }`}
                        >
                          Behind
                        </button>
                        <button
                          type="button"
                          onClick={() => onChangeRefVideoSettings({ layer: "overlay" })}
                          className={`py-1 rounded text-[11px] font-medium cursor-pointer transition-colors duration-150 ${
                            refVideoSettings.layer === "overlay"
                              ? "bg-neutral-950 text-white"
                              : "text-neutral-600 hover:text-neutral-950"
                          }`}
                        >
                          Overlay
                        </button>
                      </div>
                      <div className="grid grid-cols-2 gap-1">
                        <button
                          type="button"
                          onClick={() =>
                            onChangeRefVideoSettings({ visible: !refVideoSettings.visible })
                          }
                          className={`py-1 rounded-md text-[11px] font-medium border cursor-pointer transition-colors duration-150 ${
                            refVideoSettings.visible
                              ? "bg-neutral-950 text-white border-neutral-950"
                              : "bg-white text-neutral-600 border-neutral-200"
                          }`}
                        >
                          {refVideoSettings.visible ? "Shown" : "Hidden"}
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onChangeRefVideoSettings({
                              invertColors: !refVideoSettings.invertColors,
                            })
                          }
                          className={`py-1 rounded-md text-[11px] font-medium border cursor-pointer transition-colors duration-150 ${
                            refVideoSettings.invertColors
                              ? "bg-neutral-950 text-white border-neutral-950"
                              : "bg-white text-neutral-600 border-neutral-200 hover:border-neutral-400"
                          }`}
                          title="Invert reference video colors"
                        >
                          Invert
                        </button>
                      </div>
                    </div>

                    <SliderRow
                      label="Opacity"
                      value={Math.round(refVideoSettings.opacity * 100)}
                      min={5}
                      max={100}
                      suffix="%"
                      onChange={(v) => onChangeRefVideoSettings({ opacity: v / 100 })}
                    />

                    {(() => {
                      const maxDur = Math.max(0.1, refVideoMeta.durationSec || 0);
                      const trim = resolveMediaTrim(
                        refVideoMeta.durationSec,
                        refVideoSettings.trimStartSec,
                        refVideoSettings.trimEndSec
                      );
                      const hasDuration = refVideoMeta.durationSec > 0.1;
                      const startPct = hasDuration ? (trim.start / maxDur) * 100 : 0;
                      const widthPct = hasDuration
                        ? Math.max(1, (trim.length / maxDur) * 100)
                        : 100;
                      const curVideoSec =
                        trim.start + Math.max(0, currentFrameTimeSec - refVideoSettings.offsetSec);
                      const clampedCur = Math.max(0, Math.min(maxDur, curVideoSec));

                      return (
                        <div className="pt-2 border-t border-neutral-200 space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] font-semibold text-neutral-600">
                              Trim{" "}
                              {hasDuration && (
                                <span className="font-mono-num font-normal text-neutral-400">
                                  · {trim.length.toFixed(1)}s / {maxDur.toFixed(1)}s
                                </span>
                              )}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                onChangeRefVideoSettings({
                                  trimStartSec: 0,
                                  trimEndSec: maxDur,
                                })
                              }
                              className="text-[11px] font-medium text-neutral-500 hover:text-neutral-950 underline cursor-pointer"
                            >
                              Reset
                            </button>
                          </div>

                          {hasDuration && (
                            <div className="relative h-1.5 w-full rounded-full bg-neutral-200 overflow-hidden">
                              <div
                                className="absolute top-0 bottom-0 bg-neutral-950"
                                style={{ left: `${startPct}%`, width: `${widthPct}%` }}
                              />
                            </div>
                          )}

                          {hasDuration && (
                            <>
                              <SliderRow
                                label="Trim In"
                                value={trim.start}
                                min={0}
                                max={Math.max(0, Number((maxDur - 0.1).toFixed(2)))}
                                step={0.01}
                                suffix="s"
                                onChange={(v) => {
                                  const nextStart = Math.max(0, Math.min(maxDur - 0.1, v));
                                  const nextEnd = Math.max(nextStart + 0.1, trim.end);
                                  onChangeRefVideoSettings({
                                    trimStartSec: Number(nextStart.toFixed(2)),
                                    trimEndSec: Number(Math.min(maxDur, nextEnd).toFixed(2)),
                                  });
                                }}
                              />
                              <SliderRow
                                label="Trim Out"
                                value={trim.end}
                                min={Math.min(maxDur, Number((trim.start + 0.1).toFixed(2)))}
                                max={Number(maxDur.toFixed(2))}
                                step={0.01}
                                suffix="s"
                                onChange={(v) => {
                                  const nextEnd = Math.min(maxDur, Math.max(trim.start + 0.1, v));
                                  onChangeRefVideoSettings({
                                    trimEndSec: Number(nextEnd.toFixed(2)),
                                  });
                                }}
                              />
                              <div className="grid grid-cols-2 gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    const nextStart = Math.max(0, Math.min(maxDur - 0.1, clampedCur));
                                    const nextEnd = Math.max(nextStart + 0.1, trim.end);
                                    onChangeRefVideoSettings({
                                      trimStartSec: Number(nextStart.toFixed(2)),
                                      trimEndSec: Number(Math.min(maxDur, nextEnd).toFixed(2)),
                                    });
                                  }}
                                  className="py-1 rounded-md text-[11px] font-medium bg-white border border-neutral-200 text-neutral-700 hover:border-neutral-950 transition-colors duration-150 cursor-pointer"
                                  title="Trim start to current frame time"
                                >
                                  Set In ({clampedCur.toFixed(1)}s)
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    const nextEnd = Math.min(maxDur, Math.max(trim.start + 0.1, clampedCur));
                                    onChangeRefVideoSettings({
                                      trimEndSec: Number(nextEnd.toFixed(2)),
                                    });
                                  }}
                                  className="py-1 rounded-md text-[11px] font-medium bg-white border border-neutral-200 text-neutral-700 hover:border-neutral-950 transition-colors duration-150 cursor-pointer"
                                  title="Trim end to current frame time"
                                >
                                  Set Out ({clampedCur.toFixed(1)}s)
                                </button>
                              </div>
                            </>
                          )}

                          <SliderRow
                            label="Offset"
                            value={refVideoSettings.offsetSec}
                            min={-10}
                            max={10}
                            step={0.01}
                            suffix="s"
                            onChange={(v) =>
                              onChangeRefVideoSettings({ offsetSec: Number(v.toFixed(2)) })
                            }
                          />

                          <label className="flex items-center gap-1.5 text-[11px] text-neutral-700 cursor-pointer pt-0.5">
                            <input
                              type="checkbox"
                              checked={refVideoSettings.linkAudio}
                              onChange={(e) =>
                                onChangeRefVideoSettings({ linkAudio: e.target.checked })
                              }
                              className="accent-neutral-950 w-3.5 h-3.5 cursor-pointer"
                            />
                            Sync audio trim &amp; offset
                          </label>
                        </div>
                      );
                    })()}

                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-neutral-200">
                      <label className="flex items-center gap-1.5 text-[11px] text-neutral-700 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={refVideoSettings.includeInExport}
                          onChange={(e) =>
                            onChangeRefVideoSettings({ includeInExport: e.target.checked })
                          }
                          className="accent-neutral-950 w-3.5 h-3.5 cursor-pointer"
                        />
                        Include in export
                      </label>
                      {onExtractVideoAudio && (
                        <button
                          type="button"
                          onClick={onExtractVideoAudio}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium bg-white border border-neutral-200 text-neutral-800 hover:border-neutral-950 transition-colors duration-150 cursor-pointer"
                        >
                          <Music className="w-3 h-3" />
                          Use Audio
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </>
          )}

          <div className="h-px bg-neutral-200" />

          {/* Camera Keyframe Section */}
          <div className="space-y-2">
            <button
              type="button"
              onClick={() => setShowCameraSection((v) => !v)}
              className="w-full flex items-center justify-between text-[11px] font-semibold uppercase tracking-[0.04em] text-neutral-500 hover:text-neutral-950 cursor-pointer"
            >
              <span className="inline-flex items-center gap-1.5">
                <Camera className="w-3.5 h-3.5" />
                Camera (This Frame)
              </span>
              {showCameraSection ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
            </button>
            {showCameraSection && (
              <div className="rounded-md bg-neutral-50 border border-neutral-200 p-2.5 space-y-2">
                <SliderRow
                  label="Zoom"
                  value={Number((frameCamera.zoom ?? 1).toFixed(2))}
                  min={0.5}
                  max={2.5}
                  step={0.05}
                  suffix="x"
                  onChange={(v) => onChangeCamera({ zoom: v })}
                />
                <SliderRow
                  label="Pan X"
                  value={Math.round(frameCamera.panX ?? 0)}
                  min={-480}
                  max={480}
                  step={2}
                  suffix="px"
                  onChange={(v) => onChangeCamera({ panX: v })}
                />
                <SliderRow
                  label="Pan Y"
                  value={Math.round(frameCamera.panY ?? 0)}
                  min={-280}
                  max={280}
                  step={2}
                  suffix="px"
                  onChange={(v) => onChangeCamera({ panY: v })}
                />
                <SliderRow
                  label="Shake"
                  value={Math.round(frameCamera.shake ?? 0)}
                  min={0}
                  max={24}
                  step={1}
                  suffix="px"
                  onChange={(v) => onChangeCamera({ shake: v })}
                />
                <div className="flex flex-wrap gap-1 pt-1">
                  <button
                    type="button"
                    onClick={() => onChangeCamera({ ...DEFAULT_CAMERA })}
                    className="px-2 py-1 rounded text-[10px] font-medium bg-white border border-neutral-200 text-neutral-700 hover:border-neutral-950 cursor-pointer"
                  >
                    Reset
                  </button>
                  <button
                    type="button"
                    onClick={onApplyCameraToAll}
                    className="px-2 py-1 rounded text-[10px] font-medium bg-white border border-neutral-200 text-neutral-700 hover:border-neutral-950 cursor-pointer"
                  >
                    Apply All
                  </button>
                  {selectedFrameCount > 1 && (
                    <button
                      type="button"
                      onClick={onInterpolateCameraSelected}
                      className="px-2 py-1 rounded text-[10px] font-medium bg-neutral-950 text-white cursor-pointer"
                    >
                      Smooth ({selectedFrameCount})
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>

          <div className="h-px bg-neutral-200" />

          {/* 5. Lighting & Shadows (presets upfront, fine-tuning neatly collapsible) */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <Sun className="w-3.5 h-3.5 text-neutral-600" />
                <h2 className="text-[11px] font-semibold uppercase tracking-[0.04em] text-neutral-500">
                  Lighting &amp; Shadows
                </h2>
              </div>
              <button
                type="button"
                onClick={() => onSelectLightingPreset("soft")}
                className="text-[11px] font-medium text-neutral-500 hover:text-neutral-950 underline cursor-pointer"
              >
                Reset
              </button>
            </div>

            <div className="grid grid-cols-4 gap-1">
              {LIGHTING_PRESETS.map((lp) => {
                const active = lighting.presetId === lp.id;
                return (
                  <button
                    key={lp.id}
                    type="button"
                    onClick={() => onSelectLightingPreset(lp.id)}
                    className={`px-1 py-1.5 rounded-md text-[11px] font-medium border truncate cursor-pointer transition-colors duration-150 ${
                      active
                        ? "bg-neutral-950 text-white border-neutral-950"
                        : "bg-white text-neutral-600 border-neutral-200 hover:text-neutral-950 hover:border-neutral-400"
                    }`}
                  >
                    {lp.label}
                  </button>
                );
              })}
            </div>

            {onApplyShadowsAll && (
              <div className="pt-2.5 border-t border-neutral-100 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-neutral-700">
                    Character Shadows
                  </span>
                  {shadowStatus && (
                    <span className="font-mono-num text-[10px] text-neutral-500">
                      {shadowStatus.totalCount === 0
                        ? "No rigs"
                        : shadowStatus.onCount === 0
                        ? "Off"
                        : shadowStatus.onCount === shadowStatus.totalCount
                        ? `On (${shadowStatus.onCount}/${shadowStatus.totalCount})`
                        : `Mixed (${shadowStatus.onCount}/${shadowStatus.totalCount})`}
                    </span>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => onApplyShadowsAll({ type: "on" })}
                    className={`py-1.5 px-2 rounded-md text-[11px] font-medium border cursor-pointer transition-colors ${
                      shadowStatus &&
                      shadowStatus.totalCount > 0 &&
                      shadowStatus.onCount === shadowStatus.totalCount &&
                      shadowStatus.lightingVisible
                        ? "bg-neutral-950 text-white border-neutral-950"
                        : "bg-white text-neutral-800 border-neutral-200 hover:border-neutral-950"
                    }`}
                    title="Turn shadows ON for every character on every frame"
                  >
                    On (All Frames)
                  </button>
                  <button
                    type="button"
                    onClick={() => onApplyShadowsAll({ type: "off" })}
                    className={`py-1.5 px-2 rounded-md text-[11px] font-medium border cursor-pointer transition-colors ${
                      shadowStatus && shadowStatus.onCount === 0
                        ? "bg-neutral-950 text-white border-neutral-950"
                        : "bg-white text-neutral-800 border-neutral-200 hover:border-neutral-950"
                    }`}
                    title="Turn shadows OFF for every character on every frame"
                  >
                    Off (All Frames)
                  </button>
                </div>
                {shadowStatus && shadowStatus.onCount > 0 && !shadowStatus.lightingVisible && (
                  <p className="text-[10px] text-neutral-600 leading-snug">
                    Shadow opacity is currently 0%. Click <strong>On (All Frames)</strong> or adjust Shadow Opacity below.
                  </p>
                )}
              </div>
            )}

            <div className="border-y border-neutral-200 divide-y divide-neutral-200">
              <div>
                <button
                  type="button"
                  onClick={() => setShowLightingTone((v) => !v)}
                  className="w-full flex items-center justify-between py-2 text-[11px] font-semibold text-neutral-700 hover:text-neutral-950 transition-colors duration-150 cursor-pointer"
                >
                  <span>Tone &amp; Color</span>
                  {showLightingTone ? (
                    <ChevronDown className="w-3.5 h-3.5 text-neutral-400" />
                  ) : (
                    <ChevronRight className="w-3.5 h-3.5 text-neutral-400" />
                  )}
                </button>
                {showLightingTone && (
                  <div className="pb-3 pt-1 space-y-2">
                    <SliderRow
                      label="Exposure"
                      value={lighting.exposure ?? 0}
                      min={-1}
                      max={1}
                      step={0.05}
                      onChange={(v) => onChangeLighting({ exposure: v })}
                    />
                    <SliderRow
                      label="Bright"
                      value={lighting.brightness}
                      min={0.4}
                      max={1.6}
                      step={0.02}
                      suffix="x"
                      onChange={(v) => onChangeLighting({ brightness: v })}
                    />
                    <SliderRow
                      label="Contrast"
                      value={lighting.contrast ?? 1}
                      min={0.4}
                      max={2.0}
                      step={0.02}
                      suffix="x"
                      onChange={(v) => onChangeLighting({ contrast: v })}
                    />
                    <SliderRow
                      label="Saturate"
                      value={lighting.saturation ?? 1}
                      min={0}
                      max={2.0}
                      step={0.02}
                      suffix="x"
                      onChange={(v) => onChangeLighting({ saturation: v })}
                    />
                    <SliderRow
                      label="Temp"
                      value={lighting.temperature ?? 0}
                      min={-100}
                      max={100}
                      onChange={(v) => onChangeLighting({ temperature: v })}
                    />
                    <SliderRow
                      label="Hue"
                      value={lighting.hueShift ?? 0}
                      min={-180}
                      max={180}
                      suffix="°"
                      onChange={(v) => onChangeLighting({ hueShift: v })}
                    />
                    <SliderRow
                      label="Sepia"
                      value={Math.round((lighting.sepia ?? 0) * 100)}
                      min={0}
                      max={100}
                      suffix="%"
                      onChange={(v) => onChangeLighting({ sepia: v / 100 })}
                    />
                    <SliderRow
                      label="Fade"
                      value={Math.round((lighting.fade ?? 0) * 100)}
                      min={0}
                      max={60}
                      suffix="%"
                      onChange={(v) => onChangeLighting({ fade: v / 100 })}
                    />
                    <div className="pt-2 border-t border-neutral-200 space-y-2">
                      <SliderRow
                        label="Vignette"
                        value={Math.round((lighting.vignette ?? 0) * 100)}
                        min={0}
                        max={85}
                        suffix="%"
                        onChange={(v) => onChangeLighting({ vignette: v / 100 })}
                      />
                      <SliderRow
                        label="Grain"
                        value={Math.round((lighting.paperGrain ?? 0) * 100)}
                        min={0}
                        max={50}
                        suffix="%"
                        onChange={(v) => onChangeLighting({ paperGrain: v / 100 })}
                      />
                      <SliderRow
                        label="Softness"
                        value={Math.round((lighting.softness ?? 0) * 100)}
                        min={0}
                        max={100}
                        suffix="%"
                        onChange={(v) => onChangeLighting({ softness: v / 100 })}
                      />
                    </div>
                  </div>
                )}
              </div>

              <div>
                <button
                  type="button"
                  onClick={() => setShowLightingShadow((v) => !v)}
                  className="w-full flex items-center justify-between py-2 text-[11px] font-semibold text-neutral-700 hover:text-neutral-950 transition-colors duration-150 cursor-pointer"
                >
                  <span>Direction &amp; Shadow</span>
                  {showLightingShadow ? (
                    <ChevronDown className="w-3.5 h-3.5 text-neutral-400" />
                  ) : (
                    <ChevronRight className="w-3.5 h-3.5 text-neutral-400" />
                  )}
                </button>
                {showLightingShadow && (
                  <div className="pb-3 pt-1 space-y-2">
                    <SliderRow
                      label="Angle"
                      value={lighting.angleDeg}
                      min={0}
                      max={360}
                      suffix="°"
                      onChange={(v) => onChangeLighting({ angleDeg: v })}
                    />
                    <SliderRow
                      label="Shad Dist"
                      value={lighting.shadowDistance}
                      min={0}
                      max={18}
                      onChange={(v) => onChangeLighting({ shadowDistance: v })}
                    />
                    <SliderRow
                      label="Shad Soft"
                      value={lighting.shadowBlur}
                      min={0}
                      max={24}
                      onChange={(v) => onChangeLighting({ shadowBlur: v })}
                    />
                    <SliderRow
                      label="Shad Opac"
                      value={Math.round(lighting.shadowOpacity * 100)}
                      min={0}
                      max={75}
                      suffix="%"
                      onChange={(v) => onChangeLighting({ shadowOpacity: v / 100 })}
                    />
                    <div className="pt-2 border-t border-neutral-200 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] text-neutral-500">Tint</span>
                        <div className="flex items-center gap-2">
                          <input
                            type="color"
                            aria-label="Lighting tint color"
                            value={lighting.tintColor}
                            onChange={(e) => onChangeLighting({ tintColor: e.target.value })}
                            className="w-6 h-5 p-0 border border-neutral-300 rounded cursor-pointer"
                          />
                          <span className="text-[11px] text-neutral-500">Shadow</span>
                          <input
                            type="color"
                            aria-label="Shadow color"
                            value={lighting.shadowColor}
                            onChange={(e) => onChangeLighting({ shadowColor: e.target.value })}
                            className="w-6 h-5 p-0 border border-neutral-300 rounded cursor-pointer"
                          />
                        </div>
                      </div>
                      <SliderRow
                        label="Tint Amt"
                        value={Math.round(lighting.tintIntensity * 100)}
                        min={0}
                        max={65}
                        suffix="%"
                        onChange={(v) => onChangeLighting({ tintIntensity: v / 100 })}
                      />
                    </div>
                  </div>
                )}
              </div>

              {pose && selectedCharacter && (
                <div>
                  <button
                    type="button"
                    onClick={() => setShowShadowParts((v) => !v)}
                    className="w-full flex items-center justify-between py-2 text-[11px] font-semibold text-neutral-700 hover:text-neutral-950 transition-colors duration-150 cursor-pointer"
                  >
                    <span>Shadow Parts</span>
                    {showShadowParts ? (
                      <ChevronDown className="w-3.5 h-3.5 text-neutral-400" />
                    ) : (
                      <ChevronRight className="w-3.5 h-3.5 text-neutral-400" />
                    )}
                  </button>
                  {showShadowParts && (
                    <div className="pb-3 pt-1 space-y-2">
                      <div className="flex items-center justify-between gap-1.5">
                        <div className="grid grid-cols-2 gap-0.5 p-0.5 rounded bg-neutral-200/70 border border-neutral-200">
                          <button
                            type="button"
                            onClick={() => setShadowPartsScope("all")}
                            className={`px-1.5 py-0.5 rounded text-[10px] font-medium cursor-pointer ${
                              shadowPartsScope === "all"
                                ? "bg-neutral-950 text-white"
                                : "text-neutral-600 hover:text-neutral-950"
                            }`}
                          >
                            All Frames
                          </button>
                          <button
                            type="button"
                            onClick={() => setShadowPartsScope("current")}
                            className={`px-1.5 py-0.5 rounded text-[10px] font-medium cursor-pointer ${
                              shadowPartsScope === "current"
                                ? "bg-neutral-950 text-white"
                                : "text-neutral-600 hover:text-neutral-950"
                            }`}
                          >
                            This Frame
                          </button>
                        </div>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={resetShadowPartsToDefault}
                            className="px-2 py-0.5 rounded text-[10px] font-medium bg-white text-neutral-700 border border-neutral-200 hover:border-neutral-950 cursor-pointer"
                            title="Use clean default body & limb shadows (no face drop shadows)"
                          >
                            Default
                          </button>
                          <button
                            type="button"
                            onClick={clearShadowParts}
                            className="px-2 py-0.5 rounded text-[10px] font-medium bg-white text-neutral-600 border border-neutral-200 hover:border-neutral-950 cursor-pointer"
                            title="Turn shadows off"
                          >
                            Off
                          </button>
                        </div>
                      </div>
                      <div className="grid grid-cols-3 gap-1">
                        {SHADOW_PART_LIST.map((sp) => {
                          const enabled = Boolean(
                            pose.showPaperShadow &&
                              (pose.shadowParts?.[sp.id] ?? DEFAULT_SHADOW_PARTS[sp.id])
                          );
                          return (
                            <button
                              key={sp.id}
                              type="button"
                              onClick={() => toggleShadowPart(sp.id)}
                              className={`px-1.5 py-1.5 rounded text-[11px] font-medium border truncate cursor-pointer transition-colors duration-150 ${
                                enabled
                                  ? "bg-neutral-950 text-white border-neutral-950"
                                  : "bg-white text-neutral-500 border-neutral-200 hover:text-neutral-950"
                              }`}
                            >
                              {sp.label}
                            </button>
                          );
                        })}
                      </div>
                      {shadowPartsScope === "current" && onApplyShadowsAll && (
                        <button
                          type="button"
                          onClick={() => onApplyShadowsAll({ type: "copyCurrentParts" })}
                          className="w-full py-1 rounded text-[10px] font-medium bg-white text-neutral-700 border border-neutral-200 hover:border-neutral-950 cursor-pointer"
                        >
                          Copy This Setup to All Characters &amp; Frames
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </aside>
  );
}
