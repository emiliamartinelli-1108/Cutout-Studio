import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowDownToLine,
  ArrowUp,
  ArrowUpToLine,
  Brush,
  Check,
  Circle,
  Copy,
  Crosshair,
  Eye,
  EyeOff,
  FlipHorizontal2,
  FlipVertical2,
  Grid3X3,
  ImagePlus,
  Link2,
  Maximize2,
  Minus,
  MousePointer2,
  Move,
  PaintBucket,
  PanelRight,
  Pentagon,
  Pipette,
  Redo2,
  RotateCcw,
  Square,
  Star,
  Trash2,
  Triangle,
  Type,
  Undo2,
  Waypoints,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import {
  ASSET_QUALITY_PRESETS,
  type AssetQualityPresetId,
  type CustomAsset,
  type CustomAssetShape,
  type CustomShapeKind,
  getAssetQualityScale,
  getAssetRenderDimensions,
  VECTOR_TEXTURES,
  type VectorGradient,
  type VectorPathPoint,
  type VectorTextureId,
} from "../types/studio";
import {
  cloneCustomAsset,
  closeBrushToPolygon,
  computeSmoothHandlesForNode,
  connectOpenPaths,
  evalCubicBezierPoint,
  findNearestOpenEndpoint,
  formatCssColor,
  getShapeLocalBounds,
  gradientToCss,
  hitTestShape,
  isBrushPathClosedLoop,
  isColorTransparent,
  isConnectableOpenPath,
  localToShapeAsset,
  measureTextSize,
  normalizePathShapeBounds,
  type OpenEndpointMatch,
  pointToShapeLocal,
  preloadVectorTextures,
  renderAssetToCanvas,
  renderShapeToContext,
  segmentHasCurve,
  splitCubicBezier,
  subscribeAssetImageLoads,
  traceVectorPath,
} from "../engine/customAssets";
import { uid } from "../engine/poseDefaults";
import { CHECKERBOARD_CSS, VectorColorPicker } from "./VectorColorPicker";

type EditorTool =
  | "select"
  | "reshape"
  | "brush"
  | "fill"
  | "eyedropper"
  | "text"
  | "line"
  | "rect"
  | "ellipse"
  | "triangle"
  | "star"
  | "polygon";

type TextureScope = "selected" | "all";

interface ReferenceOverlayState {
  dataUrl: string;
  name: string;
  visible: boolean;
  onTop: boolean;
  opacity: number; // 0.05..1
  scale: number; // 0.1..3
  offsetX: number; // asset coords relative to center
  offsetY: number;
}

const REF_STORAGE_PREFIX = "cutout_studio_asset_ref_v1:";
const CUSTOM_COLORS_KEY = "cutout_studio_custom_colors_v1";

