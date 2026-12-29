import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Bone,
  Contrast,
  Crosshair,
  Film,
  FlipHorizontal2,
  Hand,
  Layers,
  Maximize2,
  Move,
  Redo2,
  RotateCcw,
  RotateCw,
  SunMedium,
  Undo2,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import {
  type AnimationFrame,
  type BackdropId,
  type BackdropTransform,
  type CharacterPose,
  type CustomAsset,
  getSyncedMediaTime,
  type HandleFilter,
  type JointPoint,
  type LightingSettings,
  type OnionSkinSettings,
  OUTLINE_REFS,
  type OutlineRefId,
  PART_LABELS,
  type PartId,
  type PlaybackClockState,
  type PropInstance,
  type ReferenceVideoSettings,
  resolveMediaTrim,
  type RigMode,
  STAGE_HEIGHT,
  STAGE_WIDTH,
} from "../types/studio";
import { getAudioContext } from "../engine/audioEngine";
import {
  drawBackdrop,
  drawReferenceVideo,
  BACKDROP_OPTIONS,
} from "../engine/backdropRenderer";
import {
  applyCameraTransform,
  resolveFrameCamera,
} from "../engine/propsRenderer";
import {
  drawRigGizmos,
  getRotateDialGeometry,
  isJointVisibleForMode,
  RIG_UNIT,
  renderCharactersWithUnifiedShadows,
  renderOnionSkinFrame,
} from "../engine/characterRenderer";
import { STAN_RIG_UNIT } from "../engine/stanRig";
import { KYLE_RIG_UNIT } from "../engine/kyleRig";
import { KENNY_RIG_UNIT } from "../engine/kennyRig";
import { CHEF_RIG_UNIT } from "../engine/chefRig";
import { applyStageLighting } from "../engine/lightingRenderer";
import { getHeadFaceMirrorX } from "../engine/layerOrder";
import {
  drawPropsLayer,
  getPropStageCorners,
  hitTestPropInstances,
  resolvePropForStage,
  stageOffsetToHandAttachmentOffset,
  subscribeAssetImageLoads,
} from "../engine/customAssets";

interface StageViewportProps {
  frames: AnimationFrame[];
  currentFrameIndex: number;
  fps: number;
  isPlaying: boolean;
  backdrop: BackdropId;
  customBackdropImage: HTMLImageElement | null;
  customBackdropTransform?: BackdropTransform;
  customBackdropAssetId?: string | null;
  customAssets?: CustomAsset[];
  selectedPropId?: string | null;
  onSelectProp?: (id: string | null) => void;
  onUpdateProp?: (
    propId: string,
    updater: (prev: PropInstance) => PropInstance,
    commitHistory?: boolean,
    actionLabel?: string
  ) => void;
  onEditCustomAsset?: (assetId: string) => void;
  onSelectCustomBackdropAsset?: (assetId: string) => void;
  lighting: LightingSettings;
  onionSkin: OnionSkinSettings;
  refVideoEl?: HTMLVideoElement | null;
  refVideoSettings?: ReferenceVideoSettings;
  hasRefVideo?: boolean;
  playbackClockRef?: React.RefObject<PlaybackClockState>;
  onToggleRefVideoVisible?: () => void;
  onToggleRefVideoInvert?: () => void;
  showPivots: boolean;
  rigMode: RigMode;
  showOutlineRef: boolean;
  outlineRefId: OutlineRefId;
  outlineOpacity: number;
  selectedCharacterId: string | null;
  selectedPart: PartId;
  canUndo: boolean;
  canRedo: boolean;
  undoLabel?: string | null;
  redoLabel?: string | null;
  onSelectCharacter: (id: string) => void;
  onSelectPart: (part: PartId) => void;
  onChangeRigMode: (mode: RigMode) => void;
  onToggleOutlineRef: () => void;
  onChangeOutlineRefId: (id: OutlineRefId) => void;
  onChangeOutlineOpacity: (val: number) => void;
  onUpdatePose: (
    characterId: string,
    updater: (prev: CharacterPose) => CharacterPose,
    commitHistory?: boolean,
    actionLabel?: string
  ) => void;
  onTogglePivots: () => void;
  onToggleOnionSkin: () => void;
  onToggleShadow: () => void;
  onFlipCharacter: () => void;
  onChangeBackdrop: (id: BackdropId) => void;
  onChangeBackdropTransform?: (patch: Partial<BackdropTransform>) => void;
  onResetPose: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onCommitHistory: (label?: string) => void;
}

interface DragState {
  characterId: string;
  partId: PartId;
  mode:
    | "move-root"
    | "rotate"
    | "move-part"
    | "move-pivot"
    | "pan-stage"
    | "move-backdrop"
    | "move-prop"
    | "scale-prop"
    | "rotate-prop";
  pivotX: number;
  pivotY: number;
  startMouseX: number;
  startMouseY: number;
  startRawX: number;
  startRawY: number;
  startPanX: number;
  startPanY: number;
  startBgX?: number;
  startBgY?: number;
  propId?: string;
  startProp?: PropInstance;
  startAngle: number;
  startPose: CharacterPose;
}

const MIN_ZOOM = 0.5;
const MAX_ZOOM = 5.0;

function clampZoom(z: number): number {
  return Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, z));
}

// 2x2 linear transform matrix [a, b, c, d] mapping local delta -> stage delta
type Mat2 = [number, number, number, number];
const DEG_RAD = Math.PI / 180;

function mulRot(m: Mat2, deg: number): Mat2 {
  const rad = deg * DEG_RAD;
  const cs = Math.cos(rad);
  const sn = Math.sin(rad);
  return [
    m[0] * cs + m[2] * sn,
    m[1] * cs + m[3] * sn,
    -m[0] * sn + m[2] * cs,
    -m[1] * sn + m[3] * cs,
  ];
}

function mulScale(m: Mat2, sx: number, sy: number): Mat2 {
  return [m[0] * sx, m[1] * sx, m[2] * sy, m[3] * sy];
}

function getParentMatrix(
  pose: CharacterPose,
  partId: PartId,
  characterId: "cartman" | "stan" | "kyle" | "kenny" | "chef" = "cartman"
): Mat2 {
  const unit =
    characterId === "stan"
      ? STAN_RIG_UNIT
      : characterId === "kyle"
      ? KYLE_RIG_UNIT
      : characterId === "kenny"
      ? KENNY_RIG_UNIT
      : characterId === "chef"
      ? CHEF_RIG_UNIT
      : RIG_UNIT;
  // Root transform: rotate(pose.rotation) * scale(flipX * scale * unit, scale * unit)
  const rootM = mulScale(
    mulRot([1, 0, 0, 1], pose.rotation),
    (pose.flipX ? -1 : 1) * pose.scale * unit,
    pose.scale * unit
  );

  if (partId === "legs" || partId === "torso") return rootM;

  // Torso container
  const torsoM = mulScale(
    mulRot(rootM, pose.torso.rotation),
    (pose.torso.scale ?? 1) * (pose.torso.scaleX ?? 1),
    (pose.torso.scale ?? 1) * (pose.torso.scaleY ?? 1)
  );

  if (
    partId === "head" ||
    partId === "collar" ||
    partId === "spatula" ||
    partId === "leftArm" ||
    partId === "rightArm" ||
    partId === "crossedArms"
  ) {
    return torsoM;
  }

  if (partId === "leftHand") {
    return mulScale(
      mulRot(torsoM, pose.leftArm.rotation),
      (pose.leftArm.scale ?? 1) * (pose.leftArm.scaleX ?? 1),
      (pose.leftArm.scale ?? 1) * (pose.leftArm.scaleY ?? 1)
    );
  }

  if (partId === "rightHand") {
    return mulScale(
      mulRot(torsoM, pose.rightArm.rotation),
      (pose.rightArm.scale ?? 1) * (pose.rightArm.scaleX ?? 1),
      (pose.rightArm.scale ?? 1) * (pose.rightArm.scaleY ?? 1)
    );
  }

  // Head assembly children (eyes, leftBrow, rightBrow, mouth, hat)
  const faceMirrorSign = getHeadFaceMirrorX(characterId, pose) ? -1 : 1;
  return mulScale(
    mulRot(torsoM, pose.head.rotation),
    faceMirrorSign * (pose.head.scale ?? 1) * (pose.head.scaleX ?? 1),
    (pose.head.scale ?? 1) * (pose.head.scaleY ?? 1)
  );
}

function stageDeltaToLocal(dx: number, dy: number, m: Mat2): [number, number] {
  const det = m[0] * m[3] - m[1] * m[2];
  if (Math.abs(det) < 1e-6) return [0, 0];
  return [
    (m[3] * dx - m[2] * dy) / det,
    (-m[1] * dx + m[0] * dy) / det,
  ];
}

function getCurrentRotation(pose: CharacterPose, partId: PartId): number {
  switch (partId) {
    case "legs": return pose.legs.rotation;
    case "torso": return pose.torso.rotation;
    case "collar": return pose.collar?.rotation ?? 0;
    case "spatula": return pose.spatula?.rotation ?? 0;
    case "head": return pose.head.rotation;
    case "hat": return pose.hat?.rotation ?? 0;
    case "leftArm": return pose.leftArm.rotation;
    case "rightArm": return pose.rightArm.rotation;
    case "leftHand": return pose.leftHand.rotation;
    case "rightHand": return pose.rightHand.rotation;
    case "crossedArms": return pose.crossedArms.rotation;
    case "eyes": return pose.eyes.rotation;
    case "leftBrow": return pose.leftBrow.rotation;
    case "rightBrow": return pose.rightBrow.rotation;
    case "mouth": return pose.mouth.rotation;
    case "root": return pose.rotation;
    default: return 0;
  }
}

