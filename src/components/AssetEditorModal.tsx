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
  FlipHorizontal2,
  FlipVertical2,
  Grid3X3,
  Maximize2,
  Minus,
  MousePointer2,
  PaintBucket,
  Pentagon,
  Redo2,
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
  type CustomAsset,
  type CustomAssetShape,
  type CustomShapeKind,
  VECTOR_TEXTURES,
  type VectorTextureId,
} from "../types/studio";
import {
  cloneCustomAsset,
  getShapeLocalBounds,
  hitTestShape,
  localToShapeAsset,
  measureTextSize,
  normalizePathShapeBounds,
  pointToShapeLocal,
  preloadVectorTextures,
  renderAssetToCanvas,
  subscribeAssetImageLoads,
} from "../engine/customAssets";
import { uid } from "../engine/poseDefaults";

type EditorTool =
  | "select"
  | "reshape"
  | "brush"
  | "fill"
  | "text"
  | "line"
  | "rect"
  | "ellipse"
  | "triangle"
  | "star"
  | "polygon";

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

type HandleKind = "nw" | "ne" | "se" | "sw" | "rot";

interface DragState {
  kind:
    | "move"
    | "scale"
    | "rotate"
    | "reshape-node"
    | "draw-shape"
    | "draw-line"
    | "draw-brush"
    | "pan";
  handle?: HandleKind;
  nodeIndex?: number;
  startAssetX: number;
  startAssetY: number;
  startClientX: number;
  startClientY: number;
  startPanX: number;
  startPanY: number;
  baseShape?: CustomAssetShape;
  baseShapesMap?: Record<string, { x: number; y: number }>;
  tempShapeId?: string;
}

const MAX_HISTORY = 60;

function getSelectionHandles(shape: CustomAssetShape, zoom: number) {
  const b = getShapeLocalBounds(shape);
  const pad = 4 / Math.max(0.25, zoom);
  const minX = b.minX - pad;
  const maxX = b.maxX + pad;
  const minY = b.minY - pad;
  const maxY = b.maxY + pad;
  const rotDist = 26 / Math.max(0.25, zoom);
  return {
    nw: localToShapeAsset(shape, minX, minY),
    ne: localToShapeAsset(shape, maxX, minY),
    se: localToShapeAsset(shape, maxX, maxY),
    sw: localToShapeAsset(shape, minX, maxY),
    topMid: localToShapeAsset(shape, (minX + maxX) / 2, minY),
    rot: localToShapeAsset(shape, (minX + maxX) / 2, minY - rotDist),
  };
}