function loadCustomColors(): string[] {
  try {
    const raw = localStorage.getItem(CUSTOM_COLORS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

function saveCustomColors(colors: string[]): void {
  try {
    localStorage.setItem(CUSTOM_COLORS_KEY, JSON.stringify(colors));
  } catch {
    // ignore quota errors
  }
}

let checkerboardTileCanvas: HTMLCanvasElement | null = null;
function getSeamlessCheckerboardPattern(
  ctx: CanvasRenderingContext2D,
  tile = 14
): CanvasPattern | null {
  if (
    !checkerboardTileCanvas ||
    checkerboardTileCanvas.width !== tile * 2 ||
    checkerboardTileCanvas.height !== tile * 2
  ) {
    checkerboardTileCanvas = document.createElement("canvas");
    checkerboardTileCanvas.width = tile * 2;
    checkerboardTileCanvas.height = tile * 2;
    const tctx = checkerboardTileCanvas.getContext("2d");
    if (tctx) {
      tctx.fillStyle = "#fafafa";
      tctx.fillRect(0, 0, tile * 2, tile * 2);
      tctx.fillStyle = "#e8e8ec";
      tctx.fillRect(0, 0, tile, tile);
      tctx.fillRect(tile, tile, tile, tile);
    }
  }
  return ctx.createPattern(checkerboardTileCanvas, "repeat");
}

function loadRefOverlay(assetId: string): ReferenceOverlayState | null {
  try {
    const raw = localStorage.getItem(`${REF_STORAGE_PREFIX}${assetId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ReferenceOverlayState>;
    if (!parsed.dataUrl) return null;
    return {
      dataUrl: parsed.dataUrl,
      name: parsed.name || "Reference",
      visible: parsed.visible ?? true,
      onTop: parsed.onTop ?? false,
      opacity: typeof parsed.opacity === "number" ? parsed.opacity : 0.4,
      scale: typeof parsed.scale === "number" ? parsed.scale : 1,
      offsetX: typeof parsed.offsetX === "number" ? parsed.offsetX : 0,
      offsetY: typeof parsed.offsetY === "number" ? parsed.offsetY : 0,
    };
  } catch {
    return null;
  }
}

function saveRefOverlay(assetId: string, overlay: ReferenceOverlayState | null): void {
  try {
    const key = `${REF_STORAGE_PREFIX}${assetId}`;
    if (!overlay) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(overlay));
  } catch {
    // Ignore storage quota errors for large reference images (still kept in memory for session)
  }
}

interface AssetEditorModalProps {
  open: boolean;
  initialAsset: CustomAsset | null;
  isNew: boolean;
  onClose: () => void;
  onSave: (asset: CustomAsset, options?: { addToStage?: boolean }) => void;
}

const QUICK_PALETTE = [
  "#0A0A0A",
  "#FFFFFF",
  "#91D8E6",
  "#2F6446",
  "#2B974C",
  "#F7F9F8",
  "#4A424D",
  "#F6E31B",
  "#E0533C",
  "#F4A261",
  "#7A4F2B",
  "#6B7280",
  "#3B82F6",
  "#A855F7",
  "#F472B6",
  "#14B8A6",
];

const SHAPE_LABELS: Record<CustomShapeKind, string> = {
  rect: "Rectangle",
  ellipse: "Circle",
  triangle: "Triangle",
  star: "Star",
  line: "Line",
  brush: "Freehand Path",
  polygon: "Polygon",
  text: "Text",
};

const TOOL_GROUPS: { id: EditorTool; label: string; icon: typeof Brush }[][] = [
  [
    { id: "select", label: "Select & Scale (V)", icon: MousePointer2 },
    { id: "reshape", label: "Reshape & Curve Edges (A)", icon: Waypoints },
  ],
  [
    { id: "brush", label: "Freehand Path (B)", icon: Brush },
    { id: "fill", label: "Fill Color (G)", icon: PaintBucket },
    { id: "eyedropper", label: "Color Picker / Eyedropper (I)", icon: Pipette },
    { id: "text", label: "Text (T)", icon: Type },
    { id: "line", label: "Line (L)", icon: Minus },
  ],
  [
    { id: "rect", label: "Rectangle (R)", icon: Square },
    { id: "ellipse", label: "Circle (O)", icon: Circle },
    { id: "triangle", label: "Triangle", icon: Triangle },
    { id: "star", label: "Star", icon: Star },
    { id: "polygon", label: "Polygon (P)", icon: Pentagon },
  ],
];

type HandleKind = "nw" | "n" | "ne" | "e" | "se" | "s" | "sw" | "w" | "rot";
const SCALE_HANDLES: Exclude<HandleKind, "rot">[] = [
  "nw",
  "n",
  "ne",
  "e",
  "se",
  "s",
  "sw",
  "w",
];

interface DragState {
  kind:
    | "move"
    | "scale"
    | "rotate"
    | "reshape-node"
    | "reshape-handle"
    | "draw-shape"
    | "draw-line"
    | "draw-brush"
    | "move-ref"
    | "pan";
  handle?: HandleKind;
  nodeIndex?: number;
  bezierArm?: "in" | "out";
  startAssetX: number;
  startAssetY: number;
  startClientX: number;
  startClientY: number;
  startPanX: number;
  startPanY: number;
  startRefOffsetX?: number;
  startRefOffsetY?: number;
  baseShape?: CustomAssetShape;
  baseShapesMap?: Record<string, { x: number; y: number }>;
  selectionCenterStart?: { x: number; y: number };
  tempShapeId?: string;
  didMove?: boolean;
  snapshotCommitted?: boolean;
  snapStartMatch?: OpenEndpointMatch | null;
  snapEndMatch?: OpenEndpointMatch | null;
  lastEndLocal?: { x: number; y: number };
}

const MAX_HISTORY = 60;
const BEZIER_CIRCLE_K = 0.55228475;

function getSelectionHandles(shape: CustomAssetShape, effectiveScale: number) {
  const b = getShapeLocalBounds(shape);
  const s = Math.max(0.25, effectiveScale);
  const pad = 5 / s;
  const minX = b.minX - pad;
  const maxX = b.maxX + pad;
  const minY = b.minY - pad;
  const maxY = b.maxY + pad;
  const midX = (minX + maxX) / 2;
  const midY = (minY + maxY) / 2;
  const rotDist = 26 / s;
  return {
    nw: localToShapeAsset(shape, minX, minY),
    n: localToShapeAsset(shape, midX, minY),
    ne: localToShapeAsset(shape, maxX, minY),
    e: localToShapeAsset(shape, maxX, midY),
    se: localToShapeAsset(shape, maxX, maxY),
    s: localToShapeAsset(shape, midX, maxY),
    sw: localToShapeAsset(shape, minX, maxY),
    w: localToShapeAsset(shape, minX, midY),
    topMid: localToShapeAsset(shape, midX, minY),
    rot: localToShapeAsset(shape, midX, minY - rotDist),
  };
}

function clampVal(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

/** Find the closest point & parameter t along a polygon/Bezier edge for splitting. */
function findClosestEdgeOnPath(
  pts: VectorPathPoint[],
  closed: boolean,
  px: number,
  py: number,
  maxDist: number
): { segIndex: number; t: number; dist: number } | null {
  const count = closed ? pts.length : pts.length - 1;
  let best: { segIndex: number; t: number; dist: number } | null = null;
  for (let i = 0; i < count; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    if (segmentHasCurve(a, b)) {
      const steps = 18;
      let prevPt = evalCubicBezierPoint(a, b, 0);
      for (let s = 1; s <= steps; s++) {
        const t1 = s / steps;
        const curPt = evalCubicBezierPoint(a, b, t1);
        const dx = curPt.x - prevPt.x;
        const dy = curPt.y - prevPt.y;
        const lenSq = dx * dx + dy * dy;
        const frac =
          lenSq > 0.0001
            ? Math.max(0, Math.min(1, ((px - prevPt.x) * dx + (py - prevPt.y) * dy) / lenSq))
            : 0;
        const d = Math.hypot(
          px - (prevPt.x + frac * dx),
          py - (prevPt.y + frac * dy)
        );
        if (d < maxDist && (!best || d < best.dist)) {
          best = { segIndex: i, t: (s - 1 + frac) / steps, dist: d };
        }
        prevPt = curPt;
      }
    } else {
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const lenSq = dx * dx + dy * dy;
      const t =
        lenSq > 0.0001
          ? Math.max(0, Math.min(1, ((px - a.x) * dx + (py - a.y) * dy) / lenSq))
          : 0;
      const d = Math.hypot(px - (a.x + t * dx), py - (a.y + t * dy));
      if (d < maxDist && (!best || d < best.dist)) {
        best = { segIndex: i, t, dist: d };
      }
    }
  }
  return best;
}

/** Convert geometric shapes to editable vector nodes (4 true Bezier handles for circles, like Scratch). */
function convertShapeToPolygonPoints(shape: CustomAssetShape): CustomAssetShape {
  if (shape.points && shape.points.length > 0) return shape;
  const hw = Math.abs(shape.width) / 2;
  const hh = Math.abs(shape.height) / 2;
  if (shape.kind === "rect") {
    return {
      ...shape,
      kind: "polygon",
      closed: true,
      cornerRadius: 0,
      points: [
        { x: -hw, y: -hh, mode: "pointed" },
        { x: hw, y: -hh, mode: "pointed" },
        { x: hw, y: hh, mode: "pointed" },
        { x: -hw, y: hh, mode: "pointed" },
      ],
    };
  }
  if (shape.kind === "triangle") {
    return {
      ...shape,
      kind: "polygon",
      closed: true,
      points: [
        { x: 0, y: -hh, mode: "pointed" },
        { x: hw, y: hh, mode: "pointed" },
        { x: -hw, y: hh, mode: "pointed" },
      ],
    };
  }
  if (shape.kind === "star") {
    const pts: VectorPathPoint[] = [];
    for (let i = 0; i < 10; i++) {
      const r = i % 2 === 0 ? 1 : 0.44;
      const a = (i * Math.PI) / 5 - Math.PI / 2;
      pts.push({ x: Math.cos(a) * hw * r, y: Math.sin(a) * hh * r, mode: "pointed" });
    }
    return { ...shape, kind: "polygon", closed: true, points: pts };
  }
  if (shape.kind === "ellipse") {
    const kx = hw * BEZIER_CIRCLE_K;
    const ky = hh * BEZIER_CIRCLE_K;
    return {
      ...shape,
      kind: "polygon",
      closed: true,
      points: [
        { x: 0, y: -hh, hIn: { x: -kx, y: 0 }, hOut: { x: kx, y: 0 }, mode: "curved" },
        { x: hw, y: 0, hIn: { x: 0, y: -ky }, hOut: { x: 0, y: ky }, mode: "curved" },
        { x: 0, y: hh, hIn: { x: kx, y: 0 }, hOut: { x: -kx, y: 0 }, mode: "curved" },
        { x: -hw, y: 0, hIn: { x: 0, y: ky }, hOut: { x: 0, y: -ky }, mode: "curved" },
      ],
    };
  }
  return shape;
}

/** Stroke a path twice (white halo + dark studio ink) so selection gizmos read clearly on any color. */
function strokeStudioOutline(
  ctx: CanvasRenderingContext2D,
  lineWidth: number,
  dash?: number[]
): void {
  ctx.save();
  ctx.strokeStyle = "rgba(255,255,255,0.92)";
  ctx.lineWidth = lineWidth + 2;
  if (dash) ctx.setLineDash(dash);
  ctx.stroke();
  ctx.strokeStyle = "#0a0a0a";
  ctx.lineWidth = lineWidth;
  ctx.stroke();
  ctx.restore();
}

export function AssetEditorModal({
  open,
  initialAsset,
  isNew,
  onClose,
  onSave,
}: AssetEditorModalProps) {
  const [draft, setDraft] = useState<CustomAsset | null>(null);
  const [history, setHistory] = useState<CustomAsset[]>([]);
  const [future, setFuture] = useState<CustomAsset[]>([]);
  const [tool, setTool] = useState<EditorTool>("brush");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [selectedNodeIndex, setSelectedNodeIndex] = useState<number | null>(null);
  const [hoveredNodeIndex, setHoveredNodeIndex] = useState<number | null>(null);
  const [hoveredHandleArm, setHoveredHandleArm] = useState<"in" | "out" | null>(null);
  const [hoveredShapeId, setHoveredShapeId] = useState<string | null>(null);
  const [hoverCursor, setHoverCursor] = useState<string | null>(null);
  const [fillColor, setFillColor] = useState<string>("#2B974C");
  const [fillGradient, setFillGradient] = useState<VectorGradient | null>(null);
  const [fillTransparent, setFillTransparent] = useState(false);
  const [strokeColor, setStrokeColor] = useState<string>("#0A0A0A");
  const [strokeGradient, setStrokeGradient] = useState<VectorGradient | null>(null);
  const [strokeTransparent, setStrokeTransparent] = useState(false);
  const [customColors, setCustomColors] = useState<string[]>(() => loadCustomColors());
  const [strokeWidth, setStrokeWidth] = useState<number>(4);
  const [brushSize, setBrushSize] = useState<number>(8);
  const [cornerRadius, setCornerRadius] = useState<number>(0);
  const [fontSize, setFontSize] = useState<number>(44);
  const [fontBold, setFontBold] = useState<boolean>(true);
  const [showGrid, setShowGrid] = useState<boolean>(false);
  const [zoom, setZoom] = useState<number>(1);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [cursorPos, setCursorPos] = useState<{ x: number; y: number } | null>(null);
  const [polyPoints, setPolyPoints] = useState<VectorPathPoint[]>([]);
  const [textureTick, setTextureTick] = useState(0);
  const [spaceDown, setSpaceDown] = useState(false);
  const [clipboardShape, setClipboardShape] = useState<CustomAssetShape | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState<boolean>(true);
  const [snapState, setSnapState] = useState<{ x: boolean; y: boolean }>({ x: false, y: false });
  const [endpointSnap, setEndpointSnap] = useState<{
    x: number;
    y: number;
    closing?: boolean;
  } | null>(null);

  // Reference tracing image overlay (editor-only; never baked into vector output)
  const [refOverlay, setRefOverlay] = useState<ReferenceOverlayState | null>(null);
  const [refImageEl, setRefImageEl] = useState<HTMLImageElement | null>(null);
  const [movingRef, setMovingRef] = useState<boolean>(false);
  const refFileInputRef = useRef<HTMLInputElement | null>(null);

  // Texture controls state (neutral grayscale paper textures)
  const [textureScope, setTextureScope] = useState<TextureScope>("selected");
  const [activeTexture, setActiveTexture] = useState<VectorTextureId>("none");
  const [textureStrength, setTextureStrength] = useState<number>(0.6);
  const [textureScale, setTextureScale] = useState<number>(1.0);
  const [includeBgInTextureAll, setIncludeBgInTextureAll] = useState<boolean>(false);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const dragRef = useRef<DragState | null>(null);
  const draftRef = useRef<CustomAsset | null>(null);
  draftRef.current = draft;

  const [eyedropperTarget, setEyedropperTarget] = useState<"fill" | "stroke">("fill");
  const [eyedropperPromptLabel, setEyedropperPromptLabel] = useState<string | null>(null);
  const eyedropperCallbackRef = useRef<{
    returnTool: EditorTool;
    apply: (css: string) => void;
  } | null>(null);
  const eyedropperSampleCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const [viewportSize, setViewportSize] = useState<{ w: number; h: number }>({
    w: 800,
    h: 520,
  });

  // Preload grayscale textures & reset state when opened
  useEffect(() => {
    if (!open || !initialAsset) return;
    preloadVectorTextures();
    const copy = cloneCustomAsset(initialAsset);
    setDraft(copy);
    setHistory([]);
    setFuture([]);
    setSelectedIds([]);
    setSelectedNodeIndex(null);
    setHoveredNodeIndex(null);
    setHoveredHandleArm(null);
    setPolyPoints([]);
    setZoom(1);
    setPan({ x: 0, y: 0 });
    setSnapState({ x: false, y: false });
    setMovingRef(false);
    eyedropperCallbackRef.current = null;
    setEyedropperPromptLabel(null);
    setTool(copy.shapes.length > 0 ? "select" : "brush");
    setTextureScope(copy.shapes.length === 0 ? "all" : "selected");
    setIncludeBgInTextureAll(false);
    setActiveTexture(copy.backgroundTextureId ?? "none");
    setTextureStrength(copy.backgroundTextureStrength ?? 0.6);
    setTextureScale(copy.backgroundTextureScale ?? 1.0);
    setRefOverlay(loadRefOverlay(copy.id));
    setCustomColors(loadCustomColors());
  }, [open, initialAsset]);

  // Load reference overlay image element
  useEffect(() => {
    if (!refOverlay?.dataUrl) {
      setRefImageEl(null);
      return;
    }
    const img = new Image();
    img.onload = () => setRefImageEl(img);
    img.onerror = () => setRefImageEl(null);
    img.src = refOverlay.dataUrl;
  }, [refOverlay?.dataUrl]);

  // Persist reference overlay per asset id (editor-only, never pollutes vector exports)
  useEffect(() => {
    if (!open || !draft?.id) return;
    saveRefOverlay(draft.id, refOverlay);
  }, [open, draft?.id, refOverlay]);

  // Repaint when uncolored texture tiles finish loading
  useEffect(() => {
    if (!open) return;
    return subscribeAssetImageLoads(() => setTextureTick((t) => t + 1));
  }, [open]);

  const hasDraft = Boolean(draft);

  // Track editor canvas container dimensions once the modal stage actually mounts
  useEffect(() => {
    if (!open || !hasDraft) return;
    const el = stageRef.current;
    if (!el) return;
    const update = () => {
      const r = el.getBoundingClientRect();
      const nextW = Math.round(r.width);
      const nextH = Math.round(r.height);
      if (nextW > 10 && nextH > 10) {
        setViewportSize((prev) =>
          prev.w === nextW && prev.h === nextH ? prev : { w: nextW, h: nextH }
        );
      }
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [open, sidebarOpen, hasDraft]);

  const primarySelectedId = selectedIds[selectedIds.length - 1] ?? null;
  const selectedShape = useMemo(
    () => draft?.shapes.find((s) => s.id === primarySelectedId) ?? null,
    [draft, primarySelectedId]
  );

  // Keep selectedNodeIndex valid when shape changes
  useEffect(() => {
    if (
      selectedNodeIndex !== null &&
      (!selectedShape?.points || selectedNodeIndex >= selectedShape.points.length)
    ) {
      setSelectedNodeIndex(null);
    }
  }, [selectedShape?.id, selectedShape?.points?.length, selectedNodeIndex]);

  // Sync active controls when primary selected shape changes or clears
  useEffect(() => {
    if (!selectedShape) {
      setSelectedNodeIndex(null);
      if (draftRef.current?.kind === "background") {
        setActiveTexture(draftRef.current.backgroundTextureId ?? "none");
        setTextureStrength(draftRef.current.backgroundTextureStrength ?? 0.6);
        setTextureScale(draftRef.current.backgroundTextureScale ?? 1.0);
      }
      return;
    }
    if (selectedShape.fillGradient && selectedShape.fillGradient.stops.length >= 2) {
      setFillTransparent(false);
      setFillGradient(selectedShape.fillGradient);
    } else if (isColorTransparent(selectedShape.fill)) {
      setFillTransparent(true);
      setFillGradient(null);
    } else {
      setFillTransparent(false);
      setFillGradient(null);
      setFillColor(selectedShape.fill);
    }
    if (selectedShape.strokeGradient && selectedShape.strokeGradient.stops.length >= 2) {
      setStrokeTransparent(false);
      setStrokeGradient(selectedShape.strokeGradient);
      setStrokeWidth(Math.max(1, selectedShape.strokeWidth));
    } else if (isColorTransparent(selectedShape.stroke) || selectedShape.strokeWidth <= 0) {
      setStrokeTransparent(true);
      setStrokeGradient(null);
    } else {
      setStrokeTransparent(false);
      setStrokeGradient(null);
      setStrokeColor(selectedShape.stroke);
      setStrokeWidth(selectedShape.strokeWidth);
    }
    if (selectedShape.kind === "rect") {
      setCornerRadius(selectedShape.cornerRadius ?? 0);
    }
    if (selectedShape.kind === "text") {
      setFontSize(selectedShape.fontSize ?? 44);
      setFontBold(selectedShape.fontWeight === "bold");
    }
    setActiveTexture(selectedShape.textureId ?? "none");
    setTextureStrength(selectedShape.textureStrength ?? 0.6);
    setTextureScale(selectedShape.textureScale ?? 1.0);
  }, [selectedShape?.id]);

  // Auto-convert selected primitive shape to editable vector points when entering Reshape tool
  useEffect(() => {
    if (tool !== "reshape" || !selectedShape) return;
    if (selectedShape.kind === "text") return;
    if (selectedShape.points && selectedShape.points.length > 0) return;
    const poly = convertShapeToPolygonPoints(selectedShape);
    if (!poly.points || poly.points.length === 0) return;
    setDraft((prev) =>
      prev
        ? {
            ...prev,
            updatedAt: Date.now(),
            shapes: prev.shapes.map((s) => (s.id === selectedShape.id ? poly : s)),
          }
        : prev
    );
  }, [tool, selectedShape?.id]);

  const fitScale = useMemo(() => {
    if (!draft) return 1;
    const pad = 64;
    const sx = Math.max(100, viewportSize.w - pad) / draft.width;
    const sy = Math.max(100, viewportSize.h - pad) / draft.height;
    return Math.max(0.15, Math.min(2.5, Math.min(sx, sy)));
  }, [draft?.width, draft?.height, viewportSize]);

  const effectiveScale = fitScale * zoom;
  const endpointSnapTol = Math.min(20, 12 / Math.max(0.25, effectiveScale));

  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;
  const panRef = useRef(pan);
  panRef.current = pan;

  useEffect(() => {
    if (!open) return;
    const el = canvasRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      const cx = e.clientX - rect.left - rect.width / 2;
      const cy = e.clientY - rect.top - rect.height / 2;
      const oldZoom = zoomRef.current;
      const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
      const nextZoom = clampVal(oldZoom * factor, 0.15, 6);
      const ratio = nextZoom / oldZoom;
      const oldPan = panRef.current;
      setZoom(nextZoom);
      setPan({
        x: cx - (cx - oldPan.x) * ratio,
        y: cy - (cy - oldPan.y) * ratio,
      });
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [open, draft?.id]);

  const commitSnapshot = useCallback((snapshot?: CustomAsset) => {
    const base = snapshot ?? draftRef.current;
    if (!base) return;
    setHistory((h) => [...h.slice(-(MAX_HISTORY - 1)), cloneCustomAsset(base)]);
    setFuture([]);
  }, []);

  const handleUndo = useCallback(() => {
    setHistory((h) => {
      if (h.length === 0 || !draftRef.current) return h;
      const prev = h[h.length - 1];
      const currentSnap = cloneCustomAsset(draftRef.current);
      setFuture((f) => [currentSnap, ...f.slice(0, MAX_HISTORY - 1)]);
      setDraft(prev);
      setSelectedIds((ids) => ids.filter((id) => prev.shapes.some((s) => s.id === id)));
      return h.slice(0, -1);
    });
  }, []);

  const handleRedo = useCallback(() => {
    setFuture((f) => {
      if (f.length === 0 || !draftRef.current) return f;
      const next = f[0];
      const currentSnap = cloneCustomAsset(draftRef.current);
      setHistory((h) => [...h.slice(-(MAX_HISTORY - 1)), currentSnap]);
      setDraft(next);
      setSelectedIds((ids) => ids.filter((id) => next.shapes.some((s) => s.id === id)));
      return f.slice(1);
    });
  }, []);

  const updateSelectedShapes = useCallback(
    (updater: (s: CustomAssetShape) => CustomAssetShape, commit = false) => {
      if (selectedIds.length === 0) return;
      if (commit) commitSnapshot();
      const idSet = new Set(selectedIds);
      setDraft((prev) =>
        prev
          ? {
              ...prev,
              updatedAt: Date.now(),
              shapes: prev.shapes.map((s) => (idSet.has(s.id) ? updater(s) : s)),
            }
          : prev
      );
    },
    [selectedIds, commitSnapshot]
  );

  const deleteShapeById = useCallback(
    (id: string) => {
      if (!draftRef.current) return;
      commitSnapshot();
      setDraft((prev) =>
        prev
          ? { ...prev, updatedAt: Date.now(), shapes: prev.shapes.filter((s) => s.id !== id) }
          : prev
      );
      setSelectedIds((ids) => ids.filter((x) => x !== id));
    },
    [commitSnapshot]
  );

  const deleteSelected = useCallback(() => {
    if (selectedIds.length === 0 || !draftRef.current) return;
    commitSnapshot();
    const idSet = new Set(selectedIds);
    setDraft((prev) =>
      prev
        ? { ...prev, updatedAt: Date.now(), shapes: prev.shapes.filter((s) => !idSet.has(s.id)) }
        : prev
    );
    setSelectedIds([]);
  }, [selectedIds, commitSnapshot]);

  const duplicateSelected = useCallback(() => {
    const cur = draftRef.current;
    if (!cur || selectedIds.length === 0) return;
    const idSet = new Set(selectedIds);
    const copies: CustomAssetShape[] = cur.shapes
      .filter((s) => idSet.has(s.id))
      .map((s) => ({
        ...JSON.parse(JSON.stringify(s)),
        id: uid("sh"),
        x: s.x + 18,
        y: s.y + 18,
      }));
    if (copies.length === 0) return;
    commitSnapshot(cur);
    setDraft((prev) =>
      prev ? { ...prev, updatedAt: Date.now(), shapes: [...prev.shapes, ...copies] } : prev
    );
    setSelectedIds(copies.map((c) => c.id));
    setTool("select");
  }, [selectedIds, commitSnapshot]);

  const centerSelectedOnCanvas = useCallback(() => {
    const cur = draftRef.current;
    if (!cur || selectedIds.length === 0) return;
    const idSet = new Set(selectedIds);
    const targets = cur.shapes.filter((s) => idSet.has(s.id));
    if (targets.length === 0) return;
    const avgX = targets.reduce((sum, s) => sum + s.x, 0) / targets.length;
    const avgY = targets.reduce((sum, s) => sum + s.y, 0) / targets.length;
    const dx = cur.width / 2 - avgX;
    const dy = cur.height / 2 - avgY;
    commitSnapshot(cur);
    setDraft((prev) =>
      prev
        ? {
            ...prev,
            updatedAt: Date.now(),
            shapes: prev.shapes.map((s) =>
              idSet.has(s.id) ? { ...s, x: s.x + dx, y: s.y + dy } : s
            ),
          }
        : prev
    );
  }, [selectedIds, commitSnapshot]);

  const moveShapeOrder = useCallback(
    (id: string, action: "up" | "down" | "front" | "back") => {
      const cur = draftRef.current;
      if (!cur) return;
      const idx = cur.shapes.findIndex((s) => s.id === id);
      if (idx === -1) return;
      const next = [...cur.shapes];
      const [item] = next.splice(idx, 1);
      if (action === "up") next.splice(Math.min(next.length, idx + 1), 0, item);
      else if (action === "down") next.splice(Math.max(0, idx - 1), 0, item);
      else if (action === "front") next.push(item);
      else next.unshift(item);
      commitSnapshot(cur);
      setDraft((prev) => (prev ? { ...prev, updatedAt: Date.now(), shapes: next } : prev));
    },
    [commitSnapshot]
  );

  // ---------- Scratch-style Node Curve Mode Helpers ----------

  const setSelectedNodeMode = useCallback(
    (mode: "curved" | "pointed") => {
      if (!selectedShape?.points || selectedNodeIndex === null) return;
      const cur = draftRef.current;
      if (!cur) return;
      const pts = selectedShape.points;
      const idx = selectedNodeIndex;
      if (idx < 0 || idx >= pts.length) return;
      commitSnapshot(cur);
      const nextPts = pts.map((pt, i): VectorPathPoint => {
        if (i !== idx) return pt;
        if (mode === "pointed") {
          return { x: pt.x, y: pt.y, mode: "pointed" };
        }
        const { hIn, hOut } = computeSmoothHandlesForNode(
          pts,
          idx,
          Boolean(selectedShape.closed)
        );
        return { x: pt.x, y: pt.y, hIn, hOut, mode: "curved" };
      });
      setDraft((prev) =>
        prev
          ? {
              ...prev,
              updatedAt: Date.now(),
              shapes: prev.shapes.map((s) =>
                s.id === selectedShape.id
                  ? normalizePathShapeBounds({ ...s, points: nextPts })
                  : s
              ),
            }
          : prev
      );
    },
    [selectedShape, selectedNodeIndex, commitSnapshot]
  );

  const handleConnectSelectedLines = useCallback(() => {
    const cur = draftRef.current;
    if (!cur || selectedIds.length < 2) return;
    const result = connectOpenPaths(cur.shapes, selectedIds, 28);
    if (!result) return;
    const removedSet = new Set(result.removedIds);
    commitSnapshot(cur);
    setDraft((prev) =>
      prev
        ? {
            ...prev,
            updatedAt: Date.now(),
            shapes: prev.shapes
              .filter((s) => !removedSet.has(s.id))
              .map((s) => (s.id === result.merged.id ? result.merged : s)),
          }
        : prev
    );
    setSelectedIds([result.merged.id]);
    setSelectedNodeIndex(null);
  }, [selectedIds, commitSnapshot]);

  const deleteSelectedNode = useCallback(() => {
    if (!selectedShape?.points || selectedNodeIndex === null) return;
    const minPts = selectedShape.closed ? 3 : 2;
    if (selectedShape.points.length <= minPts) return;
    commitSnapshot();
    const removeIdx = selectedNodeIndex;
    setDraft((prev) =>
      prev
        ? {
            ...prev,
            updatedAt: Date.now(),
            shapes: prev.shapes.map((s) =>
              s.id === selectedShape.id && s.points
                ? normalizePathShapeBounds({
                    ...s,
                    points: s.points.filter((_, idx) => idx !== removeIdx),
                  })
                : s
            ),
          }
        : prev
    );
    setSelectedNodeIndex(null);
  }, [selectedShape, selectedNodeIndex, commitSnapshot]);

  // ---------- Reference Image Upload ----------

  const handleUploadReferenceFile = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result);
      setRefOverlay({
        dataUrl,
        name: file.name,
        visible: true,
        onTop: false,
        opacity: 0.4,
        scale: 1,
        offsetX: 0,
        offsetY: 0,
      });
      setMovingRef(false);
    };
    reader.readAsDataURL(file);
  };

  // ---------- Texture Application (Explicit Picked vs All Scope) ----------

  const applyTextureToAllVectors = useCallback(
    (textureId: VectorTextureId, strength = textureStrength, scale = textureScale) => {
      const cur = draftRef.current;
      if (!cur) return;
      setActiveTexture(textureId);
      setTextureStrength(strength);
      setTextureScale(scale);
      commitSnapshot(cur);
      setDraft((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          updatedAt: Date.now(),
          ...(prev.kind === "background" && includeBgInTextureAll
            ? {
                backgroundTextureId: textureId,
                backgroundTextureStrength: strength,
                backgroundTextureScale: scale,
              }
            : {}),
          shapes: prev.shapes.map((s) => ({
            ...s,
            textureId,
            textureStrength: strength,
            textureScale: scale,
          })),
        };
      });
    },
    [textureStrength, textureScale, includeBgInTextureAll, commitSnapshot]
  );

  const handleSelectTextureSwatch = useCallback(
    (textureId: VectorTextureId) => {
      if (textureScope === "all") {
        applyTextureToAllVectors(textureId, textureStrength, textureScale);
        return;
      }
      setActiveTexture(textureId);
      if (selectedIds.length > 0) {
        updateSelectedShapes(
          (s) => ({ ...s, textureId, textureStrength, textureScale }),
          true
        );
      } else if (draftRef.current?.kind === "background") {
        commitSnapshot();
        setDraft((prev) =>
          prev
            ? {
                ...prev,
                updatedAt: Date.now(),
                backgroundTextureId: textureId,
                backgroundTextureStrength: textureStrength,
                backgroundTextureScale: textureScale,
              }
            : prev
        );
      }
    },
    [
      textureScope,
      textureStrength,
      textureScale,
      selectedIds.length,
      applyTextureToAllVectors,
      updateSelectedShapes,
      commitSnapshot,
    ]
  );

  const updateTextureParamsLive = useCallback(
    (nextStrength: number, nextScale: number) => {
      setTextureStrength(nextStrength);
      setTextureScale(nextScale);
      if (textureScope === "all") {
        setDraft((prev) =>
          prev
            ? {
                ...prev,
                updatedAt: Date.now(),
                ...(prev.kind === "background" &&
                includeBgInTextureAll &&
                prev.backgroundTextureId &&
                prev.backgroundTextureId !== "none"
                  ? {
                      backgroundTextureStrength: nextStrength,
                      backgroundTextureScale: nextScale,
                    }
                  : {}),
                shapes: prev.shapes.map((s) =>
                  s.textureId && s.textureId !== "none"
                    ? { ...s, textureStrength: nextStrength, textureScale: nextScale }
                    : s
                ),
              }
            : prev
        );
        return;
      }
      if (selectedIds.length > 0) {
        const idSet = new Set(selectedIds);
        setDraft((prev) =>
          prev
            ? {
                ...prev,
                updatedAt: Date.now(),
                shapes: prev.shapes.map((s) =>
                  idSet.has(s.id) && s.textureId && s.textureId !== "none"
                    ? { ...s, textureStrength: nextStrength, textureScale: nextScale }
                    : s
                ),
              }
            : prev
        );
      } else if (draftRef.current?.kind === "background") {
        setDraft((prev) =>
          prev && prev.backgroundTextureId && prev.backgroundTextureId !== "none"
            ? {
                ...prev,
                updatedAt: Date.now(),
                backgroundTextureStrength: nextStrength,
                backgroundTextureScale: nextScale,
              }
            : prev
        );
      }
    },
    [textureScope, includeBgInTextureAll, selectedIds]
  );

  const finalizePolygon = useCallback(() => {
    const cur = draftRef.current;
    if (polyPoints.length < 3 || !cur) {
      setPolyPoints([]);
      return null;
    }
    const raw: CustomAssetShape = {
      id: uid("sh"),
      kind: "polygon",
      x: 0,
      y: 0,
      width: 10,
      height: 10,
      rotation: 0,
      fill: fillGradient ? fillColor : fillTransparent ? "transparent" : fillColor,
      fillGradient: fillGradient ? JSON.parse(JSON.stringify(fillGradient)) : null,
      stroke: strokeGradient ? strokeColor : strokeTransparent ? "transparent" : strokeColor,
      strokeGradient: strokeGradient ? JSON.parse(JSON.stringify(strokeGradient)) : null,
      strokeWidth: strokeTransparent && !strokeGradient ? 0 : strokeWidth,
      opacity: 1,
      points: polyPoints.map((p) => ({ ...p, mode: "pointed" as const })),
      closed: true,
      textureId: activeTexture !== "none" ? activeTexture : "none",
      textureStrength,
      textureScale,
    };
    const normalized = normalizePathShapeBounds(raw);
    commitSnapshot(cur);
    setDraft((prev) =>
      prev ? { ...prev, updatedAt: Date.now(), shapes: [...prev.shapes, normalized] } : prev
    );
    setPolyPoints([]);
    setSelectedIds([normalized.id]);
    return normalized;
  }, [
    polyPoints,
    fillTransparent,
    fillColor,
    fillGradient,
    strokeTransparent,
    strokeColor,
    strokeGradient,
    strokeWidth,
    activeTexture,
    textureStrength,
    textureScale,
    commitSnapshot,
  ]);

  // Keyboard shortcuts
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const typing =
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable);
      if (e.key === "Escape") {
        if (eyedropperCallbackRef.current) {
          const ret = eyedropperCallbackRef.current.returnTool;
          eyedropperCallbackRef.current = null;
          setEyedropperPromptLabel(null);
          setTool(ret);
        } else if (movingRef) setMovingRef(false);
        else if (polyPoints.length > 0) setPolyPoints([]);
        else onClose();
        return;
      }
      if (typing) return;

      if (e.code === "Space") {
        e.preventDefault();
        setSpaceDown(true);
        return;
      }
      const mod = e.metaKey || e.ctrlKey;
      const k = e.key.toLowerCase();

      if (mod && k === "a") {
        if (draftRef.current) {
          e.preventDefault();
          setSelectedIds(draftRef.current.shapes.map((s) => s.id));
          setTool("select");
        }
        return;
      }
      if (mod && k === "z") {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
        return;
      }
      if (mod && k === "y") {
        e.preventDefault();
        handleRedo();
        return;
      }
      if (mod && k === "d") {
        if (selectedIds.length > 0) {
          e.preventDefault();
          duplicateSelected();
        }
        return;
      }
      if (mod && k === "c") {
        if (selectedShape) {
          setClipboardShape(JSON.parse(JSON.stringify(selectedShape)));
        }
        return;
      }
      if (mod && k === "v") {
        if (clipboardShape && draftRef.current) {
          e.preventDefault();
          commitSnapshot();
          const copy: CustomAssetShape = {
            ...JSON.parse(JSON.stringify(clipboardShape)),
            id: uid("sh"),
            x: clipboardShape.x + 20,
            y: clipboardShape.y + 20,
          };
          setDraft((prev) =>
            prev ? { ...prev, updatedAt: Date.now(), shapes: [...prev.shapes, copy] } : prev
          );
          setSelectedIds([copy.id]);
          setTool("select");
        }
        return;
      }
      if (mod && k === "j") {
        e.preventDefault();
        handleConnectSelectedLines();
        return;
      }
      if (!mod && !e.altKey) {
        if (k === "v") {
          setMovingRef(false);
          setTool("select");
        } else if (k === "a") {
          setMovingRef(false);
          setTool("reshape");
        } else if (k === "b") {
          setMovingRef(false);
          setTool("brush");
        } else if (k === "g") {
          setMovingRef(false);
          setTool("fill");
        } else if (k === "i") {
          setMovingRef(false);
          eyedropperCallbackRef.current = null;
          setEyedropperPromptLabel(null);
          setTool("eyedropper");
        } else if (k === "t") {
          setMovingRef(false);
          setTool("text");
        } else if (k === "l") {
          setMovingRef(false);
          setTool("line");
        } else if (k === "r") {
          setMovingRef(false);
          setTool("rect");
        } else if (k === "o") {
          setMovingRef(false);
          setTool("ellipse");
        } else if (k === "p") {
          setMovingRef(false);
          setTool("polygon");
        }
      }
      if (e.key === "Enter" && tool === "polygon" && polyPoints.length >= 3) {
        e.preventDefault();
        finalizePolygon();
        return;
      }
      if (e.key === "Delete" || e.key === "Backspace") {
        if (tool === "reshape" && selectedNodeIndex !== null) {
          e.preventDefault();
          deleteSelectedNode();
        } else if (selectedIds.length > 0) {
          e.preventDefault();
          deleteSelected();
        }
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === "Space") setSpaceDown(false);
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
    };
  }, [
    open,
    onClose,
    handleUndo,
    handleRedo,
    selectedIds,
    selectedShape,
    selectedNodeIndex,
    deleteSelected,
    deleteSelectedNode,
    duplicateSelected,
    clipboardShape,
    commitSnapshot,
    tool,
    polyPoints,
    finalizePolygon,
    movingRef,
    handleConnectSelectedLines,
  ]);

  const sampleColorAtAsset = useCallback(
    (assetX: number, assetY: number): string => {
      const cur = draftRef.current;
      if (!cur) return "transparent";
      let sc = eyedropperSampleCanvasRef.current;
      if (!sc) {
        sc = document.createElement("canvas");
        sc.width = 3;
        sc.height = 3;
        eyedropperSampleCanvasRef.current = sc;
      }
      const sctx = sc.getContext("2d", { willReadFrequently: true });
      if (!sctx) return "transparent";

      const drawRefToSampler = (alpha: number) => {
        if (!refOverlay?.visible || !refImageEl) return;
        const imgRatio =
          (refImageEl.naturalWidth || 1) / Math.max(1, refImageEl.naturalHeight || 1);
        const artRatio = cur.width / Math.max(1, cur.height);
        const baseW = imgRatio >= artRatio ? cur.width : cur.height * imgRatio;
        const baseH = imgRatio >= artRatio ? cur.width / imgRatio : cur.height;
        const rw = baseW * refOverlay.scale;
        const rh = baseH * refOverlay.scale;
        const rx = cur.width / 2 + refOverlay.offsetX - rw / 2;
        const ry = cur.height / 2 + refOverlay.offsetY - rh / 2;
        sctx.save();
        sctx.globalAlpha = alpha;
        sctx.drawImage(refImageEl, rx, ry, rw, rh);
        sctx.restore();
      };

      sctx.setTransform(1, 0, 0, 1, 0, 0);
      sctx.clearRect(0, 0, 3, 3);
      sctx.translate(1.5 - assetX, 1.5 - assetY);

      const hasBgBase =
        !isColorTransparent(cur.backgroundColor) ||
        Boolean(cur.backgroundGradient && cur.backgroundGradient.stops.length >= 2);
      if (hasBgBase) {
        const bgOnly: CustomAsset = { ...cur, shapes: [] };
        const bgCanvas = renderAssetToCanvas(bgOnly);
        sctx.drawImage(bgCanvas, 0, 0, cur.width, cur.height);
      }

      if (refOverlay?.visible && !refOverlay.onTop) {
        drawRefToSampler(1);
      }

      const qScale = getAssetQualityScale(cur);
      for (const shape of cur.shapes) {
        renderShapeToContext(sctx, shape, qScale);
      }

      if (refOverlay?.visible && refOverlay.onTop) {
        drawRefToSampler(1);
      }

      const data = sctx.getImageData(1, 1, 1, 1).data;
      if (data[3] <= 2) return "transparent";
      return formatCssColor({
        r: data[0],
        g: data[1],
        b: data[2],
        a: data[3] / 255,
      });
    },
    [refOverlay, refImageEl]
  );

  const startCanvasEyedropper = useCallback(
    (label: string, onPicked: (css: string) => void) => {
      const returnTool: EditorTool = tool === "eyedropper" ? "select" : tool;
      eyedropperCallbackRef.current = { returnTool, apply: onPicked };
      setEyedropperPromptLabel(label);
      setMovingRef(false);
      setTool("eyedropper");
    },
    [tool]
  );

  const clientToAsset = useCallback(
    (clientX: number, clientY: number): { x: number; y: number } => {
      const el = canvasRef.current ?? stageRef.current;
      if (!el || !draftRef.current) return { x: 0, y: 0 };
      const r = el.getBoundingClientRect();
      const bufW = Math.max(1, Math.round(viewportSize.w));
      const bufH = Math.max(1, Math.round(viewportSize.h));
      // Map screen pointer through the exact rendered canvas buffer so clicks never drift during resizes
      const cx = ((clientX - r.left) / Math.max(1, r.width)) * bufW;
      const cy = ((clientY - r.top) / Math.max(1, r.height)) * bufH;
      const ax = (cx - bufW / 2 - pan.x) / effectiveScale + draftRef.current.width / 2;
      const ay =
        (cy - bufH / 2 - pan.y) / effectiveScale + draftRef.current.height / 2;
      return { x: ax, y: ay };
    },
    [pan, effectiveScale, viewportSize.w, viewportSize.h]
  );

  // Paint editor viewport canvas
  useEffect(() => {
    if (!open || !draft) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.max(1, Math.round(viewportSize.w));
    const h = Math.max(1, Math.round(viewportSize.h));
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    ctx.fillStyle = "#f4f4f5";
    ctx.fillRect(0, 0, w, h);

    const drawW = draft.width * effectiveScale;
    const drawH = draft.height * effectiveScale;
    const ox = w / 2 + pan.x - drawW / 2;
    const oy = h / 2 + pan.y - drawH / 2;

    // Draw reference image across the full workspace (unclipped so off-canvas portions remain visible)
    const drawReferenceImage = () => {
      if (!refOverlay?.visible || !refImageEl) return;
      ctx.save();
      const imgRatio =
        (refImageEl.naturalWidth || 1) / Math.max(1, refImageEl.naturalHeight || 1);
      const artRatio = draft.width / Math.max(1, draft.height);
      const baseW = imgRatio >= artRatio ? draft.width : draft.height * imgRatio;
      const baseH = imgRatio >= artRatio ? draft.width / imgRatio : draft.height;
      const rw = baseW * refOverlay.scale * effectiveScale;
      const rh = baseH * refOverlay.scale * effectiveScale;
      const rx = ox + (draft.width / 2 + refOverlay.offsetX) * effectiveScale - rw / 2;
      const ry = oy + (draft.height / 2 + refOverlay.offsetY) * effectiveScale - rh / 2;
      ctx.globalAlpha = clampVal(refOverlay.opacity, 0.05, 1);
      ctx.drawImage(refImageEl, rx, ry, rw, rh);
      ctx.restore();
    };

    // Subtle artboard shadow & white paper backing strictly inside the artboard bounds
    ctx.save();
    ctx.shadowColor = "rgba(0,0,0,0.08)";
    ctx.shadowBlur = 16;
    ctx.shadowOffsetY = 4;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(ox, oy, drawW, drawH);
    ctx.restore();

    // Seamless integer-aligned checkerboard behind transparent assets
    if (draft.backgroundColor === "transparent" && !draft.backgroundGradient) {
      ctx.save();
      const ix = Math.round(ox);
      const iy = Math.round(oy);
      const iw = Math.max(1, Math.round(drawW));
      const ih = Math.max(1, Math.round(drawH));
      ctx.beginPath();
      ctx.rect(ix, iy, iw, ih);
      ctx.clip();
      const pattern = getSeamlessCheckerboardPattern(ctx, 14);
      if (pattern) {
        if (typeof DOMMatrix !== "undefined" && typeof pattern.setTransform === "function") {
          pattern.setTransform(new DOMMatrix().translate(ix, iy));
        }
        ctx.fillStyle = pattern;
        ctx.fillRect(ix, iy, iw, ih);
      } else {
        ctx.fillStyle = "#fafafa";
        ctx.fillRect(ix, iy, iw, ih);
      }
      ctx.restore();
    }

    // Background fill / gradient / grayscale texture inside the artboard
    const hasBgBase =
      !isColorTransparent(draft.backgroundColor) ||
      Boolean(draft.backgroundGradient && draft.backgroundGradient.stops.length >= 2);
    if (hasBgBase) {
      const bgOnly: CustomAsset = { ...draft, shapes: [] };
      const bgCanvas = renderAssetToCanvas(bgOnly);
      ctx.save();
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(bgCanvas, ox, oy, drawW, drawH);
      ctx.restore();
    }

    // Reference image BEHIND vectors (visible both inside and outside the canvas)
    if (refOverlay?.visible && !refOverlay.onTop) {
      drawReferenceImage();
    }

    // Render ALL pure-vector shapes UNCLIPPED so artwork outside the canvas stays completely visible!
    ctx.save();
    ctx.translate(ox, oy);
    ctx.scale(effectiveScale, effectiveScale);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    const shapeQualityScale = Math.max(
      effectiveScale,
      getAssetQualityScale(draft)
    );
    for (const shape of draft.shapes) {
      renderShapeToContext(ctx, shape, shapeQualityScale);
    }
    ctx.restore();

    // Reference image ON TOP of vectors (if user toggled Over Vectors)
    if (refOverlay?.visible && refOverlay.onTop) {
      drawReferenceImage();
    }

    // Optional grid (inside artboard)
    if (showGrid) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(ox, oy, drawW, drawH);
      ctx.clip();
      const step = draft.kind === "background" ? 80 : 64;
      ctx.strokeStyle = "rgba(10, 10, 10, 0.07)";
      ctx.lineWidth = 1;
      for (let gx = step; gx < draft.width; gx += step) {
        const sx = ox + gx * effectiveScale;
        ctx.beginPath();
        ctx.moveTo(sx, oy);
        ctx.lineTo(sx, oy + drawH);
        ctx.stroke();
      }
      for (let gy = step; gy < draft.height; gy += step) {
        const sy = oy + gy * effectiveScale;
        ctx.beginPath();
        ctx.moveTo(ox, sy);
        ctx.lineTo(ox + drawW, sy);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Crisp artboard boundary on top of unclipped shapes so export bounds stay obvious
    ctx.save();
    ctx.strokeStyle = "rgba(255, 255, 255, 0.72)";
    ctx.lineWidth = 1.5;
    ctx.strokeRect(ox + 0.5, oy + 0.5, drawW - 1, drawH - 1);
    ctx.strokeStyle = "rgba(10, 10, 10, 0.28)";
    ctx.lineWidth = 1;
    ctx.setLineDash([5, 3]);
    ctx.strokeRect(ox + 0.5, oy + 0.5, drawW - 1, drawH - 1);
    ctx.restore();

    // Scratch-style center registration target + magnetic snap guide lines
    const midX = ox + drawW / 2;
    const midY = oy + drawH / 2;
    if (snapState.x) {
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(midX, oy);
      ctx.lineTo(midX, oy + drawH);
      strokeStudioOutline(ctx, 1, [4, 4]);
      ctx.restore();
    }
    if (snapState.y) {
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(ox, midY);
      ctx.lineTo(ox + drawW, midY);
      strokeStudioOutline(ctx, 1, [4, 4]);
      ctx.restore();
    }
    const lockedBoth = snapState.x && snapState.y;
    ctx.save();
    ctx.strokeStyle = lockedBoth
      ? "#0a0a0a"
      : snapState.x || snapState.y
      ? "rgba(10,10,10,0.6)"
      : "rgba(10, 10, 10, 0.2)";
    ctx.lineWidth = lockedBoth ? 1.8 : 1;
    ctx.beginPath();
    ctx.arc(midX, midY, lockedBoth ? 9 : 7, 0, Math.PI * 2);
    ctx.moveTo(midX - 12, midY);
    ctx.lineTo(midX + 12, midY);
    ctx.moveTo(midX, midY - 12);
    ctx.lineTo(midX, midY + 12);
    ctx.stroke();
    if (lockedBoth) {
      ctx.fillStyle = "#0a0a0a";
      ctx.beginPath();
      ctx.arc(midX, midY, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    const toScreen = (p: { x: number; y: number }) => ({
      x: ox + p.x * effectiveScale,
      y: oy + p.y * effectiveScale,
    });

    // Polygon in-progress preview
    if (tool === "polygon" && polyPoints.length > 0 && !movingRef) {
      ctx.save();
      ctx.beginPath();
      const first = toScreen(polyPoints[0]);
      ctx.moveTo(first.x, first.y);
      for (let i = 1; i < polyPoints.length; i++) {
        const s = toScreen(polyPoints[i]);
        ctx.lineTo(s.x, s.y);
      }
      if (cursorPos) {
        const c = toScreen(cursorPos);
        ctx.lineTo(c.x, c.y);
      }
      strokeStudioOutline(ctx, 1.5, [4, 4]);
      for (let i = 0; i < polyPoints.length; i++) {
        const s = toScreen(polyPoints[i]);
        ctx.fillStyle = i === 0 ? "#0a0a0a" : "#ffffff";
        ctx.strokeStyle = i === 0 ? "#ffffff" : "#0a0a0a";
        ctx.lineWidth = 1.75;
        ctx.beginPath();
        ctx.arc(s.x, s.y, i === 0 ? 5.5 : 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    }

    // Subtle hover outline in Select tool so you always know which vector a click will grab
    if (
      tool === "select" &&
      !movingRef &&
      hoveredShapeId &&
      !selectedIds.includes(hoveredShapeId)
    ) {
      const hSh = draft.shapes.find((s) => s.id === hoveredShapeId);
      if (hSh) {
        const hp = getSelectionHandles(hSh, effectiveScale);
        const hnw = toScreen(hp.nw);
        const hne = toScreen(hp.ne);
        const hse = toScreen(hp.se);
        const hsw = toScreen(hp.sw);
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(hnw.x, hnw.y);
        ctx.lineTo(hne.x, hne.y);
        ctx.lineTo(hse.x, hse.y);
        ctx.lineTo(hsw.x, hsw.y);
        ctx.closePath();
        ctx.strokeStyle = "rgba(10, 10, 10, 0.35)";
        ctx.lineWidth = 1.1;
        ctx.setLineDash([4, 3]);
        ctx.stroke();
        ctx.restore();
      }
    }

    // Selected shapes bounding boxes + center dot (shows snapping clearly like Scratch!)
    if (selectedIds.length > 0 && tool === "select" && !movingRef) {
      for (const sid of selectedIds) {
        const sh = draft.shapes.find((s) => s.id === sid);
        if (!sh) continue;
        const hPts = getSelectionHandles(sh, effectiveScale);
        const nw = toScreen(hPts.nw);
        const ne = toScreen(hPts.ne);
        const se = toScreen(hPts.se);
        const sw = toScreen(hPts.sw);
        const isPrimary = sid === primarySelectedId;

        ctx.save();
        ctx.beginPath();
        ctx.moveTo(nw.x, nw.y);
        ctx.lineTo(ne.x, ne.y);
        ctx.lineTo(se.x, se.y);
        ctx.lineTo(sw.x, sw.y);
        ctx.closePath();
        strokeStudioOutline(ctx, isPrimary ? 1.5 : 1.1, isPrimary ? undefined : [4, 3]);

        // Shape center registration dot (Scratch-style center-to-center snap target!)
        const sc = toScreen({ x: sh.x, y: sh.y });
        ctx.beginPath();
        ctx.arc(sc.x, sc.y, 4, 0, Math.PI * 2);
        ctx.fillStyle = lockedBoth ? "#0a0a0a" : "#ffffff";
        ctx.fill();
        ctx.strokeStyle = "#0a0a0a";
        ctx.lineWidth = 1.4;
        ctx.stroke();

        if (isPrimary && selectedIds.length === 1) {
          const nPt = toScreen(hPts.n);
          const ePt = toScreen(hPts.e);
          const sPt = toScreen(hPts.s);
          const wPt = toScreen(hPts.w);
          const tm = toScreen(hPts.topMid);
          const rot = toScreen(hPts.rot);
          ctx.beginPath();
          ctx.moveTo(tm.x, tm.y);
          ctx.lineTo(rot.x, rot.y);
          strokeStudioOutline(ctx, 1.25);

          for (const pt of [nw, ne, se, sw]) {
            ctx.fillStyle = "#ffffff";
            ctx.strokeStyle = "#0a0a0a";
            ctx.lineWidth = 1.6;
            ctx.fillRect(pt.x - 4.5, pt.y - 4.5, 9, 9);
            ctx.strokeRect(pt.x - 4.5, pt.y - 4.5, 9, 9);
          }
          for (const pt of [nPt, ePt, sPt, wPt]) {
            ctx.fillStyle = "#ffffff";
            ctx.strokeStyle = "#0a0a0a";
            ctx.lineWidth = 1.5;
            ctx.fillRect(pt.x - 3.5, pt.y - 3.5, 7, 7);
            ctx.strokeRect(pt.x - 3.5, pt.y - 3.5, 7, 7);
          }

          ctx.beginPath();
          ctx.arc(rot.x, rot.y, 5, 0, Math.PI * 2);
          ctx.fillStyle = "#0a0a0a";
          ctx.fill();
          ctx.strokeStyle = "#ffffff";
          ctx.lineWidth = 1.75;
          ctx.stroke();
        }
        ctx.restore();
      }
    }

    // Scratch-style Reshape with true cubic Bezier curve edges & draggable length handles!
    if (
      tool === "reshape" &&
      !movingRef &&
      selectedShape?.points &&
      selectedShape.points.length > 0
    ) {
      const pts = selectedShape.points;
      const isDense = pts.length > 40;
      const r = isDense ? 2.5 : 4.5;

      ctx.save();
      // Draw actual curved vector outline in screen space
      const p0 = toScreen(localToShapeAsset(selectedShape, pts[0].x, pts[0].y));
      ctx.beginPath();
      ctx.moveTo(p0.x, p0.y);
      const segCount = selectedShape.closed ? pts.length : pts.length - 1;
      for (let i = 0; i < segCount; i++) {
        const a = pts[i];
        const b = pts[(i + 1) % pts.length];
        if (segmentHasCurve(a, b)) {
          const c1 = toScreen(
            localToShapeAsset(selectedShape, a.x + (a.hOut?.x ?? 0), a.y + (a.hOut?.y ?? 0))
          );
          const c2 = toScreen(
            localToShapeAsset(selectedShape, b.x + (b.hIn?.x ?? 0), b.y + (b.hIn?.y ?? 0))
          );
          const end = toScreen(localToShapeAsset(selectedShape, b.x, b.y));
          ctx.bezierCurveTo(c1.x, c1.y, c2.x, c2.y, end.x, end.y);
        } else {
          const end = toScreen(localToShapeAsset(selectedShape, b.x, b.y));
          ctx.lineTo(end.x, end.y);
        }
      }
      if (selectedShape.closed) ctx.closePath();
      strokeStudioOutline(ctx, 1.3);

      // Draw selected node's Bezier curve handle arms (adjust curve direction & length!)
      if (selectedNodeIndex !== null && pts[selectedNodeIndex]) {
        const selPt = pts[selectedNodeIndex];
        const anchorS = toScreen(localToShapeAsset(selectedShape, selPt.x, selPt.y));
        const arms: { arm: "in" | "out"; x: number; y: number }[] = [];
        const isOpenStart = !selectedShape.closed && selectedNodeIndex === 0;
        const isOpenEnd =
          !selectedShape.closed && selectedNodeIndex === pts.length - 1;
        if (
          !isOpenStart &&
          selPt.hIn &&
          (Math.abs(selPt.hIn.x) > 0.05 || Math.abs(selPt.hIn.y) > 0.05)
        ) {
          arms.push({ arm: "in", x: selPt.x + selPt.hIn.x, y: selPt.y + selPt.hIn.y });
        }
        if (
          !isOpenEnd &&
          selPt.hOut &&
          (Math.abs(selPt.hOut.x) > 0.05 || Math.abs(selPt.hOut.y) > 0.05)
        ) {
          arms.push({ arm: "out", x: selPt.x + selPt.hOut.x, y: selPt.y + selPt.hOut.y });
        }
        for (const hLocal of arms) {
          const isHov = hoveredHandleArm === hLocal.arm;
          const hs = toScreen(localToShapeAsset(selectedShape, hLocal.x, hLocal.y));
          ctx.beginPath();
          ctx.moveTo(anchorS.x, anchorS.y);
          ctx.lineTo(hs.x, hs.y);
          strokeStudioOutline(ctx, 1.1);
          ctx.beginPath();
          ctx.arc(hs.x, hs.y, isHov ? 5.75 : 4.5, 0, Math.PI * 2);
          ctx.fillStyle = isHov ? "#0a0a0a" : "#ffffff";
          ctx.fill();
          ctx.strokeStyle = isHov ? "#ffffff" : "#0a0a0a";
          ctx.lineWidth = 1.6;
          ctx.stroke();
        }
      }

      // Draw anchor nodes with clear hover & selection feedback
      for (let i = 0; i < pts.length; i++) {
        const pi = toScreen(localToShapeAsset(selectedShape, pts[i].x, pts[i].y));
        const isSelNode = i === selectedNodeIndex;
        const isHovNode = i === hoveredNodeIndex;
        if (isHovNode && !isSelNode) {
          ctx.beginPath();
          ctx.arc(pi.x, pi.y, r + 4, 0, Math.PI * 2);
          ctx.fillStyle = "rgba(10, 10, 10, 0.14)";
          ctx.fill();
        }
        ctx.beginPath();
        ctx.arc(pi.x, pi.y, isSelNode ? r + 2 : isHovNode ? r + 1 : r, 0, Math.PI * 2);
        ctx.fillStyle = isSelNode ? "#0a0a0a" : "#ffffff";
        ctx.fill();
        ctx.strokeStyle = isSelNode ? "#ffffff" : "#0a0a0a";
        ctx.lineWidth = isDense ? 1.1 : isSelNode ? 2 : 1.5;
        ctx.stroke();
      }
      ctx.restore();
    }

    // Magnetic endpoint snap indicator (for connecting/closing lines)
    if (endpointSnap && !movingRef) {
      const sp = toScreen(endpointSnap);
      ctx.save();
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, endpointSnap.closing ? 9.5 : 8, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(10, 10, 10, 0.14)";
      ctx.fill();
      ctx.strokeStyle = "#0a0a0a";
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, 2.8, 0, Math.PI * 2);
      ctx.fillStyle = "#ffffff";
      ctx.fill();
      ctx.restore();
    }

    // Freehand vector cursor preview
    if (tool === "brush" && cursorPos && !spaceDown && !movingRef) {
      const c = toScreen(cursorPos);
      const r = Math.max(2, (brushSize * effectiveScale) / 2);
      ctx.save();
      ctx.beginPath();
      ctx.arc(c.x, c.y, r, 0, Math.PI * 2);
      strokeStudioOutline(ctx, 1.1);
      ctx.restore();
    }

    // Live Eyedropper swatch reticle preview
    if (tool === "eyedropper" && cursorPos && !spaceDown && !movingRef) {
      const c = toScreen(cursorPos);
      const liveCol = sampleColorAtAsset(cursorPos.x, cursorPos.y);
      ctx.save();
      ctx.beginPath();
      ctx.arc(c.x, c.y, 13, 0, Math.PI * 2);
      ctx.strokeStyle = "rgba(255,255,255,0.92)";
      ctx.lineWidth = 4;
      ctx.stroke();
      ctx.strokeStyle = "#0a0a0a";
      ctx.lineWidth = 1.5;
      ctx.stroke();
      if (!isColorTransparent(liveCol)) {
        ctx.beginPath();
        ctx.arc(c.x, c.y, 10.5, 0, Math.PI * 2);
        ctx.strokeStyle = liveCol;
        ctx.lineWidth = 3.5;
        ctx.stroke();
      }
      const badgeText = liveCol === "transparent" ? "Clear" : liveCol.toUpperCase();
      ctx.font = '600 10px "Outfit", -apple-system, BlinkMacSystemFont, sans-serif';
      const tw = ctx.measureText(badgeText).width;
      const bx = Math.min(w - tw - 28, c.x + 16);
      const by = Math.max(8, c.y - 26);
      ctx.fillStyle = "rgba(10, 10, 10, 0.9)";
      ctx.beginPath();
      ctx.roundRect(bx, by, tw + 22, 18, 4);
      ctx.fill();
      if (!isColorTransparent(liveCol)) {
        ctx.fillStyle = liveCol;
        ctx.fillRect(bx + 4, by + 4, 10, 10);
      } else {
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(bx + 4, by + 4, 10, 10);
        ctx.strokeStyle = "#ef4444";
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(bx + 4, by + 14);
        ctx.lineTo(bx + 14, by + 4);
        ctx.stroke();
      }
      ctx.fillStyle = "#ffffff";
      ctx.textBaseline = "middle";
      ctx.fillText(badgeText, bx + 18, by + 9.5);
      ctx.restore();
    }
  }, [
    open,
    draft,
    viewportSize,
    effectiveScale,
    pan,
    showGrid,
    selectedIds,
    primarySelectedId,
    selectedShape,
    selectedNodeIndex,
    hoveredNodeIndex,
    hoveredHandleArm,
    hoveredShapeId,
    tool,
    polyPoints,
    cursorPos,
    brushSize,
    spaceDown,
    textureTick,
    refOverlay,
    refImageEl,
    movingRef,
    snapState,
    endpointSnap,
    sampleColorAtAsset,
  ]);

  // Pointer handlers
  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!draft) return;
    // Clear any stale drag state so a missed pointerup can never lock selection onto one vector
    dragRef.current = null;
    const canvas = canvasRef.current;
    if (spaceDown || e.button === 1) {
      dragRef.current = {
        kind: "pan",
        startAssetX: 0,
        startAssetY: 0,
        startClientX: e.clientX,
        startClientY: e.clientY,
        startPanX: pan.x,
        startPanY: pan.y,
      };
      canvas?.setPointerCapture(e.pointerId);
      return;
    }

    const pt = clientToAsset(e.clientX, e.clientY);

    if (movingRef && refOverlay) {
      dragRef.current = {
        kind: "move-ref",
        startAssetX: pt.x,
        startAssetY: pt.y,
        startClientX: e.clientX,
        startClientY: e.clientY,
        startPanX: pan.x,
        startPanY: pan.y,
        startRefOffsetX: refOverlay.offsetX,
        startRefOffsetY: refOverlay.offsetY,
      };
      canvas?.setPointerCapture(e.pointerId);
      return;
    }

    if (tool === "reshape") {
      if (selectedShape?.points && selectedShape.points.length > 0) {
        const hitR = 14 / Math.max(0.25, effectiveScale);

        // 1. Hit-test selected node's Bezier curve handle knobs (closest active handle)
        if (selectedNodeIndex !== null && selectedShape.points[selectedNodeIndex]) {
          const sp = selectedShape.points[selectedNodeIndex];
          const isOpenStart = !selectedShape.closed && selectedNodeIndex === 0;
          const isOpenEnd =
            !selectedShape.closed &&
            selectedNodeIndex === selectedShape.points.length - 1;
          const checks: { arm: "in" | "out"; off?: { x: number; y: number } }[] = [];
          if (!isOpenStart) checks.push({ arm: "in", off: sp.hIn });
          if (!isOpenEnd) checks.push({ arm: "out", off: sp.hOut });
          let bestArm: { arm: "in" | "out"; dist: number } | null = null;
          for (const ch of checks) {
            if (!ch.off) continue;
            if (Math.abs(ch.off.x) < 0.05 && Math.abs(ch.off.y) < 0.05) continue;
            const hp = localToShapeAsset(selectedShape, sp.x + ch.off.x, sp.y + ch.off.y);
            const d = Math.hypot(pt.x - hp.x, pt.y - hp.y);
            if (d <= hitR && (!bestArm || d < bestArm.dist)) {
              bestArm = { arm: ch.arm, dist: d };
            }
          }
          if (bestArm) {
            dragRef.current = {
              kind: "reshape-handle",
              nodeIndex: selectedNodeIndex,
              bezierArm: bestArm.arm,
              startAssetX: pt.x,
              startAssetY: pt.y,
              startClientX: e.clientX,
              startClientY: e.clientY,
              startPanX: pan.x,
              startPanY: pan.y,
              baseShape: JSON.parse(JSON.stringify(selectedShape)),
              didMove: false,
              snapshotCommitted: false,
            };
            canvas?.setPointerCapture(e.pointerId);
            return;
          }
        }

        // 2. Hit-test anchor nodes (pick CLOSEST node so overlapping points select accurately)
        let bestNode: { index: number; dist: number } | null = null;
        for (let i = 0; i < selectedShape.points.length; i++) {
          const wp = localToShapeAsset(
            selectedShape,
            selectedShape.points[i].x,
            selectedShape.points[i].y
          );
          const d = Math.hypot(pt.x - wp.x, pt.y - wp.y);
          if (d <= hitR && (!bestNode || d < bestNode.dist)) {
            bestNode = { index: i, dist: d };
          }
        }
        if (bestNode) {
          setSelectedNodeIndex(bestNode.index);
          dragRef.current = {
            kind: "reshape-node",
            nodeIndex: bestNode.index,
            startAssetX: pt.x,
            startAssetY: pt.y,
            startClientX: e.clientX,
            startClientY: e.clientY,
            startPanX: pan.x,
            startPanY: pan.y,
            baseShape: JSON.parse(JSON.stringify(selectedShape)),
            didMove: false,
            snapshotCommitted: false,
          };
          canvas?.setPointerCapture(e.pointerId);
          return;
        }

        // 3. Before adding a point on selectedShape's edge, check if the user clicked directly on another vector
        const switchTol = 8 / Math.max(0.25, effectiveScale);
        for (let i = draft.shapes.length - 1; i >= 0; i--) {
          const other = draft.shapes[i];
          if (other.id === selectedShape.id) continue;
          if (hitTestShape(other, pt.x, pt.y, switchTol, false)) {
            if (other.kind !== "text" && (!other.points || other.points.length === 0)) {
              const poly = convertShapeToPolygonPoints(other);
              commitSnapshot(draft);
              setDraft((prev) =>
                prev
                  ? {
                      ...prev,
                      updatedAt: Date.now(),
                      shapes: prev.shapes.map((x) => (x.id === other.id ? poly : x)),
                    }
                  : prev
              );
            }
            setSelectedIds([other.id]);
            setSelectedNodeIndex(null);
            return;
          }
        }

        // 4. Clicking right along an edge (tight tolerance) inserts a node preserving the exact curve
        const local = pointToShapeLocal(selectedShape, pt.x, pt.y);
        const pts = selectedShape.points;
        const hitEdge = findClosestEdgeOnPath(
          pts,
          Boolean(selectedShape.closed),
          local.x,
          local.y,
          7.5 / Math.max(0.25, effectiveScale)
        );
        if (hitEdge) {
          commitSnapshot(draft);
          const i = hitEdge.segIndex;
          const j = (i + 1) % pts.length;
          const a = pts[i];
          const b = pts[j];
          const updatedPts = [...pts];
          const insertIdx = i + 1;

          if (segmentHasCurve(a, b)) {
            const split = splitCubicBezier(a, b, hitEdge.t);
            updatedPts[i] = { ...a, hOut: split.aOut };
            updatedPts[j] = { ...b, hIn: split.bIn };
            updatedPts.splice(insertIdx, 0, split.mid);
          } else {
            updatedPts.splice(insertIdx, 0, { x: local.x, y: local.y, mode: "pointed" });
          }

          setSelectedNodeIndex(insertIdx);
          setDraft((prev) =>
            prev
              ? {
                  ...prev,
                  updatedAt: Date.now(),
                  shapes: prev.shapes.map((s) =>
                    s.id === selectedShape.id ? { ...s, points: updatedPts } : s
                  ),
                }
              : prev
          );
          dragRef.current = {
            kind: "reshape-node",
            nodeIndex: insertIdx,
            startAssetX: pt.x,
            startAssetY: pt.y,
            startClientX: e.clientX,
            startClientY: e.clientY,
            startPanX: pan.x,
            startPanY: pan.y,
            baseShape: JSON.parse(
              JSON.stringify({ ...selectedShape, points: updatedPts })
            ),
            didMove: false,
            snapshotCommitted: true,
          };
          canvas?.setPointerCapture(e.pointerId);
          return;
        }
      }

      // Hit-test any shape (including unfilled closed shape interiors!)
      const tol = 9 / Math.max(0.25, effectiveScale);
      for (let i = draft.shapes.length - 1; i >= 0; i--) {
        const s = draft.shapes[i];
        if (hitTestShape(s, pt.x, pt.y, tol, true)) {
          if (s.kind !== "text" && (!s.points || s.points.length === 0)) {
            const poly = convertShapeToPolygonPoints(s);
            commitSnapshot(draft);
            setDraft((prev) =>
              prev
                ? {
                    ...prev,
                    updatedAt: Date.now(),
                    shapes: prev.shapes.map((x) => (x.id === s.id ? poly : x)),
                  }
                : prev
            );
          }
          setSelectedIds([s.id]);
          setSelectedNodeIndex(null);
          return;
        }
      }
      setSelectedIds([]);
      setSelectedNodeIndex(null);
      return;
    }

    if (tool === "select") {
      if (selectedShape && selectedIds.length === 1) {
        const hs = getSelectionHandles(selectedShape, effectiveScale);
        const hitR = 9 / Math.max(0.25, effectiveScale);
        if (Math.hypot(pt.x - hs.rot.x, pt.y - hs.rot.y) <= hitR + 2 / Math.max(0.25, effectiveScale)) {
          commitSnapshot(draft);
          dragRef.current = {
            kind: "rotate",
            startAssetX: pt.x,
            startAssetY: pt.y,
            startClientX: e.clientX,
            startClientY: e.clientY,
            startPanX: pan.x,
            startPanY: pan.y,
            baseShape: JSON.parse(JSON.stringify(selectedShape)),
          };
          try {
            canvas?.setPointerCapture(e.pointerId);
          } catch {
            // ignore synthetic capture errors
          }
          return;
        }
        for (const h of SCALE_HANDLES) {
          const hp = hs[h];
          if (Math.hypot(pt.x - hp.x, pt.y - hp.y) <= hitR) {
            commitSnapshot(draft);
            dragRef.current = {
              kind: "scale",
              handle: h,
              startAssetX: pt.x,
              startAssetY: pt.y,
              startClientX: e.clientX,
              startClientY: e.clientY,
              startPanX: pan.x,
              startPanY: pan.y,
              baseShape: JSON.parse(JSON.stringify(selectedShape)),
            };
            try {
              canvas?.setPointerCapture(e.pointerId);
            } catch {
              // ignore synthetic capture errors
            }
            return;
          }
        }
      }

      const tol = 8 / Math.max(0.25, effectiveScale);
      let hit: CustomAssetShape | null = null;
      for (let i = draft.shapes.length - 1; i >= 0; i--) {
        if (hitTestShape(draft.shapes[i], pt.x, pt.y, tol, false)) {
          hit = draft.shapes[i];
          break;
        }
      }
      if (hit) {
        let nextSel = selectedIds;
        if (e.shiftKey) {
          if (selectedIds.includes(hit.id)) {
            nextSel = selectedIds.filter((id) => id !== hit!.id);
            setSelectedIds(nextSel);
            return;
          }
          nextSel = [...selectedIds, hit.id];
          setSelectedIds(nextSel);
        } else if (!selectedIds.includes(hit.id)) {
          nextSel = [hit.id];
          setSelectedIds(nextSel);
        }
        const baseMap: Record<string, { x: number; y: number }> = {};
        let sumX = 0;
        let sumY = 0;
        let count = 0;
        for (const s of draft.shapes) {
          if (nextSel.includes(s.id)) {
            baseMap[s.id] = { x: s.x, y: s.y };
            sumX += s.x;
            sumY += s.y;
            count++;
          }
        }
        dragRef.current = {
          kind: "move",
          startAssetX: pt.x,
          startAssetY: pt.y,
          startClientX: e.clientX,
          startClientY: e.clientY,
          startPanX: pan.x,
          startPanY: pan.y,
          baseShape: JSON.parse(JSON.stringify(hit)),
          baseShapesMap: baseMap,
          selectionCenterStart:
            count > 0 ? { x: sumX / count, y: sumY / count } : { x: hit.x, y: hit.y },
          didMove: false,
          snapshotCommitted: false,
        };
        try {
          canvas?.setPointerCapture(e.pointerId);
        } catch {
          // ignore synthetic capture errors
        }
      } else if (!e.shiftKey) {
        setSelectedIds([]);
      }
      return;
    }

    if (tool === "eyedropper") {
      const picked = sampleColorAtAsset(pt.x, pt.y);
      const isClear = isColorTransparent(picked);
      const pendingCb = eyedropperCallbackRef.current;
      if (pendingCb) {
        eyedropperCallbackRef.current = null;
        setEyedropperPromptLabel(null);
        pendingCb.apply(picked);
        setTool(pendingCb.returnTool);
        return;
      }
      const target = e.shiftKey ? "stroke" : eyedropperTarget;
      if (target === "stroke") {
        applyStrokeColor(picked, isClear, false);
      } else {
        applyFillColor(picked, isClear, false);
      }
      return;
    }

    if (tool === "fill") {
      const tol = 10 / Math.max(0.25, effectiveScale);
      let hit: CustomAssetShape | null = null;
      // Pass hitInterior=true so even transparent/unfilled closed shapes & closed brush loops can be filled!
      for (let i = draft.shapes.length - 1; i >= 0; i--) {
        if (hitTestShape(draft.shapes[i], pt.x, pt.y, tol, true)) {
          hit = draft.shapes[i];
          break;
        }
      }
      if (hit) {
        const isClosedLoopBrush =
          hit.kind === "brush" && isBrushPathClosedLoop(hit.points);
        const isStrokeOnly =
          hit.kind === "line" || (hit.kind === "brush" && !isClosedLoopBrush);
        const nextSolid = fillTransparent && !fillGradient ? "transparent" : fillColor;
        const nextGrad = fillGradient ? JSON.parse(JSON.stringify(fillGradient)) : null;

        commitSnapshot(draft);
        setDraft((prev) =>
          prev
            ? {
                ...prev,
                updatedAt: Date.now(),
                shapes: prev.shapes.map((s) => {
                  if (s.id !== hit!.id) return s;
                  if (isClosedLoopBrush) {
                    const closed = closeBrushToPolygon(s);
                    return {
                      ...closed,
                      fill: nextSolid,
                      fillGradient: nextGrad,
                    };
                  }
                  if (s.kind === "polygon" && !s.closed && (s.points?.length ?? 0) >= 3) {
                    return {
                      ...s,
                      closed: true,
                      fill: nextSolid,
                      fillGradient: nextGrad,
                    };
                  }
                  if (isStrokeOnly) {
                    return {
                      ...s,
                      stroke: nextSolid,
                      strokeGradient: nextGrad,
                    };
                  }
                  return {
                    ...s,
                    fill: nextSolid,
                    fillGradient: nextGrad,
                  };
                }),
              }
            : prev
        );
        setSelectedIds([hit.id]);
      } else if (draft.kind === "background") {
        commitSnapshot(draft);
        setDraft((prev) =>
          prev
            ? {
                ...prev,
                updatedAt: Date.now(),
                backgroundColor:
                  fillTransparent && !fillGradient ? "transparent" : fillColor,
                backgroundGradient: fillGradient
                  ? JSON.parse(JSON.stringify(fillGradient))
                  : null,
              }
            : prev
        );
      }
      return;
    }

    if (tool === "text") {
      const shape: CustomAssetShape = {
        id: uid("sh"),
        kind: "text",
        x: pt.x,
        y: pt.y,
        width: 120,
        height: 52,
        rotation: 0,
        fill: fillTransparent && !fillGradient ? "#0A0A0A" : fillColor,
        fillGradient: fillGradient ? JSON.parse(JSON.stringify(fillGradient)) : null,
        stroke: strokeTransparent && !strokeGradient ? "transparent" : strokeColor,
        strokeGradient: strokeGradient ? JSON.parse(JSON.stringify(strokeGradient)) : null,
        strokeWidth: strokeTransparent && !strokeGradient ? 0 : Math.min(8, strokeWidth),
        opacity: 1,
        text: "Text",
        fontSize,
        fontWeight: fontBold ? "bold" : "normal",
        textureId: activeTexture !== "none" ? activeTexture : "none",
        textureStrength,
        textureScale,
      };
      const sz = measureTextSize(shape);
      shape.width = sz.width;
      shape.height = sz.height;
      commitSnapshot(draft);
      setDraft((prev) =>
        prev ? { ...prev, updatedAt: Date.now(), shapes: [...prev.shapes, shape] } : prev
      );
      setSelectedIds([shape.id]);
      setTool("select");
      return;
    }

    if (tool === "polygon") {
      if (polyPoints.length >= 3) {
        const first = polyPoints[0];
        if (Math.hypot(pt.x - first.x, pt.y - first.y) <= 14 / Math.max(0.25, effectiveScale)) {
          finalizePolygon();
          return;
        }
      }
      setPolyPoints((pts) => [...pts, { x: pt.x, y: pt.y, mode: "pointed" }]);
      return;
    }

    if (tool === "brush") {
      const drawColor =
        strokeTransparent && !strokeGradient ? fillColor : strokeColor;
      const drawGrad = strokeGradient
        ? JSON.parse(JSON.stringify(strokeGradient))
        : strokeTransparent && fillGradient
        ? JSON.parse(JSON.stringify(fillGradient))
        : null;
      const shape: CustomAssetShape = {
        id: uid("sh"),
        kind: "brush",
        x: pt.x,
        y: pt.y,
        width: brushSize,
        height: brushSize,
        rotation: 0,
        fill: drawColor,
        stroke: drawColor,
        strokeGradient: drawGrad,
        strokeWidth: brushSize,
        opacity: 1,
        points: [{ x: 0, y: 0 }],
        textureId: activeTexture !== "none" ? activeTexture : "none",
        textureStrength,
        textureScale,
      };
      commitSnapshot(draft);
      setDraft((prev) =>
        prev ? { ...prev, updatedAt: Date.now(), shapes: [...prev.shapes, shape] } : prev
      );
      dragRef.current = {
        kind: "draw-brush",
        startAssetX: pt.x,
        startAssetY: pt.y,
        startClientX: e.clientX,
        startClientY: e.clientY,
        startPanX: pan.x,
        startPanY: pan.y,
        tempShapeId: shape.id,
      };
      canvas?.setPointerCapture(e.pointerId);
      return;
    }

    if (tool === "line") {
      const startSnap = e.altKey
        ? null
        : findNearestOpenEndpoint(draft.shapes, pt.x, pt.y, endpointSnapTol);
      const startX = startSnap ? startSnap.x : pt.x;
      const startY = startSnap ? startSnap.y : pt.y;
      const drawColor =
        strokeTransparent && !strokeGradient ? fillColor : strokeColor;
      const drawGrad = strokeGradient
        ? JSON.parse(JSON.stringify(strokeGradient))
        : strokeTransparent && fillGradient
        ? JSON.parse(JSON.stringify(fillGradient))
        : null;
      const shape: CustomAssetShape = {
        id: uid("sh"),
        kind: "line",
        x: startX,
        y: startY,
        width: 2,
        height: 2,
        rotation: 0,
        fill: "transparent",
        stroke: drawColor,
        strokeGradient: drawGrad,
        strokeWidth: Math.max(1, strokeWidth),
        opacity: 1,
        points: [
          { x: 0, y: 0, mode: "pointed" },
          { x: 0, y: 0, mode: "pointed" },
        ],
        textureId: activeTexture !== "none" ? activeTexture : "none",
        textureStrength,
        textureScale,
      };
      commitSnapshot(draft);
      setDraft((prev) =>
        prev ? { ...prev, updatedAt: Date.now(), shapes: [...prev.shapes, shape] } : prev
      );
      dragRef.current = {
        kind: "draw-line",
        startAssetX: startX,
        startAssetY: startY,
        startClientX: e.clientX,
        startClientY: e.clientY,
        startPanX: pan.x,
        startPanY: pan.y,
        tempShapeId: shape.id,
        snapStartMatch: startSnap,
        snapEndMatch: null,
        lastEndLocal: { x: 0, y: 0 },
      };
      try {
        canvas?.setPointerCapture(e.pointerId);
      } catch {
        // ignore synthetic capture errors
      }
      return;
    }

    if (tool === "rect" || tool === "ellipse" || tool === "triangle" || tool === "star") {
      const shape: CustomAssetShape = {
        id: uid("sh"),
        kind: tool,
        x: pt.x,
        y: pt.y,
        width: 2,
        height: 2,
        rotation: 0,
        fill: fillTransparent && !fillGradient ? "transparent" : fillColor,
        fillGradient: fillGradient ? JSON.parse(JSON.stringify(fillGradient)) : null,
        stroke: strokeTransparent && !strokeGradient ? "transparent" : strokeColor,
        strokeGradient: strokeGradient ? JSON.parse(JSON.stringify(strokeGradient)) : null,
        strokeWidth: strokeTransparent && !strokeGradient ? 0 : strokeWidth,
        opacity: 1,
        cornerRadius: tool === "rect" ? cornerRadius : undefined,
        textureId: activeTexture !== "none" ? activeTexture : "none",
        textureStrength,
        textureScale,
      };
      commitSnapshot(draft);
      setDraft((prev) =>
        prev ? { ...prev, updatedAt: Date.now(), shapes: [...prev.shapes, shape] } : prev
      );
      dragRef.current = {
        kind: "draw-shape",
        startAssetX: pt.x,
        startAssetY: pt.y,
        startClientX: e.clientX,
        startClientY: e.clientY,
        startPanX: pan.x,
        startPanY: pan.y,
        tempShapeId: shape.id,
      };
      canvas?.setPointerCapture(e.pointerId);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const pt = clientToAsset(e.clientX, e.clientY);
    setCursorPos(pt);
    const drag = dragRef.current;
    if (!drag || !draftRef.current) {
      // Live hover target & directional cursor feedback in Select mode
      if (tool === "select" && !movingRef && draftRef.current) {
        let nextCursor: string | null = null;
        if (selectedShape && selectedIds.length === 1) {
          const hs = getSelectionHandles(selectedShape, effectiveScale);
          const hitR = 9 / Math.max(0.25, effectiveScale);
          if (
            Math.hypot(pt.x - hs.rot.x, pt.y - hs.rot.y) <=
            hitR + 2 / Math.max(0.25, effectiveScale)
          ) {
            nextCursor = "grab";
          } else {
            for (const h of SCALE_HANDLES) {
              if (Math.hypot(pt.x - hs[h].x, pt.y - hs[h].y) <= hitR) {
                nextCursor =
                  h === "nw" || h === "se"
                    ? "nwse-resize"
                    : h === "ne" || h === "sw"
                    ? "nesw-resize"
                    : h === "n" || h === "s"
                    ? "ns-resize"
                    : "ew-resize";
                break;
              }
            }
          }
        }
        const tol = 8 / Math.max(0.25, effectiveScale);
        let hId: string | null = null;
        if (!nextCursor) {
          for (let i = draftRef.current.shapes.length - 1; i >= 0; i--) {
            if (hitTestShape(draftRef.current.shapes[i], pt.x, pt.y, tol, false)) {
              hId = draftRef.current.shapes[i].id;
              nextCursor = "move";
              break;
            }
          }
        }
        if (hId !== hoveredShapeId) setHoveredShapeId(hId);
        if (nextCursor !== hoverCursor) setHoverCursor(nextCursor);
      } else {
        if (hoveredShapeId !== null) setHoveredShapeId(null);
        if (hoverCursor !== null) setHoverCursor(null);
      }
      // Show magnetic snap hint when hovering near an existing line endpoint with the Line tool
      if (tool === "line" && !movingRef && draftRef.current) {
        const m = findNearestOpenEndpoint(
          draftRef.current.shapes,
          pt.x,
          pt.y,
          endpointSnapTol
        );
        setEndpointSnap((prev) =>
          m
            ? prev && prev.x === m.x && prev.y === m.y
              ? prev
              : { x: m.x, y: m.y }
            : prev
            ? null
            : prev
        );
      } else if (endpointSnap) {
        setEndpointSnap(null);
      }
      // Hover feedback for anchor points & Bezier handles in Reshape mode
      if (tool === "reshape" && selectedShape?.points && selectedShape.points.length > 0 && !movingRef) {
        const hitR = 14 / Math.max(0.25, effectiveScale);
        let hArm: "in" | "out" | null = null;
        if (selectedNodeIndex !== null && selectedShape.points[selectedNodeIndex]) {
          const sp = selectedShape.points[selectedNodeIndex];
          const isOpenStart = !selectedShape.closed && selectedNodeIndex === 0;
          const isOpenEnd =
            !selectedShape.closed &&
            selectedNodeIndex === selectedShape.points.length - 1;
          let bestA = hitR;
          for (const [arm, off] of [
            ["in", isOpenStart ? undefined : sp.hIn],
            ["out", isOpenEnd ? undefined : sp.hOut],
          ] as const) {
            if (!off || (Math.abs(off.x) < 0.05 && Math.abs(off.y) < 0.05)) continue;
            const hp = localToShapeAsset(selectedShape, sp.x + off.x, sp.y + off.y);
            const d = Math.hypot(pt.x - hp.x, pt.y - hp.y);
            if (d <= bestA) {
              bestA = d;
              hArm = arm;
            }
          }
        }
        let hNode: number | null = null;
        if (!hArm) {
          let bestN = hitR;
          for (let i = 0; i < selectedShape.points.length; i++) {
            const wp = localToShapeAsset(
              selectedShape,
              selectedShape.points[i].x,
              selectedShape.points[i].y
            );
            const d = Math.hypot(pt.x - wp.x, pt.y - wp.y);
            if (d <= bestN) {
              bestN = d;
              hNode = i;
            }
          }
        }
        if (hArm !== hoveredHandleArm) setHoveredHandleArm(hArm);
        if (hNode !== hoveredNodeIndex) setHoveredNodeIndex(hNode);
      } else {
        if (hoveredHandleArm !== null) setHoveredHandleArm(null);
        if (hoveredNodeIndex !== null) setHoveredNodeIndex(null);
      }
      return;
    }

    if (drag.kind === "pan") {
      setPan({
        x: drag.startPanX + (e.clientX - drag.startClientX),
        y: drag.startPanY + (e.clientY - drag.startClientY),
      });
      return;
    }

    if (drag.kind === "move-ref") {
      const dx = pt.x - drag.startAssetX;
      const dy = pt.y - drag.startAssetY;
      setRefOverlay((prev) =>
        prev
          ? {
              ...prev,
              offsetX: (drag.startRefOffsetX ?? 0) + dx,
              offsetY: (drag.startRefOffsetY ?? 0) + dy,
            }
          : prev
      );
      return;
    }

    if (
      drag.kind === "reshape-handle" &&
      drag.baseShape &&
      drag.nodeIndex !== undefined &&
      drag.bezierArm
    ) {
      if (
        !drag.didMove &&
        Math.hypot(e.clientX - drag.startClientX, e.clientY - drag.startClientY) < 2
      ) {
        return;
      }
      if (!drag.snapshotCommitted) {
        commitSnapshot(draftRef.current);
        drag.snapshotCommitted = true;
      }
      drag.didMove = true;
      const b = drag.baseShape;
      const local = pointToShapeLocal(b, pt.x, pt.y);
      const idx = drag.nodeIndex;
      const breakMirror = e.altKey;
      setDraft((prev) =>
        prev
          ? {
              ...prev,
              updatedAt: Date.now(),
              shapes: prev.shapes.map((s) => {
                if (s.id !== b.id || !b.points) return s;
                const nextPts = b.points.map((p, i): VectorPathPoint => {
                  if (i !== idx) return p;
                  const vx = local.x - p.x;
                  const vy = local.y - p.y;
                  const isOpenStart = !b.closed && i === 0;
                  const isOpenEnd = !b.closed && i === b.points!.length - 1;
                  const isEndpoint = isOpenStart || isOpenEnd;
                  const isMirrored = !breakMirror && !isEndpoint && p.mode !== "free";
                  if (drag.bezierArm === "out") {
                    return {
                      ...p,
                      hOut: { x: vx, y: vy },
                      hIn: isMirrored ? { x: -vx, y: -vy } : isOpenStart ? undefined : p.hIn,
                      mode: breakMirror ? "free" : isEndpoint ? "curved" : isMirrored ? "curved" : p.mode,
                    };
                  }
                  return {
                    ...p,
                    hIn: { x: vx, y: vy },
                    hOut: isMirrored ? { x: -vx, y: -vy } : isOpenEnd ? undefined : p.hOut,
                    mode: breakMirror ? "free" : isEndpoint ? "curved" : isMirrored ? "curved" : p.mode,
                  };
                });
                return { ...s, points: nextPts };
              }),
            }
          : prev
      );
      return;
    }

    if (drag.kind === "reshape-node" && drag.baseShape && drag.nodeIndex !== undefined) {
      if (
        !drag.didMove &&
        Math.hypot(e.clientX - drag.startClientX, e.clientY - drag.startClientY) < 2
      ) {
        return;
      }
      if (!drag.snapshotCommitted) {
        commitSnapshot(draftRef.current);
        drag.snapshotCommitted = true;
      }
      drag.didMove = true;
      const b = drag.baseShape;
      let targetPt = pt;
      let nextSnap: OpenEndpointMatch | null = null;
      const isOpenShape = b.kind === "line" || (b.kind === "polygon" && !b.closed);
      if (isOpenShape && b.points && b.points.length >= 2 && !e.altKey) {
        const isStart = drag.nodeIndex === 0;
        const isEnd = drag.nodeIndex === b.points.length - 1;
        if (isStart || isEnd) {
          const match = findNearestOpenEndpoint(
            draftRef.current.shapes,
            pt.x,
            pt.y,
            endpointSnapTol,
            { shapeId: b.id, endpoint: isStart ? "start" : "end" }
          );
          if (match) {
            nextSnap = match;
            targetPt = { x: match.x, y: match.y };
          }
        }
      }
      drag.snapEndMatch = nextSnap;
      setEndpointSnap((prev) =>
        nextSnap
          ? {
              x: nextSnap.x,
              y: nextSnap.y,
              closing: nextSnap.shapeId === b.id,
            }
          : prev
          ? null
          : prev
      );
      const local = pointToShapeLocal(b, targetPt.x, targetPt.y);
      setDraft((prev) =>
        prev
          ? {
              ...prev,
              updatedAt: Date.now(),
              shapes: prev.shapes.map((s) => {
                if (s.id !== b.id || !b.points) return s;
                const nextPts = b.points.map((p, idx) =>
                  idx === drag.nodeIndex ? { ...p, x: local.x, y: local.y } : p
                );
                return { ...s, points: nextPts };
              }),
            }
          : prev
      );
      return;
    }

    if (drag.kind === "move" && drag.baseShapesMap) {
      if (
        !drag.didMove &&
        Math.hypot(e.clientX - drag.startClientX, e.clientY - drag.startClientY) < 2
      ) {
        return;
      }
      if (!drag.snapshotCommitted) {
        commitSnapshot(draftRef.current);
        drag.snapshotCommitted = true;
      }
      drag.didMove = true;
      let dx = pt.x - drag.startAssetX;
      let dy = pt.y - drag.startAssetY;

      // Scratch-style magnetic snap of selection center to middle of canvas!
      let snappedX = false;
      let snappedY = false;
      if (!e.altKey && drag.selectionCenterStart) {
        const curDraft = draftRef.current;
        const midX = curDraft.width / 2;
        const midY = curDraft.height / 2;
        const snapTol = 12 / Math.max(0.25, effectiveScale);
        const newCx = drag.selectionCenterStart.x + dx;
        const newCy = drag.selectionCenterStart.y + dy;
        if (Math.abs(newCx - midX) <= snapTol) {
          dx = midX - drag.selectionCenterStart.x;
          snappedX = true;
        }
        if (Math.abs(newCy - midY) <= snapTol) {
          dy = midY - drag.selectionCenterStart.y;
          snappedY = true;
        }
      }
      setSnapState((prev) =>
        prev.x === snappedX && prev.y === snappedY ? prev : { x: snappedX, y: snappedY }
      );

      setDraft((prev) =>
        prev
          ? {
              ...prev,
              updatedAt: Date.now(),
              shapes: prev.shapes.map((s) => {
                const origin = drag.baseShapesMap?.[s.id];
                return origin ? { ...s, x: origin.x + dx, y: origin.y + dy } : s;
              }),
            }
          : prev
      );
      return;
    }

    if (drag.kind === "rotate" && drag.baseShape) {
      const b = drag.baseShape;
      const a0 = Math.atan2(drag.startAssetY - b.y, drag.startAssetX - b.x);
      const a1 = Math.atan2(pt.y - b.y, pt.x - b.x);
      let deg = b.rotation + ((a1 - a0) * 180) / Math.PI;
      if (e.shiftKey) deg = Math.round(deg / 15) * 15;
      setDraft((prev) =>
        prev
          ? {
              ...prev,
              updatedAt: Date.now(),
              shapes: prev.shapes.map((s) => (s.id === b.id ? { ...s, rotation: deg } : s)),
            }
          : prev
      );
      return;
    }

    if (drag.kind === "scale" && drag.baseShape && drag.handle) {
      const b = drag.baseShape;
      const handle = drag.handle;
      const baseBounds = getShapeLocalBounds(b);
      const isPath = b.kind === "brush" || b.kind === "line" || b.kind === "polygon";
      const padBaseW = isPath ? Math.max(1, b.width) : Math.max(1, Math.abs(b.width));
      const padBaseH = isPath ? Math.max(1, b.height) : Math.max(1, Math.abs(b.height));
      const minX = isPath ? baseBounds.minX + Math.max(4, b.strokeWidth / 2) : -padBaseW / 2;
      const maxX = isPath ? baseBounds.maxX - Math.max(4, b.strokeWidth / 2) : padBaseW / 2;
      const minY = isPath ? baseBounds.minY + Math.max(4, b.strokeWidth / 2) : -padBaseH / 2;
      const maxY = isPath ? baseBounds.maxY - Math.max(4, b.strokeWidth / 2) : padBaseH / 2;
      const bW = Math.max(4, maxX - minX);
      const bH = Math.max(4, maxY - minY);
      const bCx = (minX + maxX) / 2;
      const bCy = (minY + maxY) / 2;

      const curLocal = pointToShapeLocal(b, pt.x, pt.y);
      const fromCenter = e.altKey;
      const isCorner =
        handle === "nw" || handle === "ne" || handle === "se" || handle === "sw";
      const lockAspect = e.shiftKey || b.kind === "star" || b.kind === "text";

      const hasLeft = handle.includes("w");
      const hasRight = handle.includes("e");
      const hasTop = handle.includes("n");
      const hasBottom = handle.includes("s");

      // Anchor in local space stays rock-solid pinned in world space even when rotated or flipped
      const anchorX = fromCenter ? bCx : hasLeft ? maxX : hasRight ? minX : bCx;
      const anchorY = fromCenter ? bCy : hasTop ? maxY : hasBottom ? minY : bCy;

      let nextW = bW;
      let nextH = bH;
      if (hasLeft || hasRight) {
        const rawW = fromCenter
          ? Math.abs(curLocal.x - bCx) * 2
          : hasRight
          ? curLocal.x - anchorX
          : anchorX - curLocal.x;
        nextW = clampVal(rawW, 4, 4000);
      }
      if (hasTop || hasBottom) {
        const rawH = fromCenter
          ? Math.abs(curLocal.y - bCy) * 2
          : hasBottom
          ? curLocal.y - anchorY
          : anchorY - curLocal.y;
        nextH = clampVal(rawH, 4, 4000);
      }

      if (lockAspect && (isCorner || b.kind === "text")) {
        const sx = hasLeft || hasRight ? nextW / bW : 1;
        const sy = hasTop || hasBottom ? nextH / bH : 1;
        const ratio =
          hasLeft || hasRight
            ? hasTop || hasBottom
              ? Math.max(sx, sy)
              : sx
            : sy;
        const clampedR = clampVal(ratio, 0.08, 16);
        nextW = Math.max(4, bW * clampedR);
        nextH = Math.max(4, bH * clampedR);
      }

      const rx = nextW / bW;
      const ry = nextH / bH;

      const newMinX = fromCenter
        ? bCx - nextW / 2
        : hasLeft
        ? anchorX - nextW
        : hasRight
        ? anchorX
        : minX;
      const newMinY = fromCenter
        ? bCy - nextH / 2
        : hasTop
        ? anchorY - nextH
        : hasBottom
        ? anchorY
        : minY;
      const newLocalCx = newMinX + nextW / 2;
      const newLocalCy = newMinY + nextH / 2;
      const nextWorldCenter = localToShapeAsset(b, newLocalCx, newLocalCy);

      setDraft((prev) =>
        prev
          ? {
              ...prev,
              updatedAt: Date.now(),
              shapes: prev.shapes.map((s) => {
                if (s.id !== b.id) return s;
                if (isPath && b.points) {
                  return {
                    ...s,
                    x: nextWorldCenter.x,
                    y: nextWorldCenter.y,
                    width: Math.max(4, nextW),
                    height: Math.max(4, nextH),
                    points: b.points.map((p) => {
                      const nx = (p.x - anchorX) * rx + anchorX - newLocalCx;
                      const ny = (p.y - anchorY) * ry + anchorY - newLocalCy;
                      return {
                        ...p,
                        x: nx,
                        y: ny,
                        hIn: p.hIn ? { x: p.hIn.x * rx, y: p.hIn.y * ry } : undefined,
                        hOut: p.hOut ? { x: p.hOut.x * rx, y: p.hOut.y * ry } : undefined,
                      };
                    }),
                  };
                }
                if (b.kind === "text") {
                  const textRatio = Math.max(rx, ry);
                  const nextFont = clampVal(
                    Math.round((b.fontSize ?? 44) * textRatio),
                    8,
                    240
                  );
                  const nextShape = {
                    ...s,
                    fontSize: nextFont,
                    x: nextWorldCenter.x,
                    y: nextWorldCenter.y,
                  };
                  const sz = measureTextSize(nextShape);
                  return { ...nextShape, width: sz.width, height: sz.height };
                }
                return {
                  ...s,
                  x: nextWorldCenter.x,
                  y: nextWorldCenter.y,
                  width: Math.max(6, nextW),
                  height: Math.max(6, nextH),
                };
              }),
            }
          : prev
      );
      return;
    }

    if (drag.kind === "draw-brush" && drag.tempShapeId) {
      const lx = pt.x - drag.startAssetX;
      const ly = pt.y - drag.startAssetY;
      setDraft((prev) =>
        prev
          ? {
              ...prev,
              updatedAt: Date.now(),
              shapes: prev.shapes.map((s) => {
                if (s.id !== drag.tempShapeId) return s;
                const pts = s.points ?? [];
                const last = pts[pts.length - 1];
                if (last && Math.hypot(lx - last.x, ly - last.y) < 1.8) return s;
                return { ...s, points: [...pts, { x: lx, y: ly }] };
              }),
            }
          : prev
      );
      return;
    }

    if (drag.kind === "draw-line" && drag.tempShapeId) {
      let lx = pt.x - drag.startAssetX;
      let ly = pt.y - drag.startAssetY;
      let endSnap: OpenEndpointMatch | null = null;
      if (!e.altKey) {
        const match = findNearestOpenEndpoint(
          draftRef.current.shapes,
          pt.x,
          pt.y,
          endpointSnapTol,
          { shapeId: drag.tempShapeId }
        );
        if (match) {
          endSnap = match;
          lx = match.x - drag.startAssetX;
          ly = match.y - drag.startAssetY;
        }
      }
      if (!endSnap && e.shiftKey) {
        const ang = Math.atan2(ly, lx);
        const snapped = Math.round(ang / (Math.PI / 4)) * (Math.PI / 4);
        const len = Math.hypot(lx, ly);
        lx = Math.cos(snapped) * len;
        ly = Math.sin(snapped) * len;
      }
      drag.snapEndMatch = endSnap;
      drag.lastEndLocal = { x: lx, y: ly };
      setEndpointSnap((prev) =>
        endSnap
          ? {
              x: endSnap.x,
              y: endSnap.y,
              closing:
                Boolean(drag.snapStartMatch) &&
                drag.snapStartMatch!.shapeId === endSnap.shapeId,
            }
          : prev
          ? null
          : prev
      );
      setDraft((prev) =>
        prev
          ? {
              ...prev,
              updatedAt: Date.now(),
              shapes: prev.shapes.map((s) =>
                s.id === drag.tempShapeId
                  ? {
                      ...s,
                      points: [
                        { x: 0, y: 0, mode: "pointed" },
                        { x: lx, y: ly, mode: "pointed" },
                      ],
                    }
                  : s
              ),
            }
          : prev
      );
      return;
    }

    if (drag.kind === "draw-shape" && drag.tempShapeId) {
      let dx = pt.x - drag.startAssetX;
      let dy = pt.y - drag.startAssetY;
      if (e.shiftKey) {
        const m = Math.max(Math.abs(dx), Math.abs(dy));
        dx = Math.sign(dx || 1) * m;
        dy = Math.sign(dy || 1) * m;
      }
      const w = Math.max(2, Math.abs(dx));
      const h = Math.max(2, Math.abs(dy));
      const cx = drag.startAssetX + dx / 2;
      const cy = drag.startAssetY + dy / 2;
      setDraft((prev) =>
        prev
          ? {
              ...prev,
              updatedAt: Date.now(),
              shapes: prev.shapes.map((s) =>
                s.id === drag.tempShapeId ? { ...s, x: cx, y: cy, width: w, height: h } : s
              ),
            }
          : prev
      );
    }
  };

  const handlePointerUp = (e?: React.PointerEvent<HTMLCanvasElement>) => {
    const drag = dragRef.current;
    dragRef.current = null;
    if (e && canvasRef.current) {
      try {
        if (canvasRef.current.hasPointerCapture(e.pointerId)) {
          canvasRef.current.releasePointerCapture(e.pointerId);
        }
      } catch {
        // ignore release errors
      }
    }
    setSnapState({ x: false, y: false });
    setEndpointSnap(null);
    if (!drag || !draftRef.current) return;

    if (
      (drag.kind === "reshape-node" || drag.kind === "reshape-handle") &&
      drag.baseShape &&
      drag.didMove
    ) {
      const curDraft = draftRef.current;
      // If an open endpoint was snapped onto another endpoint, weld & connect automatically!
      if (drag.kind === "reshape-node" && drag.snapEndMatch) {
        const targetMatch = drag.snapEndMatch;
        if (targetMatch.shapeId === drag.baseShape.id) {
          // Close the same shape into a fillable polygon!
          setDraft((prev) =>
            prev
              ? {
                  ...prev,
                  updatedAt: Date.now(),
                  shapes: prev.shapes.map((s) => {
                    if (s.id !== drag.baseShape!.id || !s.points || s.points.length < 3) {
                      return s.id === drag.baseShape!.id ? normalizePathShapeBounds(s) : s;
                    }
                    const trimmed = s.points.slice(0, -1);
                    return normalizePathShapeBounds({
                      ...s,
                      kind: "polygon",
                      closed: true,
                      points: trimmed,
                    });
                  }),
                }
              : prev
          );
          setSelectedNodeIndex(0);
          return;
        }
        const mergedRes = connectOpenPaths(
          curDraft.shapes,
          [drag.baseShape.id, targetMatch.shapeId],
          20
        );
        if (mergedRes) {
          const remSet = new Set(mergedRes.removedIds);
          setDraft((prev) =>
            prev
              ? {
                  ...prev,
                  updatedAt: Date.now(),
                  shapes: prev.shapes
                    .filter((s) => !remSet.has(s.id))
                    .map((s) => (s.id === mergedRes.merged.id ? mergedRes.merged : s)),
                }
              : prev
          );
          setSelectedIds([mergedRes.merged.id]);
          setSelectedNodeIndex(null);
          return;
        }
      }
      setDraft((prev) =>
        prev
          ? {
              ...prev,
              updatedAt: Date.now(),
              shapes: prev.shapes.map((s) =>
                s.id === drag.baseShape!.id ? normalizePathShapeBounds(s) : s
              ),
            }
          : prev
      );
    } else if ((drag.kind === "draw-brush" || drag.kind === "draw-line") && drag.tempShapeId) {
      if (drag.kind === "draw-line") {
        const endPt = drag.lastEndLocal ?? { x: 0, y: 0 };
        const lineLen = Math.hypot(endPt.x, endPt.y);
        if (lineLen < 2 && !drag.snapEndMatch) {
          setDraft((prev) =>
            prev
              ? { ...prev, shapes: prev.shapes.filter((s) => s.id !== drag.tempShapeId) }
              : prev
          );
          return;
        }
        const curDraft = draftRef.current;
        const withFinalLine = curDraft.shapes.map((s) =>
          s.id === drag.tempShapeId
            ? {
                ...s,
                points: [
                  { x: 0, y: 0, mode: "pointed" as const },
                  { x: endPt.x, y: endPt.y, mode: "pointed" as const },
                ],
              }
            : s
        );
        const idsToJoin = Array.from(
          new Set(
            [
              drag.snapStartMatch?.shapeId,
              drag.tempShapeId,
              drag.snapEndMatch?.shapeId,
            ].filter((x): x is string => Boolean(x))
          )
        );
        const mergedRes =
          (drag.snapStartMatch || drag.snapEndMatch) && idsToJoin.length >= 2
            ? connectOpenPaths(withFinalLine, idsToJoin, 20)
            : null;
        if (mergedRes) {
          const remSet = new Set(mergedRes.removedIds);
          const nextShapes = withFinalLine
            .filter((s) => !remSet.has(s.id))
            .map((s) => (s.id === mergedRes.merged.id ? mergedRes.merged : s));
          setDraft((prev) =>
            prev ? { ...prev, updatedAt: Date.now(), shapes: nextShapes } : prev
          );
          setSelectedIds([mergedRes.merged.id]);
          return;
        }
        const nextShapes = withFinalLine.map((s) =>
          s.id === drag.tempShapeId ? normalizePathShapeBounds(s) : s
        );
        setDraft((prev) =>
          prev ? { ...prev, updatedAt: Date.now(), shapes: nextShapes } : prev
        );
        setSelectedIds([drag.tempShapeId]);
        return;
      }
      setDraft((prev) =>
        prev
          ? {
              ...prev,
              updatedAt: Date.now(),
              shapes: prev.shapes.map((s) =>
                s.id === drag.tempShapeId ? normalizePathShapeBounds(s) : s
              ),
            }
          : prev
      );
    } else if (drag.kind === "draw-shape" && drag.tempShapeId) {
      const created = draftRef.current.shapes.find((s) => s.id === drag.tempShapeId);
      if (created && created.width < 6 && created.height < 6) {
        setDraft((prev) =>
          prev
            ? { ...prev, shapes: prev.shapes.filter((s) => s.id !== drag.tempShapeId) }
            : prev
        );
      } else {
        setSelectedIds([drag.tempShapeId]);
      }
    }
  };

  const handleDoubleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (tool === "polygon" && polyPoints.length >= 3) {
      finalizePolygon();
      return;
    }
    if (tool === "select" && draft) {
      const pt = clientToAsset(e.clientX, e.clientY);
      const tol = 9 / Math.max(0.25, effectiveScale);
      for (let i = draft.shapes.length - 1; i >= 0; i--) {
        const s = draft.shapes[i];
        if (hitTestShape(s, pt.x, pt.y, tol, true)) {
          if (s.kind !== "text") {
            if (!s.points || s.points.length === 0) {
              const poly = convertShapeToPolygonPoints(s);
              commitSnapshot(draft);
              setDraft((prev) =>
                prev
                  ? {
                      ...prev,
                      updatedAt: Date.now(),
                      shapes: prev.shapes.map((x) => (x.id === s.id ? poly : x)),
                    }
                  : prev
              );
            }
            setSelectedIds([s.id]);
            setSelectedNodeIndex(null);
            setTool("reshape");
          }
          return;
        }
      }
      return;
    }
    if (tool === "reshape" && selectedShape?.points) {
      const minPts = selectedShape.closed ? 3 : 2;
      if (selectedShape.points.length <= minPts) return;
      const pt = clientToAsset(e.clientX, e.clientY);
      const hitR = 13 / Math.max(0.25, effectiveScale);
      let bestIdx = -1;
      let bestDist = hitR;
      for (let i = 0; i < selectedShape.points.length; i++) {
        const wp = localToShapeAsset(
          selectedShape,
          selectedShape.points[i].x,
          selectedShape.points[i].y
        );
        const d = Math.hypot(pt.x - wp.x, pt.y - wp.y);
        if (d <= bestDist) {
          bestDist = d;
          bestIdx = i;
        }
      }
      if (bestIdx >= 0) {
        commitSnapshot(draft ?? undefined);
        setDraft((prev) =>
          prev
            ? {
                ...prev,
                updatedAt: Date.now(),
                shapes: prev.shapes.map((s) =>
                  s.id === selectedShape.id && s.points
                    ? normalizePathShapeBounds({
                        ...s,
                        points: s.points.filter((_, idx) => idx !== bestIdx),
                      })
                    : s
                ),
              }
            : prev
        );
        setSelectedNodeIndex(null);
      }
    }
  };

  const handleSaveCustomColor = (css: string) => {
    const clean = css.trim();
    if (!clean) return;
    setCustomColors((prev) => {
      if (prev.includes(clean)) return prev;
      const next = [...prev, clean];
      saveCustomColors(next);
      return next;
    });
  };

  const handleRemoveCustomColor = (css: string) => {
    setCustomColors((prev) => {
      const next = prev.filter((c) => c !== css);
      saveCustomColors(next);
      return next;
    });
  };

  const applyFillColor = (color: string, transparent = false, live = false) => {
    const isClear = transparent || isColorTransparent(color);
    setFillColor(isClear ? fillColor : color);
    setFillTransparent(isClear);
    setFillGradient(null);
    if (selectedIds.length > 0) {
      updateSelectedShapes(
        (s) =>
          s.kind === "brush" || s.kind === "line"
            ? s
            : { ...s, fill: isClear ? "transparent" : color, fillGradient: null },
        !live
      );
    }
  };

  const applyFillGradient = (grad: VectorGradient | null, live = false) => {
    setFillGradient(grad);
    if (grad) setFillTransparent(false);
    if (selectedIds.length > 0) {
      updateSelectedShapes(
        (s) => {
          if (s.kind === "brush" || s.kind === "line") return s;
          if (grad && s.kind === "polygon" && !s.closed && (s.points?.length ?? 0) >= 3) {
            return { ...s, closed: true, fillGradient: JSON.parse(JSON.stringify(grad)) };
          }
          return {
            ...s,
            fillGradient: grad ? JSON.parse(JSON.stringify(grad)) : null,
          };
        },
        !live
      );
    }
  };

  const applyStrokeColor = (color: string, transparent = false, live = false) => {
    const isClear = transparent || isColorTransparent(color);
    setStrokeColor(isClear ? strokeColor : color);
    setStrokeTransparent(isClear);
    setStrokeGradient(null);
    if (selectedIds.length > 0) {
      updateSelectedShapes(
        (s) => {
          const isPathOnly = s.kind === "brush" || s.kind === "line";
          if (isPathOnly && isClear) return s;
          return {
            ...s,
            stroke: isClear ? "transparent" : color,
            strokeGradient: null,
            strokeWidth: isClear ? 0 : Math.max(1, s.strokeWidth || strokeWidth),
          };
        },
        !live
      );
    }
  };

  const applyStrokeGradient = (grad: VectorGradient | null, live = false) => {
    setStrokeGradient(grad);
    if (grad) setStrokeTransparent(false);
    if (selectedIds.length > 0) {
      updateSelectedShapes(
        (s) => ({
          ...s,
          strokeGradient: grad ? JSON.parse(JSON.stringify(grad)) : null,
          strokeWidth: grad ? Math.max(1, s.strokeWidth || strokeWidth) : s.strokeWidth,
        }),
        !live
      );
    }
  };

  const handleSave = (addToStage = false) => {
    if (!draft) return;
    let shapesToSave = draft.shapes;
    if (tool === "polygon" && polyPoints.length >= 3) {
      const normalized = normalizePathShapeBounds({
        id: uid("sh"),
        kind: "polygon",
        x: 0,
        y: 0,
        width: 10,
        height: 10,
        rotation: 0,
        fill: fillGradient ? fillColor : fillTransparent ? "transparent" : fillColor,
        fillGradient: fillGradient ? JSON.parse(JSON.stringify(fillGradient)) : null,
        stroke: strokeGradient ? strokeColor : strokeTransparent ? "transparent" : strokeColor,
        strokeGradient: strokeGradient ? JSON.parse(JSON.stringify(strokeGradient)) : null,
        strokeWidth: strokeTransparent && !strokeGradient ? 0 : strokeWidth,
        opacity: 1,
        points: polyPoints.map((p) => ({ ...p, mode: "pointed" as const })),
        closed: true,
        textureId: activeTexture !== "none" ? activeTexture : "none",
        textureStrength,
        textureScale,
      });
      shapesToSave = [...shapesToSave, normalized];
      setPolyPoints([]);
    }
    const clean: CustomAsset = {
      ...draft,
      shapes: shapesToSave,
      name: draft.name.trim() || (draft.kind === "background" ? "Background" : "Prop"),
      updatedAt: Date.now(),
    };
    onSave(clean, { addToStage });
  };

  if (!open || !draft) return null;

  const isBg = draft.kind === "background";
  const multiCount = selectedIds.length;
  const activeTexLabel =
    activeTexture === "none"
      ? "None"
      : VECTOR_TEXTURES.find((t) => t.id === activeTexture)?.label ?? activeTexture;
  const allSelected = draft.shapes.length > 0 && selectedIds.length === draft.shapes.length;
  const activeNode =
    tool === "reshape" && selectedNodeIndex !== null && selectedShape?.points
      ? selectedShape.points[selectedNodeIndex] ?? null
      : null;
  const activeNodeIsCurved = Boolean(
    activeNode &&
      ((activeNode.hIn &&
        (Math.abs(activeNode.hIn.x) > 0.1 || Math.abs(activeNode.hIn.y) > 0.1)) ||
        (activeNode.hOut &&
          (Math.abs(activeNode.hOut.x) > 0.1 || Math.abs(activeNode.hOut.y) > 0.1)))
  );
  const texHint =
    textureScope === "all"
      ? isBg && includeBgInTextureAll
        ? "Applies to base + all vectors"
        : isBg
        ? "Applies to all vectors (not background)"
        : "Applies to all vectors"
      : multiCount > 0
      ? `Applies to ${multiCount} picked`
      : isBg
      ? "Applies to background base"
      : "Pick vectors or switch to All";

  return (
    <div
      className="fixed inset-0 z-50 bg-neutral-950/55 flex items-center justify-center p-2 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={isBg ? "Vector Background Editor" : "Vector Prop Editor"}
    >
      <input
        ref={refFileInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) handleUploadReferenceFile(f);
          e.target.value = "";
        }}
      />

      <div className="w-full h-full max-w-[1400px] max-h-[92vh] bg-white rounded-lg border border-neutral-200 shadow-2xl flex flex-col overflow-hidden">
        {/* Top Bar (3-zone monochrome layout matching StudioHeader) */}
        <div className="h-12 shrink-0 px-4 border-b border-neutral-200 flex items-center justify-between gap-4 bg-white">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="font-display text-[13px] font-semibold tracking-tight text-neutral-950 whitespace-nowrap shrink-0">
              {isBg ? "Vector Background" : "Vector Prop"}
            </span>
            <span className="text-neutral-300" aria-hidden="true">
              /
            </span>
            <input
              type="text"
              value={draft.name}
              onChange={(e) =>
                setDraft((prev) => (prev ? { ...prev, name: e.target.value } : prev))
              }
              aria-label="Asset name"
              placeholder={isBg ? "Background name" : "Prop name"}
              className="h-7 w-40 sm:w-56 px-2.5 text-[13px] font-medium text-neutral-950 bg-neutral-50 border border-neutral-200 rounded-md focus-visible:outline-none focus-visible:border-neutral-950"
            />
            <div className="hidden lg:flex items-center gap-1 ml-1 pl-2 border-l border-neutral-200">
              <div
                className="inline-flex items-center p-0.5 rounded-md bg-neutral-100 border border-neutral-200"
                role="group"
                aria-label="Render quality preset"
              >
                {ASSET_QUALITY_PRESETS.map((preset) => {
                  const activePreset = (draft.qualityPreset ?? "standard") === preset.id;
                  const dims = getAssetRenderDimensions({
                    kind: draft.kind,
                    width: draft.width,
                    height: draft.height,
                    qualityPreset: preset.id,
                  });
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => {
                        if (activePreset) return;
                        commitSnapshot();
                        setDraft((prev) =>
                          prev
                            ? {
                                ...prev,
                                qualityPreset: preset.id as AssetQualityPresetId,
                                updatedAt: Date.now(),
                              }
                            : prev
                        );
                      }}
                      title={`${preset.label} (${dims.width} × ${dims.height}) — ${preset.description}`}
                      className={`h-5 px-2 rounded text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                        activePreset
                          ? "bg-neutral-950 text-white shadow-xs"
                          : "text-neutral-600 hover:text-neutral-950"
                      }`}
                    >
                      {preset.shortLabel}
                    </button>
                  );
                })}
              </div>
              {(() => {
                const dims = getAssetRenderDimensions(draft);
                return (
                  <span className="text-[11px] text-neutral-400 font-mono-num whitespace-nowrap ml-1">
                    {dims.width}×{dims.height}
                  </span>
                );
              })()}
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleUndo}
              disabled={history.length === 0}
              title="Undo (Ctrl+Z)"
              aria-label="Undo"
              className="w-7 h-7 inline-flex items-center justify-center rounded-md border border-neutral-200 text-neutral-700 hover:bg-neutral-100 disabled:opacity-30 cursor-pointer"
            >
              <Undo2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={handleRedo}
              disabled={future.length === 0}
              title="Redo (Ctrl+Y)"
              aria-label="Redo"
              className="w-7 h-7 inline-flex items-center justify-center rounded-md border border-neutral-200 text-neutral-700 hover:bg-neutral-100 disabled:opacity-30 cursor-pointer"
            >
              <Redo2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setSidebarOpen((v) => !v)}
              title={sidebarOpen ? "Hide panel" : "Show reference, swatches, textures & vectors"}
              aria-label="Toggle editor panel"
              className={`w-7 h-7 inline-flex items-center justify-center rounded-md border cursor-pointer ${
                sidebarOpen
                  ? "bg-neutral-100 border-neutral-300 text-neutral-950"
                  : "bg-white border-neutral-200 text-neutral-600 hover:bg-neutral-100"
              }`}
            >
              <PanelRight className="w-3.5 h-3.5" />
            </button>
            <span className="w-px h-5 bg-neutral-200 mx-1" aria-hidden="true" />
            <button
              type="button"
              onClick={onClose}
              className="h-7 px-3 rounded-md text-[12px] font-medium text-neutral-600 hover:text-neutral-950 hover:bg-neutral-100 cursor-pointer whitespace-nowrap"
            >
              Cancel
            </button>
            {isNew && !isBg && (
              <button
                type="button"
                onClick={() => handleSave(false)}
                className="hidden sm:inline-flex items-center h-7 px-3 rounded-md text-[12px] font-medium text-neutral-800 border border-neutral-200 bg-white hover:border-neutral-950 cursor-pointer whitespace-nowrap"
              >
                Save Only
              </button>
            )}
            <button
              type="button"
              onClick={() => handleSave(true)}
              className="inline-flex items-center gap-1.5 h-7 px-3.5 rounded-md text-[12px] font-medium text-white bg-neutral-950 hover:bg-neutral-800 cursor-pointer whitespace-nowrap"
            >
              <Check className="w-3.5 h-3.5" />
              {isNew ? (isBg ? "Save & Use" : "Save & Add") : "Save Changes"}
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close editor"
              className="w-7 h-7 inline-flex items-center justify-center rounded-md text-neutral-500 hover:text-neutral-950 hover:bg-neutral-100 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Context Options Strip */}
        <div className="min-h-10 shrink-0 px-4 py-1.5 border-b border-neutral-200 bg-neutral-50 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[12px]">
          {/* Fill (Unlimited Colors, Transparency & Gradients) */}
          <VectorColorPicker
            label="Fill"
            color={fillTransparent ? "transparent" : fillColor}
            gradient={fillGradient}
            allowGradient
            allowTransparent
            onCommitStart={() => {
              if (selectedIds.length > 0) commitSnapshot();
            }}
            onChangeColor={(css) => applyFillColor(css, isColorTransparent(css), true)}
            onChangeGradient={(grad) => applyFillGradient(grad, true)}
            onSaveCustomColor={handleSaveCustomColor}
            onRequestEyedropper={(onPicked) => startCanvasEyedropper("Fill", onPicked)}
          />

          {/* Outline (Unlimited Colors, Transparency & Gradients) */}
          <div className="flex items-center gap-1.5">
            <VectorColorPicker
              label="Outline"
              color={strokeTransparent ? "transparent" : strokeColor}
              gradient={strokeGradient}
              allowGradient
              allowTransparent
              onCommitStart={() => {
                if (selectedIds.length > 0) commitSnapshot();
              }}
              onChangeColor={(css) => applyStrokeColor(css, isColorTransparent(css), true)}
              onChangeGradient={(grad) => applyStrokeGradient(grad, true)}
              onSaveCustomColor={handleSaveCustomColor}
              onRequestEyedropper={(onPicked) => startCanvasEyedropper("Outline", onPicked)}
            />
            <input
              type="range"
              min={1}
              max={40}
              value={strokeWidth}
              onPointerDown={() => {
                if (selectedIds.length > 0) commitSnapshot();
              }}
              onChange={(e) => {
                const v = Number(e.target.value);
                setStrokeWidth(v);
                setStrokeTransparent(false);
                if (selectedIds.length > 0) {
                  updateSelectedShapes(
                    (s) => ({
                      ...s,
                      stroke:
                        isColorTransparent(s.stroke) && !s.strokeGradient
                          ? strokeColor
                          : s.stroke,
                      strokeWidth: v,
                    }),
                    false
                  );
                }
              }}
              className="studio-slider w-16"
              aria-label="Outline width"
            />
            <span className="font-mono-num text-[11px] text-neutral-600 w-5 text-right">
              {strokeWidth}
            </span>
          </div>

          {/* One-click Close/Open Shape for Polygons, Multi-Point Lines & Freehand Brush Loops */}
          {selectedShape &&
            ((selectedShape.kind === "polygon" && (selectedShape.points?.length ?? 0) >= 3) ||
              (selectedShape.kind === "line" && (selectedShape.points?.length ?? 0) >= 3) ||
              (selectedShape.kind === "brush" && (selectedShape.points?.length ?? 0) >= 3)) && (
              <>
                <span className="w-px h-4 bg-neutral-200" aria-hidden="true" />
                <button
                  type="button"
                  onClick={() => {
                    commitSnapshot(draft);
                    setDraft((prev) =>
                      prev
                        ? {
                            ...prev,
                            updatedAt: Date.now(),
                            shapes: prev.shapes.map((s) => {
                              if (s.id !== selectedShape.id) return s;
                              if (s.kind === "brush") {
                                const closed = closeBrushToPolygon(s);
                                return {
                                  ...closed,
                                  fill:
                                    fillTransparent && !fillGradient
                                      ? "transparent"
                                      : fillColor,
                                  fillGradient: fillGradient
                                    ? JSON.parse(JSON.stringify(fillGradient))
                                    : null,
                                };
                              }
                              if (s.kind === "line") {
                                return {
                                  ...s,
                                  kind: "polygon",
                                  closed: true,
                                  fill:
                                    fillTransparent && !fillGradient
                                      ? "transparent"
                                      : fillColor,
                                  fillGradient: fillGradient
                                    ? JSON.parse(JSON.stringify(fillGradient))
                                    : null,
                                };
                              }
                              return { ...s, closed: !s.closed };
                            }),
                          }
                        : prev
                    );
                  }}
                  className={`h-6 px-2.5 rounded-md border text-[11px] font-medium cursor-pointer transition-colors ${
                    selectedShape.kind === "polygon" && selectedShape.closed
                      ? "bg-neutral-950 text-white border-neutral-950"
                      : "bg-white text-neutral-700 border-neutral-200 hover:border-neutral-950"
                  }`}
                  title="Close shape so its interior can be filled"
                >
                  {selectedShape.kind === "polygon" && selectedShape.closed
                    ? "Open Path"
                    : "Close & Fill"}
                </button>
              </>
            )}

          {/* Scratch-style Node Controls (Curved / Pointed / Delete) */}
          {tool === "reshape" && activeNode && (
            <>
              <span className="w-px h-4 bg-neutral-200" aria-hidden="true" />
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setSelectedNodeMode("curved")}
                  className={`h-6 px-2.5 rounded-md border text-[11px] font-medium cursor-pointer transition-colors ${
                    activeNodeIsCurved
                      ? "bg-neutral-950 text-white border-neutral-950"
                      : "bg-white text-neutral-700 border-neutral-200 hover:border-neutral-950"
                  }`}
                  title="Smooth curve handles (drag knobs to change curve length)"
                >
                  Curved
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedNodeMode("pointed")}
                  className={`h-6 px-2.5 rounded-md border text-[11px] font-medium cursor-pointer transition-colors ${
                    !activeNodeIsCurved
                      ? "bg-neutral-950 text-white border-neutral-950"
                      : "bg-white text-neutral-700 border-neutral-200 hover:border-neutral-950"
                  }`}
                  title="Sharp corner (remove curve handles)"
                >
                  Pointed
                </button>
                <button
                  type="button"
                  onClick={deleteSelectedNode}
                  disabled={
                    !selectedShape?.points ||
                    selectedShape.points.length <= (selectedShape.closed ? 3 : 2)
                  }
                  className="h-6 px-2 rounded-md border border-neutral-200 bg-white text-[11px] font-medium text-red-600 hover:border-red-400 disabled:opacity-30 cursor-pointer"
                  title="Delete selected point (Backspace)"
                >
                  Delete Pt
                </button>
              </div>
            </>
          )}

          {tool === "eyedropper" && (
            <>
              <span className="w-px h-4 bg-neutral-200 hidden sm:block" aria-hidden="true" />
              {eyedropperPromptLabel ? (
                <div className="flex items-center gap-1.5">
                  <span className="text-[11px] font-medium text-neutral-700">
                    Click canvas to sample color for{" "}
                    <strong className="font-semibold text-neutral-950">
                      {eyedropperPromptLabel}
                    </strong>
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      const ret = eyedropperCallbackRef.current?.returnTool ?? "select";
                      eyedropperCallbackRef.current = null;
                      setEyedropperPromptLabel(null);
                      setTool(ret);
                    }}
                    className="h-6 px-2 rounded-md border border-neutral-200 bg-white text-[11px] text-neutral-600 hover:border-neutral-950 cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <div className="flex items-center gap-1.5">
                  <span className="text-[11px] font-medium text-neutral-500">
                    Pick to
                  </span>
                  <div className="inline-flex items-center p-0.5 rounded-md bg-white border border-neutral-200">
                    <button
                      type="button"
                      onClick={() => setEyedropperTarget("fill")}
                      className={`h-5 px-2 rounded text-[11px] font-medium cursor-pointer transition-colors ${
                        eyedropperTarget === "fill"
                          ? "bg-neutral-950 text-white"
                          : "text-neutral-600 hover:text-neutral-950"
                      }`}
                    >
                      Fill
                    </button>
                    <button
                      type="button"
                      onClick={() => setEyedropperTarget("stroke")}
                      className={`h-5 px-2 rounded text-[11px] font-medium cursor-pointer transition-colors ${
                        eyedropperTarget === "stroke"
                          ? "bg-neutral-950 text-white"
                          : "text-neutral-600 hover:text-neutral-950"
                      }`}
                    >
                      Outline
                    </button>
                  </div>
                </div>
              )}
            </>
          )}

          {tool === "brush" && (
            <>
              <span className="w-px h-4 bg-neutral-200 hidden sm:block" aria-hidden="true" />
              <div className="flex items-center gap-1.5">
                <span className="text-[11px] font-medium text-neutral-500">Path Width</span>
                <input
                  type="range"
                  min={2}
                  max={60}
                  value={brushSize}
                  onChange={(e) => setBrushSize(Number(e.target.value))}
                  className="studio-slider w-20"
                  aria-label="Vector path width"
                />
                <span className="font-mono-num text-[11px] text-neutral-600 w-5 text-right">
                  {brushSize}
                </span>
              </div>
            </>
          )}

          {(tool === "rect" || selectedShape?.kind === "rect") && (
            <>
              <span className="w-px h-4 bg-neutral-200 hidden sm:block" aria-hidden="true" />
              <div className="flex items-center gap-1.5">
                <span className="text-[11px] font-medium text-neutral-500">Radius</span>
                <input
                  type="range"
                  min={0}
                  max={80}
                  value={
                    selectedShape?.kind === "rect"
                      ? selectedShape.cornerRadius ?? 0
                      : cornerRadius
                  }
                  onPointerDown={() => {
                    if (selectedShape?.kind === "rect") commitSnapshot();
                  }}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    setCornerRadius(v);
                    if (selectedShape?.kind === "rect") {
                      updateSelectedShapes((s) => ({ ...s, cornerRadius: v }), false);
                    }
                  }}
                  className="studio-slider w-16"
                  aria-label="Corner radius"
                />
                <span className="font-mono-num text-[11px] text-neutral-600 w-5 text-right">
                  {selectedShape?.kind === "rect"
                    ? selectedShape.cornerRadius ?? 0
                    : cornerRadius}
                </span>
              </div>
            </>
          )}

          {(tool === "text" || selectedShape?.kind === "text") && (
            <>
              <span className="w-px h-4 bg-neutral-200 hidden sm:block" aria-hidden="true" />
              <div className="flex items-center gap-1.5">
                {selectedShape?.kind === "text" && (
                  <input
                    type="text"
                    value={selectedShape.text ?? ""}
                    onFocus={() => commitSnapshot()}
                    onChange={(e) => {
                      const txt = e.target.value;
                      updateSelectedShapes((s) => {
                        const next = { ...s, text: txt };
                        const sz = measureTextSize(next);
                        return { ...next, width: sz.width, height: sz.height };
                      }, false);
                    }}
                    placeholder="Enter text"
                    className="h-6 w-32 px-2 rounded-md border border-neutral-300 bg-white text-[11px] text-neutral-950 focus-visible:outline-none focus-visible:border-neutral-950"
                  />
                )}
                <span className="text-[11px] font-medium text-neutral-500">Size</span>
                <input
                  type="number"
                  min={8}
                  max={200}
                  value={
                    selectedShape?.kind === "text"
                      ? selectedShape.fontSize ?? 44
                      : fontSize
                  }
                  onChange={(e) => {
                    const v = clampVal(Number(e.target.value) || 12, 8, 200);
                    setFontSize(v);
                    if (selectedShape?.kind === "text") {
                      updateSelectedShapes((s) => {
                        const next = { ...s, fontSize: v };
                        const sz = measureTextSize(next);
                        return { ...next, width: sz.width, height: sz.height };
                      }, true);
                    }
                  }}
                  className="h-6 w-12 px-1.5 rounded-md border border-neutral-300 bg-white text-[11px] font-mono-num"
                />
                <button
                  type="button"
                  onClick={() => {
                    const nextBold = !(selectedShape?.kind === "text"
                      ? selectedShape.fontWeight === "bold"
                      : fontBold);
                    setFontBold(nextBold);
                    if (selectedShape?.kind === "text") {
                      updateSelectedShapes((s) => {
                        const next = {
                          ...s,
                          fontWeight: (nextBold ? "bold" : "normal") as "bold" | "normal",
                        };
                        const sz = measureTextSize(next);
                        return { ...next, width: sz.width, height: sz.height };
                      }, true);
                    }
                  }}
                  className={`w-6 h-6 rounded-md border font-semibold text-[11px] cursor-pointer ${
                    (selectedShape?.kind === "text"
                      ? selectedShape.fontWeight === "bold"
                      : fontBold)
                      ? "bg-neutral-950 text-white border-neutral-950"
                      : "bg-white text-neutral-700 border-neutral-200 hover:border-neutral-400"
                  }`}
                  title="Bold text"
                >
                  B
                </button>
              </div>
            </>
          )}

          {tool === "polygon" && polyPoints.length > 0 && (
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] text-neutral-600 font-mono-num">
                {polyPoints.length} pts
              </span>
              <button
                type="button"
                onClick={finalizePolygon}
                disabled={polyPoints.length < 3}
                className="h-6 px-2.5 rounded-md bg-neutral-950 text-white text-[11px] font-medium disabled:opacity-30 cursor-pointer"
              >
                Close Shape
              </button>
              <button
                type="button"
                onClick={() => setPolyPoints([])}
                className="h-6 px-2 rounded-md border border-neutral-200 bg-white text-neutral-700 text-[11px] hover:border-neutral-400 cursor-pointer"
              >
                Cancel
              </button>
            </div>
          )}

          {/* Selected vector actions */}
          {multiCount > 0 && (
            <div className="flex items-center gap-1 ml-auto">
              {multiCount > 1 && (
                <span className="text-[11px] text-neutral-500 mr-1 font-mono-num">
                  {multiCount} picked
                </span>
              )}
              {draft.shapes.filter(
                (s) => selectedIds.includes(s.id) && isConnectableOpenPath(s)
              ).length >= 2 && (
                <button
                  type="button"
                  onClick={handleConnectSelectedLines}
                  title="Connect selected lines/open paths into one continuous path (Ctrl+J)"
                  className="inline-flex items-center gap-1 h-6 px-2.5 rounded-md bg-neutral-950 text-white text-[11px] font-medium hover:bg-neutral-800 cursor-pointer whitespace-nowrap mr-1"
                >
                  <Link2 className="w-3 h-3" />
                  Connect Lines
                </button>
              )}
              <div className="hidden xl:flex items-center gap-1.5 mr-1">
                <span className="text-[11px] text-neutral-500">Opacity</span>
                <input
                  type="range"
                  min={0.05}
                  max={1}
                  step={0.05}
                  value={selectedShape?.opacity ?? 1}
                  onPointerDown={() => commitSnapshot()}
                  onChange={(e) =>
                    updateSelectedShapes((s) => ({ ...s, opacity: Number(e.target.value) }), false)
                  }
                  className="studio-slider w-14"
                  aria-label="Vector opacity"
                />
              </div>
              <button
                type="button"
                onClick={centerSelectedOnCanvas}
                title="Snap center to middle of canvas"
                aria-label="Center on canvas"
                className="w-6 h-6 inline-flex items-center justify-center rounded-md border border-neutral-200 bg-white text-neutral-700 hover:border-neutral-950 cursor-pointer"
              >
                <Crosshair className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() =>
                  updateSelectedShapes((s) => ({ ...s, flipX: !s.flipX }), true)
                }
                title="Flip horizontal"
                className="w-6 h-6 inline-flex items-center justify-center rounded-md border border-neutral-200 bg-white text-neutral-700 hover:border-neutral-950 cursor-pointer"
              >
                <FlipHorizontal2 className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() =>
                  updateSelectedShapes((s) => ({ ...s, flipY: !s.flipY }), true)
                }
                title="Flip vertical"
                className="w-6 h-6 inline-flex items-center justify-center rounded-md border border-neutral-200 bg-white text-neutral-700 hover:border-neutral-950 cursor-pointer"
              >
                <FlipVertical2 className="w-3.5 h-3.5" />
              </button>
              {primarySelectedId && (
                <>
                  <button
                    type="button"
                    onClick={() => moveShapeOrder(primarySelectedId, "front")}
                    title="Bring to front"
                    className="w-6 h-6 inline-flex items-center justify-center rounded-md border border-neutral-200 bg-white text-neutral-700 hover:border-neutral-950 cursor-pointer"
                  >
                    <ArrowUpToLine className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => moveShapeOrder(primarySelectedId, "up")}
                    title="Bring forward"
                    className="w-6 h-6 inline-flex items-center justify-center rounded-md border border-neutral-200 bg-white text-neutral-700 hover:border-neutral-950 cursor-pointer"
                  >
                    <ArrowUp className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => moveShapeOrder(primarySelectedId, "down")}
                    title="Send backward"
                    className="w-6 h-6 inline-flex items-center justify-center rounded-md border border-neutral-200 bg-white text-neutral-700 hover:border-neutral-950 cursor-pointer"
                  >
                    <ArrowDown className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => moveShapeOrder(primarySelectedId, "back")}
                    title="Send to back"
                    className="w-6 h-6 inline-flex items-center justify-center rounded-md border border-neutral-200 bg-white text-neutral-700 hover:border-neutral-950 cursor-pointer"
                  >
                    <ArrowDownToLine className="w-3.5 h-3.5" />
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={duplicateSelected}
                title="Duplicate (Ctrl+D)"
                className="w-6 h-6 inline-flex items-center justify-center rounded-md border border-neutral-200 bg-white text-neutral-700 hover:border-neutral-950 cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={deleteSelected}
                title="Delete (Backspace)"
                className="w-6 h-6 inline-flex items-center justify-center rounded-md border border-neutral-200 bg-white text-red-600 hover:border-red-400 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Background base color */}
          {isBg && multiCount === 0 && (
            <div className="flex items-center gap-1.5 ml-auto">
              <VectorColorPicker
                label="Base"
                color={draft.backgroundColor}
                gradient={draft.backgroundGradient ?? null}
                allowGradient
                allowTransparent
                onCommitStart={() => commitSnapshot()}
                onChangeColor={(css) =>
                  setDraft((prev) =>
                    prev
                      ? {
                          ...prev,
                          backgroundColor: css,
                          backgroundGradient: null,
                          updatedAt: Date.now(),
                        }
                      : prev
                  )
                }
                onChangeGradient={(grad) =>
                  setDraft((prev) =>
                    prev
                      ? {
                          ...prev,
                          backgroundGradient: grad
                            ? JSON.parse(JSON.stringify(grad))
                            : null,
                          updatedAt: Date.now(),
                        }
                      : prev
                  )
                }
                onSaveCustomColor={handleSaveCustomColor}
                onRequestEyedropper={(onPicked) =>
                  startCanvasEyedropper("Background", onPicked)
                }
              />
            </div>
          )}
        </div>

        {/* Main Editor Body */}
        <div className="flex-1 min-h-0 flex relative">
          {/* Left Grouped Pure-Vector Tool Rail */}
          <div className="w-12 shrink-0 border-r border-neutral-200 bg-white py-2.5 flex flex-col items-center gap-1 overflow-y-auto">
            {TOOL_GROUPS.map((group, gIdx) => (
              <div key={gIdx} className="flex flex-col items-center gap-1 w-full px-1.5">
                {gIdx > 0 && <div className="w-6 h-px bg-neutral-200 my-1" aria-hidden="true" />}
                {group.map((t) => {
                  const Icon = t.icon;
                  const active = tool === t.id && !movingRef;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => {
                        setMovingRef(false);
                        if (t.id !== "polygon") setPolyPoints([]);
                        if (t.id !== "eyedropper") {
                          eyedropperCallbackRef.current = null;
                          setEyedropperPromptLabel(null);
                        }
                        setTool(t.id);
                      }}
                      title={t.label}
                      aria-label={t.label}
                      className={`w-9 h-9 rounded-md inline-flex items-center justify-center transition-colors duration-150 cursor-pointer ${
                        active
                          ? "bg-neutral-950 text-white"
                          : "text-neutral-600 hover:bg-neutral-100 hover:text-neutral-950"
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                    </button>
                  );
                })}
              </div>
            ))}
          </div>

          {/* Center Interactive Vector Canvas */}
          <div
            ref={stageRef}
            className="relative flex-1 min-w-0 min-h-0 overflow-hidden bg-neutral-100"
          >
            <canvas
              ref={canvasRef}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              onPointerLeave={() => {
                setCursorPos(null);
                setHoveredShapeId(null);
                setHoverCursor(null);
                setEndpointSnap(null);
              }}
              onDoubleClick={handleDoubleClick}
              style={
                !spaceDown && !movingRef && tool === "select" && hoverCursor
                  ? { cursor: hoverCursor }
                  : undefined
              }
              className={`block w-full h-full touch-none ${
                spaceDown
                  ? "cursor-grab"
                  : movingRef
                  ? "cursor-move"
                  : tool === "select" || tool === "reshape"
                  ? "cursor-default"
                  : tool === "brush"
                  ? "cursor-none"
                  : "cursor-crosshair"
              }`}
            />

            {/* Floating Bottom Bar */}
            <div className="absolute bottom-3 left-3 right-3 flex items-center justify-between gap-2 pointer-events-none">
              <div className="pointer-events-auto flex items-center bg-white/95 border border-neutral-200 rounded-md px-2.5 h-7 text-[11px] text-neutral-600 shadow-sm truncate">
                {movingRef
                  ? "Drag reference image to reposition · Click Done or press Esc when finished"
                  : tool === "select"
                  ? "Drag corners/edges to scale (Shift ratio · Alt center) · Shift+Click + Ctrl+J connects lines · Double-click reshapes"
                  : tool === "reshape"
                  ? activeNode
                    ? "Drag curve knobs for length/angle · Snap open ends together to connect · Alt breaks symmetry · Double-click deletes"
                    : "Click shape or edge to add point · Drag open endpoints onto another to connect"
                  : tool === "line"
                  ? "Drag to draw · Start/end near an endpoint to connect lines · Shift snaps angle"
                  : tool === "polygon"
                  ? "Click points · Click first point or press Enter to close"
                  : tool === "brush"
                  ? "Drag to draw smooth vector path · Hold Space to pan"
                  : tool === "fill"
                  ? "Click any shape or background to fill"
                  : tool === "eyedropper"
                  ? "Click anywhere inside or outside the canvas to pick a color · Shift+Click picks Outline"
                  : tool === "text"
                  ? "Click canvas to place text"
                  : "Drag to draw · Hold Shift to lock proportions"}
              </div>
              <div className="pointer-events-auto flex items-center h-7 bg-white/95 border border-neutral-200 rounded-md overflow-hidden shadow-sm shrink-0">
                <button
                  type="button"
                  onClick={() => setShowGrid((g) => !g)}
                  title="Toggle grid"
                  aria-label="Toggle grid"
                  className={`h-full px-2 border-r border-neutral-200 cursor-pointer transition-colors ${
                    showGrid
                      ? "bg-neutral-950 text-white"
                      : "text-neutral-600 hover:bg-neutral-100"
                  }`}
                >
                  <Grid3X3 className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setZoom((z) => clampVal(z / 1.25, 0.15, 6))}
                  title="Zoom out"
                  aria-label="Zoom out"
                  className="h-full px-1.5 text-neutral-600 hover:bg-neutral-100 cursor-pointer"
                >
                  <ZoomOut className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setZoom(1);
                    setPan({ x: 0, y: 0 });
                  }}
                  title="Reset zoom to 100%"
                  className="h-full px-2 text-[11px] font-mono-num text-neutral-800 hover:bg-neutral-100 min-w-[44px] text-center cursor-pointer"
                >
                  {Math.round(zoom * 100)}%
                </button>
                <button
                  type="button"
                  onClick={() => setZoom((z) => clampVal(z * 1.25, 0.15, 6))}
                  title="Zoom in"
                  aria-label="Zoom in"
                  className="h-full px-1.5 text-neutral-600 hover:bg-neutral-100 cursor-pointer"
                >
                  <ZoomIn className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setZoom(1);
                    setPan({ x: 0, y: 0 });
                  }}
                  title="Fit canvas"
                  aria-label="Fit canvas"
                  className="h-full px-1.5 border-l border-neutral-200 text-neutral-600 hover:bg-neutral-100 cursor-pointer"
                >
                  <Maximize2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>

          {/* Right Sidebar (Reference Image, Swatches, Textures, Vectors) */}
          {sidebarOpen && (
            <div className="w-64 shrink-0 border-l border-neutral-200 bg-white flex flex-col min-h-0 overflow-y-auto">
              {/* Reference Tracing Image (editor-only; stays pure vector on stage/export) */}
              <div className="p-3.5 border-b border-neutral-200 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-neutral-500">
                    Reference Image
                  </span>
                  <div className="flex items-center gap-1">
                    {refOverlay && (
                      <button
                        type="button"
                        onClick={() =>
                          setRefOverlay((r) => (r ? { ...r, visible: !r.visible } : r))
                        }
                        title={refOverlay.visible ? "Hide reference" : "Show reference"}
                        aria-label="Toggle reference visibility"
                        className="w-6 h-6 inline-flex items-center justify-center rounded-md border border-neutral-200 text-neutral-600 hover:border-neutral-950 cursor-pointer"
                      >
                        {refOverlay.visible ? (
                          <Eye className="w-3 h-3" />
                        ) : (
                          <EyeOff className="w-3 h-3" />
                        )}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => refFileInputRef.current?.click()}
                      className="inline-flex items-center gap-1 h-6 px-2 rounded-md border border-neutral-200 bg-white text-[11px] font-medium text-neutral-700 hover:border-neutral-950 cursor-pointer"
                    >
                      <ImagePlus className="w-3 h-3" />
                      {refOverlay ? "Swap" : "Upload"}
                    </button>
                  </div>
                </div>

                {!refOverlay ? (
                  <p className="text-[11px] text-neutral-400 leading-snug">
                    Trace over a guide photo — kept editor-only so your {isBg ? "background" : "prop"} stays pure vector.
                  </p>
                ) : (
                  <div className="space-y-2">
                    <div className="flex items-center gap-2">
                      <img
                        src={refOverlay.dataUrl}
                        alt={refOverlay.name}
                        className="w-9 h-7 rounded border border-neutral-200 object-cover bg-neutral-50 shrink-0"
                      />
                      <span className="flex-1 min-w-0 text-[11px] text-neutral-700 truncate">
                        {refOverlay.name}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setMovingRef(false);
                          setRefOverlay(null);
                        }}
                        title="Remove reference image"
                        aria-label="Remove reference image"
                        className="p-1 rounded text-neutral-400 hover:text-red-600 cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>

                    <div className="flex items-center gap-2 text-[11px]">
                      <span className="w-12 text-neutral-500">Opacity</span>
                      <input
                        type="range"
                        min={0.05}
                        max={1}
                        step={0.05}
                        value={refOverlay.opacity}
                        onChange={(e) =>
                          setRefOverlay((r) =>
                            r ? { ...r, opacity: Number(e.target.value) } : r
                          )
                        }
                        className="studio-slider flex-1"
                        aria-label="Reference opacity"
                      />
                      <span className="w-8 text-right font-mono-num text-neutral-700">
                        {Math.round(refOverlay.opacity * 100)}%
                      </span>
                    </div>

                    <div className="flex items-center gap-2 text-[11px]">
                      <span className="w-12 text-neutral-500">Scale</span>
                      <input
                        type="range"
                        min={0.2}
                        max={3}
                        step={0.05}
                        value={refOverlay.scale}
                        onChange={(e) =>
                          setRefOverlay((r) =>
                            r ? { ...r, scale: Number(e.target.value) } : r
                          )
                        }
                        className="studio-slider flex-1"
                        aria-label="Reference scale"
                      />
                      <span className="w-8 text-right font-mono-num text-neutral-700">
                        {refOverlay.scale.toFixed(1)}×
                      </span>
                    </div>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => setMovingRef((m) => !m)}
                        className={`flex-1 h-6 rounded-md border text-[11px] font-medium inline-flex items-center justify-center gap-1 cursor-pointer ${
                          movingRef
                            ? "bg-neutral-950 text-white border-neutral-950"
                            : "bg-white text-neutral-700 border-neutral-200 hover:border-neutral-950"
                        }`}
                      >
                        <Move className="w-3 h-3" />
                        {movingRef ? "Done" : "Move"}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setRefOverlay((r) => (r ? { ...r, onTop: !r.onTop } : r))
                        }
                        className={`flex-1 h-6 rounded-md border text-[11px] font-medium cursor-pointer ${
                          refOverlay.onTop
                            ? "bg-neutral-950 text-white border-neutral-950"
                            : "bg-white text-neutral-700 border-neutral-200 hover:border-neutral-950"
                        }`}
                      >
                        {refOverlay.onTop ? "On Top" : "Behind"}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setRefOverlay((r) =>
                            r ? { ...r, scale: 1, offsetX: 0, offsetY: 0 } : r
                          )
                        }
                        title="Reset reference position and scale"
                        aria-label="Reset reference"
                        className="w-6 h-6 rounded-md border border-neutral-200 bg-white text-neutral-600 hover:border-neutral-950 inline-flex items-center justify-center cursor-pointer"
                      >
                        <RotateCcw className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Color Swatches + Inline Color Picker & Eyedropper */}
              <div className="p-3.5 border-b border-neutral-200 space-y-2">
                <div className="flex items-center justify-between gap-1.5">
                  <span className="text-[11px] font-semibold text-neutral-500">
                    Color Picker
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        setMovingRef(false);
                        eyedropperCallbackRef.current = null;
                        setEyedropperPromptLabel(null);
                        setTool("eyedropper");
                      }}
                      title="Sample any color from the canvas (I)"
                      className={`h-6 px-1.5 rounded border inline-flex items-center gap-1 text-[10px] font-medium cursor-pointer transition-colors ${
                        tool === "eyedropper"
                          ? "bg-neutral-950 text-white border-neutral-950"
                          : "bg-white text-neutral-700 border-neutral-200 hover:border-neutral-950"
                      }`}
                    >
                      <Pipette className="w-3 h-3" />
                      Pick
                    </button>
                    <VectorColorPicker
                      compact
                      label={tool === "brush" || tool === "line" ? "Outline" : "Fill"}
                      color={
                        tool === "brush" || tool === "line"
                          ? strokeTransparent
                            ? "transparent"
                            : strokeColor
                          : fillTransparent
                          ? "transparent"
                          : fillColor
                      }
                      gradient={
                        tool === "brush" || tool === "line" ? strokeGradient : fillGradient
                      }
                      allowGradient
                      allowTransparent
                      onCommitStart={() => {
                        if (selectedIds.length > 0) commitSnapshot();
                      }}
                      onChangeColor={(css) => {
                        if (tool === "brush" || tool === "line") {
                          applyStrokeColor(css, isColorTransparent(css), true);
                        } else {
                          applyFillColor(css, isColorTransparent(css), true);
                        }
                      }}
                      onChangeGradient={(grad) => {
                        if (tool === "brush" || tool === "line") {
                          applyStrokeGradient(grad, true);
                        } else {
                          applyFillGradient(grad, true);
                        }
                      }}
                      onSaveCustomColor={handleSaveCustomColor}
                      onRequestEyedropper={(onPicked) =>
                        startCanvasEyedropper(
                          tool === "brush" || tool === "line" ? "Outline" : "Fill",
                          onPicked
                        )
                      }
                    />
                    <button
                      type="button"
                      onClick={() =>
                        handleSaveCustomColor(
                          tool === "brush" || tool === "line"
                            ? strokeTransparent
                              ? "transparent"
                              : strokeColor
                            : fillTransparent
                            ? "transparent"
                            : fillColor
                        )
                      }
                      className="text-[10px] font-medium text-neutral-500 hover:text-neutral-950 cursor-pointer ml-0.5"
                      title="Save active color to My Colors"
                    >
                      + Save
                    </button>
                  </div>
                </div>
                <div className="grid grid-cols-8 gap-1.5">
                  {QUICK_PALETTE.map((hex) => {
                    const isActive =
                      !fillGradient &&
                      (tool === "brush" || tool === "line"
                        ? strokeColor
                        : fillColor
                      ).toLowerCase() === hex.toLowerCase();
                    return (
                      <button
                        key={hex}
                        type="button"
                        onClick={() => {
                          if (tool === "brush" || tool === "line") {
                            applyStrokeColor(hex, false);
                          } else {
                            applyFillColor(hex, false);
                          }
                        }}
                        title={hex}
                        className={`w-5 h-5 rounded-sm border cursor-pointer transition-transform hover:scale-110 ${
                          isActive
                            ? "border-neutral-950 ring-1 ring-neutral-950 ring-offset-1"
                            : "border-neutral-300"
                        }`}
                        style={{ backgroundColor: hex }}
                      />
                    );
                  })}
                </div>
                {customColors.length > 0 && (
                  <div className="pt-1.5 border-t border-neutral-100 space-y-1">
                    <span className="text-[10px] font-medium text-neutral-400">
                      My Colors ({customColors.length})
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {customColors.map((col) => (
                        <div key={col} className="relative group">
                          <button
                            type="button"
                            onClick={() => {
                              if (tool === "brush" || tool === "line") {
                                applyStrokeColor(col, isColorTransparent(col));
                              } else {
                                applyFillColor(col, isColorTransparent(col));
                              }
                            }}
                            title={`${col} (click to apply)`}
                            className="relative w-5 h-5 rounded-sm border border-neutral-300 overflow-hidden cursor-pointer hover:scale-110 transition-transform"
                            style={{ background: CHECKERBOARD_CSS }}
                          >
                            <span
                              className="absolute inset-0 block"
                              style={{ backgroundColor: col }}
                            />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRemoveCustomColor(col)}
                            aria-label={`Remove ${col}`}
                            className="absolute -top-1 -right-1 w-3 h-3 rounded-full bg-neutral-950 text-white text-[8px] leading-none items-center justify-center hidden group-hover:flex cursor-pointer"
                          >
                            ×
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Paper Texture (Explicit Picked vs All segmented toggle) */}
              <div className="p-3.5 border-b border-neutral-200 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-neutral-500 truncate">
                    Texture ·{" "}
                    <span className="font-medium text-neutral-800">{activeTexLabel}</span>
                  </span>
                </div>

                {/* Segmented Scope Toggle */}
                <div className="grid grid-cols-2 p-0.5 rounded-md bg-neutral-100 border border-neutral-200/80">
                  <button
                    type="button"
                    onClick={() => setTextureScope("selected")}
                    className={`h-6 rounded text-[11px] font-medium transition-colors cursor-pointer ${
                      textureScope === "selected"
                        ? "bg-white text-neutral-950 shadow-sm"
                        : "text-neutral-500 hover:text-neutral-950"
                    }`}
                  >
                    {multiCount > 0 ? `Picked (${multiCount})` : isBg ? "Base" : "Picked"}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setTextureScope("all");
                      setIncludeBgInTextureAll(false);
                    }}
                    className={`h-6 rounded text-[11px] font-medium transition-colors cursor-pointer ${
                      textureScope === "all"
                        ? "bg-white text-neutral-950 shadow-sm"
                        : "text-neutral-500 hover:text-neutral-950"
                    }`}
                  >
                    All Vectors
                  </button>
                </div>

                <div className="grid grid-cols-4 gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleSelectTextureSwatch("none")}
                    title="Remove texture"
                    className={`h-10 rounded-md border flex items-center justify-center text-[11px] font-medium cursor-pointer transition-colors ${
                      activeTexture === "none"
                        ? "bg-neutral-950 text-white border-neutral-950"
                        : "bg-neutral-50 text-neutral-600 border-neutral-200 hover:border-neutral-400"
                    }`}
                  >
                    None
                  </button>
                  {VECTOR_TEXTURES.map((tex) => {
                    const active = activeTexture === tex.id;
                    return (
                      <button
                        key={tex.id}
                        type="button"
                        onClick={() => handleSelectTextureSwatch(tex.id)}
                        title={`${tex.label} (neutral grayscale)`}
                        aria-label={tex.label}
                        className={`relative h-10 rounded-md border overflow-hidden cursor-pointer transition-all ${
                          active
                            ? "border-neutral-950 ring-2 ring-neutral-950 ring-offset-1"
                            : "border-neutral-300 hover:border-neutral-500"
                        }`}
                      >
                        <img
                          src={tex.src}
                          alt={tex.label}
                          className="w-full h-full object-cover grayscale"
                        />
                      </button>
                    );
                  })}
                </div>

                <p className="text-[11px] text-neutral-400 leading-snug">{texHint}</p>

                <div className="space-y-1.5">
                  <div className="flex items-center gap-2 text-[11px]">
                    <span className="w-14 text-neutral-500">Strength</span>
                    <input
                      type="range"
                      min={0.05}
                      max={1}
                      step={0.05}
                      value={textureStrength}
                      onPointerDown={() => commitSnapshot()}
                      onChange={(e) =>
                        updateTextureParamsLive(Number(e.target.value), textureScale)
                      }
                      className="studio-slider flex-1"
                      aria-label="Texture strength"
                    />
                    <span className="w-8 text-right font-mono-num text-neutral-700">
                      {Math.round(textureStrength * 100)}%
                    </span>
                  </div>
                  <div className="flex items-center gap-2 text-[11px]">
                    <span className="w-14 text-neutral-500">Scale</span>
                    <input
                      type="range"
                      min={0.4}
                      max={2.5}
                      step={0.1}
                      value={textureScale}
                      onPointerDown={() => commitSnapshot()}
                      onChange={(e) =>
                        updateTextureParamsLive(textureStrength, Number(e.target.value))
                      }
                      className="studio-slider flex-1"
                      aria-label="Texture scale"
                    />
                    <span className="w-8 text-right font-mono-num text-neutral-700">
                      {textureScale.toFixed(1)}×
                    </span>
                  </div>
                </div>

                {isBg && textureScope === "all" && (
                  <label className="flex items-center gap-2 text-[11px] text-neutral-600 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={includeBgInTextureAll}
                      onChange={(e) => setIncludeBgInTextureAll(e.target.checked)}
                      className="accent-neutral-950"
                    />
                    Include background base
                  </label>
                )}

                <div className="grid grid-cols-2 gap-1.5 pt-0.5">
                  <button
                    type="button"
                    disabled={draft.shapes.length === 0 && !(isBg && includeBgInTextureAll)}
                    onClick={() => applyTextureToAllVectors(activeTexture)}
                    className="h-7 px-2 rounded-md bg-neutral-950 text-white text-[11px] font-medium hover:bg-neutral-800 disabled:opacity-30 cursor-pointer whitespace-nowrap"
                  >
                    Apply to All
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      applyTextureToAllVectors("none", textureStrength, textureScale)
                    }
                    className="h-7 px-2 rounded-md border border-neutral-200 bg-white text-neutral-700 text-[11px] font-medium hover:border-neutral-400 cursor-pointer whitespace-nowrap"
                  >
                    Clear All
                  </button>
                </div>
              </div>

              {/* Vectors List */}
              <div className="flex-1 min-h-[140px] flex flex-col">
                <div className="px-3.5 py-2.5 flex items-center justify-between border-b border-neutral-100">
                  <span className="text-[11px] font-semibold text-neutral-500">
                    Vectors{" "}
                    <span className="font-mono-num text-neutral-400">
                      ({draft.shapes.length})
                    </span>
                  </span>
                  {draft.shapes.length > 0 && (
                    <div className="flex items-center gap-2.5 text-[11px] font-medium">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedIds(
                            allSelected ? [] : draft.shapes.map((s) => s.id)
                          );
                          setTool("select");
                        }}
                        className="text-neutral-500 hover:text-neutral-950 cursor-pointer"
                      >
                        {allSelected ? "None" : "All"}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          commitSnapshot(draft);
                          setDraft((prev) =>
                            prev ? { ...prev, updatedAt: Date.now(), shapes: [] } : prev
                          );
                          setSelectedIds([]);
                        }}
                        className="text-neutral-500 hover:text-red-600 cursor-pointer"
                      >
                        Clear
                      </button>
                    </div>
                  )}
                </div>
                <div className="flex-1 overflow-y-auto p-2 space-y-1">
                  {draft.shapes.length === 0 ? (
                    <p className="text-[11px] text-neutral-400 px-2 py-5 text-center leading-relaxed">
                      Draw a vector path or pick a shape on the left to start.
                    </p>
                  ) : (
                    [...draft.shapes].reverse().map((shape, revIdx) => {
                      const isSel = selectedIds.includes(shape.id);
                      const idx = draft.shapes.length - 1 - revIdx;
                      const texMeta =
                        shape.textureId && shape.textureId !== "none"
                          ? VECTOR_TEXTURES.find((t) => t.id === shape.textureId)
                          : null;
                      const label =
                        shape.kind === "text" && shape.text
                          ? shape.text
                          : SHAPE_LABELS[shape.kind];
                      return (
                        <div
                          key={shape.id}
                          className={`group flex items-center gap-1.5 px-2 py-1.5 rounded-md text-[12px] border transition-colors ${
                            isSel
                              ? "bg-neutral-950 text-white border-neutral-950"
                              : "bg-white text-neutral-800 border-neutral-200 hover:border-neutral-400"
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedIds((prev) =>
                                prev.includes(shape.id)
                                  ? prev.filter((id) => id !== shape.id)
                                  : [...prev, shape.id]
                              );
                              if (tool !== "reshape") setTool("select");
                            }}
                            aria-label={`Toggle ${label}`}
                            aria-pressed={isSel}
                            title="Pick vector to apply texture or transform"
                            className={`w-3.5 h-3.5 rounded-[3px] border inline-flex items-center justify-center shrink-0 cursor-pointer ${
                              isSel
                                ? "bg-white border-white text-neutral-950"
                                : "bg-white border-neutral-300 hover:border-neutral-950 text-transparent"
                            }`}
                          >
                            <Check className="w-2.5 h-2.5 stroke-[3]" />
                          </button>
                          <span
                            className={`relative w-3 h-3 rounded-[2px] border shrink-0 overflow-hidden ${
                              isSel ? "border-white/30" : "border-neutral-300"
                            }`}
                            style={{ background: CHECKERBOARD_CSS }}
                          >
                            <span
                              className="absolute inset-0 block"
                              style={{
                                background: shape.fillGradient
                                  ? gradientToCss(shape.fillGradient)
                                  : shape.strokeGradient &&
                                    isColorTransparent(shape.fill)
                                  ? gradientToCss(shape.strokeGradient)
                                  : !isColorTransparent(shape.fill)
                                  ? shape.fill
                                  : !isColorTransparent(shape.stroke)
                                  ? shape.stroke
                                  : "transparent",
                              }}
                            />
                          </span>
                          <button
                            type="button"
                            onClick={(e) => {
                              if (e.shiftKey) {
                                setSelectedIds((prev) =>
                                  prev.includes(shape.id)
                                    ? prev.filter((id) => id !== shape.id)
                                    : [...prev, shape.id]
                                );
                              } else {
                                setSelectedIds([shape.id]);
                              }
                              if (tool !== "reshape") setTool("select");
                            }}
                            className="flex-1 min-w-0 text-left truncate cursor-pointer font-medium"
                            title={texMeta ? `${label} · ${texMeta.label}` : label}
                          >
                            {label}
                          </button>
                          {texMeta && (
                            <img
                              src={texMeta.src}
                              alt={texMeta.label}
                              title={`Texture: ${texMeta.label}`}
                              className={`w-3.5 h-3.5 rounded-[2px] object-cover grayscale shrink-0 border ${
                                isSel ? "border-white/40" : "border-neutral-300"
                              }`}
                            />
                          )}
                          <button
                            type="button"
                            disabled={idx === draft.shapes.length - 1}
                            onClick={() => moveShapeOrder(shape.id, "up")}
                            aria-label="Bring vector forward"
                            className="p-0.5 rounded opacity-60 hover:opacity-100 disabled:opacity-20 cursor-pointer"
                          >
                            <ArrowUp className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => moveShapeOrder(shape.id, "down")}
                            aria-label="Send vector backward"
                            className="p-0.5 rounded opacity-60 hover:opacity-100 disabled:opacity-20 cursor-pointer"
                          >
                            <ArrowDown className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => deleteShapeById(shape.id)}
                            aria-label={`Delete ${label}`}
                            className={`p-0.5 rounded cursor-pointer ${
                              isSel
                                ? "opacity-70 hover:opacity-100 hover:text-red-300"
                                : "opacity-0 group-hover:opacity-70 hover:!opacity-100 hover:text-red-600"
                            }`}
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