export function StageViewport({
  frames,
  currentFrameIndex,
  fps,
  isPlaying,
  backdrop,
  customBackdropImage,
  customBackdropTransform,
  customBackdropAssetId = null,
  customAssets = [],
  selectedPropId = null,
  onSelectProp,
  onUpdateProp,
  onEditCustomAsset,
  onSelectCustomBackdropAsset,
  lighting,
  onionSkin,
  refVideoEl = null,
  refVideoSettings,
  hasRefVideo = false,
  playbackClockRef,
  onToggleRefVideoVisible,
  onToggleRefVideoInvert,
  showPivots,
  rigMode,
  showOutlineRef,
  outlineRefId,
  outlineOpacity,
  selectedCharacterId,
  selectedPart,
  canUndo,
  canRedo,
  undoLabel,
  redoLabel,
  onSelectCharacter,
  onSelectPart,
  onChangeRigMode,
  onUpdatePose,
  onTogglePivots,
  onToggleOnionSkin,
  onToggleShadow,
  onFlipCharacter,
  onChangeBackdrop,
  onChangeBackdropTransform,
  onResetPose,
  onUndo,
  onRedo,
  onCommitHistory,
}: StageViewportProps) {
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const jointsRef = useRef<JointPoint[]>([]);
  const dragRef = useRef<DragState | null>(null);
  const outlineCacheRef = useRef<Partial<Record<OutlineRefId, HTMLImageElement>>>({});
  const [outlineVersion, setOutlineVersion] = useState(0);
  const [videoRev, setVideoRev] = useState(0);
  const pendingSeekRef = useRef<number | null>(null);
  const lastPaintedVideoTimeRef = useRef<number>(-1);
  const wasVideoActiveRef = useRef<boolean>(false);
  const [textureRev, setTextureRev] = useState(0);
  const [hoveredJoint, setHoveredJoint] = useState<JointPoint | null>(null);
  useEffect(() => subscribeAssetImageLoads(() => setTextureRev((v) => v + 1)), []);
  const [dragHint, setDragHint] = useState<string | null>(null);
  const [handleFilter, setHandleFilter] = useState<HandleFilter>("all");
  const [isDraggingGizmo, setIsDraggingGizmo] = useState(false);

  const [vpSize, setVpSize] = useState({ w: 0, h: 0 });
  const vpSizeRef = useRef(vpSize);
  vpSizeRef.current = vpSize;

  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const zoomRef = useRef(zoom);
  const panRef = useRef(pan);
  zoomRef.current = zoom;
  panRef.current = pan;

  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const update = () => {
      const rect = el.getBoundingClientRect();
      const w = Math.max(0, Math.round(rect.width));
      const h = Math.max(0, Math.round(rect.height));
      setVpSize((prev) => (prev.w === w && prev.h === h ? prev : { w, h }));
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const resetView = useCallback(() => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }, []);

  const stepZoom = useCallback((factor: number) => {
    setZoom((prev) => {
      const next = clampZoom(Math.round(prev * factor * 100) / 100);
      if (next <= 1.01 && next < prev && next === 1) {
        setPan({ x: 0, y: 0 });
      }
      return next;
    });
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;

      const rawX = e.clientX - rect.left;
      const rawY = e.clientY - rect.top;
      const vpW = rect.width;
      const vpH = rect.height;
      const fitScale = Math.min(vpW / STAGE_WIDTH, vpH / STAGE_HEIGHT);
      const curZoom = zoomRef.current;
      const curPan = panRef.current;

      const factor = e.deltaY < 0 ? 1.15 : 1 / 1.15;
      const nextZoom = clampZoom(curZoom * factor);
      if (Math.abs(nextZoom - curZoom) < 0.001) return;

      const curEff = fitScale * curZoom;
      const nextEff = fitScale * nextZoom;
      const sx = (rawX - vpW / 2 - curPan.x) / curEff + STAGE_WIDTH / 2;
      const sy = (rawY - vpH / 2 - curPan.y) / curEff + STAGE_HEIGHT / 2;
      const nextPanX = rawX - vpW / 2 - (sx - STAGE_WIDTH / 2) * nextEff;
      const nextPanY = rawY - vpH / 2 - (sy - STAGE_HEIGHT / 2) * nextEff;

      setZoom(nextZoom);
      setPan({ x: nextPanX, y: nextPanY });
    };
    canvas.addEventListener("wheel", onWheel, { passive: false });
    return () => canvas.removeEventListener("wheel", onWheel);
  }, []);

  useEffect(() => {
    if (!showOutlineRef) return;
    if (outlineCacheRef.current[outlineRefId]) return;
    const img = new Image();
    img.onload = () => {
      outlineCacheRef.current[outlineRefId] = img;
      setOutlineVersion((v) => v + 1);
    };
    img.src = OUTLINE_REFS[outlineRefId].src;
  }, [showOutlineRef, outlineRefId]);

  const slotsBeforeCurrent = frames
    .slice(0, currentFrameIndex)
    .reduce((sum, f) => sum + Math.max(1, f.durationMultiplier), 0);
  const currentAnimSec = slotsBeforeCurrent / Math.max(1, fps);

  const isPlayingRef = useRef(isPlaying);
  isPlayingRef.current = isPlaying;
  const currentAnimSecRef = useRef(currentAnimSec);
  currentAnimSecRef.current = currentAnimSec;
  const refVideoSettingsRef = useRef(refVideoSettings);
  refVideoSettingsRef.current = refVideoSettings;

  const readLiveAnimSec = useCallback((): number => {
    const clk = playbackClockRef?.current;
    if (isPlayingRef.current && clk?.active) {
      let elapsed = 0;
      if (clk.usesAudioClock && clk.audioStartCtxSec !== null) {
        try {
          const actx = getAudioContext();
          if (actx.state === "running") {
            elapsed = Math.max(0, actx.currentTime - clk.audioStartCtxSec);
          } else {
            elapsed = Math.max(0, (performance.now() - clk.perfAnchorMs) / 1000);
          }
        } catch {
          elapsed = Math.max(0, (performance.now() - clk.perfAnchorMs) / 1000);
        }
      } else {
        elapsed = Math.max(0, (performance.now() - clk.perfAnchorMs) / 1000);
      }
      return clk.startAnimSec + elapsed;
    }
    return currentAnimSecRef.current;
  }, [playbackClockRef]);

  // Listen to reference video frame readiness / seeks & flush queued paused scrubs safely
  useEffect(() => {
    if (!refVideoEl) return;
    const bump = () => setVideoRev((v) => v + 1);
    const onSeeked = () => {
      if (!isPlayingRef.current && pendingSeekRef.current !== null) {
        const queued = pendingSeekRef.current;
        pendingSeekRef.current = null;
        if (Math.abs(refVideoEl.currentTime - queued) > 0.008) {
          try {
            refVideoEl.currentTime = queued;
            return;
          } catch {
            // ignore
          }
        }
      }
      setVideoRev((v) => v + 1);
    };
    refVideoEl.addEventListener("loadeddata", bump);
    refVideoEl.addEventListener("seeked", onSeeked);
    refVideoEl.addEventListener("canplay", bump);
    return () => {
      refVideoEl.removeEventListener("loadeddata", bump);
      refVideoEl.removeEventListener("seeked", onSeeked);
      refVideoEl.removeEventListener("canplay", bump);
    };
  }, [refVideoEl]);

  // Paused / Scrubbing / Trim sync (never cancels an in-flight seek; pre-parks on trim.start before offsetSec)
  useEffect(() => {
    if (isPlaying) return;
    if (!refVideoEl) return;
    if (!refVideoEl.paused) {
      try {
        refVideoEl.pause();
      } catch {
        // ignore
      }
    }
    refVideoEl.playbackRate = 1;
    if (!hasRefVideo || !refVideoSettings?.visible) {
      pendingSeekRef.current = null;
      return;
    }

    const dur =
      Number.isFinite(refVideoEl.duration) && refVideoEl.duration > 0
        ? refVideoEl.duration
        : 0;
    const trim = resolveMediaTrim(
      dur,
      refVideoSettings.trimStartSec,
      refVideoSettings.trimEndSec
    );
    const sampleSec = getSyncedMediaTime(
      currentAnimSec,
      refVideoSettings.offsetSec,
      dur,
      refVideoSettings.trimStartSec,
      refVideoSettings.trimEndSec
    );

    const target =
      sampleSec !== null
        ? dur > 0
          ? Math.min(dur - 0.001, Math.max(0, sampleSec))
          : Math.max(0, sampleSec)
        : currentAnimSec < refVideoSettings.offsetSec
        ? trim.start
        : dur > 0
        ? Math.min(dur - 0.001, Math.max(0, trim.end - 0.001))
        : Math.max(0, trim.end);

    if (refVideoEl.seeking) {
      pendingSeekRef.current = target;
    } else if (Math.abs(refVideoEl.currentTime - target) > 0.008) {
      pendingSeekRef.current = null;
      try {
        refVideoEl.currentTime = target;
      } catch {
        // ignore
      }
    } else {
      pendingSeekRef.current = null;
    }
  }, [refVideoEl, hasRefVideo, refVideoSettings, currentAnimSec, isPlaying]);

  // Continuous playback phase-lock loop: locks reference video tightly to AudioContext / playbackClockRef
  useEffect(() => {
    if (!isPlaying || !refVideoEl || !hasRefVideo || !refVideoSettings?.visible) {
      if (refVideoEl && !isPlaying && !refVideoEl.paused) {
        try {
          refVideoEl.pause();
        } catch {
          // ignore
        }
      }
      return;
    }

    pendingSeekRef.current = null;
    let cancelled = false;
    let rafId = 0;
    let vfcId: number | null = null;
    type VideoWithVFC = HTMLVideoElement & {
      requestVideoFrameCallback?: (cb: () => void) => number;
      cancelVideoFrameCallback?: (id: number) => void;
    };
    const vWithCallback = refVideoEl as VideoWithVFC;

    const scheduleVideoFrameHook = () => {
      if (cancelled || typeof vWithCallback.requestVideoFrameCallback !== "function") return;
      vfcId = vWithCallback.requestVideoFrameCallback(() => {
        if (cancelled) return;
        setVideoRev((v) => v + 1);
        scheduleVideoFrameHook();
      });
    };
    scheduleVideoFrameHook();

    const syncTick = () => {
      if (cancelled) return;
      const s = refVideoSettingsRef.current;
      if (!s || !s.visible) {
        rafId = window.requestAnimationFrame(syncTick);
        return;
      }
      const dur =
        Number.isFinite(refVideoEl.duration) && refVideoEl.duration > 0
          ? refVideoEl.duration
          : 0;
      const trim = resolveMediaTrim(dur, s.trimStartSec, s.trimEndSec);
      const liveSec = readLiveAnimSec();
      const expected = getSyncedMediaTime(
        liveSec,
        s.offsetSec,
        dur,
        s.trimStartSec,
        s.trimEndSec
      );

      if (expected === null) {
        if (!refVideoEl.paused) {
          try {
            refVideoEl.pause();
          } catch {
            // ignore
          }
        }
        if (refVideoEl.playbackRate !== 1) refVideoEl.playbackRate = 1;
        if (
          liveSec < s.offsetSec &&
          !refVideoEl.seeking &&
          Math.abs(refVideoEl.currentTime - trim.start) > 0.02
        ) {
          try {
            refVideoEl.currentTime = trim.start;
          } catch {
            // ignore
          }
        }
        if (wasVideoActiveRef.current) {
          wasVideoActiveRef.current = false;
          setVideoRev((v) => v + 1);
        }
      } else {
        wasVideoActiveRef.current = true;
        const clamped =
          dur > 0
            ? Math.min(dur - 0.001, Math.max(0, expected))
            : Math.max(0, expected);
        const drift = clamped - refVideoEl.currentTime;

        if (!refVideoEl.seeking) {
          if (Math.abs(drift) > 0.22) {
            refVideoEl.playbackRate = 1;
            try {
              refVideoEl.currentTime = clamped;
            } catch {
              // ignore
            }
          } else {
            if (refVideoEl.paused) {
              refVideoEl.muted = true;
              refVideoEl.playbackRate = 1;
              refVideoEl.play().catch(() => {});
            } else {
              // Proportional rate steering eliminates startup/clock drift without keyframe stutter
              const targetRate =
                Math.abs(drift) > 0.018
                  ? Math.max(0.82, Math.min(1.25, 1 + drift * 2.8))
                  : 1;
              if (Math.abs(refVideoEl.playbackRate - targetRate) > 0.01) {
                refVideoEl.playbackRate = targetRate;
              }
            }
          }
        }

        if (
          refVideoEl.readyState >= 2 &&
          Math.abs(refVideoEl.currentTime - lastPaintedVideoTimeRef.current) > 0.005
        ) {
          setVideoRev((v) => v + 1);
        }
      }

      rafId = window.requestAnimationFrame(syncTick);
    };

    rafId = window.requestAnimationFrame(syncTick);
    return () => {
      cancelled = true;
      window.cancelAnimationFrame(rafId);
      if (vfcId !== null && typeof vWithCallback.cancelVideoFrameCallback === "function") {
        vWithCallback.cancelVideoFrameCallback(vfcId);
      }
      refVideoEl.playbackRate = 1;
    };
  }, [isPlaying, refVideoEl, hasRefVideo, refVideoSettings?.visible, readLiveAnimSec]);

  const currentFrame = frames[currentFrameIndex];
  const selectedChar =
    currentFrame?.characters.find((c) => c.id === selectedCharacterId) ??
    currentFrame?.characters[0] ??
    null;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !currentFrame) return;
    if (vpSize.w < 2 || vpSize.h < 2) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const vpW = vpSize.w;
    const vpH = vpSize.h;
    const backingW = Math.max(1, Math.round(vpW * dpr));
    const backingH = Math.max(1, Math.round(vpH * dpr));
    if (canvas.width !== backingW || canvas.height !== backingH) {
      canvas.width = backingW;
      canvas.height = backingH;
    }

    const fitScale = Math.min(vpW / STAGE_WIDTH, vpH / STAGE_HEIGHT);
    const effectiveScale = fitScale * zoom;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.fillStyle = "#ededf0";
    ctx.fillRect(0, 0, vpW, vpH);

    ctx.save();
    ctx.translate(vpW / 2 + pan.x, vpH / 2 + pan.y);
    ctx.scale(effectiveScale, effectiveScale);
    ctx.translate(-STAGE_WIDTH / 2, -STAGE_HEIGHT / 2);

    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, STAGE_WIDTH, STAGE_HEIGHT);
    ctx.clip();
    applyCameraTransform(ctx, currentFrame.camera, currentFrameIndex);

    const bgAsset =
      backdrop === "custom-asset" && customBackdropAssetId
        ? customAssets.find((a) => a.id === customBackdropAssetId) ?? null
        : null;
    drawBackdrop(ctx, backdrop, customBackdropImage, customBackdropTransform, bgAsset);

    const hasBehindAttached = Boolean(
      currentFrame.props?.some((p) => p.layer === "behind" && p.attachedTo)
    );
    const hasAnyAttached = Boolean(currentFrame.props?.some((p) => p.attachedTo));
    const needJoints = (showPivots && !isPlaying) || hasAnyAttached;

    if (!hasBehindAttached) {
      drawPropsLayer(ctx, currentFrame.props, customAssets, "behind", lighting);
    }

    const refVidDur =
      refVideoEl && Number.isFinite(refVideoEl.duration) && refVideoEl.duration > 0
        ? refVideoEl.duration
        : 0;
    const activeAnimSec = isPlaying ? readLiveAnimSec() : currentAnimSec;
    const refVideoActive = Boolean(
      hasRefVideo &&
        refVideoEl &&
        refVideoSettings?.visible &&
        getSyncedMediaTime(
          activeAnimSec,
          refVideoSettings.offsetSec,
          refVidDur,
          refVideoSettings.trimStartSec,
          refVideoSettings.trimEndSec
        ) !== null
    );
    if (refVideoActive && refVideoEl) {
      lastPaintedVideoTimeRef.current = refVideoEl.currentTime;
    } else {
      lastPaintedVideoTimeRef.current = -1;
    }

    if (refVideoActive && refVideoSettings?.layer === "behind") {
      drawReferenceVideo(
        ctx,
        refVideoEl,
        refVideoSettings.opacity,
        Boolean(refVideoSettings.invertColors)
      );
    }

    if (onionSkin.enabled && !isPlaying) {
      for (let i = onionSkin.prevCount; i >= 1; i--) {
        const idx = currentFrameIndex - i;
        if (idx >= 0) {
          const factor = (onionSkin.prevCount - i + 1) / (onionSkin.prevCount + 0.5);
          renderOnionSkinFrame(
            ctx,
            frames[idx].characters,
            onionSkin.tintEnabled ? "#4ADE80" : null,
            onionSkin.opacity * factor * 0.85
          );
        }
      }
      for (let i = onionSkin.nextCount; i >= 1; i--) {
        const idx = currentFrameIndex + i;
        if (idx < frames.length) {
          const factor = (onionSkin.nextCount - i + 1) / (onionSkin.nextCount + 0.5);
          renderOnionSkinFrame(
            ctx,
            frames[idx].characters,
            onionSkin.tintEnabled ? "#38BDF8" : null,
            onionSkin.opacity * factor * 0.72
          );
        }
      }
    }

    const cam = resolveFrameCamera(currentFrame.camera, currentFrameIndex);
    const toPureStage = (bx: number, by: number): [number, number] => {
      const cx = (bx / dpr - vpW / 2 - pan.x) / effectiveScale + STAGE_WIDTH / 2;
      const cy = (by / dpr - vpH / 2 - pan.y) / effectiveScale + STAGE_HEIGHT / 2;
      return [
        (cx - STAGE_WIDTH / 2 - cam.panX - cam.shakeX) / cam.zoom + STAGE_WIDTH / 2,
        (cy - STAGE_HEIGHT / 2 - cam.panY - cam.shakeY) / cam.zoom + STAGE_HEIGHT / 2,
      ];
    };

    const collectedRaw: JointPoint[] = [];
    let stageJoints: JointPoint[] = [];
    if (hasBehindAttached) {
      const charCanvas = document.createElement("canvas");
      charCanvas.width = STAGE_WIDTH;
      charCanvas.height = STAGE_HEIGHT;
      const cctx = charCanvas.getContext("2d");
      if (cctx) {
        renderCharactersWithUnifiedShadows(cctx, currentFrame.characters, {
          collectJoints: needJoints ? stageJoints : undefined,
          selectedPart,
          selectedCharacterId,
          lighting,
        });
        drawPropsLayer(
          ctx,
          currentFrame.props,
          customAssets,
          "behind",
          lighting,
          stageJoints,
          currentFrame.characters
        );
        ctx.drawImage(charCanvas, 0, 0);
      } else {
        renderCharactersWithUnifiedShadows(ctx, currentFrame.characters, {
          collectJoints: needJoints ? collectedRaw : undefined,
          selectedPart,
          selectedCharacterId,
          lighting,
        });
        stageJoints = collectedRaw.map((j) => {
          const [px, py] = toPureStage(j.x, j.y);
          if (j.endX !== undefined && j.endY !== undefined) {
            const [ex, ey] = toPureStage(j.endX, j.endY);
            return { ...j, x: px, y: py, endX: ex, endY: ey };
          }
          return { ...j, x: px, y: py };
        });
      }
    } else {
      renderCharactersWithUnifiedShadows(ctx, currentFrame.characters, {
        collectJoints: needJoints ? collectedRaw : undefined,
        selectedPart,
        selectedCharacterId,
        lighting,
      });
      stageJoints = collectedRaw.map((j) => {
        const [px, py] = toPureStage(j.x, j.y);
        if (j.endX !== undefined && j.endY !== undefined) {
          const [ex, ey] = toPureStage(j.endX, j.endY);
          return { ...j, x: px, y: py, endX: ex, endY: ey };
        }
        return { ...j, x: px, y: py };
      });
    }
    jointsRef.current = stageJoints;

    drawPropsLayer(
      ctx,
      currentFrame.props,
      customAssets,
      "front",
      lighting,
      hasAnyAttached ? stageJoints : undefined,
      currentFrame.characters
    );

    applyStageLighting(ctx, lighting);

    if (refVideoActive && refVideoSettings?.layer === "overlay") {
      drawReferenceVideo(
        ctx,
        refVideoEl,
        refVideoSettings.opacity,
        Boolean(refVideoSettings.invertColors)
      );
    }

    ctx.restore();

    // Crisp hairline border marking the 16:9 export frame inside the full canvas
    ctx.save();
    ctx.strokeStyle = "rgba(0, 0, 0, 0.14)";
    ctx.lineWidth = 1 / effectiveScale;
    ctx.strokeRect(0, 0, STAGE_WIDTH, STAGE_HEIGHT);
    ctx.restore();

    ctx.save();
    applyCameraTransform(ctx, currentFrame.camera, currentFrameIndex);

    const activeOutline = outlineCacheRef.current[outlineRefId];
    if (showOutlineRef && activeOutline && selectedChar && !isPlaying) {
      const refMeta = OUTLINE_REFS[outlineRefId];
      const s = refMeta.scaleRatio * RIG_UNIT * selectedChar.pose.scale;
      ctx.save();
      ctx.translate(selectedChar.pose.x, selectedChar.pose.y);
      ctx.scale(selectedChar.pose.flipX ? -1 : 1, 1);
      ctx.globalAlpha = outlineOpacity;
      ctx.drawImage(
        activeOutline,
        -refMeta.ox * s,
        -refMeta.oy * s,
        activeOutline.width * s,
        activeOutline.height * s
      );
      ctx.restore();
    }

    if (showPivots && !isPlaying) {
      const selectedRot = selectedChar
        ? getCurrentRotation(selectedChar.pose, selectedPart)
        : 0;
      const flipDirection =
        selectedChar && selectedPart !== "root"
          ? (() => {
              const pm = getParentMatrix(
                selectedChar.pose,
                selectedPart,
                selectedChar.characterId ?? "cartman"
              );
              return pm[0] * pm[3] - pm[1] * pm[2] < 0;
            })()
          : false;
      drawRigGizmos(
        ctx,
        stageJoints,
        selectedCharacterId ?? selectedChar?.id ?? null,
        selectedPart,
        hoveredJoint,
        rigMode,
        selectedRot,
        {
          handleFilter,
          isDragging: isDraggingGizmo,
          effectiveScale: effectiveScale * cam.zoom,
          flipDirection,
        }
      );
    }

    if (selectedPropId && !isPlaying && currentFrame.props) {
      const rawSelProp = currentFrame.props.find((p) => p.id === selectedPropId);
      const selProp = rawSelProp
        ? resolvePropForStage(rawSelProp, stageJoints, currentFrame.characters)
        : null;
      const selAsset = selProp
        ? customAssets.find((a) => a.id === selProp.assetId)
        : null;
      if (selProp && selAsset) {
        const c = getPropStageCorners(selProp, selAsset);
        const sInv = 1 / Math.max(0.25, effectiveScale * cam.zoom);
        ctx.save();
        // Dashed selection outline (white halo + dark studio ink)
        ctx.beginPath();
        ctx.moveTo(c.tl.x, c.tl.y);
        ctx.lineTo(c.tr.x, c.tr.y);
        ctx.lineTo(c.br.x, c.br.y);
        ctx.lineTo(c.bl.x, c.bl.y);
        ctx.closePath();
        ctx.setLineDash([5 * sInv, 4 * sInv]);
        ctx.strokeStyle = "rgba(255,255,255,0.9)";
        ctx.lineWidth = 3.2 * sInv;
        ctx.stroke();
        ctx.strokeStyle = "#0a0a0a";
        ctx.lineWidth = 1.4 * sInv;
        ctx.stroke();
        ctx.setLineDash([]);

        // Rotate arm
        ctx.beginPath();
        ctx.moveTo(c.topMid.x, c.topMid.y);
        ctx.lineTo(c.rotateHandle.x, c.rotateHandle.y);
        ctx.strokeStyle = "rgba(255,255,255,0.9)";
        ctx.lineWidth = 3 * sInv;
        ctx.stroke();
        ctx.strokeStyle = "#0a0a0a";
        ctx.lineWidth = 1.3 * sInv;
        ctx.stroke();

        // Corner scale handles
        const hs = 4.75 * sInv;
        ctx.lineWidth = 1.6 * sInv;
        for (const pt of [c.tl, c.tr, c.br, c.bl]) {
          ctx.fillStyle = "#ffffff";
          ctx.strokeStyle = "#0a0a0a";
          ctx.fillRect(pt.x - hs, pt.y - hs, hs * 2, hs * 2);
          ctx.strokeRect(pt.x - hs, pt.y - hs, hs * 2, hs * 2);
        }

        // Rotate knob
        ctx.beginPath();
        ctx.arc(c.rotateHandle.x, c.rotateHandle.y, 5.25 * sInv, 0, Math.PI * 2);
        ctx.fillStyle = "#0a0a0a";
        ctx.fill();
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = 1.75 * sInv;
        ctx.stroke();
        ctx.restore();
      }
    }

    ctx.restore();
    ctx.restore();
  }, [
    frames,
    currentFrame,
    currentFrameIndex,
    isPlaying,
    backdrop,
    customBackdropImage,
    customBackdropTransform,
    customBackdropAssetId,
    customAssets,
    selectedPropId,
    textureRev,
    lighting,
    onionSkin,
    hasRefVideo,
    refVideoEl,
    refVideoSettings,
    currentAnimSec,
    readLiveAnimSec,
    videoRev,
    showPivots,
    rigMode,
    handleFilter,
    isDraggingGizmo,
    showOutlineRef,
    outlineRefId,
    outlineOpacity,
    outlineVersion,
    selectedCharacterId,
    selectedPart,
    hoveredJoint,
    selectedChar,
    zoom,
    pan,
    vpSize,
  ]);

  const toRawCanvasCoords = (e: React.MouseEvent<HTMLCanvasElement>): [number, number] => {
    const canvas = canvasRef.current;
    if (!canvas) return [0, 0];
    const rect = canvas.getBoundingClientRect();
    return [e.clientX - rect.left, e.clientY - rect.top];
  };

  const rawToStage = (rawX: number, rawY: number): [number, number] => {
    const vpW = vpSizeRef.current.w || STAGE_WIDTH;
    const vpH = vpSizeRef.current.h || STAGE_HEIGHT;
    const fitScale = Math.min(vpW / STAGE_WIDTH, vpH / STAGE_HEIGHT);
    const effectiveScale = fitScale * zoomRef.current;
    const cx = (rawX - vpW / 2 - panRef.current.x) / effectiveScale + STAGE_WIDTH / 2;
    const cy = (rawY - vpH / 2 - panRef.current.y) / effectiveScale + STAGE_HEIGHT / 2;
    const cam = resolveFrameCamera(currentFrame?.camera, currentFrameIndex);
    return [
      (cx - STAGE_WIDTH / 2 - cam.panX - cam.shakeX) / cam.zoom + STAGE_WIDTH / 2,
      (cy - STAGE_HEIGHT / 2 - cam.panY - cam.shakeY) / cam.zoom + STAGE_HEIGHT / 2,
    ];
  };

  const distToSegment = (
    px: number,
    py: number,
    ax: number,
    ay: number,
    bx: number,
    by: number
  ): number => {
    const abx = bx - ax;
    const aby = by - ay;
    const lenSq = abx * abx + aby * aby;
    if (lenSq < 1e-4) return Math.hypot(px - ax, py - ay);
    const t = Math.max(0, Math.min(1, ((px - ax) * abx + (py - ay) * aby) / lenSq));
    return Math.hypot(px - (ax + t * abx), py - (ay + t * aby));
  };

  const findHitJoint = (mx: number, my: number): { joint: JointPoint; hitTip: boolean } | null => {
    const visible = jointsRef.current.filter((j) =>
      isJointVisibleForMode(j, rigMode, handleFilter)
    );
    const ordered = [
      ...visible.filter((j) => j.characterId === selectedCharacterId && j.partId === selectedPart).reverse(),
      ...visible.filter((j) => j.characterId === selectedCharacterId && j.partId !== selectedPart).reverse(),
      ...visible.filter((j) => j.characterId !== selectedCharacterId).reverse(),
    ];
    const vpW = vpSizeRef.current.w || STAGE_WIDTH;
    const vpH = vpSizeRef.current.h || STAGE_HEIGHT;
    const effectiveScale = Math.min(vpW / STAGE_WIDTH, vpH / STAGE_HEIGHT) * zoomRef.current;
    const hitScale = 1 / Math.max(0.45, Math.min(3.5, effectiveScale));

    if (rigMode === "rotate") {
      // Highest priority: active selected part's rotate dial knob and ring circumference
      const activeCharId = selectedCharacterId ?? selectedChar?.id ?? null;
      const selJoint = visible.find(
        (j) => j.characterId === activeCharId && j.partId === selectedPart
      );
      if (selJoint && selectedChar) {
        const selectedRot = getCurrentRotation(selectedChar.pose, selectedPart);
        const flipDirection =
          selectedPart !== "root"
            ? (() => {
                const pm = getParentMatrix(
                  selectedChar.pose,
                  selectedPart,
                  selectedChar.characterId ?? "cartman"
                );
                return pm[0] * pm[3] - pm[1] * pm[2] < 0;
              })()
            : false;
        const { ringR, kx, ky } = getRotateDialGeometry(
          selJoint,
          selectedRot,
          effectiveScale,
          flipDirection
        );
        if (Math.hypot(mx - kx, my - ky) <= 18 * hitScale) {
          return { joint: selJoint, hitTip: true };
        }
        const distFromPivot = Math.hypot(mx - selJoint.x, my - selJoint.y);
        if (Math.abs(distFromPivot - ringR) <= 10 * hitScale) {
          return { joint: selJoint, hitTip: true };
        }
      }
    }

    if (rigMode === "pose") {
      // Tip knobs first (easiest limb-end grab)
      for (const j of ordered) {
        if (j.endX !== undefined && j.endY !== undefined) {
          if (Math.hypot(mx - j.endX, my - j.endY) <= 16 * hitScale) {
            return { joint: j, hitTip: true };
          }
        }
      }
      // Allow clicking/dragging anywhere along a selected/hovered limb bone line
      for (const j of ordered) {
        if (j.characterId === selectedCharacterId && j.partId === selectedPart && j.endX !== undefined && j.endY !== undefined) {
          if (distToSegment(mx, my, j.x, j.y, j.endX, j.endY) <= 11 * hitScale) {
            return { joint: j, hitTip: true };
          }
        }
      }
    }
    for (const j of ordered) {
      const baseRadius =
        rigMode === "move" || rigMode === "rotate" || j.kind === "root"
          ? 18
          : j.kind === "face"
          ? 14
          : 15;
      if (Math.hypot(mx - j.x, my - j.y) <= baseRadius * hitScale) {
        return { joint: j, hitTip: false };
      }
    }
    return null;
  };

  const beginPan = (e: React.PointerEvent<HTMLCanvasElement>, rawX: number, rawY: number) => {
    const dummyPose = selectedChar?.pose ?? currentFrame?.characters[0]?.pose;
    if (!dummyPose) return;
    dragRef.current = {
      characterId: "",
      partId: "root",
      mode: "pan-stage",
      pivotX: 0,
      pivotY: 0,
      startMouseX: 0,
      startMouseY: 0,
      startRawX: rawX,
      startRawY: rawY,
      startPanX: pan.x,
      startPanY: pan.y,
      startAngle: 0,
      startPose: dummyPose,
    };
    setDragHint("Drag to pan stage");
    canvasRef.current?.setPointerCapture(e.pointerId);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!currentFrame) return;
    const [rawX, rawY] = toRawCanvasCoords(e);

    if (rigMode === "pan" || e.button === 1 || e.altKey) {
      e.preventDefault();
      beginPan(e, rawX, rawY);
      return;
    }

    if (isPlaying) return;
    const [mx, my] = rawToStage(rawX, rawY);
    const canvas = canvasRef.current;

    // 0. Check active selected prop's scale/rotate handles first
    if (selectedPropId && currentFrame.props && onUpdateProp) {
      const rawSp = currentFrame.props.find((p) => p.id === selectedPropId);
      const sp = rawSp
        ? resolvePropForStage(rawSp, jointsRef.current, currentFrame.characters)
        : null;
      const sa = sp ? customAssets.find((a) => a.id === sp.assetId) : null;
      if (rawSp && sp && sa && !rawSp.locked) {
        const c = getPropStageCorners(sp, sa);
        const vpW = vpSizeRef.current.w || STAGE_WIDTH;
        const vpH = vpSizeRef.current.h || STAGE_HEIGHT;
        const cam = resolveFrameCamera(currentFrame.camera, currentFrameIndex);
        const effectiveScale =
          Math.min(vpW / STAGE_WIDTH, vpH / STAGE_HEIGHT) * zoomRef.current * cam.zoom;
        const hitR = 14 / Math.max(0.25, effectiveScale);
        const dummyPose = currentFrame.characters[0]?.pose ?? ({} as CharacterPose);
        if (Math.hypot(mx - c.rotateHandle.x, my - c.rotateHandle.y) <= hitR) {
          onCommitHistory("Rotate Prop");
          dragRef.current = {
            characterId: "",
            partId: "root",
            mode: "rotate-prop",
            propId: rawSp.id,
            startProp: {
              ...sp,
              attachedTo: rawSp.attachedTo ? { ...rawSp.attachedTo } : null,
            },
            pivotX: sp.x,
            pivotY: sp.y,
            startMouseX: mx,
            startMouseY: my,
            startRawX: rawX,
            startRawY: rawY,
            startPanX: panRef.current.x,
            startPanY: panRef.current.y,
            startAngle: Math.atan2(my - sp.y, mx - sp.x) * (180 / Math.PI),
            startPose: dummyPose,
          };
          setDragHint("Drag to rotate prop (Shift snaps 15°)");
          canvas?.setPointerCapture(e.pointerId);
          return;
        }
        for (const corner of [c.tl, c.tr, c.br, c.bl]) {
          if (Math.hypot(mx - corner.x, my - corner.y) <= hitR) {
            onCommitHistory("Scale Prop");
            dragRef.current = {
              characterId: "",
              partId: "root",
              mode: "scale-prop",
              propId: rawSp.id,
              startProp: {
                ...sp,
                attachedTo: rawSp.attachedTo ? { ...rawSp.attachedTo } : null,
              },
              pivotX: sp.x,
              pivotY: sp.y,
              startMouseX: mx,
              startMouseY: my,
              startRawX: rawX,
              startRawY: rawY,
              startPanX: panRef.current.x,
              startPanY: panRef.current.y,
              startAngle: 0,
              startPose: dummyPose,
            };
            setDragHint("Drag corner to scale prop");
            canvas?.setPointerCapture(e.pointerId);
            return;
          }
        }
      }
    }

    // 1. Check front-layer props topmost first
    const hitFrontProp = hitTestPropInstances(
      currentFrame.props,
      customAssets,
      mx,
      my,
      "front",
      jointsRef.current,
      currentFrame.characters
    );
    if (hitFrontProp && onSelectProp && onUpdateProp) {
      const dummyPose = currentFrame.characters[0]?.pose ?? ({} as CharacterPose);
      const resolvedFront = resolvePropForStage(
        hitFrontProp,
        jointsRef.current,
        currentFrame.characters
      );
      onSelectProp(hitFrontProp.id);
      onCommitHistory("Move Prop");
      dragRef.current = {
        characterId: "",
        partId: "root",
        mode: "move-prop",
        propId: hitFrontProp.id,
        startProp: {
          ...resolvedFront,
          attachedTo: hitFrontProp.attachedTo ? { ...hitFrontProp.attachedTo } : null,
        },
        pivotX: resolvedFront.x,
        pivotY: resolvedFront.y,
        startMouseX: mx,
        startMouseY: my,
        startRawX: rawX,
        startRawY: rawY,
        startPanX: panRef.current.x,
        startPanY: panRef.current.y,
        startAngle: 0,
        startPose: dummyPose,
      };
      setDragHint(
        hitFrontProp.attachedTo
          ? `Drag to adjust ${hitFrontProp.name} in hand · Double-click to edit`
          : `Drag to move ${hitFrontProp.name} · Double-click to edit`
      );
      canvas?.setPointerCapture(e.pointerId);
      return;
    }

    const hit = showPivots ? findHitJoint(mx, my) : null;
    if (hit) {
      const { joint } = hit;
      const ch = currentFrame.characters.find((c) => c.id === joint.characterId);
      if (!ch || ch.locked) return;
      onSelectCharacter(ch.id);
      onSelectPart(joint.partId);
      onCommitHistory();

      let mode: DragState["mode"];
      if (rigMode === "rotate") {
        mode = "rotate";
      } else if (joint.kind === "root") {
        mode = "move-root";
      } else if (rigMode === "pivot" && joint.kind === "pivot") {
        mode = "move-pivot";
      } else if (rigMode === "move" || joint.kind === "face") {
        mode = "move-part";
      } else {
        mode = "rotate";
      }

      const startAngle = Math.atan2(my - joint.y, mx - joint.x) * (180 / Math.PI);

      dragRef.current = {
        characterId: ch.id,
        partId: joint.partId,
        mode,
        pivotX: joint.x,
        pivotY: joint.y,
        startMouseX: mx,
        startMouseY: my,
        startRawX: rawX,
        startRawY: rawY,
        startPanX: pan.x,
        startPanY: pan.y,
        startAngle,
        startPose: JSON.parse(JSON.stringify(ch.pose)),
      };
      setDragHint(
        mode === "move-root"
          ? "Drag to move character"
          : mode === "move-pivot"
          ? `Drag to move ${joint.label.toLowerCase()} pivot`
          : mode === "move-part"
          ? `Drag to reposition ${joint.label.toLowerCase()}`
          : `Drag to rotate ${joint.label.toLowerCase()} (Shift snaps 5°)`
      );
      setIsDraggingGizmo(true);
      canvas?.setPointerCapture(e.pointerId);
      return;
    }

    const hitChar = [...currentFrame.characters].reverse().find((ch) => {
      if (ch.locked) return false;
      const dx = Math.abs(mx - ch.pose.x);
      const dy = my - (ch.pose.y - 160 * ch.pose.scale);
      return dx < 180 * ch.pose.scale && Math.abs(dy) < 220 * ch.pose.scale;
    });

    if (hitChar) {
      onSelectCharacter(hitChar.id);
      onCommitHistory();
      const canMoveSelectedPart =
        rigMode === "move" &&
        hitChar.id === selectedCharacterId &&
        selectedPart !== "root" &&
        !(selectedPart === "crossedArms" && !hitChar.pose.crossedArms.enabled) &&
        !(selectedPart === "hat" && !hitChar.pose.hat?.enabled) &&
        !(selectedPart === "collar" && !hitChar.pose.collar?.enabled) &&
        !(selectedPart === "spatula" && !hitChar.pose.spatula?.enabled);

      const canRotateSelectedPart =
        rigMode === "rotate" &&
        hitChar.id === selectedCharacterId &&
        !(selectedPart === "crossedArms" && !hitChar.pose.crossedArms.enabled) &&
        !(selectedPart === "hat" && !hitChar.pose.hat?.enabled) &&
        !(selectedPart === "collar" && !hitChar.pose.collar?.enabled) &&
        !(selectedPart === "spatula" && !hitChar.pose.spatula?.enabled) &&
        !(selectedPart === "eyes" && !hitChar.pose.eyes.enabled) &&
        !(selectedPart === "leftBrow" && !hitChar.pose.leftBrow.enabled) &&
        !(selectedPart === "rightBrow" && !hitChar.pose.rightBrow.enabled) &&
        !(selectedPart === "mouth" && !hitChar.pose.mouth.enabled);

      const fallbackMode: DragState["mode"] = canMoveSelectedPart
        ? "move-part"
        : canRotateSelectedPart
        ? "rotate"
        : "move-root";
      const fallbackPart: PartId =
        canMoveSelectedPart || canRotateSelectedPart ? selectedPart : "root";

      const partJoint = canRotateSelectedPart
        ? jointsRef.current.find(
            (j) => j.characterId === hitChar.id && j.partId === selectedPart
          )
        : undefined;
      const pivotX = partJoint?.x ?? hitChar.pose.x;
      const pivotY = partJoint?.y ?? hitChar.pose.y;
      const startAngle = canRotateSelectedPart
        ? Math.atan2(my - pivotY, mx - pivotX) * (180 / Math.PI)
        : 0;

      dragRef.current = {
        characterId: hitChar.id,
        partId: fallbackPart,
        mode: fallbackMode,
        pivotX,
        pivotY,
        startMouseX: mx,
        startMouseY: my,
        startRawX: rawX,
        startRawY: rawY,
        startPanX: panRef.current.x,
        startPanY: panRef.current.y,
        startAngle,
        startPose: JSON.parse(JSON.stringify(hitChar.pose)),
      };
      setDragHint(
        fallbackMode === "move-part"
          ? `Drag to reposition ${PART_LABELS[selectedPart].toLowerCase()}`
          : fallbackMode === "rotate"
          ? `Drag to rotate ${PART_LABELS[selectedPart].toLowerCase()} (Shift snaps 5°)`
          : "Drag to move character"
      );
      setIsDraggingGizmo(true);
      canvas?.setPointerCapture(e.pointerId);
      return;
    }

    // Check behind-layer props before background move
    const hitBehindProp = hitTestPropInstances(
      currentFrame.props,
      customAssets,
      mx,
      my,
      "behind",
      jointsRef.current,
      currentFrame.characters
    );
    if (hitBehindProp && onSelectProp && onUpdateProp) {
      const dummyPose = currentFrame.characters[0]?.pose ?? ({} as CharacterPose);
      const resolvedBehind = resolvePropForStage(
        hitBehindProp,
        jointsRef.current,
        currentFrame.characters
      );
      onSelectProp(hitBehindProp.id);
      onCommitHistory("Move Prop");
      dragRef.current = {
        characterId: "",
        partId: "root",
        mode: "move-prop",
        propId: hitBehindProp.id,
        startProp: {
          ...resolvedBehind,
          attachedTo: hitBehindProp.attachedTo ? { ...hitBehindProp.attachedTo } : null,
        },
        pivotX: resolvedBehind.x,
        pivotY: resolvedBehind.y,
        startMouseX: mx,
        startMouseY: my,
        startRawX: rawX,
        startRawY: rawY,
        startPanX: panRef.current.x,
        startPanY: panRef.current.y,
        startAngle: 0,
        startPose: dummyPose,
      };
      setDragHint(
        hitBehindProp.attachedTo
          ? `Drag to adjust ${hitBehindProp.name} in hand · Double-click to edit`
          : `Drag to move ${hitBehindProp.name} · Double-click to edit`
      );
      canvas?.setPointerCapture(e.pointerId);
      return;
    }

    onSelectProp?.(null);

    if (
      rigMode === "move" &&
      ((backdrop === "custom" && customBackdropImage) ||
        (backdrop === "custom-asset" && customBackdropAssetId)) &&
      onChangeBackdropTransform
    ) {
      const dummyPose = selectedChar?.pose ?? currentFrame.characters[0]?.pose;
      if (dummyPose) {
        dragRef.current = {
          characterId: "",
          partId: "root",
          mode: "move-backdrop",
          pivotX: 0,
          pivotY: 0,
          startMouseX: mx,
          startMouseY: my,
          startRawX: rawX,
          startRawY: rawY,
          startPanX: panRef.current.x,
          startPanY: panRef.current.y,
          startBgX: customBackdropTransform?.offsetX ?? 0,
          startBgY: customBackdropTransform?.offsetY ?? 0,
          startAngle: 0,
          startPose: dummyPose,
        };
        setDragHint("Drag to move background");
        canvas?.setPointerCapture(e.pointerId);
        return;
      }
    }

    if (zoomRef.current > 1.01) {
      beginPan(e, rawX, rawY);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const [rawX, rawY] = toRawCanvasCoords(e);
    const [mx, my] = rawToStage(rawX, rawY);
    const drag = dragRef.current;

    if (!drag) {
      if (showPivots && !isPlaying && rigMode !== "pan") {
        const hit = findHitJoint(mx, my);
        setHoveredJoint(hit ? hit.joint : null);
      } else if (hoveredJoint) {
        setHoveredJoint(null);
      }
      return;
    }

    if (drag.mode === "pan-stage") {
      setPan({
        x: drag.startPanX + (rawX - drag.startRawX),
        y: drag.startPanY + (rawY - drag.startRawY),
      });
      return;
    }

    const dx = mx - drag.startMouseX;
    const dy = my - drag.startMouseY;

    if (drag.mode === "move-backdrop") {
      onChangeBackdropTransform?.({
        offsetX: Math.round((drag.startBgX ?? 0) + dx),
        offsetY: Math.round((drag.startBgY ?? 0) + dy),
      });
      return;
    }

    if (drag.mode === "move-prop" && drag.propId && drag.startProp && onUpdateProp) {
      const sp = drag.startProp;
      if (sp.attachedTo) {
        const att = sp.attachedTo;
        const joint = jointsRef.current.find(
          (j) => j.characterId === att.characterId && j.partId === att.hand
        );
        if (joint) {
          const nextStageX = sp.x + dx;
          const nextStageY = sp.y + dy;
          const handOff = stageOffsetToHandAttachmentOffset(
            nextStageX - joint.x,
            nextStageY - joint.y,
            joint,
            att.handBaseAngle ?? 0
          );
          onUpdateProp(drag.propId, (p) =>
            p.attachedTo
              ? {
                  ...p,
                  attachedTo: {
                    ...p.attachedTo,
                    offsetX: Math.round(handOff.offsetX),
                    offsetY: Math.round(handOff.offsetY),
                  },
                }
              : p
          );
          return;
        }
      }
      onUpdateProp(drag.propId, (p) => ({
        ...p,
        x: Math.round(sp.x + dx),
        y: Math.round(sp.y + dy),
      }));
      return;
    }

    if (drag.mode === "scale-prop" && drag.propId && drag.startProp && onUpdateProp) {
      const sp = drag.startProp;
      const startDist = Math.max(
        10,
        Math.hypot(drag.startMouseX - sp.x, drag.startMouseY - sp.y)
      );
      const curDist = Math.max(6, Math.hypot(mx - sp.x, my - sp.y));
      const nextScale = Math.max(
        0.05,
        Math.min(6, Math.round(sp.scale * (curDist / startDist) * 100) / 100)
      );
      onUpdateProp(drag.propId, (p) => ({ ...p, scale: nextScale }));
      return;
    }

    if (drag.mode === "rotate-prop" && drag.propId && drag.startProp && onUpdateProp) {
      const sp = drag.startProp;
      const ang = Math.atan2(my - sp.y, mx - sp.x) * (180 / Math.PI);
      if (sp.attachedTo) {
        const deltaRot = ang - drag.startAngle;
        let nextRotOff = sp.attachedTo.rotationOffset + deltaRot;
        if (e.shiftKey) nextRotOff = Math.round(nextRotOff / 15) * 15;
        onUpdateProp(drag.propId, (p) =>
          p.attachedTo
            ? {
                ...p,
                attachedTo: {
                  ...p.attachedTo,
                  rotationOffset: Math.round(nextRotOff),
                },
              }
            : p
        );
        return;
      }
      let nextRot = sp.rotation + (ang - drag.startAngle);
      if (e.shiftKey) nextRot = Math.round(nextRot / 15) * 15;
      onUpdateProp(drag.propId, (p) => ({ ...p, rotation: Math.round(nextRot) }));
      return;
    }

    if (drag.mode === "move-root") {
      onUpdatePose(drag.characterId, (p) => ({
        ...p,
        x: Math.round(drag.startPose.x + dx),
        y: Math.round(drag.startPose.y + dy),
      }));
      return;
    }

    const dragChar = currentFrame.characters.find((c) => c.id === drag.characterId);
    const parentMat = getParentMatrix(
      drag.startPose,
      drag.partId,
      dragChar?.characterId ?? "cartman"
    );
    const [rawLocalDx, rawLocalDy] = stageDeltaToLocal(dx, dy, parentMat);
    const rdx = Math.round(rawLocalDx);
    const rdy = Math.round(rawLocalDy);

    if (drag.mode === "move-pivot") {
      onUpdatePose(drag.characterId, (p) => {
        const sp = drag.startPose;
        switch (drag.partId) {
          case "legs": return { ...p, legs: { ...p.legs, pivotX: sp.legs.pivotX + rdx, pivotY: sp.legs.pivotY + rdy } };
          case "torso": return { ...p, torso: { ...p.torso, pivotX: sp.torso.pivotX + rdx, pivotY: sp.torso.pivotY + rdy } };
          case "collar": return p.collar && sp.collar ? { ...p, collar: { ...p.collar, pivotX: sp.collar.pivotX + rdx, pivotY: sp.collar.pivotY + rdy } } : p;
          case "spatula": return p.spatula && sp.spatula ? { ...p, spatula: { ...p.spatula, pivotX: sp.spatula.pivotX + rdx, pivotY: sp.spatula.pivotY + rdy } } : p;
          case "head": return { ...p, head: { ...p.head, pivotX: sp.head.pivotX + rdx, pivotY: sp.head.pivotY + rdy } };
          case "hat": return p.hat && sp.hat ? { ...p, hat: { ...p.hat, pivotX: sp.hat.pivotX + rdx, pivotY: sp.hat.pivotY + rdy } } : p;
          case "leftArm": return { ...p, leftArm: { ...p.leftArm, pivotX: sp.leftArm.pivotX + rdx, pivotY: sp.leftArm.pivotY + rdy } };
          case "rightArm": return { ...p, rightArm: { ...p.rightArm, pivotX: sp.rightArm.pivotX + rdx, pivotY: sp.rightArm.pivotY + rdy } };
          case "leftHand": return { ...p, leftHand: { ...p.leftHand, pivotX: sp.leftHand.pivotX + rdx, pivotY: sp.leftHand.pivotY + rdy } };
          case "rightHand": return { ...p, rightHand: { ...p.rightHand, pivotX: sp.rightHand.pivotX + rdx, pivotY: sp.rightHand.pivotY + rdy } };
          default: return p;
        }
      });
      return;
    }

    if (drag.mode === "move-part") {
      onUpdatePose(drag.characterId, (p) => {
        const sp = drag.startPose;
        switch (drag.partId) {
          case "legs": return { ...p, legs: { ...p.legs, offsetX: sp.legs.offsetX + rdx, offsetY: sp.legs.offsetY + rdy } };
          case "torso": return { ...p, torso: { ...p.torso, offsetX: sp.torso.offsetX + rdx, offsetY: sp.torso.offsetY + rdy } };
          case "collar": return p.collar && sp.collar ? { ...p, collar: { ...p.collar, offsetX: sp.collar.offsetX + rdx, offsetY: sp.collar.offsetY + rdy } } : p;
          case "spatula": return p.spatula && sp.spatula ? { ...p, spatula: { ...p.spatula, offsetX: sp.spatula.offsetX + rdx, offsetY: sp.spatula.offsetY + rdy } } : p;
          case "head": return { ...p, head: { ...p.head, offsetX: sp.head.offsetX + rdx, offsetY: sp.head.offsetY + rdy } };
          case "hat": return p.hat && sp.hat ? { ...p, hat: { ...p.hat, offsetX: sp.hat.offsetX + rdx, offsetY: sp.hat.offsetY + rdy } } : p;
          case "leftArm": return { ...p, leftArm: { ...p.leftArm, offsetX: sp.leftArm.offsetX + rdx, offsetY: sp.leftArm.offsetY + rdy } };
          case "rightArm": return { ...p, rightArm: { ...p.rightArm, offsetX: sp.rightArm.offsetX + rdx, offsetY: sp.rightArm.offsetY + rdy } };
          case "leftHand": return { ...p, leftHand: { ...p.leftHand, offsetX: sp.leftHand.offsetX + rdx, offsetY: sp.leftHand.offsetY + rdy } };
          case "rightHand": return { ...p, rightHand: { ...p.rightHand, offsetX: sp.rightHand.offsetX + rdx, offsetY: sp.rightHand.offsetY + rdy } };
          case "crossedArms": return { ...p, crossedArms: { ...p.crossedArms, offsetX: sp.crossedArms.offsetX + rdx, offsetY: sp.crossedArms.offsetY + rdy } };
          case "eyes": return { ...p, eyes: { ...p.eyes, offsetX: sp.eyes.offsetX + rdx, offsetY: sp.eyes.offsetY + rdy } };
          case "leftBrow": return { ...p, leftBrow: { ...p.leftBrow, offsetX: sp.leftBrow.offsetX + rdx, offsetY: sp.leftBrow.offsetY + rdy } };
          case "rightBrow": return { ...p, rightBrow: { ...p.rightBrow, offsetX: sp.rightBrow.offsetX + rdx, offsetY: sp.rightBrow.offsetY + rdy } };
          case "mouth": return { ...p, mouth: { ...p.mouth, offsetX: sp.mouth.offsetX + rdx, offsetY: sp.mouth.offsetY + rdy } };
          default: return p;
        }
      });
      return;
    }

    const angle = Math.atan2(my - drag.pivotY, mx - drag.pivotX) * (180 / Math.PI);
    let delta = angle - drag.startAngle;
    while (delta > 180) delta -= 360;
    while (delta < -180) delta += 360;
    if (drag.partId !== "root") {
      const det = parentMat[0] * parentMat[3] - parentMat[1] * parentMat[2];
      if (det < 0) delta = -delta;
    }

    const baseRot = getCurrentRotation(drag.startPose, drag.partId);
    let nextRot = baseRot + delta;
    nextRot = e.shiftKey ? Math.round(nextRot / 5) * 5 : Math.round(nextRot);
    setDragHint(`${PART_LABELS[drag.partId]} · ${nextRot}° (Shift snaps 5°)`);

    onUpdatePose(drag.characterId, (p) => {
      switch (drag.partId) {
        case "root": return { ...p, rotation: nextRot };
        case "legs": return { ...p, legs: { ...p.legs, rotation: nextRot } };
        case "torso": return { ...p, torso: { ...p.torso, rotation: nextRot } };
        case "collar": return p.collar ? { ...p, collar: { ...p.collar, rotation: nextRot } } : p;
        case "spatula": return p.spatula ? { ...p, spatula: { ...p.spatula, rotation: nextRot } } : p;
        case "head": return { ...p, head: { ...p.head, rotation: nextRot } };
        case "hat": return p.hat ? { ...p, hat: { ...p.hat, rotation: nextRot } } : p;
        case "leftArm": return { ...p, leftArm: { ...p.leftArm, rotation: nextRot } };
        case "rightArm": return { ...p, rightArm: { ...p.rightArm, rotation: nextRot } };
        case "leftHand": return { ...p, leftHand: { ...p.leftHand, rotation: nextRot } };
        case "rightHand": return { ...p, rightHand: { ...p.rightHand, rotation: nextRot } };
        case "crossedArms": return { ...p, crossedArms: { ...p.crossedArms, rotation: nextRot } };
        case "eyes": return { ...p, eyes: { ...p.eyes, rotation: nextRot } };
        case "leftBrow": return { ...p, leftBrow: { ...p.leftBrow, rotation: nextRot } };
        case "rightBrow": return { ...p, rightBrow: { ...p.rightBrow, rotation: nextRot } };
        case "mouth": return { ...p, mouth: { ...p.mouth, rotation: nextRot } };
        default: return p;
      }
    });
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (dragRef.current) {
      try {
        canvasRef.current?.releasePointerCapture(e.pointerId);
      } catch {
        // Ignore if not captured
      }
      dragRef.current = null;
      setIsDraggingGizmo(false);
      setDragHint(null);
    }
  };

  const cursorClass = dragRef.current
    ? "cursor-grabbing"
    : rigMode === "pan"
    ? "cursor-grab"
    : hoveredJoint
    ? rigMode === "rotate"
      ? "cursor-grab"
      : rigMode === "move" || hoveredJoint.kind === "root" || hoveredJoint.kind === "face"
      ? "cursor-move"
      : rigMode === "pivot"
      ? "cursor-crosshair"
      : "cursor-grab"
    : rigMode === "move" && backdrop === "custom" && customBackdropImage
    ? "cursor-move"
    : rigMode === "rotate"
    ? "cursor-grab"
    : zoom > 1.01
    ? "cursor-grab"
    : "cursor-default";

  return (
    <div className="flex-1 flex flex-col min-w-0 min-h-0 bg-[#ededf0]">
      <div
        ref={viewportRef}
        className="flex-1 min-h-0 relative overflow-hidden"
      >
        <canvas
          ref={canvasRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          onPointerLeave={() => {
            if (!dragRef.current && hoveredJoint) setHoveredJoint(null);
          }}
          onDoubleClick={(e) => {
            if (isPlaying || !onEditCustomAsset) return;
            const [rawX, rawY] = toRawCanvasCoords(e);
            const [mx, my] = rawToStage(rawX, rawY);
            const hitProp = hitTestPropInstances(currentFrame.props, customAssets, mx, my);
            if (hitProp) {
              onSelectProp?.(hitProp.id);
              onEditCustomAsset(hitProp.assetId);
            }
          }}
          onAuxClick={(e) => {
            if (e.button === 1) e.preventDefault();
          }}
          className={`block w-full h-full select-none touch-none ${cursorClass}`}
        />

        {(dragHint || (hoveredJoint && showPivots && !isPlaying && rigMode !== "pan")) && (
          <div className="pointer-events-none absolute top-3 left-3 px-2.5 py-1 rounded-md bg-neutral-950/90 text-[11px] font-medium text-white">
            {dragHint ??
              `${hoveredJoint?.label} · ${
                rigMode === "rotate"
                  ? "Drag to rotate"
                  : rigMode === "pivot" && hoveredJoint?.kind === "pivot"
                  ? "Drag to move pivot"
                  : rigMode === "move" || hoveredJoint?.kind !== "pivot"
                  ? "Drag to move"
                  : "Drag to rotate"
              }`}
          </div>
        )}
      </div>

      {/* Stage Toolbar — grouped into Tools, Guides, Quick Pose, View & History */}
      <div className="shrink-0 h-11 px-4 flex items-center justify-between gap-3 border-t border-neutral-200 bg-white overflow-x-auto">
        <div className="flex items-center gap-2 shrink-0">
          {/* Transform Tools */}
          <div className="flex items-center gap-0.5 p-0.5 h-7 rounded-md bg-neutral-100 border border-neutral-200">
            {(
              [
                { id: "pose", label: "Pose", icon: Bone, tip: "Rotate joints around pivots (1)" },
                { id: "move", label: "Move", icon: Move, tip: "Drag parts or background freely (2)" },
                { id: "rotate", label: "Rotate", icon: RotateCw, tip: "Rotate any selected part (3)" },
                { id: "pivot", label: "Pivot", icon: Crosshair, tip: "Move hinge origins (4)" },
                { id: "pan", label: "Pan", icon: Hand, tip: "Pan stage (5 or Alt+Drag)" },
              ] as const
            ).map((tool) => {
              const Icon = tool.icon;
              const active = rigMode === tool.id;
              return (
                <button
                  key={tool.id}
                  type="button"
                  onClick={() => onChangeRigMode(tool.id)}
                  className={`inline-flex items-center gap-1 h-full px-2 rounded text-[11px] font-medium transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? "bg-neutral-950 text-white"
                      : "text-neutral-600 hover:text-neutral-950"
                  }`}
                  title={tool.tip}
                >
                  <Icon className="w-3 h-3" /> {tool.label}
                </button>
              );
            })}
          </div>

          <span className="h-4 w-px bg-neutral-200 shrink-0" aria-hidden="true" />

          {/* Stage Guides & Reference */}
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={onTogglePivots}
              className={`inline-flex items-center h-7 px-2.5 rounded-md text-[11px] font-medium transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer border ${
                showPivots
                  ? "bg-neutral-950 text-white border-neutral-950"
                  : "bg-white text-neutral-600 border-neutral-200 hover:text-neutral-950 hover:border-neutral-400"
              }`}
              title="Show or hide handles (P)"
            >
              Handles
            </button>

            {showPivots && rigMode !== "pivot" && rigMode !== "pan" && (
              <div
                className="flex items-center gap-0.5 p-0.5 h-7 rounded-md bg-neutral-100 border border-neutral-200 shrink-0"
                title="Filter which rig handles are shown on the canvas"
              >
                {(
                  [
                    { id: "all", label: "All" },
                    { id: "body", label: "Body" },
                    { id: "face", label: "Face" },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setHandleFilter(f.id)}
                    className={`h-full px-1.5 rounded text-[10px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                      handleFilter === f.id
                        ? "bg-white text-neutral-950 shadow-2xs"
                        : "text-neutral-500 hover:text-neutral-950"
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            )}

            <button
              type="button"
              onClick={onToggleOnionSkin}
              className={`inline-flex items-center gap-1 h-7 px-2.5 rounded-md text-[11px] font-medium transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer border ${
                onionSkin.enabled
                  ? "bg-neutral-950 text-white border-neutral-950"
                  : "bg-white text-neutral-600 border-neutral-200 hover:text-neutral-950 hover:border-neutral-400"
              }`}
              title="Toggle onion skinning (O)"
            >
              <Layers className="w-3 h-3" />
              Onion
            </button>

            {hasRefVideo && onToggleRefVideoVisible && (
              <div className="inline-flex items-center rounded-md border border-neutral-200 overflow-hidden h-7 shrink-0 divide-x divide-neutral-200">
                <button
                  type="button"
                  onClick={onToggleRefVideoVisible}
                  className={`inline-flex items-center gap-1 h-full px-2.5 text-[11px] font-medium transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer ${
                    refVideoSettings?.visible
                      ? "bg-neutral-950 text-white"
                      : "bg-white text-neutral-600 hover:text-neutral-950"
                  }`}
                  title="Show or hide imported reference video"
                >
                  <Film className="w-3 h-3" />
                  Video
                </button>
                {onToggleRefVideoInvert && (
                  <button
                    type="button"
                    onClick={onToggleRefVideoInvert}
                    className={`inline-flex items-center justify-center h-full px-2 transition-colors duration-150 cursor-pointer ${
                      refVideoSettings?.invertColors
                        ? "bg-neutral-950 text-white"
                        : "bg-white text-neutral-500 hover:text-neutral-950 hover:bg-neutral-50"
                    }`}
                    title={
                      refVideoSettings?.invertColors
                        ? "Video colors inverted (click to restore)"
                        : "Invert reference video colors"
                    }
                    aria-label="Invert reference video colors"
                  >
                    <Contrast className="w-3 h-3" />
                  </button>
                )}
              </div>
            )}
          </div>

          <span className="h-4 w-px bg-neutral-200 shrink-0" aria-hidden="true" />

          {/* Quick Pose Actions */}
          <div className="inline-flex items-center h-7 rounded-md border border-neutral-200 bg-white overflow-hidden divide-x divide-neutral-200 shrink-0">
            <button
              type="button"
              onClick={onToggleShadow}
              className={`inline-flex items-center justify-center w-7 h-full transition-colors duration-150 cursor-pointer ${
                selectedChar?.pose.showPaperShadow
                  ? "bg-neutral-950 text-white"
                  : "bg-white text-neutral-600 hover:text-neutral-950 hover:bg-neutral-100"
              }`}
              title="Toggle character shadows"
              aria-label="Toggle character shadows"
            >
              <SunMedium className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={onFlipCharacter}
              className="inline-flex items-center justify-center w-7 h-full bg-white text-neutral-600 hover:text-neutral-950 hover:bg-neutral-100 transition-colors duration-150 cursor-pointer"
              title="Mirror character horizontally"
              aria-label="Mirror character horizontally"
            >
              <FlipHorizontal2 className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={onResetPose}
              className="inline-flex items-center justify-center w-7 h-full bg-white text-neutral-600 hover:text-neutral-950 hover:bg-neutral-100 transition-colors duration-150 cursor-pointer"
              title="Reset character to default front pose"
              aria-label="Reset pose"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* View & History */}
        <div className="flex items-center gap-2 shrink-0">
          <div className="inline-flex items-center h-7 rounded-md border border-neutral-200 bg-white overflow-hidden divide-x divide-neutral-200">
            <button
              type="button"
              onClick={() => stepZoom(1 / 1.25)}
              className="h-full px-1.5 text-neutral-600 hover:text-neutral-950 hover:bg-neutral-100 cursor-pointer transition-colors duration-150"
              title="Zoom out"
              aria-label="Zoom out"
            >
              <ZoomOut className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={resetView}
              className="font-mono-num h-full text-[11px] font-medium text-neutral-900 px-2 min-w-[44px] text-center hover:bg-neutral-100 cursor-pointer transition-colors duration-150"
              title="Reset zoom & pan to 100%"
            >
              {Math.round(zoom * 100)}%
            </button>
            <button
              type="button"
              onClick={() => stepZoom(1.25)}
              className="h-full px-1.5 text-neutral-600 hover:text-neutral-950 hover:bg-neutral-100 cursor-pointer transition-colors duration-150"
              title="Zoom in"
              aria-label="Zoom in"
            >
              <ZoomIn className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={resetView}
              className="h-full px-1.5 text-neutral-600 hover:text-neutral-950 hover:bg-neutral-100 cursor-pointer transition-colors duration-150"
              title="Fit stage to view"
              aria-label="Fit stage to view"
            >
              <Maximize2 className="w-3 h-3" />
            </button>
          </div>

          <select
            id="stage-backdrop"
            aria-label="Stage backdrop"
            value={
              backdrop === "custom-asset" && customBackdropAssetId
                ? `asset:${customBackdropAssetId}`
                : backdrop
            }
            onChange={(e) => {
              const v = e.target.value;
              if (v.startsWith("asset:") && onSelectCustomBackdropAsset) {
                onSelectCustomBackdropAsset(v.slice(6));
              } else {
                onChangeBackdrop(v as BackdropId);
              }
            }}
            className="h-7 bg-white text-neutral-900 font-medium text-[11px] px-2 rounded-md border border-neutral-200 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-neutral-950 cursor-pointer"
          >
            {BACKDROP_OPTIONS.map((b) => (
              <option key={b.id} value={b.id}>
                {b.label}
              </option>
            ))}
            {customAssets
              .filter((a) => a.kind === "background")
              .map((a) => (
                <option key={a.id} value={`asset:${a.id}`}>
                  {a.name}
                </option>
              ))}
            {customBackdropImage && <option value="custom">Custom Image</option>}
          </select>

          <span className="h-4 w-px bg-neutral-200 shrink-0" aria-hidden="true" />

          <div className="inline-flex items-center h-7 rounded-md border border-neutral-200 bg-white overflow-hidden divide-x divide-neutral-200">
            <button
              type="button"
              onClick={onUndo}
              disabled={!canUndo}
              className="inline-flex items-center justify-center w-7 h-full bg-white text-neutral-700 hover:text-neutral-950 hover:bg-neutral-100 disabled:opacity-30 disabled:pointer-events-none transition-colors duration-150 cursor-pointer"
              title={undoLabel ? `Undo: ${undoLabel} (Ctrl+Z)` : "Undo (Ctrl+Z)"}
              aria-label={undoLabel ? `Undo: ${undoLabel}` : "Undo"}
            >
              <Undo2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={onRedo}
              disabled={!canRedo}
              className="inline-flex items-center justify-center w-7 h-full bg-white text-neutral-700 hover:text-neutral-950 hover:bg-neutral-100 disabled:opacity-30 disabled:pointer-events-none transition-colors duration-150 cursor-pointer"
              title={redoLabel ? `Redo: ${redoLabel} (Ctrl+Y)` : "Redo (Ctrl+Y)"}
              aria-label={redoLabel ? `Redo: ${redoLabel}` : "Redo"}
            >
              <Redo2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