function clampVal(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

function distToSeg(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number
): number {
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  if (lenSq <= 0.0001) return Math.hypot(px - ax, py - ay);
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

/** Convert a geometric shape to an editable vector polygon when the user reshapes it. */
function convertShapeToPolygonPoints(shape: CustomAssetShape): CustomAssetShape {
  if (shape.points && shape.points.length > 0) return shape;
  const hw = Math.abs(shape.width) / 2;
  const hh = Math.abs(shape.height) / 2;
  if (shape.kind === "rect") {
    return {
      ...shape,
      kind: "polygon",
      closed: true,
      points: [
        { x: -hw, y: -hh },
        { x: hw, y: -hh },
        { x: hw, y: hh },
        { x: -hw, y: hh },
      ],
    };
  }
  if (shape.kind === "triangle") {
    return {
      ...shape,
      kind: "polygon",
      closed: true,
      points: [
        { x: 0, y: -hh },
        { x: hw, y: hh },
        { x: -hw, y: hh },
      ],
    };
  }
  if (shape.kind === "star") {
    const pts: { x: number; y: number }[] = [];
    for (let i = 0; i < 10; i++) {
      const r = i % 2 === 0 ? 1 : 0.44;
      const a = (i * Math.PI) / 5 - Math.PI / 2;
      pts.push({ x: Math.cos(a) * hw * r, y: Math.sin(a) * hh * r });
    }
    return { ...shape, kind: "polygon", closed: true, points: pts };
  }
  if (shape.kind === "ellipse") {
    const pts: { x: number; y: number }[] = [];
    const n = 12;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      pts.push({ x: Math.cos(a) * hw, y: Math.sin(a) * hh });
    }
    return { ...shape, kind: "polygon", closed: true, points: pts };
  }
  return shape;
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
  const [fillColor, setFillColor] = useState<string>("#2B974C");
  const [fillTransparent, setFillTransparent] = useState(false);
  const [strokeColor, setStrokeColor] = useState<string>("#0A0A0A");
  const [strokeTransparent, setStrokeTransparent] = useState(false);
  const [strokeWidth, setStrokeWidth] = useState<number>(4);
  const [brushSize, setBrushSize] = useState<number>(8);
  const [cornerRadius, setCornerRadius] = useState<number>(0);
  const [fontSize, setFontSize] = useState<number>(44);
  const [fontBold, setFontBold] = useState<boolean>(true);
  const [showGrid, setShowGrid] = useState<boolean>(false);
  const [zoom, setZoom] = useState<number>(1);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [cursorPos, setCursorPos] = useState<{ x: number; y: number } | null>(null);
  const [polyPoints, setPolyPoints] = useState<{ x: number; y: number }[]>([]);
  const [textureTick, setTextureTick] = useState(0);
  const [spaceDown, setSpaceDown] = useState(false);
  const [clipboardShape, setClipboardShape] = useState<CustomAssetShape | null>(null);

  // Texture controls state (neutral grayscale paper textures)
  const [activeTexture, setActiveTexture] = useState<VectorTextureId>("none");
  const [textureStrength, setTextureStrength] = useState<number>(0.6);
  const [textureScale, setTextureScale] = useState<number>(1.0);
  const [includeBgInTextureAll, setIncludeBgInTextureAll] = useState<boolean>(true);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const dragRef = useRef<DragState | null>(null);
  const draftRef = useRef<CustomAsset | null>(null);
  draftRef.current = draft;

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
    setPolyPoints([]);
    setZoom(1);
    setPan({ x: 0, y: 0 });
    setTool(copy.shapes.length > 0 ? "select" : "brush");
    setActiveTexture(copy.backgroundTextureId ?? "none");
    setTextureStrength(copy.backgroundTextureStrength ?? 0.6);
    setTextureScale(copy.backgroundTextureScale ?? 1.0);
  }, [open, initialAsset]);

  // Repaint when uncolored texture tiles finish loading
  useEffect(() => {
    if (!open) return;
    return subscribeAssetImageLoads(() => setTextureTick((t) => t + 1));
  }, [open]);

  // Track editor canvas container dimensions
  useEffect(() => {
    if (!open) return;
    const el = stageRef.current;
    if (!el) return;
    const update = () => {
      const r = el.getBoundingClientRect();
      if (r.width > 10 && r.height > 10) {
        setViewportSize({ w: r.width, h: r.height });
      }
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [open]);

  const primarySelectedId = selectedIds[selectedIds.length - 1] ?? null;
  const selectedShape = useMemo(
    () => draft?.shapes.find((s) => s.id === primarySelectedId) ?? null,
    [draft, primarySelectedId]
  );

  // Sync active controls when primary selected shape changes
  useEffect(() => {
    if (!selectedShape) return;
    if (selectedShape.fill === "transparent") {
      setFillTransparent(true);
    } else {
      setFillTransparent(false);
      setFillColor(selectedShape.fill);
    }
    if (selectedShape.stroke === "transparent" || selectedShape.strokeWidth <= 0) {
      setStrokeTransparent(true);
    } else {
      setStrokeTransparent(false);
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

  const fitScale = useMemo(() => {
    if (!draft) return 1;
    const pad = 64;
    const sx = Math.max(100, viewportSize.w - pad) / draft.width;
    const sy = Math.max(100, viewportSize.h - pad) / draft.height;
    return Math.max(0.15, Math.min(2.5, Math.min(sx, sy)));
  }, [draft?.width, draft?.height, viewportSize]);

  const effectiveScale = fitScale * zoom;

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
      setFuture((f) => [
        cloneCustomAsset(draftRef.current!),
        ...f.slice(0, MAX_HISTORY - 1),
      ]);
      setDraft(prev);
      setSelectedIds((ids) => ids.filter((id) => prev.shapes.some((s) => s.id === id)));
      return h.slice(0, -1);
    });
  }, []);

  const handleRedo = useCallback(() => {
    setFuture((f) => {
      if (f.length === 0 || !draftRef.current) return f;
      const next = f[0];
      setHistory((h) => [
        ...h.slice(-(MAX_HISTORY - 1)),
        cloneCustomAsset(draftRef.current!),
      ]);
      setDraft(next);
      setSelectedIds((ids) => ids.filter((id) => next.shapes.some((s) => s.id === id)));
      return f.slice(1);
    });
  }, []);

  const updateSelectedShapes = useCallback(
    (updater: (s: CustomAssetShape) => CustomAssetShape, commit = false) => {
      if (selectedIds.length === 0) return;
      const idSet = new Set(selectedIds);
      setDraft((prev) => {
        if (!prev) return prev;
        if (commit) commitSnapshot(prev);
        return {
          ...prev,
          updatedAt: Date.now(),
          shapes: prev.shapes.map((s) => (idSet.has(s.id) ? updater(s) : s)),
        };
      });
    },
    [selectedIds, commitSnapshot]
  );

  const deleteSelected = useCallback(() => {
    if (selectedIds.length === 0) return;
    const idSet = new Set(selectedIds);
    setDraft((prev) => {
      if (!prev) return prev;
      commitSnapshot(prev);
      return {
        ...prev,
        updatedAt: Date.now(),
        shapes: prev.shapes.filter((s) => !idSet.has(s.id)),
      };
    });
    setSelectedIds([]);
  }, [selectedIds, commitSnapshot]);

  const duplicateSelected = useCallback(() => {
    if (!draft || selectedIds.length === 0) return;
    const idSet = new Set(selectedIds);
    const copies: CustomAssetShape[] = draft.shapes
      .filter((s) => idSet.has(s.id))
      .map((s) => ({
        ...JSON.parse(JSON.stringify(s)),
        id: uid("sh"),
        x: s.x + 18,
        y: s.y + 18,
      }));
    if (copies.length === 0) return;
    commitSnapshot(draft);
    setDraft((prev) =>
      prev
        ? { ...prev, updatedAt: Date.now(), shapes: [...prev.shapes, ...copies] }
        : prev
    );
    setSelectedIds(copies.map((c) => c.id));
    setTool("select");
  }, [draft, selectedIds, commitSnapshot]);

  const moveShapeOrder = useCallback(
    (id: string, action: "up" | "down" | "front" | "back") => {
      setDraft((prev) => {
        if (!prev) return prev;
        const idx = prev.shapes.findIndex((s) => s.id === id);
        if (idx === -1) return prev;
        const next = [...prev.shapes];
        const [item] = next.splice(idx, 1);
        if (action === "up") next.splice(Math.min(next.length, idx + 1), 0, item);
        else if (action === "down") next.splice(Math.max(0, idx - 1), 0, item);
        else if (action === "front") next.push(item);
        else next.unshift(item);
        commitSnapshot(prev);
        return { ...prev, updatedAt: Date.now(), shapes: next };
      });
    },
    [commitSnapshot]
  );

  // ---------- Texture Application Helpers (Selected vs All Vectors) ----------

  const applyTextureToSelected = useCallback(
    (textureId: VectorTextureId, strength = textureStrength, scale = textureScale) => {
      setActiveTexture(textureId);
      setTextureStrength(strength);
      setTextureScale(scale);
      if (selectedIds.length === 0) {
        // For backgrounds with nothing selected, apply to base background fill
        if (draftRef.current?.kind === "background") {
          setDraft((prev) => {
            if (!prev) return prev;
            commitSnapshot(prev);
            return {
              ...prev,
              updatedAt: Date.now(),
              backgroundTextureId: textureId,
              backgroundTextureStrength: strength,
              backgroundTextureScale: scale,
            };
          });
        }
        return;
      }
      updateSelectedShapes(
        (s) => ({
          ...s,
          textureId,
          textureStrength: strength,
          textureScale: scale,
        }),
        true
      );
    },
    [selectedIds.length, textureStrength, textureScale, updateSelectedShapes, commitSnapshot]
  );

  const applyTextureToAllVectors = useCallback(
    (textureId: VectorTextureId, strength = textureStrength, scale = textureScale) => {
      setActiveTexture(textureId);
      setTextureStrength(strength);
      setTextureScale(scale);
      setDraft((prev) => {
        if (!prev) return prev;
        commitSnapshot(prev);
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

  const updateTextureParamsLive = useCallback(
    (nextStrength: number, nextScale: number) => {
      setTextureStrength(nextStrength);
      setTextureScale(nextScale);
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
    [selectedIds]
  );

  const finalizePolygon = useCallback(() => {
    if (polyPoints.length < 3 || !draftRef.current) {
      setPolyPoints([]);
      return;
    }
    const raw: CustomAssetShape = {
      id: uid("sh"),
      kind: "polygon",
      x: 0,
      y: 0,
      width: 10,
      height: 10,
      rotation: 0,
      fill: fillTransparent ? "transparent" : fillColor,
      stroke: strokeTransparent ? "transparent" : strokeColor,
      strokeWidth: strokeTransparent ? 0 : strokeWidth,
      opacity: 1,
      points: polyPoints.map((p) => ({ x: p.x, y: p.y })),
      closed: true,
      textureId: activeTexture !== "none" ? activeTexture : "none",
      textureStrength,
      textureScale,
    };
    const normalized = normalizePathShapeBounds(raw);
    setDraft((prev) => {
      if (!prev) return prev;
      commitSnapshot(prev);
      return {
        ...prev,
        updatedAt: Date.now(),
        shapes: [...prev.shapes, normalized],
      };
    });
    setPolyPoints([]);
    setSelectedIds([normalized.id]);
  }, [
    polyPoints,
    fillTransparent,
    fillColor,
    strokeTransparent,
    strokeColor,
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
        if (polyPoints.length > 0) setPolyPoints([]);
        else onClose();
        return;
      }
      if (typing) return;

      if (e.code === "Space") {
        e.preventDefault();
        setSpaceDown(true);
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "a") {
        if (draftRef.current) {
          e.preventDefault();
          setSelectedIds(draftRef.current.shapes.map((s) => s.id));
          setTool("select");
        }
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "y") {
        e.preventDefault();
        handleRedo();
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "d") {
        if (selectedIds.length > 0) {
          e.preventDefault();
          duplicateSelected();
        }
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "c") {
        if (selectedShape) {
          setClipboardShape(JSON.parse(JSON.stringify(selectedShape)));
        }
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "v") {
        if (clipboardShape) {
          e.preventDefault();
          const copy: CustomAssetShape = {
            ...JSON.parse(JSON.stringify(clipboardShape)),
            id: uid("sh"),
            x: clipboardShape.x + 20,
            y: clipboardShape.y + 20,
          };
          setDraft((prev) => {
            if (!prev) return prev;
            commitSnapshot(prev);
            return { ...prev, updatedAt: Date.now(), shapes: [...prev.shapes, copy] };
          });
          setSelectedIds([copy.id]);
          setTool("select");
        }
        return;
      }
      if (e.key === "Enter" && tool === "polygon" && polyPoints.length >= 3) {
        e.preventDefault();
        finalizePolygon();
        return;
      }
      if (e.key === "Delete" || e.key === "Backspace") {
        if (selectedIds.length > 0) {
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
    deleteSelected,
    duplicateSelected,
    clipboardShape,
    commitSnapshot,
    tool,
    polyPoints,
    finalizePolygon,
  ]);

  const clientToAsset = useCallback(
    (clientX: number, clientY: number): { x: number; y: number } => {
      const el = stageRef.current;
      if (!el || !draftRef.current) return { x: 0, y: 0 };
      const r = el.getBoundingClientRect();
      const cx = clientX - r.left;
      const cy = clientY - r.top;
      const ax = (cx - r.width / 2 - pan.x) / effectiveScale + draftRef.current.width / 2;
      const ay =
        (cy - r.height / 2 - pan.y) / effectiveScale + draftRef.current.height / 2;
      return { x: ax, y: ay };
    },
    [pan, effectiveScale]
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

    ctx.fillStyle = "#ececef";
    ctx.fillRect(0, 0, w, h);

    const drawW = draft.width * effectiveScale;
    const drawH = draft.height * effectiveScale;
    const ox = w / 2 + pan.x - drawW / 2;
    const oy = h / 2 + pan.y - drawH / 2;

    // Soft artboard shadow
    ctx.save();
    ctx.shadowColor = "rgba(0,0,0,0.12)";
    ctx.shadowBlur = 18;
    ctx.shadowOffsetY = 4;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(ox, oy, drawW, drawH);
    ctx.restore();

    // Checkerboard behind transparent props
    if (draft.backgroundColor === "transparent") {
      ctx.save();
      ctx.beginPath();
      ctx.rect(ox, oy, drawW, drawH);
      ctx.clip();
      const tile = 14;
      ctx.fillStyle = "#f4f4f5";
      ctx.fillRect(ox, oy, drawW, drawH);
      ctx.fillStyle = "#e4e4e7";
      for (let yy = oy; yy < oy + drawH; yy += tile) {
        for (let xx = ox; xx < ox + drawW; xx += tile) {
          if (((Math.floor((xx - ox) / tile) + Math.floor((yy - oy) / tile)) & 1) === 0) {
            ctx.fillRect(xx, yy, tile, tile);
          }
        }
      }
      ctx.restore();
    }

    // Pure vector artwork with uncolored grayscale textures
    const rendered = renderAssetToCanvas(draft);
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(rendered, ox, oy, drawW, drawH);
    ctx.restore();

    // Optional grid
    if (showGrid) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(ox, oy, drawW, drawH);
      ctx.clip();
      const step = draft.kind === "background" ? 80 : 64;
      ctx.strokeStyle = "rgba(10, 10, 10, 0.08)";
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

    // Artboard border
    ctx.strokeStyle = "rgba(10, 10, 10, 0.2)";
    ctx.lineWidth = 1;
    ctx.strokeRect(ox + 0.5, oy + 0.5, drawW - 1, drawH - 1);

    // Scratch-style center target crosshair
    const midX = ox + drawW / 2;
    const midY = oy + drawH / 2;
    ctx.save();
    ctx.strokeStyle = "rgba(10, 10, 10, 0.22)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(midX, midY, 8, 0, Math.PI * 2);
    ctx.moveTo(midX - 13, midY);
    ctx.lineTo(midX + 13, midY);
    ctx.moveTo(midX, midY - 13);
    ctx.lineTo(midX, midY + 13);
    ctx.stroke();
    ctx.restore();

    const toScreen = (p: { x: number; y: number }) => ({
      x: ox + p.x * effectiveScale,
      y: oy + p.y * effectiveScale,
    });

    // Polygon in-progress preview
    if (tool === "polygon" && polyPoints.length > 0) {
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
      ctx.strokeStyle = "#0a0a0a";
      ctx.lineWidth = 1.5;
      ctx.setLineDash([4, 4]);
      ctx.stroke();
      ctx.setLineDash([]);
      for (let i = 0; i < polyPoints.length; i++) {
        const s = toScreen(polyPoints[i]);
        ctx.fillStyle = i === 0 ? "#0a0a0a" : "#ffffff";
        ctx.strokeStyle = "#0a0a0a";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(s.x, s.y, i === 0 ? 5.5 : 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    }

    // Selected shapes bounding boxes (all selected + interactive handles on primary)
    if (selectedIds.length > 0 && tool === "select") {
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
        ctx.strokeStyle = isPrimary ? "#2563eb" : "rgba(37,99,235,0.65)";
        ctx.lineWidth = isPrimary ? 1.5 : 1.1;
        if (!isPrimary) ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.moveTo(nw.x, nw.y);
        ctx.lineTo(ne.x, ne.y);
        ctx.lineTo(se.x, se.y);
        ctx.lineTo(sw.x, sw.y);
        ctx.closePath();
        ctx.stroke();
        ctx.setLineDash([]);

        if (isPrimary && selectedIds.length === 1) {
          const tm = toScreen(hPts.topMid);
          const rot = toScreen(hPts.rot);
          ctx.beginPath();
          ctx.moveTo(tm.x, tm.y);
          ctx.lineTo(rot.x, rot.y);
          ctx.stroke();

          for (const pt of [nw, ne, se, sw]) {
            ctx.fillStyle = "#ffffff";
            ctx.strokeStyle = "#2563eb";
            ctx.lineWidth = 1.75;
            ctx.fillRect(pt.x - 5, pt.y - 5, 10, 10);
            ctx.strokeRect(pt.x - 5, pt.y - 5, 10, 10);
          }

          ctx.beginPath();
          ctx.arc(rot.x, rot.y, 5.5, 0, Math.PI * 2);
          ctx.fillStyle = "#ffffff";
          ctx.fill();
          ctx.strokeStyle = "#2563eb";
          ctx.lineWidth = 1.75;
          ctx.stroke();
        }
        ctx.restore();
      }
    }

    // Scratch-style Reshape (vector node handles!)
    if (tool === "reshape" && selectedShape?.points && selectedShape.points.length > 0) {
      const pts = selectedShape.points;
      ctx.save();
      ctx.strokeStyle = "#2563eb";
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      const p0 = toScreen(localToShapeAsset(selectedShape, pts[0].x, pts[0].y));
      ctx.moveTo(p0.x, p0.y);
      for (let i = 1; i < pts.length; i++) {
        const pi = toScreen(localToShapeAsset(selectedShape, pts[i].x, pts[i].y));
        ctx.lineTo(pi.x, pi.y);
      }
      if (selectedShape.closed) ctx.closePath();
      ctx.stroke();

      for (let i = 0; i < pts.length; i++) {
        const pi = toScreen(localToShapeAsset(selectedShape, pts[i].x, pts[i].y));
        ctx.beginPath();
        ctx.arc(pi.x, pi.y, 4.5, 0, Math.PI * 2);
        ctx.fillStyle = "#ffffff";
        ctx.fill();
        ctx.strokeStyle = "#2563eb";
        ctx.lineWidth = 1.6;
        ctx.stroke();
      }
      ctx.restore();
    }

    // Freehand vector cursor preview
    if (tool === "brush" && cursorPos && !spaceDown) {
      const c = toScreen(cursorPos);
      const r = Math.max(2, (brushSize * effectiveScale) / 2);
      ctx.save();
      ctx.beginPath();
      ctx.arc(c.x, c.y, r, 0, Math.PI * 2);
      ctx.strokeStyle = "#0a0a0a";
      ctx.lineWidth = 1.25;
      ctx.stroke();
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
    tool,
    polyPoints,
    cursorPos,
    brushSize,
    spaceDown,
    textureTick,
  ]);

  // Pointer handlers
  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!draft) return;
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

    if (tool === "reshape") {
      // Check existing vector nodes on selected shape first
      if (selectedShape?.points && selectedShape.points.length > 0) {
        const hitR = 10 / Math.max(0.25, effectiveScale);
        for (let i = 0; i < selectedShape.points.length; i++) {
          const wp = localToShapeAsset(
            selectedShape,
            selectedShape.points[i].x,
            selectedShape.points[i].y
          );
          if (Math.hypot(pt.x - wp.x, pt.y - wp.y) <= hitR) {
            commitSnapshot(draft);
            dragRef.current = {
              kind: "reshape-node",
              nodeIndex: i,
              startAssetX: pt.x,
              startAssetY: pt.y,
              startClientX: e.clientX,
              startClientY: e.clientY,
              startPanX: pan.x,
              startPanY: pan.y,
              baseShape: JSON.parse(JSON.stringify(selectedShape)),
            };
            canvas?.setPointerCapture(e.pointerId);
            return;
          }
        }
        // Clicking along an edge inserts a new vector node!
        const local = pointToShapeLocal(selectedShape, pt.x, pt.y);
        const pts = selectedShape.points;
        const count = selectedShape.closed ? pts.length : pts.length - 1;
        let bestIdx = -1;
        let bestD = 9 / Math.max(0.25, effectiveScale);
        for (let i = 0; i < count; i++) {
          const a = pts[i];
          const b = pts[(i + 1) % pts.length];
          const d = distToSeg(local.x, local.y, a.x, a.y, b.x, b.y);
          if (d < bestD) {
            bestD = d;
            bestIdx = i + 1;
          }
        }
        if (bestIdx !== -1) {
          commitSnapshot(draft);
          const updatedPts = [...pts];
          updatedPts.splice(bestIdx, 0, { x: local.x, y: local.y });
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
            nodeIndex: bestIdx,
            startAssetX: pt.x,
            startAssetY: pt.y,
            startClientX: e.clientX,
            startClientY: e.clientY,
            startPanX: pan.x,
            startPanY: pan.y,
            baseShape: JSON.parse(
              JSON.stringify({ ...selectedShape, points: updatedPts })
            ),
          };
          canvas?.setPointerCapture(e.pointerId);
          return;
        }
      }

      // Otherwise hit test a vector shape & auto-convert geometric shapes to editable nodes
      const tol = 8 / Math.max(0.25, effectiveScale);
      for (let i = draft.shapes.length - 1; i >= 0; i--) {
        const s = draft.shapes[i];
        if (hitTestShape(s, pt.x, pt.y, tol)) {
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
          return;
        }
      }
      setSelectedIds([]);
      return;
    }

    if (tool === "select") {
      // Check active handles if single shape selected
      if (selectedShape && selectedIds.length === 1) {
        const hs = getSelectionHandles(selectedShape, effectiveScale);
        const hitR = 11 / effectiveScale;
        if (Math.hypot(pt.x - hs.rot.x, pt.y - hs.rot.y) <= hitR) {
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
          canvas?.setPointerCapture(e.pointerId);
          return;
        }
        for (const h of ["nw", "ne", "se", "sw"] as HandleKind[]) {
          const hp = hs[h as "nw" | "ne" | "se" | "sw"];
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
            canvas?.setPointerCapture(e.pointerId);
            return;
          }
        }
      }

      const tol = 8 / Math.max(0.25, effectiveScale);
      let hit: CustomAssetShape | null = null;
      for (let i = draft.shapes.length - 1; i >= 0; i--) {
        if (hitTestShape(draft.shapes[i], pt.x, pt.y, tol)) {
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
        for (const s of draft.shapes) {
          if (nextSel.includes(s.id)) baseMap[s.id] = { x: s.x, y: s.y };
        }
        commitSnapshot(draft);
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
        };
        canvas?.setPointerCapture(e.pointerId);
      } else if (!e.shiftKey) {
        setSelectedIds([]);
      }
      return;
    }

    if (tool === "fill") {
      const tol = 8 / Math.max(0.25, effectiveScale);
      let hit: CustomAssetShape | null = null;
      for (let i = draft.shapes.length - 1; i >= 0; i--) {
        if (hitTestShape(draft.shapes[i], pt.x, pt.y, tol)) {
          hit = draft.shapes[i];
          break;
        }
      }
      const nextColor = fillTransparent ? "transparent" : fillColor;
      if (hit) {
        commitSnapshot(draft);
        setDraft((prev) =>
          prev
            ? {
                ...prev,
                updatedAt: Date.now(),
                shapes: prev.shapes.map((s) =>
                  s.id === hit!.id
                    ? s.kind === "brush" || s.kind === "line"
                      ? { ...s, stroke: nextColor }
                      : { ...s, fill: nextColor }
                    : s
                ),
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
                backgroundColor: fillTransparent ? "#FFFFFF" : fillColor,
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
        fill: fillTransparent ? "#0A0A0A" : fillColor,
        stroke: strokeTransparent ? "transparent" : strokeColor,
        strokeWidth: strokeTransparent ? 0 : Math.min(8, strokeWidth),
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
        prev
          ? { ...prev, updatedAt: Date.now(), shapes: [...prev.shapes, shape] }
          : prev
      );
      setSelectedIds([shape.id]);
      setTool("select");
      return;
    }

    if (tool === "polygon") {
      if (polyPoints.length >= 3) {
        const first = polyPoints[0];
        if (Math.hypot(pt.x - first.x, pt.y - first.y) <= 14 / effectiveScale) {
          finalizePolygon();
          return;
        }
      }
      setPolyPoints((pts) => [...pts, { x: pt.x, y: pt.y }]);
      return;
    }

    if (tool === "brush") {
      const shape: CustomAssetShape = {
        id: uid("sh"),
        kind: "brush",
        x: pt.x,
        y: pt.y,
        width: brushSize,
        height: brushSize,
        rotation: 0,
        fill: strokeTransparent ? fillColor : strokeColor,
        stroke: strokeTransparent ? fillColor : strokeColor,
        strokeWidth: brushSize,
        opacity: 1,
        points: [{ x: 0, y: 0 }],
        textureId: activeTexture !== "none" ? activeTexture : "none",
        textureStrength,
        textureScale,
      };
      commitSnapshot(draft);
      setDraft((prev) =>
        prev
          ? { ...prev, updatedAt: Date.now(), shapes: [...prev.shapes, shape] }
          : prev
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
      const shape: CustomAssetShape = {
        id: uid("sh"),
        kind: "line",
        x: pt.x,
        y: pt.y,
        width: 2,
        height: 2,
        rotation: 0,
        fill: "transparent",
        stroke: strokeTransparent ? fillColor : strokeColor,
        strokeWidth: Math.max(1, strokeWidth),
        opacity: 1,
        points: [
          { x: 0, y: 0 },
          { x: 1, y: 0 },
        ],
      };
      commitSnapshot(draft);
      setDraft((prev) =>
        prev
          ? { ...prev, updatedAt: Date.now(), shapes: [...prev.shapes, shape] }
          : prev
      );
      dragRef.current = {
        kind: "draw-line",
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

    if (tool === "rect" || tool === "ellipse" || tool === "triangle" || tool === "star") {
      const shape: CustomAssetShape = {
        id: uid("sh"),
        kind: tool,
        x: pt.x,
        y: pt.y,
        width: 2,
        height: 2,
        rotation: 0,
        fill: fillTransparent ? "transparent" : fillColor,
        stroke: strokeTransparent ? "transparent" : strokeColor,
        strokeWidth: strokeTransparent ? 0 : strokeWidth,
        opacity: 1,
        cornerRadius: tool === "rect" ? cornerRadius : undefined,
        textureId: activeTexture !== "none" ? activeTexture : "none",
        textureStrength,
        textureScale,
      };
      commitSnapshot(draft);
      setDraft((prev) =>
        prev
          ? { ...prev, updatedAt: Date.now(), shapes: [...prev.shapes, shape] }
          : prev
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
    if (!drag || !draftRef.current) return;

    if (drag.kind === "pan") {
      setPan({
        x: drag.startPanX + (e.clientX - drag.startClientX),
        y: drag.startPanY + (e.clientY - drag.startClientY),
      });
      return;
    }

    if (drag.kind === "reshape-node" && drag.baseShape && drag.nodeIndex !== undefined) {
      const b = drag.baseShape;
      const local = pointToShapeLocal(b, pt.x, pt.y);
      setDraft((prev) =>
        prev
          ? {
              ...prev,
              updatedAt: Date.now(),
              shapes: prev.shapes.map((s) => {
                if (s.id !== b.id || !b.points) return s;
                const nextPts = b.points.map((p, idx) =>
                  idx === drag.nodeIndex ? { x: local.x, y: local.y } : p
                );
                return { ...s, points: nextPts };
              }),
            }
          : prev
      );
      return;
    }

    if (drag.kind === "move" && drag.baseShapesMap) {
      const dx = pt.x - drag.startAssetX;
      const dy = pt.y - drag.startAssetY;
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

    if (drag.kind === "scale" && drag.baseShape) {
      const b = drag.baseShape;
      const baseBounds = getShapeLocalBounds(b);
      const startDist = Math.max(
        10,
        Math.hypot(drag.startAssetX - b.x, drag.startAssetY - b.y)
      );
      const curDist = Math.max(6, Math.hypot(pt.x - b.x, pt.y - b.y));
      const uniformRatio = clampVal(curDist / startDist, 0.08, 12);

      const rad = (-b.rotation * Math.PI) / 180;
      const cos = Math.cos(rad);
      const sin = Math.sin(rad);
      const ldx = (pt.x - b.x) * cos - (pt.y - b.y) * sin;
      const ldy = (pt.x - b.x) * sin + (pt.y - b.y) * cos;
      const sdx = (drag.startAssetX - b.x) * cos - (drag.startAssetY - b.y) * sin;
      const sdy = (drag.startAssetX - b.x) * sin + (drag.startAssetY - b.y) * cos;

      const isPath = b.kind === "brush" || b.kind === "line" || b.kind === "polygon";

      setDraft((prev) =>
        prev
          ? {
              ...prev,
              updatedAt: Date.now(),
              shapes: prev.shapes.map((s) => {
                if (s.id !== b.id) return s;
                if (isPath && b.points) {
                  const rx =
                    e.shiftKey || Math.abs(sdx) < 8
                      ? uniformRatio
                      : clampVal(Math.abs(ldx / sdx), 0.1, 12);
                  const ry =
                    e.shiftKey || Math.abs(sdy) < 8
                      ? uniformRatio
                      : clampVal(Math.abs(ldy / sdy), 0.1, 12);
                  return {
                    ...s,
                    width: Math.max(4, b.width * rx),
                    height: Math.max(4, b.height * ry),
                    points: b.points.map((p) => ({ x: p.x * rx, y: p.y * ry })),
                  };
                }
                if (b.kind === "text") {
                  const nextFont = clampVal(
                    Math.round((b.fontSize ?? 44) * uniformRatio),
                    8,
                    240
                  );
                  const nextShape = { ...s, fontSize: nextFont };
                  const sz = measureTextSize(nextShape);
                  return { ...nextShape, width: sz.width, height: sz.height };
                }
                if (e.shiftKey || b.kind === "star") {
                  return {
                    ...s,
                    width: Math.max(8, baseBounds.width * uniformRatio),
                    height: Math.max(8, baseBounds.height * uniformRatio),
                  };
                }
                return {
                  ...s,
                  width: Math.max(8, Math.abs(ldx) * 2),
                  height: Math.max(8, Math.abs(ldy) * 2),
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
      if (e.shiftKey) {
        const ang = Math.atan2(ly, lx);
        const snapped = Math.round(ang / (Math.PI / 4)) * (Math.PI / 4);
        const len = Math.hypot(lx, ly);
        lx = Math.cos(snapped) * len;
        ly = Math.sin(snapped) * len;
      }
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
                        { x: 0, y: 0 },
                        { x: lx, y: ly },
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
                s.id === drag.tempShapeId
                  ? { ...s, x: cx, y: cy, width: w, height: h }
                  : s
              ),
            }
          : prev
      );
    }
  };

  const handlePointerUp = () => {
    const drag = dragRef.current;
    dragRef.current = null;
    if (!drag || !draftRef.current) return;

    if (drag.kind === "reshape-node" && drag.baseShape) {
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
      if (drag.kind === "draw-line") setSelectedIds([drag.tempShapeId]);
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
    if (tool === "reshape" && selectedShape?.points && selectedShape.points.length > 3) {
      const pt = clientToAsset(e.clientX, e.clientY);
      const hitR = 11 / Math.max(0.25, effectiveScale);
      for (let i = 0; i < selectedShape.points.length; i++) {
        const wp = localToShapeAsset(
          selectedShape,
          selectedShape.points[i].x,
          selectedShape.points[i].y
        );
        if (Math.hypot(pt.x - wp.x, pt.y - wp.y) <= hitR) {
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
                          points: s.points.filter((_, idx) => idx !== i),
                        })
                      : s
                  ),
                }
              : prev
          );
          return;
        }
      }
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
    setZoom((z) => clampVal(z * factor, 0.25, 6));
  };

  const applyFillColor = (color: string, transparent = false) => {
    setFillColor(color);
    setFillTransparent(transparent);
    if (selectedIds.length > 0) {
      updateSelectedShapes(
        (s) => ({ ...s, fill: transparent ? "transparent" : color }),
        true
      );
    }
  };

  const applyStrokeColor = (color: string, transparent = false) => {
    setStrokeColor(color);
    setStrokeTransparent(transparent);
    if (selectedIds.length > 0) {
      updateSelectedShapes(
        (s) => ({
          ...s,
          stroke: transparent ? "transparent" : color,
          strokeWidth: transparent ? 0 : Math.max(1, s.strokeWidth || strokeWidth),
        }),
        true
      );
    }
  };

  const handleSave = (addToStage = false) => {
    if (!draft) return;
    const clean: CustomAsset = {
      ...draft,
      name: draft.name.trim() || (draft.kind === "background" ? "Background" : "Prop"),
      updatedAt: Date.now(),
    };
    onSave(clean, { addToStage });
  };

  if (!open || !draft) return null;

  const isBg = draft.kind === "background";
  const tools: { id: EditorTool; label: string; icon: typeof Brush }[] = [
    { id: "select", label: "Select & Scale (Shift+Click multi-select)", icon: MousePointer2 },
    { id: "reshape", label: "Reshape Points (Vector Nodes)", icon: Waypoints },
    { id: "brush", label: "Freehand Vector Path", icon: Brush },
    { id: "fill", label: "Fill Color", icon: PaintBucket },
    { id: "text", label: "Text", icon: Type },
    { id: "line", label: "Line", icon: Minus },
    { id: "rect", label: "Rectangle", icon: Square },
    { id: "ellipse", label: "Circle", icon: Circle },
    { id: "triangle", label: "Triangle", icon: Triangle },
    { id: "star", label: "Star", icon: Star },
    { id: "polygon", label: "Custom Polygon", icon: Pentagon },
  ];

  const multiCount = selectedIds.length;

  return (
    <div
      className="fixed inset-0 z-50 bg-neutral-950/60 flex items-center justify-center p-2 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={isBg ? "Vector Background Editor" : "Vector Prop Editor"}
    >
      <div className="w-full h-full max-w-[1400px] max-h-[92vh] bg-white rounded-lg border border-neutral-200 shadow-2xl flex flex-col overflow-hidden">
        {/* Top Bar */}
        <div className="h-12 shrink-0 px-3.5 border-b border-neutral-200 flex items-center justify-between gap-3 bg-white">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="text-[11px] font-semibold text-neutral-500 whitespace-nowrap">
              {isBg ? "Vector Background" : "Vector Prop"}
            </span>
            <span className="text-neutral-300" aria-hidden="true">·</span>
            <input
              type="text"
              value={draft.name}
              onChange={(e) =>
                setDraft((prev) => (prev ? { ...prev, name: e.target.value } : prev))
              }
              aria-label="Asset name"
              placeholder={isBg ? "Background name" : "Prop name"}
              className="h-7 w-44 sm:w-56 px-2 text-xs font-medium text-neutral-950 bg-neutral-50 border border-neutral-200 rounded focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-neutral-950"
            />
            <span className="hidden md:inline text-[11px] text-neutral-400 font-mono-num whitespace-nowrap">
              {draft.width} × {draft.height}
            </span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleUndo}
              disabled={history.length === 0}
              title="Undo (Ctrl+Z)"
              aria-label="Undo"
              className="w-7 h-7 inline-flex items-center justify-center rounded border border-neutral-200 text-neutral-700 hover:bg-neutral-100 disabled:opacity-30 cursor-pointer"
            >
              <Undo2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={handleRedo}
              disabled={future.length === 0}
              title="Redo (Ctrl+Y)"
              aria-label="Redo"
              className="w-7 h-7 inline-flex items-center justify-center rounded border border-neutral-200 text-neutral-700 hover:bg-neutral-100 disabled:opacity-30 cursor-pointer"
            >
              <Redo2 className="w-3.5 h-3.5" />
            </button>
            <span className="w-px h-5 bg-neutral-200 mx-1" aria-hidden="true" />
            <button
              type="button"
              onClick={onClose}
              className="h-7 px-3 rounded text-xs font-medium text-neutral-600 hover:text-neutral-950 hover:bg-neutral-100 cursor-pointer"
            >
              Cancel
            </button>
            {isNew && !isBg && (
              <button
                type="button"
                onClick={() => handleSave(false)}
                className="hidden sm:inline-flex items-center h-7 px-3 rounded text-xs font-medium text-neutral-800 border border-neutral-300 bg-white hover:border-neutral-950 cursor-pointer whitespace-nowrap"
              >
                Save Only
              </button>
            )}
            <button
              type="button"
              onClick={() => handleSave(true)}
              className="inline-flex items-center gap-1.5 h-7 px-3.5 rounded text-xs font-medium text-white bg-neutral-950 hover:bg-neutral-800 cursor-pointer whitespace-nowrap"
            >
              <Check className="w-3.5 h-3.5" />
              {isNew ? (isBg ? "Save & Use" : "Save & Add") : "Save Changes"}
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close editor"
              className="w-7 h-7 inline-flex items-center justify-center rounded text-neutral-500 hover:text-neutral-950 hover:bg-neutral-100 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Context Options Strip */}
        <div className="min-h-10 shrink-0 px-3 py-1.5 border-b border-neutral-200 bg-neutral-50 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[11px]">
          {/* Fill */}
          <div className="flex items-center gap-1.5">
            <span className="font-medium text-neutral-500">Fill</span>
            <label
              className="relative w-6 h-6 rounded border border-neutral-300 overflow-hidden cursor-pointer shrink-0"
              title="Pick fill color"
            >
              <input
                type="color"
                value={fillColor}
                onChange={(e) => applyFillColor(e.target.value, false)}
                className="absolute inset-0 w-10 h-10 -top-2 -left-2 cursor-pointer border-0"
              />
              {fillTransparent && (
                <span className="absolute inset-0 bg-white flex items-center justify-center text-red-500 text-xs font-bold pointer-events-none">
                  /
                </span>
              )}
            </label>
            <button
              type="button"
              onClick={() => applyFillColor(fillColor, !fillTransparent)}
              className={`px-1.5 h-6 rounded border text-[10px] font-medium cursor-pointer ${
                fillTransparent
                  ? "bg-neutral-950 text-white border-neutral-950"
                  : "bg-white text-neutral-600 border-neutral-200 hover:border-neutral-400"
              }`}
              title="Toggle transparent fill"
            >
              None
            </button>
          </div>

          {/* Outline */}
          <div className="flex items-center gap-1.5">
            <span className="font-medium text-neutral-500">Outline</span>
            <label
              className="relative w-6 h-6 rounded border border-neutral-300 overflow-hidden cursor-pointer shrink-0"
              title="Pick outline color"
            >
              <input
                type="color"
                value={strokeColor}
                onChange={(e) => applyStrokeColor(e.target.value, false)}
                className="absolute inset-0 w-10 h-10 -top-2 -left-2 cursor-pointer border-0"
              />
              {strokeTransparent && (
                <span className="absolute inset-0 bg-white flex items-center justify-center text-red-500 text-xs font-bold pointer-events-none">
                  /
                </span>
              )}
            </label>
            <button
              type="button"
              onClick={() => applyStrokeColor(strokeColor, !strokeTransparent)}
              className={`px-1.5 h-6 rounded border text-[10px] font-medium cursor-pointer ${
                strokeTransparent
                  ? "bg-neutral-950 text-white border-neutral-950"
                  : "bg-white text-neutral-600 border-neutral-200 hover:border-neutral-400"
              }`}
              title="Toggle no outline"
            >
              None
            </button>
            <input
              type="range"
              min={1}
              max={40}
              value={strokeWidth}
              onChange={(e) => {
                const v = Number(e.target.value);
                setStrokeWidth(v);
                setStrokeTransparent(false);
                if (selectedIds.length > 0) {
                  updateSelectedShapes(
                    (s) => ({
                      ...s,
                      stroke: s.stroke === "transparent" ? strokeColor : s.stroke,
                      strokeWidth: v,
                    }),
                    false
                  );
                }
              }}
              className="studio-slider w-16"
              aria-label="Outline width"
            />
            <span className="font-mono-num text-neutral-600 w-5 text-right">
              {strokeWidth}
            </span>
          </div>

          <span className="w-px h-5 bg-neutral-200 hidden sm:block" aria-hidden="true" />

          {tool === "brush" && (
            <div className="flex items-center gap-1.5">
              <span className="font-medium text-neutral-500">Path Width</span>
              <input
                type="range"
                min={2}
                max={60}
                value={brushSize}
                onChange={(e) => setBrushSize(Number(e.target.value))}
                className="studio-slider w-20"
                aria-label="Vector path width"
              />
              <span className="font-mono-num text-neutral-600 w-5">{brushSize}</span>
            </div>
          )}

          {(tool === "rect" || selectedShape?.kind === "rect") && (
            <div className="flex items-center gap-1.5">
              <span className="font-medium text-neutral-500">Round</span>
              <input
                type="range"
                min={0}
                max={80}
                value={
                  selectedShape?.kind === "rect"
                    ? selectedShape.cornerRadius ?? 0
                    : cornerRadius
                }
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
            </div>
          )}

          {(tool === "text" || selectedShape?.kind === "text") && (
            <div className="flex items-center gap-1.5">
              {selectedShape?.kind === "text" && (
                <input
                  type="text"
                  value={selectedShape.text ?? ""}
                  onChange={(e) => {
                    const txt = e.target.value;
                    updateSelectedShapes((s) => {
                      const next = { ...s, text: txt };
                      const sz = measureTextSize(next);
                      return { ...next, width: sz.width, height: sz.height };
                    }, false);
                  }}
                  placeholder="Enter text"
                  className="h-6 w-32 px-2 rounded border border-neutral-300 bg-white text-[11px] text-neutral-950"
                />
              )}
              <span className="font-medium text-neutral-500">Size</span>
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
                className="h-6 w-12 px-1 rounded border border-neutral-300 bg-white text-[11px] font-mono-num"
              />
              <button
                type="button"
                onClick={() => {
                  const nextBold = !(selectedShape?.kind === "text"
                    ? selectedShape.fontWeight === "bold"
                    : fontBold);
                  setFontBold(nextBold);
                  if (selectedShape?.kind === "text") {
                    updateSelectedShapes(
                      (s) => ({ ...s, fontWeight: nextBold ? "bold" : "normal" }),
                      true
                    );
                  }
                }}
                className={`w-6 h-6 rounded border font-bold text-[11px] cursor-pointer ${
                  (selectedShape?.kind === "text"
                    ? selectedShape.fontWeight === "bold"
                    : fontBold)
                    ? "bg-neutral-950 text-white border-neutral-950"
                    : "bg-white text-neutral-700 border-neutral-200"
                }`}
                title="Bold text"
              >
                B
              </button>
            </div>
          )}

          {tool === "polygon" && polyPoints.length > 0 && (
            <div className="flex items-center gap-1.5">
              <span className="text-neutral-600">{polyPoints.length} points</span>
              <button
                type="button"
                onClick={finalizePolygon}
                disabled={polyPoints.length < 3}
                className="h-6 px-2 rounded bg-neutral-950 text-white text-[10px] font-medium disabled:opacity-30 cursor-pointer"
              >
                Finish Shape
              </button>
              <button
                type="button"
                onClick={() => setPolyPoints([])}
                className="h-6 px-2 rounded border border-neutral-300 bg-white text-neutral-700 text-[10px] cursor-pointer"
              >
                Cancel
              </button>
            </div>
          )}

          {/* Selected vector actions */}
          {multiCount > 0 && (
            <div className="flex items-center gap-1 ml-auto">
              {multiCount > 1 && (
                <span className="text-[10px] font-medium text-neutral-500 mr-1">
                  {multiCount} selected
                </span>
              )}
              <input
                type="range"
                min={0.05}
                max={1}
                step={0.05}
                value={selectedShape?.opacity ?? 1}
                onChange={(e) =>
                  updateSelectedShapes((s) => ({ ...s, opacity: Number(e.target.value) }), false)
                }
                className="studio-slider w-14 hidden xl:block"
                aria-label="Vector opacity"
                title="Opacity"
              />
              <button
                type="button"
                onClick={() =>
                  updateSelectedShapes((s) => ({ ...s, flipX: !s.flipX }), true)
                }
                title="Flip horizontal"
                className="w-6 h-6 inline-flex items-center justify-center rounded border border-neutral-200 bg-white hover:border-neutral-400 cursor-pointer"
              >
                <FlipHorizontal2 className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() =>
                  updateSelectedShapes((s) => ({ ...s, flipY: !s.flipY }), true)
                }
                title="Flip vertical"
                className="w-6 h-6 inline-flex items-center justify-center rounded border border-neutral-200 bg-white hover:border-neutral-400 cursor-pointer"
              >
                <FlipVertical2 className="w-3.5 h-3.5" />
              </button>
              {primarySelectedId && (
                <>
                  <button
                    type="button"
                    onClick={() => moveShapeOrder(primarySelectedId, "front")}
                    title="Bring to front"
                    className="w-6 h-6 inline-flex items-center justify-center rounded border border-neutral-200 bg-white hover:border-neutral-400 cursor-pointer"
                  >
                    <ArrowUpToLine className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => moveShapeOrder(primarySelectedId, "up")}
                    title="Bring forward"
                    className="w-6 h-6 inline-flex items-center justify-center rounded border border-neutral-200 bg-white hover:border-neutral-400 cursor-pointer"
                  >
                    <ArrowUp className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => moveShapeOrder(primarySelectedId, "down")}
                    title="Send backward"
                    className="w-6 h-6 inline-flex items-center justify-center rounded border border-neutral-200 bg-white hover:border-neutral-400 cursor-pointer"
                  >
                    <ArrowDown className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => moveShapeOrder(primarySelectedId, "back")}
                    title="Send to back"
                    className="w-6 h-6 inline-flex items-center justify-center rounded border border-neutral-200 bg-white hover:border-neutral-400 cursor-pointer"
                  >
                    <ArrowDownToLine className="w-3.5 h-3.5" />
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={duplicateSelected}
                title="Duplicate (Ctrl+D)"
                className="w-6 h-6 inline-flex items-center justify-center rounded border border-neutral-200 bg-white hover:border-neutral-400 cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={deleteSelected}
                title="Delete (Backspace)"
                className="w-6 h-6 inline-flex items-center justify-center rounded border border-neutral-200 bg-white text-red-600 hover:border-red-300 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Background base color */}
          {isBg && multiCount === 0 && (
            <div className="flex items-center gap-1.5 ml-auto">
              <span className="font-medium text-neutral-500">Base Color</span>
              <input
                type="color"
                value={
                  draft.backgroundColor === "transparent"
                    ? "#FFFFFF"
                    : draft.backgroundColor
                }
                onChange={(e) =>
                  setDraft((prev) =>
                    prev
                      ? { ...prev, backgroundColor: e.target.value, updatedAt: Date.now() }
                      : prev
                  )
                }
                aria-label="Background base color"
                className="w-6 h-6 rounded border border-neutral-300 cursor-pointer"
              />
            </div>
          )}
        </div>

        {/* Main Editor Body */}
        <div className="flex-1 min-h-0 flex">
          {/* Left Pure-Vector Tool Rail */}
          <div className="w-12 shrink-0 border-r border-neutral-200 bg-white py-2 flex flex-col items-center gap-1 overflow-y-auto">
            {tools.map((t) => {
              const Icon = t.icon;
              const active = tool === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    if (t.id !== "polygon") setPolyPoints([]);
                    setTool(t.id);
                  }}
                  title={t.label}
                  aria-label={t.label}
                  className={`w-9 h-9 rounded-md inline-flex items-center justify-center transition-colors cursor-pointer ${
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
              onPointerLeave={() => setCursorPos(null)}
              onDoubleClick={handleDoubleClick}
              onWheel={handleWheel}
              className={`block w-full h-full touch-none ${
                spaceDown
                  ? "cursor-grab"
                  : tool === "select" || tool === "reshape"
                  ? "cursor-default"
                  : tool === "brush"
                  ? "cursor-none"
                  : "cursor-crosshair"
              }`}
            />

            {/* Floating Bottom Controls */}
            <div className="absolute bottom-3 left-3 right-3 flex items-center justify-between gap-2 pointer-events-none">
              <div className="pointer-events-auto flex items-center gap-1.5 bg-white/95 border border-neutral-200 rounded-md px-2 h-7 text-[11px] text-neutral-600 shadow-sm truncate">
                {tool === "select"
                  ? "Drag to move · Shift+Click to pick multiple · Corners scale · Top knob rotates"
                  : tool === "reshape"
                  ? "Click shape to edit points · Click edge to add · Double-click point to remove"
                  : tool === "polygon"
                  ? "Click vertices · Click first point or Enter to close"
                  : tool === "brush"
                  ? "Drag to draw smooth vector path"
                  : tool === "fill"
                  ? "Click any vector to recolor"
                  : tool === "text"
                  ? "Click canvas to place text"
                  : "Drag on canvas · Hold Shift to lock proportions"}
              </div>
              <div className="pointer-events-auto flex items-center h-7 bg-white/95 border border-neutral-200 rounded-md overflow-hidden shadow-sm shrink-0">
                <button
                  type="button"
                  onClick={() => setShowGrid((g) => !g)}
                  title="Toggle grid"
                  aria-label="Toggle grid"
                  className={`h-full px-2 border-r border-neutral-200 cursor-pointer ${
                    showGrid
                      ? "bg-neutral-950 text-white"
                      : "text-neutral-600 hover:bg-neutral-100"
                  }`}
                >
                  <Grid3X3 className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setZoom((z) => clampVal(z / 1.25, 0.25, 6))}
                  title="Zoom out"
                  className="h-full px-1.5 text-neutral-600 hover:bg-neutral-100 cursor-pointer"
                >
                  <ZoomOut className="w-3.5 h-3.5" />
                </button>
                <span className="px-1.5 text-[11px] font-mono-num text-neutral-800 min-w-[40px] text-center">
                  {Math.round(zoom * 100)}%
                </span>
                <button
                  type="button"
                  onClick={() => setZoom((z) => clampVal(z * 1.25, 0.25, 6))}
                  title="Zoom in"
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
                  className="h-full px-1.5 border-l border-neutral-200 text-neutral-600 hover:bg-neutral-100 cursor-pointer"
                >
                  <Maximize2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>

          {/* Right Sidebar: Swatches, Paper Textures (Selected vs All), & Vector Layers */}
          <div className="hidden md:flex w-60 shrink-0 border-l border-neutral-200 bg-white flex-col min-h-0">
            {/* Color Swatches */}
            <div className="p-3 border-b border-neutral-200 space-y-2">
              <div className="text-[11px] font-semibold text-neutral-500">
                Color Swatches
              </div>
              <div className="grid grid-cols-8 gap-1">
                {QUICK_PALETTE.map((hex) => (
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
                      (tool === "brush" || tool === "line" ? strokeColor : fillColor).toLowerCase() ===
                      hex.toLowerCase()
                        ? "border-neutral-950 ring-1 ring-neutral-950"
                        : "border-neutral-300"
                    }`}
                    style={{ backgroundColor: hex }}
                  />
                ))}
              </div>
            </div>

            {/* Uncolored Paper Textures (Apply to Selected or All Vectors!) */}
            <div className="p-3 border-b border-neutral-200 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold text-neutral-500">
                  Paper Texture
                </span>
                <span className="text-[10px] text-neutral-400">
                  {multiCount > 0
                    ? `${multiCount} picked`
                    : isBg
                    ? "Base"
                    : "New / All"}
                </span>
              </div>

              <div className="grid grid-cols-4 gap-1.5">
                <button
                  type="button"
                  onClick={() => applyTextureToSelected("none")}
                  title="No texture"
                  className={`h-10 rounded border flex flex-col items-center justify-center text-[10px] font-medium cursor-pointer transition-colors ${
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
                      onClick={() => applyTextureToSelected(tex.id)}
                      title={`${tex.label} (uncolored grayscale)`}
                      aria-label={tex.label}
                      className={`relative h-10 rounded border overflow-hidden cursor-pointer transition-all ${
                        active
                          ? "border-neutral-950 ring-2 ring-neutral-950 ring-offset-1"
                          : "border-neutral-300 hover:border-neutral-500"
                      }`}
                    >
                      <img
                        src={tex.src}
                        alt={tex.label}
                        className="w-full h-full object-cover"
                      />
                    </button>
                  );
                })}
              </div>

              {activeTexture !== "none" && (
                <div className="text-[10px] text-neutral-500 font-medium">
                  {VECTOR_TEXTURES.find((t) => t.id === activeTexture)?.label}
                </div>
              )}

              <div className="space-y-1.5">
                <div className="flex items-center gap-2 text-[10px]">
                  <span className="w-12 text-neutral-500">Strength</span>
                  <input
                    type="range"
                    min={0.05}
                    max={1}
                    step={0.05}
                    value={textureStrength}
                    onChange={(e) =>
                      updateTextureParamsLive(Number(e.target.value), textureScale)
                    }
                    className="studio-slider flex-1"
                  />
                  <span className="w-7 text-right font-mono-num text-neutral-700">
                    {Math.round(textureStrength * 100)}%
                  </span>
                </div>
                <div className="flex items-center gap-2 text-[10px]">
                  <span className="w-12 text-neutral-500">Scale</span>
                  <input
                    type="range"
                    min={0.4}
                    max={2.5}
                    step={0.1}
                    value={textureScale}
                    onChange={(e) =>
                      updateTextureParamsLive(textureStrength, Number(e.target.value))
                    }
                    className="studio-slider flex-1"
                  />
                  <span className="w-7 text-right font-mono-num text-neutral-700">
                    {textureScale.toFixed(1)}×
                  </span>
                </div>
              </div>

              {isBg && (
                <label className="flex items-center gap-1.5 text-[10px] text-neutral-600 cursor-pointer select-none">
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
                  disabled={draft.shapes.length === 0 && !isBg}
                  onClick={() => applyTextureToAllVectors(activeTexture)}
                  className="h-7 px-2 rounded bg-neutral-950 text-white text-[10px] font-medium hover:bg-neutral-800 disabled:opacity-30 cursor-pointer whitespace-nowrap"
                  title="Apply current texture to every vector in this asset"
                >
                  Apply to All
                </button>
                <button
                  type="button"
                  onClick={() => applyTextureToAllVectors("none", textureStrength, textureScale)}
                  className="h-7 px-2 rounded border border-neutral-200 bg-white text-neutral-700 text-[10px] font-medium hover:border-neutral-400 cursor-pointer whitespace-nowrap"
                  title="Remove texture from all vectors"
                >
                  Clear All
                </button>
              </div>
            </div>

            {/* Vector Shapes Stack (supports Shift+Click multi-select!) */}
            <div className="flex-1 min-h-0 flex flex-col">
              <div className="px-3 py-2 flex items-center justify-between border-b border-neutral-100">
                <span className="text-[11px] font-semibold text-neutral-500">
                  Vectors ({draft.shapes.length})
                </span>
                <div className="flex items-center gap-2">
                  {draft.shapes.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedIds(draft.shapes.map((s) => s.id));
                        setTool("select");
                      }}
                      className="text-[10px] font-medium text-neutral-500 hover:text-neutral-950 cursor-pointer"
                    >
                      All
                    </button>
                  )}
                  {draft.shapes.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        commitSnapshot(draft);
                        setDraft((prev) =>
                          prev ? { ...prev, updatedAt: Date.now(), shapes: [] } : prev
                        );
                        setSelectedIds([]);
                      }}
                      className="text-[10px] font-medium text-neutral-500 hover:text-red-600 cursor-pointer"
                    >
                      Clear
                    </button>
                  )}
                </div>
              </div>
              <div className="flex-1 overflow-y-auto p-2 space-y-1">
                {draft.shapes.length === 0 ? (
                  <p className="text-[11px] text-neutral-400 px-1 py-4 text-center leading-relaxed">
                    Draw a vector path or pick a shape on the left to start.
                  </p>
                ) : (
                  [...draft.shapes].reverse().map((shape, revIdx) => {
                    const isSel = selectedIds.includes(shape.id);
                    const idx = draft.shapes.length - 1 - revIdx;
                    const hasTex = Boolean(shape.textureId && shape.textureId !== "none");
                    return (
                      <div
                        key={shape.id}
                        className={`flex items-center gap-1.5 px-2 py-1.5 rounded text-[11px] border transition-colors ${
                          isSel
                            ? "bg-neutral-950 text-white border-neutral-950"
                            : "bg-neutral-50 text-neutral-700 border-neutral-200 hover:border-neutral-400"
                        }`}
                      >
                        <span
                          className="w-3 h-3 rounded-sm border border-neutral-300 shrink-0"
                          style={{
                            backgroundColor:
                              shape.fill !== "transparent"
                                ? shape.fill
                                : shape.stroke !== "transparent"
                                ? shape.stroke
                                : "#ffffff",
                          }}
                        />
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
                          className="flex-1 text-left truncate cursor-pointer font-medium"
                          title="Click to select · Shift+Click to pick multiple"
                        >
                          {shape.kind === "text" && shape.text
                            ? shape.text
                            : SHAPE_LABELS[shape.kind]}
                        </button>
                        {hasTex && (
                          <span
                            title={`Texture: ${
                              VECTOR_TEXTURES.find((t) => t.id === shape.textureId)?.label ??
                              shape.textureId
                            }`}
                            className={`text-[9px] font-semibold uppercase tracking-wide ${
                              isSel ? "text-neutral-300" : "text-neutral-400"
                            }`}
                          >
                            T
                          </span>
                        )}
                        <button
                          type="button"
                          disabled={idx === draft.shapes.length - 1}
                          onClick={() => moveShapeOrder(shape.id, "up")}
                          aria-label="Bring vector forward"
                          className="p-0.5 rounded opacity-70 hover:opacity-100 disabled:opacity-20 cursor-pointer"
                        >
                          <ArrowUp className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => moveShapeOrder(shape.id, "down")}
                          aria-label="Send vector backward"
                          className="p-0.5 rounded opacity-70 hover:opacity-100 disabled:opacity-20 cursor-pointer"
                        >
                          <ArrowDown className="w-3 h-3" />
                        </button>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
