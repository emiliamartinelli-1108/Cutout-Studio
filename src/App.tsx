import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import { AssetEditorModal } from "./components/AssetEditorModal";
import { AutoAnimateModal } from "./components/AutoAnimateModal";
import { ExportModal } from "./components/ExportModal";
import { PartInspector } from "./components/PartInspector";
import { ProjectsModal } from "./components/ProjectsModal";
import { ShortcutsModal } from "./components/ShortcutsModal";
import { StageViewport } from "./components/StageViewport";
import { StudioHeader } from "./components/StudioHeader";
import { TimelinePanel } from "./components/TimelinePanel";
import { TweenModal } from "./components/TweenModal";
import {
  applyEasing,
  cloneFrame,
  clonePose,
  createDefaultPose,
  createPoseForCharacter,
  createStarterFrames,
  getPresetsForCharacter,
  interpolateCamera,
  interpolatePose,
  uid,
} from "./engine/poseDefaults";
import {
  applyAutoBlinkToFrames,
  applyCustomPresetToPose,
  createCustomPosePreset,
  getPosePartTransform,
  loadCustomPosePresets,
  type MultiFramePartShiftOptions,
  offsetCharacterPartsAcrossFrames,
  saveCustomPosePresets,
  setPosePartTransform,
} from "./engine/poseActions";
import { spriteAtlas } from "./engine/spriteAtlas";
import { renderFrameToCanvas, triggerBlobDownload } from "./engine/exporter";
import {
  computeWaveformPeaks,
  decodeAudioFromArrayBuffer,
  decodeAudioFromDataUrl,
  fileToDataUrl,
  getAudioContext,
  playScrubSnippet,
} from "./engine/audioEngine";
import { exportProjectZipBundle, importProjectZipBundle } from "./engine/bundleStorage";
import {
  createBlankCustomAsset,
  createPropInstanceFromAsset,
  duplicateCustomAsset,
  invalidateAssetCache,
  loadCustomAssetsLibrary,
  mergeCustomAssets,
  saveCustomAssetsLibrary,
} from "./engine/customAssets";
import {
  findMediaByName,
  loadMediaFile,
  saveMediaFile,
  saveProjectRecord,
  type SavedProjectRecord,
  type StoredMediaRecord,
} from "./engine/mediaStorage";
import { FRONT_REF, RIG_UNIT } from "./engine/characterRenderer";
import { STAN_FRONT_REF, STAN_RIG_UNIT } from "./engine/stanRig";
import { KYLE_FRONT_REF, KYLE_RIG_UNIT } from "./engine/kyleRig";
import { KENNY_FRONT_REF, KENNY_RIG_UNIT } from "./engine/kennyRig";
import { CHEF_FRONT_REF, CHEF_RIG_UNIT } from "./engine/chefRig";
import {
  type AnimationFrame,
  type AssetQualityPresetId,
  type AudioTrackData,
  type BackdropId,
  type BackdropTransform,
  type CameraSettings,
  CHARACTER_FULL_NAMES,
  type CharacterId,
  type CharacterInstance,
  type CharacterPose,
  type CustomAsset,
  type CustomAssetKind,
  type CustomPosePreset,
  getAssetQualityPreset,
  getAssetRenderDimensions,
  DEFAULT_BACKDROP_TRANSFORM,
  DEFAULT_CAMERA,
  DEFAULT_LIGHTING,
  DEFAULT_REF_VIDEO_SETTINGS,
  DEFAULT_SHADOW_PARTS,
  type EasingId,
  LIGHTING_PRESETS,
  type LightingSettings,
  normalizeCharacterDisplayName,
  type OnionSkinSettings,
  OUTLINE_REFS,
  type OutlineRefId,
  PART_LABELS,
  type PartId,
  type PartTransform,
  type PlaybackClockState,
  type PropInstance,
  type ReferenceVideoSettings,
  resolveMediaTrim,
  type RigMode,
  type ShadowPartId,
  STAGE_HEIGHT,
  STAGE_WIDTH,
  type StudioProject,
} from "./types/studio";

const STORAGE_KEY = "cutout_studio_project_v9";
const LAYOUT_STORAGE_KEY = "cutout_studio_layout_v1";

const DEFAULT_INSPECTOR_WIDTH = 324;
const MIN_INSPECTOR_WIDTH = 260;
const MAX_INSPECTOR_WIDTH = 560;
const DEFAULT_TIMELINE_HEIGHT = 230;
const MIN_TIMELINE_HEIGHT = 128;
const MAX_TIMELINE_HEIGHT = 440;

interface PanelLayout {
  inspectorWidth: number;
  inspectorCollapsed: boolean;
  timelineHeight: number;
  timelineCollapsed: boolean;
}

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, Math.round(n)));
}

function loadPanelLayout(): PanelLayout {
  const fallback: PanelLayout = {
    inspectorWidth: DEFAULT_INSPECTOR_WIDTH,
    inspectorCollapsed: false,
    timelineHeight: DEFAULT_TIMELINE_HEIGHT,
    timelineCollapsed: false,
  };
  try {
    const raw = localStorage.getItem(LAYOUT_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<PanelLayout>;
    return {
      inspectorWidth:
        typeof parsed.inspectorWidth === "number"
          ? clamp(parsed.inspectorWidth, MIN_INSPECTOR_WIDTH, MAX_INSPECTOR_WIDTH)
          : fallback.inspectorWidth,
      inspectorCollapsed: Boolean(parsed.inspectorCollapsed),
      timelineHeight:
        typeof parsed.timelineHeight === "number"
          ? clamp(parsed.timelineHeight, MIN_TIMELINE_HEIGHT, MAX_TIMELINE_HEIGHT)
          : fallback.timelineHeight,
      timelineCollapsed: Boolean(parsed.timelineCollapsed),
    };
  } catch {
    return fallback;
  }
}

function sanitizeBackdrop(id: unknown): BackdropId {
  if (
    id === "paper-white" ||
    id === "green-screen" ||
    id === "custom" ||
    id === "custom-asset"
  ) {
    return id;
  }
  return "paper-white";
}

function normalizeFramesCharacterNames(frames: AnimationFrame[]): AnimationFrame[] {
  return frames.map((f) => ({
    ...f,
    characters: f.characters.map((c) => {
      const normalized = normalizeCharacterDisplayName(c.name);
      return normalized === c.name ? c : { ...c, name: normalized };
    }),
  }));
}

function createInitialProject(): StudioProject {
  return {
    name: "Eric Cartman Test",
    fps: 8,
    stageWidth: STAGE_WIDTH,
    stageHeight: STAGE_HEIGHT,
    backdrop: "paper-white",
    customBackdropUrl: null,
    customBackdropTransform: { ...DEFAULT_BACKDROP_TRANSFORM },
    lighting: { ...DEFAULT_LIGHTING },
    frames: createStarterFrames(),
  };
}

function loadSavedProject(): StudioProject {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createInitialProject();
    const parsed = JSON.parse(raw) as StudioProject;
    if (!parsed || !Array.isArray(parsed.frames) || parsed.frames.length === 0) {
      return createInitialProject();
    }
    return {
      ...parsed,
      backdrop: sanitizeBackdrop(parsed.backdrop),
      customBackdropAssetId: parsed.customBackdropAssetId ?? null,
      customAssets: mergeCustomAssets(loadCustomAssetsLibrary(), parsed.customAssets),
      customBackdropTransform: {
        ...DEFAULT_BACKDROP_TRANSFORM,
        ...(parsed.customBackdropTransform ?? {}),
      },
      lighting: { ...DEFAULT_LIGHTING, ...(parsed.lighting ?? {}) },
      frames: normalizeFramesCharacterNames(parsed.frames),
    };
  } catch {
    return createInitialProject();
  }
}

export default function App() {
  const [atlasReady, setAtlasReady] = useState(false);
  const [atlasError, setAtlasError] = useState<string | null>(null);

  const [initialProject] = useState<StudioProject>(() => loadSavedProject());
  const [project, setProject] = useState<StudioProject>(initialProject);
  const [currentFrameIndex, setCurrentFrameIndex] = useState(0);
  const [selectedCharacterId, setSelectedCharacterId] = useState<string | null>(
    () => initialProject.frames[0]?.characters[0]?.id ?? null
  );
  const [selectedPart, setSelectedPart] = useState<PartId>("rightArm");

  const [showPivots, setShowPivots] = useState(true);
  const [rigMode, setRigMode] = useState<RigMode>("pose");
  const [showOutlineRef, setShowOutlineRef] = useState(false);
  const [outlineRefId, setOutlineRefId] = useState<OutlineRefId>("front");
  const [outlineOpacity, setOutlineOpacity] = useState(0.55);
  const [isPlaying, setIsPlaying] = useState(false);
  const [loop, setLoop] = useState(true);
  const [onionSkin, setOnionSkin] = useState<OnionSkinSettings>({
    enabled: true,
    prevCount: 1,
    nextCount: 1,
    opacity: 0.35,
    tintEnabled: true,
  });

  const [exportOpen, setExportOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [tweenOpen, setTweenOpen] = useState(false);
  const [autoAnimateOpen, setAutoAnimateOpen] = useState(false);
  const [projectsModalOpen, setProjectsModalOpen] = useState(false);
  const [projectsModalTab, setProjectsModalTab] = useState<"projects" | "storage">("projects");
  const [selectedFrameIndices, setSelectedFrameIndices] = useState<number[]>([0]);
  const [copiedPose, setCopiedPose] = useState<CharacterPose | null>(null);
  const [copiedPart, setCopiedPart] = useState<PartTransform | null>(null);
  const [customPresets, setCustomPresets] = useState<CustomPosePreset[]>(() => loadCustomPosePresets());
  const [customAssets, setCustomAssets] = useState<CustomAsset[]>(() =>
    mergeCustomAssets(loadCustomAssetsLibrary(), initialProject.customAssets)
  );
  const [selectedPropId, setSelectedPropId] = useState<string | null>(null);
  const [assetEditor, setAssetEditor] = useState<{
    open: boolean;
    asset: CustomAsset | null;
    isNew: boolean;
  }>({ open: false, asset: null, isNew: false });
  const [audioScrubEnabled, setAudioScrubEnabled] = useState(true);
  const [customBackdropImage, setCustomBackdropImage] =
    useState<HTMLImageElement | null>(null);

  const [history, setHistory] = useState<{ project: StudioProject; label: string }[]>([]);
  const [future, setFuture] = useState<{ project: StudioProject; label: string }[]>([]);
  const [toast, setToast] = useState<string | null>(null);
  const [audioBuffer, setAudioBuffer] = useState<AudioBuffer | null>(null);
  const [waveformPeaks, setWaveformPeaks] = useState<number[]>([]);
  const [refVideoFile, setRefVideoFile] = useState<File | null>(null);
  const [refVideoUrl, setRefVideoUrl] = useState<string | null>(null);
  const [refVideoMeta, setRefVideoMeta] = useState<{ name: string; durationSec: number } | null>(null);
  const [refVideoSettings, setRefVideoSettings] = useState<ReferenceVideoSettings>(
    () => ({
      ...DEFAULT_REF_VIDEO_SETTINGS,
      ...(initialProject.referenceVideo?.settings ?? {}),
    })
  );
  const [layout, setLayout] = useState<PanelLayout>(() => loadPanelLayout());
  const jsonInputRef = useRef<HTMLInputElement | null>(null);
  const [videoEl, setVideoEl] = useState<HTMLVideoElement | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const audioSourceRef = useRef<AudioBufferSourceNode | null>(null);
  const audioGainRef = useRef<GainNode | null>(null);
  const loadedAudioUrlRef = useRef<string | null>(null);
  const mediaRestoreSeqRef = useRef(0);
  const didInitialRestoreRef = useRef(false);
  const currentFrameIndexRef = useRef(currentFrameIndex);
  currentFrameIndexRef.current = currentFrameIndex;
  const audioMetaRef = useRef(project.audio);
  audioMetaRef.current = project.audio;
  const refVideoMetaRef = useRef(project.referenceVideo ?? null);
  refVideoMetaRef.current = project.referenceVideo ?? null;
  const refVideoSettingsRef = useRef(refVideoSettings);
  refVideoSettingsRef.current = refVideoSettings;
  const playbackClockRef = useRef<PlaybackClockState>({
    active: false,
    animSec: 0,
    startAnimSec: 0,
    perfAnchorMs: 0,
    audioStartCtxSec: null,
    usesAudioClock: false,
  });

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 2600);
  }, []);

  // Load sprite sheets once
  useEffect(() => {
    let active = true;
    spriteAtlas
      .loadAll()
      .then(() => {
        if (active) setAtlasReady(true);
      })
      .catch((err) => {
        if (active) {
          setAtlasError(
            err instanceof Error ? err.message : "Could not load sprite sheets."
          );
        }
      });
    return () => {
      active = false;
    };
  }, []);

  // Load custom backdrop image if persisted
  useEffect(() => {
    if (!project.customBackdropUrl) {
      setCustomBackdropImage(null);
      return;
    }
    const img = new Image();
    img.onload = () => setCustomBackdropImage(img);
    img.src = project.customBackdropUrl;
  }, [project.customBackdropUrl]);

  // Revoke object URL when reference video is replaced or unmounted
  useEffect(() => {
    return () => {
      if (refVideoUrl) URL.revokeObjectURL(refVideoUrl);
    };
  }, [refVideoUrl]);

  // Decode persisted audio dataUrl if no IndexedDB storageId is attached
  useEffect(() => {
    const audio = project.audio;
    if (!audio) {
      loadedAudioUrlRef.current = null;
      setAudioBuffer(null);
      setWaveformPeaks([]);
      return;
    }
    if (audio.storageId) return;
    const dataUrl = audio.dataUrl ?? null;
    if (!dataUrl) return;
    if (loadedAudioUrlRef.current === dataUrl) return;
    let active = true;
    loadedAudioUrlRef.current = dataUrl;
    decodeAudioFromDataUrl(dataUrl)
      .then((buf) => {
        if (!active) return;
        setAudioBuffer(buf);
        setWaveformPeaks(computeWaveformPeaks(buf, 180));
      })
      .catch(() => {
        if (!active) return;
        loadedAudioUrlRef.current = null;
        setAudioBuffer(null);
        setWaveformPeaks([]);
      });
    return () => {
      active = false;
    };
  }, [project.audio]);

  // Autosave to localStorage (debounced)
  useEffect(() => {
    const id = window.setTimeout(() => {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(project));
      } catch {
        // Ignore storage quota errors (e.g. very large custom background)
      }
    }, 500);
    return () => window.clearTimeout(id);
  }, [project]);

  // Persist panel layout preferences
  useEffect(() => {
    try {
      localStorage.setItem(LAYOUT_STORAGE_KEY, JSON.stringify(layout));
    } catch {
      // Ignore storage quota errors
    }
  }, [layout]);

  // Persist custom vector assets library separately so assets stay available across projects
  useEffect(() => {
    saveCustomAssetsLibrary(customAssets);
  }, [customAssets]);

  // Keep selectedCharacterId valid when changing frames
  const currentFrame = project.frames[currentFrameIndex] ?? project.frames[0];
  useEffect(() => {
    if (!currentFrame) return;
    if (!currentFrame.characters.some((c) => c.id === selectedCharacterId)) {
      setSelectedCharacterId(currentFrame.characters[0]?.id ?? null);
    }
    if (
      selectedPropId &&
      !(currentFrame.props ?? []).some((p) => p.id === selectedPropId)
    ) {
      setSelectedPropId(null);
    }
  }, [currentFrame, selectedCharacterId, selectedPropId]);

  const selectedCharacter =
    currentFrame?.characters.find((c) => c.id === selectedCharacterId) ??
    currentFrame?.characters[0] ??
    null;

  // History helpers with descriptive Undo / Redo labels
  const commitHistory = useCallback(
    (label = "Edit") => {
      setHistory((prev) => [
        ...prev.slice(-39),
        { project: JSON.parse(JSON.stringify(project)), label },
      ]);
      setFuture([]);
    },
    [project]
  );

  const handleUndo = useCallback(() => {
    setHistory((prev) => {
      if (prev.length === 0) return prev;
      const last = prev[prev.length - 1];
      setFuture((f) => [
        { project: JSON.parse(JSON.stringify(project)), label: last.label },
        ...f.slice(0, 39),
      ]);
      setProject(last.project);
      setCurrentFrameIndex((idx) => Math.min(idx, last.project.frames.length - 1));
      setSelectedFrameIndices((sel) =>
        sel.filter((i) => i < last.project.frames.length)
      );
      showToast(`Undid: ${last.label}`);
      return prev.slice(0, -1);
    });
  }, [project, showToast]);

  const handleRedo = useCallback(() => {
    setFuture((prev) => {
      if (prev.length === 0) return prev;
      const next = prev[0];
      setHistory((h) => [
        ...h.slice(-39),
        { project: JSON.parse(JSON.stringify(project)), label: next.label },
      ]);
      setProject(next.project);
      setCurrentFrameIndex((idx) => Math.min(idx, next.project.frames.length - 1));
      setSelectedFrameIndices((sel) =>
        sel.filter((i) => i < next.project.frames.length)
      );
      showToast(`Redid: ${next.label}`);
      return prev.slice(1);
    });
  }, [project, showToast]);

  const stopAudioSource = useCallback(() => {
    const src = audioSourceRef.current;
    if (src) {
      try {
        src.stop();
      } catch {
        // Ignore if already stopped
      }
      try {
        src.disconnect();
      } catch {
        // Ignore
      }
      audioSourceRef.current = null;
    }
  }, []);

  const startSyncedAudio = useCallback(
    (frameIndex: number): number | null => {
      stopAudioSource();
      const audioMeta = audioMetaRef.current;
      if (!audioMeta || !audioBuffer) return null;

      const ctx = getAudioContext();
      if (ctx.state === "suspended") {
        ctx.resume().catch(() => {});
      }

      const slotsBefore = project.frames
        .slice(0, frameIndex)
        .reduce((sum, f) => sum + Math.max(1, f.durationMultiplier), 0);
      const animTimeSec = slotsBefore / Math.max(1, project.fps);
      const trim = resolveMediaTrim(
        audioBuffer.duration,
        audioMeta.trimStartSec,
        audioMeta.trimEndSec
      );
      const relTime = animTimeSec - audioMeta.offsetSec;

      if (trim.length <= 0 || relTime >= trim.length) return null;

      const src = ctx.createBufferSource();
      src.buffer = audioBuffer;
      const gain = ctx.createGain();
      gain.gain.value = audioMeta.muted ? 0 : audioMeta.volume;
      src.connect(gain);
      gain.connect(ctx.destination);

      const startAt = ctx.currentTime;
      if (relTime >= 0) {
        src.start(startAt, trim.start + relTime, trim.length - relTime);
      } else {
        src.start(startAt + Math.abs(relTime), trim.start, trim.length);
      }

      audioSourceRef.current = src;
      audioGainRef.current = gain;
      return startAt;
    },
    [audioBuffer, project.fps, project.frames, stopAudioSource]
  );

  // Live volume / mute update without restarting audio
  useEffect(() => {
    if (audioGainRef.current) {
      const audioMeta = project.audio;
      audioGainRef.current.gain.value =
        !audioMeta || audioMeta.muted ? 0 : audioMeta.volume;
    }
  }, [project.audio]);

  // Cleanup audio on unmount
  useEffect(() => {
    return () => {
      stopAudioSource();
    };
  }, [stopAudioSource]);

  // Frame-accurate rAF playback clock (awaits AudioContext resume so audio, video reference & frames start locked)
  useEffect(() => {
    if (!isPlaying || project.frames.length === 0) {
      playbackClockRef.current.active = false;
      stopAudioSource();
      return;
    }

    const safeFps = Math.max(1, project.fps);
    const frameStarts: number[] = [];
    let accSlots = 0;
    for (const f of project.frames) {
      frameStarts.push(accSlots / safeFps);
      accSlots += Math.max(1, f.durationMultiplier);
    }
    const totalSec = Math.max(0.01, accSlots / safeFps);

    let lastIdx = Math.min(currentFrameIndexRef.current, project.frames.length - 1);
    let startAnimSec = frameStarts[lastIdx] ?? 0;
    let perfStartMs = performance.now();
    let audioStartSec: number | null = null;
    let usesAudioClock = false;
    let rafId = 0;
    let cancelled = false;

    const beginSyncedLoop = () => {
      if (cancelled) return;
      audioStartSec = startSyncedAudio(lastIdx);
      perfStartMs = performance.now();
      const ctx = audioStartSec !== null ? getAudioContext() : null;
      usesAudioClock = Boolean(
        audioStartSec !== null && audioSourceRef.current && ctx?.state === "running"
      );
      playbackClockRef.current = {
        active: true,
        animSec: startAnimSec,
        startAnimSec,
        perfAnchorMs: perfStartMs,
        audioStartCtxSec: audioStartSec,
        usesAudioClock,
      };

      const tick = () => {
        if (cancelled) return;
        let elapsedSec: number;
        if (audioStartSec !== null && audioSourceRef.current) {
          const actx = getAudioContext();
          if (actx.state === "running") {
            elapsedSec = Math.max(0, actx.currentTime - audioStartSec);
            usesAudioClock = true;
          } else {
            elapsedSec = Math.max(0, (performance.now() - perfStartMs) / 1000);
            usesAudioClock = false;
          }
        } else {
          elapsedSec = Math.max(0, (performance.now() - perfStartMs) / 1000);
          usesAudioClock = false;
        }

        let targetSec = startAnimSec + elapsedSec;
        if (targetSec >= totalSec) {
          if (loop) {
            startAnimSec = 0;
            perfStartMs = performance.now();
            audioStartSec = startSyncedAudio(0);
            const rctx = audioStartSec !== null ? getAudioContext() : null;
            usesAudioClock = Boolean(
              audioStartSec !== null && audioSourceRef.current && rctx?.state === "running"
            );
            targetSec = 0;
            playbackClockRef.current = {
              active: true,
              animSec: 0,
              startAnimSec: 0,
              perfAnchorMs: perfStartMs,
              audioStartCtxSec: audioStartSec,
              usesAudioClock,
            };
          } else {
            playbackClockRef.current.active = false;
            stopAudioSource();
            setIsPlaying(false);
            return;
          }
        } else {
          playbackClockRef.current.animSec = targetSec;
          playbackClockRef.current.startAnimSec = startAnimSec;
          playbackClockRef.current.perfAnchorMs = perfStartMs;
          playbackClockRef.current.audioStartCtxSec = audioStartSec;
          playbackClockRef.current.usesAudioClock = usesAudioClock;
        }

        // Map continuous elapsed time to exact frame index respecting hold multipliers
        let nextIdx = 0;
        for (let i = 0; i < frameStarts.length; i++) {
          if (targetSec >= frameStarts[i]) nextIdx = i;
          else break;
        }

        if (nextIdx !== lastIdx) {
          lastIdx = nextIdx;
          setCurrentFrameIndex(nextIdx);
        }

        rafId = window.requestAnimationFrame(tick);
      };

      rafId = window.requestAnimationFrame(tick);
    };

    const audioMeta = audioMetaRef.current;
    if (audioMeta && audioBuffer) {
      const ctx = getAudioContext();
      if (ctx.state === "suspended") {
        void ctx
          .resume()
          .catch(() => {})
          .finally(() => {
            if (!cancelled) beginSyncedLoop();
          });
      } else {
        beginSyncedLoop();
      }
    } else {
      beginSyncedLoop();
    }

    const audioSyncKey = `${project.audio?.offsetSec ?? 0}|${project.audio?.trimStartSec ?? 0}|${project.audio?.trimEndSec ?? 0}`;
    void audioSyncKey;
    return () => {
      cancelled = true;
      playbackClockRef.current.active = false;
      window.cancelAnimationFrame(rafId);
      stopAudioSource();
    };
  }, [
    isPlaying,
    audioBuffer,
    project.frames,
    project.fps,
    project.audio?.offsetSec,
    project.audio?.trimStartSec,
    project.audio?.trimEndSec,
    loop,
    startSyncedAudio,
    stopAudioSource,
  ]);

  const handleUpdatePose = useCallback(
    (
      characterId: string,
      updater: (prev: CharacterPose) => CharacterPose,
      shouldCommit = false,
      actionLabel = "Pose Change"
    ) => {
      if (shouldCommit) commitHistory(actionLabel);
      setProject((prev) => {
        const frames = prev.frames.map((frame, fIdx) => {
          if (fIdx !== currentFrameIndex) return frame;
          return {
            ...frame,
            characters: frame.characters.map((ch) =>
              ch.id === characterId ? { ...ch, pose: updater(ch.pose) } : ch
            ),
          };
        });
        return { ...prev, frames };
      });
    },
    [commitHistory, currentFrameIndex]
  );

  const handleApplyPreset = useCallback(
    (presetId: string) => {
      if (!selectedCharacter) return;
      const presets = getPresetsForCharacter(selectedCharacter.characterId ?? "cartman");
      const preset = presets.find((p) => p.id === presetId);
      if (!preset) return;
      handleUpdatePose(selectedCharacter.id, preset.apply, true, `Apply ${preset.label} Pose`);
      if (presetId in OUTLINE_REFS) {
        setOutlineRefId(presetId as OutlineRefId);
      }
    },
    [handleUpdatePose, selectedCharacter]
  );

  // Audio scrubbing snippet when stepping frames
  const scrubFrameAudio = useCallback(
    (frameIdx: number) => {
      if (!audioScrubEnabled || !audioBuffer || !project.audio || project.audio.muted) return;
      const slots = project.frames
        .slice(0, frameIdx)
        .reduce((sum, f) => sum + Math.max(1, f.durationMultiplier), 0);
      const tSec = slots / Math.max(1, project.fps);
      playScrubSnippet(
        audioBuffer,
        tSec,
        project.audio.offsetSec,
        project.audio.trimStartSec ?? 0,
        project.audio.trimEndSec,
        project.audio.volume
      );
    },
    [audioScrubEnabled, audioBuffer, project.audio, project.frames, project.fps]
  );

  const handleSelectFrame = useCallback(
    (index: number, modifiers?: { shift?: boolean; meta?: boolean }) => {
      setIsPlaying(false);
      if (modifiers?.shift) {
        const start = Math.min(currentFrameIndex, index);
        const end = Math.max(currentFrameIndex, index);
        const range: number[] = [];
        for (let i = start; i <= end; i++) range.push(i);
        setSelectedFrameIndices(range);
      } else if (modifiers?.meta) {
        setSelectedFrameIndices((prev) => {
          const exists = prev.includes(index);
          const next = exists ? prev.filter((x) => x !== index) : [...prev, index];
          return next.length > 0 ? next.sort((a, b) => a - b) : [index];
        });
      } else {
        setSelectedFrameIndices([index]);
      }
      setCurrentFrameIndex(index);
      scrubFrameAudio(index);
    },
    [currentFrameIndex, scrubFrameAudio]
  );

  const handleReorderFrames = useCallback(
    (fromIndices: number[], targetIndex: number) => {
      const uniqueSorted = Array.from(new Set(fromIndices)).sort((a, b) => a - b);
      if (uniqueSorted.length === 0) return;
      const moving = uniqueSorted.map((i) => project.frames[i]).filter(Boolean);
      if (moving.length === 0) return;
      const movingSet = new Set(uniqueSorted);
      const remaining = project.frames.filter((_, i) => !movingSet.has(i));
      let insertAt = targetIndex;
      for (const idx of uniqueSorted) {
        if (idx < targetIndex) insertAt--;
      }
      insertAt = Math.max(0, Math.min(remaining.length, insertAt));
      const nextFrames = [
        ...remaining.slice(0, insertAt),
        ...moving,
        ...remaining.slice(insertAt),
      ];
      commitHistory(uniqueSorted.length > 1 ? "Reorder Frames" : "Reorder Frame");
      setProject((prev) => ({ ...prev, frames: nextFrames }));
      setCurrentFrameIndex(insertAt);
      setSelectedFrameIndices(moving.map((_, k) => insertAt + k));
    },
    [commitHistory, project.frames]
  );

  const handleAddFrame = useCallback(() => {
    commitHistory("Add Frame");
    const base = project.frames[currentFrameIndex] ?? project.frames[0];
    const nextFrame = cloneFrame(base);
    setProject((prev) => {
      const frames = [...prev.frames];
      frames.splice(currentFrameIndex + 1, 0, nextFrame);
      return { ...prev, frames };
    });
    setCurrentFrameIndex((i) => i + 1);
    setSelectedFrameIndices([currentFrameIndex + 1]);
    setIsPlaying(false);
  }, [commitHistory, currentFrameIndex, project.frames]);

  const handleDuplicateFrame = useCallback(() => {
    const targets =
      selectedFrameIndices.length > 1
        ? [...selectedFrameIndices].sort((a, b) => a - b)
        : [currentFrameIndex];
    commitHistory(targets.length > 1 ? `Duplicate ${targets.length} Frames` : "Duplicate Frame");
    const dups = targets.map((i) => project.frames[i]).filter(Boolean).map(cloneFrame);
    const insertAt = Math.max(...targets) + 1;
    setProject((prev) => {
      const frames = [...prev.frames];
      frames.splice(insertAt, 0, ...dups);
      return { ...prev, frames };
    });
    setCurrentFrameIndex(insertAt);
    setSelectedFrameIndices(dups.map((_, k) => insertAt + k));
    showToast(dups.length > 1 ? `Duplicated ${dups.length} frames` : "Duplicated frame");
  }, [commitHistory, currentFrameIndex, project.frames, selectedFrameIndices, showToast]);

  const handleInsertTweenFrames = useCallback(
    (count: number, easing: EasingId) => {
      if (currentFrameIndex >= project.frames.length - 1) return;
      commitHistory(`Insert ${count} Tween Frame${count > 1 ? "s" : ""}`);
      const a = project.frames[currentFrameIndex];
      const b = project.frames[currentFrameIndex + 1];
      const generated: AnimationFrame[] = [];
      for (let k = 1; k <= count; k++) {
        const rawT = k / (count + 1);
        const easedT = applyEasing(rawT, easing);
        generated.push({
          id: uid("frm"),
          durationMultiplier: 1,
          camera: interpolateCamera(a.camera, b.camera, easedT),
          props: a.props ? a.props.map((p) => ({ ...p })) : undefined,
          characters: a.characters.map((ca) => {
            const cb = b.characters.find((x) => x.id === ca.id);
            return {
              id: ca.id,
              characterId: ca.characterId,
              name: ca.name,
              locked: ca.locked,
              pose: cb ? interpolatePose(ca.pose, cb.pose, rawT, easing) : clonePose(ca.pose),
            };
          }),
        });
      }
      setProject((prev) => {
        const frames = [...prev.frames];
        frames.splice(currentFrameIndex + 1, 0, ...generated);
        return { ...prev, frames };
      });
      setCurrentFrameIndex(currentFrameIndex + 1);
      setSelectedFrameIndices(generated.map((_, k) => currentFrameIndex + 1 + k));
      showToast(`Inserted ${count} ${easing} tween frame${count > 1 ? "s" : ""}`);
    },
    [commitHistory, currentFrameIndex, project.frames, showToast]
  );

  const handleDeleteFrame = useCallback(() => {
    const targets =
      selectedFrameIndices.length > 1
        ? new Set(selectedFrameIndices)
        : new Set([currentFrameIndex]);
    if (targets.size >= project.frames.length) {
      showToast("Keep at least one frame");
      return;
    }
    commitHistory(targets.size > 1 ? `Delete ${targets.size} Frames` : "Delete Frame");
    const nextFrames = project.frames.filter((_, i) => !targets.has(i));
    const nextIdx = Math.max(0, Math.min(currentFrameIndex, nextFrames.length - 1));
    setProject((prev) => ({
      ...prev,
      frames: prev.frames.filter((_, i) => !targets.has(i)),
    }));
    setCurrentFrameIndex(nextIdx);
    setSelectedFrameIndices([nextIdx]);
    setIsPlaying(false);
  }, [commitHistory, currentFrameIndex, project.frames, selectedFrameIndices, showToast]);

  const handleMoveFrame = useCallback(
    (dir: -1 | 1) => {
      const target = currentFrameIndex + dir;
      if (target < 0 || target >= project.frames.length) return;
      commitHistory("Move Frame");
      setProject((prev) => {
        const frames = [...prev.frames];
        const [moved] = frames.splice(currentFrameIndex, 1);
        frames.splice(target, 0, moved);
        return { ...prev, frames };
      });
      setCurrentFrameIndex(target);
      setSelectedFrameIndices([target]);
    },
    [commitHistory, currentFrameIndex, project.frames.length]
  );

  const handleChangeHold = useCallback(
    (multiplier: number) => {
      const targetSet = new Set(
        selectedFrameIndices.length > 1 ? selectedFrameIndices : [currentFrameIndex]
      );
      commitHistory(targetSet.size > 1 ? `Set ${multiplier}x Hold (${targetSet.size})` : `Set ${multiplier}x Hold`);
      setProject((prev) => ({
        ...prev,
        frames: prev.frames.map((f, i) =>
          targetSet.has(i) ? { ...f, durationMultiplier: multiplier } : f
        ),
      }));
    },
    [commitHistory, currentFrameIndex, selectedFrameIndices]
  );

  const handleSetFrameMarker = useCallback(
    (index: number, marker: string) => {
      commitHistory(marker ? "Add Frame Marker" : "Clear Frame Marker");
      setProject((prev) => ({
        ...prev,
        frames: prev.frames.map((f, i) =>
          i === index ? { ...f, marker: marker || undefined } : f
        ),
      }));
      showToast(marker ? `Marker saved: ${marker}` : "Cleared frame marker");
    },
    [commitHistory, showToast]
  );

  // Copy / Paste Pose & Part + Custom Pose Library
  const handleCopyPose = useCallback(() => {
    if (!selectedCharacter) return;
    setCopiedPose(clonePose(selectedCharacter.pose));
    showToast(`Copied ${selectedCharacter.name}'s pose`);
  }, [selectedCharacter, showToast]);

  const handlePastePose = useCallback(
    (scope: "current" | "selected") => {
      if (!selectedCharacter || !copiedPose) return;
      const targets =
        scope === "selected" && selectedFrameIndices.length > 1
          ? new Set(selectedFrameIndices)
          : new Set([currentFrameIndex]);
      commitHistory(targets.size > 1 ? `Paste Pose (${targets.size} frames)` : "Paste Pose");
      setProject((prev) => ({
        ...prev,
        frames: prev.frames.map((f, idx) =>
          !targets.has(idx)
            ? f
            : {
                ...f,
                characters: f.characters.map((ch) =>
                  ch.id === selectedCharacter.id
                    ? {
                        ...ch,
                        pose: {
                          ...clonePose(copiedPose),
                          x: ch.pose.x,
                          y: ch.pose.y,
                          scale: ch.pose.scale,
                        },
                      }
                    : ch
                ),
              }
        ),
      }));
      showToast(`Pasted pose onto ${targets.size} frame${targets.size > 1 ? "s" : ""}`);
    },
    [commitHistory, copiedPose, currentFrameIndex, selectedCharacter, selectedFrameIndices, showToast]
  );

  const handleCopyPart = useCallback(() => {
    if (!selectedCharacter) return;
    const t = getPosePartTransform(selectedCharacter.pose, selectedPart);
    if (!t) return;
    setCopiedPart(t);
    showToast(`Copied ${selectedPart} transform`);
  }, [selectedCharacter, selectedPart, showToast]);

  const handlePastePart = useCallback(
    (scope: "current" | "selected") => {
      if (!selectedCharacter || !copiedPart) return;
      const targets =
        scope === "selected" && selectedFrameIndices.length > 1
          ? new Set(selectedFrameIndices)
          : new Set([currentFrameIndex]);
      commitHistory(targets.size > 1 ? `Paste ${selectedPart} (${targets.size})` : `Paste ${selectedPart}`);
      setProject((prev) => ({
        ...prev,
        frames: prev.frames.map((f, idx) =>
          !targets.has(idx)
            ? f
            : {
                ...f,
                characters: f.characters.map((ch) =>
                  ch.id === selectedCharacter.id
                    ? { ...ch, pose: setPosePartTransform(ch.pose, selectedPart, copiedPart) }
                    : ch
                ),
              }
        ),
      }));
      showToast(`Pasted ${selectedPart} onto ${targets.size} frame${targets.size > 1 ? "s" : ""}`);
    },
    [commitHistory, copiedPart, currentFrameIndex, selectedCharacter, selectedFrameIndices, selectedPart, showToast]
  );

  const handleOffsetPartsAcrossFrames = useCallback(
    (
      parts: PartId[],
      scope: "all" | "selected" | "fromCurrent",
      options: MultiFramePartShiftOptions
    ) => {
      if (!selectedCharacter || parts.length === 0) return;
      if (selectedCharacter.locked) {
        showToast(`${selectedCharacter.name} is locked`);
        return;
      }
      const targetIndices =
        scope === "all"
          ? project.frames.map((_, i) => i)
          : scope === "fromCurrent"
          ? project.frames.map((_, i) => i).filter((i) => i >= currentFrameIndex)
          : selectedFrameIndices.length > 0
          ? [...selectedFrameIndices].sort((a, b) => a - b)
          : [currentFrameIndex];

      if (targetIndices.length === 0) return;
      const partLabel =
        parts.length === 1
          ? PART_LABELS[parts[0]]
          : parts.length === 2 && parts.includes("leftHand") && parts.includes("rightHand")
          ? "Both Hands"
          : parts.length === 2 && parts.includes("leftArm") && parts.includes("rightArm")
          ? "Both Arms"
          : `${parts.length} parts`;

      const dirBits: string[] = [];
      if (options.mode === "gradual") {
        dirBits.push("gradual");
      } else {
        if (Math.abs(options.dy) > 1e-4) {
          dirBits.push(options.dy < 0 ? `up ${Math.abs(options.dy)}px` : `down ${options.dy}px`);
        }
        if (Math.abs(options.dx) > 1e-4) {
          dirBits.push(options.dx < 0 ? `left ${Math.abs(options.dx)}px` : `right ${options.dx}px`);
        }
        if (options.dRot && Math.abs(options.dRot) > 1e-4) {
          dirBits.push(`rot ${options.dRot > 0 ? "+" : ""}${options.dRot}°`);
        }
      }
      const actionSummary = `Shift ${partLabel}${dirBits.length ? ` ${dirBits.join(", ")}` : ""} (${targetIndices.length}f)`;
      commitHistory(actionSummary);
      setProject((prev) => ({
        ...prev,
        frames: offsetCharacterPartsAcrossFrames(
          prev.frames,
          selectedCharacter.id,
          targetIndices,
          parts,
          options
        ),
      }));
      showToast(actionSummary);
    },
    [
      commitHistory,
      currentFrameIndex,
      project.frames,
      selectedCharacter,
      selectedFrameIndices,
      showToast,
    ]
  );

  const handleSaveCustomPreset = useCallback(
    (name: string, scope: "pose" | "face") => {
      if (!selectedCharacter) return;
      const preset = createCustomPosePreset(
        name,
        selectedCharacter.characterId ?? "cartman",
        scope,
        selectedCharacter.pose
      );
      setCustomPresets((prev) => {
        const next = [preset, ...prev];
        saveCustomPosePresets(next);
        return next;
      });
      showToast(`Saved ${scope === "face" ? "expression" : "pose"}: ${preset.name}`);
    },
    [selectedCharacter, showToast]
  );

  const handleApplyCustomPreset = useCallback(
    (preset: CustomPosePreset) => {
      if (!selectedCharacter) return;
      handleUpdatePose(
        selectedCharacter.id,
        (p) => applyCustomPresetToPose(p, preset),
        true,
        `Apply ${preset.name}`
      );
      showToast(`Applied ${preset.name}`);
    },
    [handleUpdatePose, selectedCharacter, showToast]
  );

  const handleDeleteCustomPreset = useCallback((id: string) => {
    setCustomPresets((prev) => {
      const next = prev.filter((p) => p.id !== id);
      saveCustomPosePresets(next);
      return next;
    });
  }, []);

  // Auto-Blink
  const handleApplyBlink = useCallback(
    (opts: { scope: "selected" | "all"; intervalFrames: number; blinkLength: number }) => {
      if (!selectedCharacter) return;
      const indices =
        opts.scope === "selected" && selectedFrameIndices.length > 1
          ? selectedFrameIndices
          : project.frames.map((_, i) => i);
      commitHistory("Auto-Blink");
      setProject((prev) => ({
        ...prev,
        frames: applyAutoBlinkToFrames(prev.frames, selectedCharacter.id, indices, opts),
      }));
      showToast(`Applied auto-blink to ${indices.length} frames`);
    },
    [commitHistory, project.frames, selectedCharacter, selectedFrameIndices, showToast]
  );

  const shadowStatus = useMemo(() => {
    let totalCount = 0;
    let onCount = 0;
    for (const f of project.frames) {
      for (const ch of f.characters) {
        totalCount++;
        if (ch.pose.showPaperShadow) onCount++;
      }
    }
    const l = project.lighting ?? DEFAULT_LIGHTING;
    const lightingVisible =
      l.shadowOpacity > 0.005 && (l.shadowDistance > 0 || l.shadowBlur > 0);
    return { onCount, totalCount, lightingVisible };
  }, [project.frames, project.lighting]);

  const hasAnyEnabledShadowPart = (parts?: Partial<Record<ShadowPartId, boolean>>): boolean => {
    const merged = { ...DEFAULT_SHADOW_PARTS, ...(parts ?? {}) };
    return (Object.keys(merged) as ShadowPartId[]).some((k) => Boolean(merged[k]));
  };

  const ensureVisibleShadowLighting = (l: LightingSettings | undefined): LightingSettings => {
    const base = { ...DEFAULT_LIGHTING, ...(l ?? {}) };
    const invisible =
      base.shadowOpacity <= 0.005 || (base.shadowDistance <= 0 && base.shadowBlur <= 0);
    if (!invisible) return l ?? base;
    return {
      ...base,
      presetId: "custom",
      shadowDistance: base.shadowDistance > 0 ? base.shadowDistance : DEFAULT_LIGHTING.shadowDistance,
      shadowBlur: base.shadowBlur > 0 ? base.shadowBlur : DEFAULT_LIGHTING.shadowBlur,
      shadowOpacity: base.shadowOpacity > 0.005 ? base.shadowOpacity : DEFAULT_LIGHTING.shadowOpacity,
    };
  };

  const handleApplyShadowsAll = useCallback(
    (
      action:
        | { type: "on" }
        | { type: "off" }
        | { type: "defaultParts" }
        | { type: "togglePart"; part: ShadowPartId; value: boolean }
        | { type: "copyCurrentParts" }
    ) => {
      const frameCount = project.frames.length;
      if (action.type === "copyCurrentParts" && !selectedCharacter) return;

      const label =
        action.type === "on"
          ? "Shadows On (All)"
          : action.type === "off"
          ? "Shadows Off (All)"
          : action.type === "defaultParts"
          ? "Reset Shadow Parts (All)"
          : action.type === "togglePart"
          ? `Shadow ${action.part} (All)`
          : "Copy Shadow Parts (All)";
      commitHistory(label);

      const copiedParts = selectedCharacter
        ? { ...DEFAULT_SHADOW_PARTS, ...(selectedCharacter.pose.shadowParts ?? {}) }
        : { ...DEFAULT_SHADOW_PARTS };

      const needsVisibleLighting =
        action.type === "on" ||
        action.type === "defaultParts" ||
        (action.type === "togglePart" && action.value) ||
        (action.type === "copyCurrentParts" && hasAnyEnabledShadowPart(copiedParts));
      const bumpedLighting = needsVisibleLighting && !shadowStatus.lightingVisible;

      setProject((prev) => {
        const currentLighting = prev.lighting ?? DEFAULT_LIGHTING;
        const nextLighting = needsVisibleLighting
          ? ensureVisibleShadowLighting(currentLighting)
          : currentLighting;

        return {
          ...prev,
          lighting: nextLighting,
          frames: prev.frames.map((frame) => ({
            ...frame,
            characters: frame.characters.map((ch) => {
              if (action.type === "on") {
                const existing = ch.pose.shadowParts;
                const nextParts =
                  existing && hasAnyEnabledShadowPart(existing)
                    ? { ...DEFAULT_SHADOW_PARTS, ...existing }
                    : { ...DEFAULT_SHADOW_PARTS };
                return {
                  ...ch,
                  pose: {
                    ...ch.pose,
                    showPaperShadow: true,
                    shadowParts: nextParts,
                  },
                };
              }
              if (action.type === "off") {
                return {
                  ...ch,
                  pose: { ...ch.pose, showPaperShadow: false },
                };
              }
              if (action.type === "defaultParts") {
                return {
                  ...ch,
                  pose: {
                    ...ch.pose,
                    showPaperShadow: true,
                    shadowParts: { ...DEFAULT_SHADOW_PARTS },
                  },
                };
              }
              if (action.type === "togglePart") {
                const nextParts = {
                  ...DEFAULT_SHADOW_PARTS,
                  ...(ch.pose.shadowParts ?? {}),
                  [action.part]: action.value,
                };
                return {
                  ...ch,
                  pose: {
                    ...ch.pose,
                    showPaperShadow: hasAnyEnabledShadowPart(nextParts),
                    shadowParts: nextParts,
                  },
                };
              }
              return {
                ...ch,
                pose: {
                  ...ch.pose,
                  showPaperShadow: hasAnyEnabledShadowPart(copiedParts),
                  shadowParts: { ...copiedParts },
                },
              };
            }),
          })),
        };
      });

      const lightingNote = bumpedLighting ? " (restored visible shadow strength)" : "";
      if (action.type === "on") {
        showToast(`Shadows turned on for all characters (${frameCount}f)${lightingNote}`);
      } else if (action.type === "off") {
        showToast(`Shadows turned off for all characters (${frameCount}f)`);
      } else if (action.type === "defaultParts") {
        showToast(`Default shadows applied to all characters (${frameCount}f)${lightingNote}`);
      } else if (action.type === "copyCurrentParts") {
        showToast(`Copied shadow parts to all characters (${frameCount}f)${lightingNote}`);
      }
    },
    [commitHistory, project.frames.length, selectedCharacter, shadowStatus.lightingVisible, showToast]
  );

  // Character Depth Sorting
  const handleMoveCharacterLayer = useCallback(
    (id: string, dir: -1 | 1) => {
      commitHistory("Reorder Character Layer");
      setProject((prev) => ({
        ...prev,
        frames: prev.frames.map((f) => {
          const idx = f.characters.findIndex((c) => c.id === id);
          if (idx === -1) return f;
          const target = idx + dir;
          if (target < 0 || target >= f.characters.length) return f;
          const chars = [...f.characters];
          const [moved] = chars.splice(idx, 1);
          chars.splice(target, 0, moved);
          return { ...f, characters: chars };
        }),
      }));
    },
    [commitHistory]
  );

  // Camera Keyframes
  const handleChangeCamera = useCallback(
    (patch: Partial<CameraSettings>) => {
      setProject((prev) => ({
        ...prev,
        frames: prev.frames.map((f, idx) =>
          idx !== currentFrameIndex
            ? f
            : { ...f, camera: { ...DEFAULT_CAMERA, ...(f.camera ?? {}), ...patch } }
        ),
      }));
    },
    [currentFrameIndex]
  );

  const handleApplyCameraToAll = useCallback(() => {
    const cam = project.frames[currentFrameIndex]?.camera ?? DEFAULT_CAMERA;
    commitHistory("Apply Camera to All Frames");
    setProject((prev) => ({
      ...prev,
      frames: prev.frames.map((f) => ({ ...f, camera: { ...cam } })),
    }));
    showToast("Applied camera framing to all frames");
  }, [commitHistory, currentFrameIndex, project.frames, showToast]);

  const handleInterpolateCameraSelected = useCallback(() => {
    const sorted = [...selectedFrameIndices].sort((a, b) => a - b);
    if (sorted.length < 2) return;
    const first = project.frames[sorted[0]]?.camera ?? DEFAULT_CAMERA;
    const last = project.frames[sorted[sorted.length - 1]]?.camera ?? DEFAULT_CAMERA;
    commitHistory("Smooth Camera Move");
    setProject((prev) => ({
      ...prev,
      frames: prev.frames.map((f, idx) => {
        const pos = sorted.indexOf(idx);
        if (pos === -1) return f;
        const t = pos / Math.max(1, sorted.length - 1);
        return { ...f, camera: interpolateCamera(first, last, applyEasing(t, "ease-in-out")) };
      }),
    }));
    showToast(`Smoothed camera across ${sorted.length} frames`);
  }, [commitHistory, project.frames, selectedFrameIndices, showToast]);

  const handleAddCharacter = useCallback(
    (characterId: CharacterId = "cartman") => {
      commitHistory();
      const newId = uid("chr");
      const existingOfType = (currentFrame?.characters ?? []).filter(
        (c) => (c.characterId ?? "cartman") === characterId
      ).length;
      const baseLabel = CHARACTER_FULL_NAMES[characterId];
      const displayName = existingOfType === 0 ? baseLabel : `${baseLabel} ${existingOfType + 1}`;
      const count = (currentFrame?.characters.length ?? 0) + 1;
      const pose = createPoseForCharacter(characterId);
      pose.x = Math.min(1080, 420 + (count - 1) * 210);
      pose.flipX = false;
      const newChar: CharacterInstance = {
        id: newId,
        characterId,
        name: displayName,
        pose,
      };
      setProject((prev) => ({
        ...prev,
        frames: prev.frames.map((f) => ({
          ...f,
          characters: [
            ...f.characters,
            { ...newChar, pose: clonePose(newChar.pose) },
          ],
        })),
      }));
      setSelectedCharacterId(newId);
      showToast(`Added ${newChar.name}`);
    },
    [commitHistory, currentFrame?.characters, showToast]
  );

  const handleToggleLockCharacter = useCallback((id: string) => {
    setProject((prev) => ({
      ...prev,
      frames: prev.frames.map((f) => ({
        ...f,
        characters: f.characters.map((c) =>
          c.id === id ? { ...c, locked: !c.locked } : c
        ),
      })),
    }));
  }, []);

  const getFeetBaseOffset = (ch: CharacterInstance) => {
    const cid = ch.characterId ?? "cartman";
    if (cid === "stan") return STAN_FRONT_REF.legsBottomY * STAN_RIG_UNIT;
    if (cid === "kyle") return KYLE_FRONT_REF.legsBottomY * KYLE_RIG_UNIT;
    if (cid === "kenny") return KENNY_FRONT_REF.legsBottomY * KENNY_RIG_UNIT;
    if (cid === "chef") return CHEF_FRONT_REF.legsBottomY * CHEF_RIG_UNIT;
    return FRONT_REF.legsBottomY * RIG_UNIT;
  };

  const handleScaleCharacter = useCallback(
    (id: string, nextScale: number, shouldCommit = false) => {
      const clamped = Math.max(0.25, Math.min(2.5, nextScale));
      if (shouldCommit) commitHistory();
      setProject((prev) => ({
        ...prev,
        frames: prev.frames.map((frame, fIdx) => {
          if (fIdx !== currentFrameIndex) return frame;
          return {
            ...frame,
            characters: frame.characters.map((ch) => {
              if (ch.id !== id) return ch;
              const oldScale = ch.pose.scale;
              const feetBase = getFeetBaseOffset(ch);
              const nextY = ch.pose.y - (clamped - oldScale) * feetBase;
              return {
                ...ch,
                pose: { ...ch.pose, scale: clamped, y: Math.round(nextY * 100) / 100 },
              };
            }),
          };
        }),
      }));
    },
    [commitHistory, currentFrameIndex]
  );

  const handleScaleAllCharacters = useCallback(
    (targetScale: number, allFrames = false, shouldCommit = false) => {
      const frameChars = currentFrame?.characters ?? [];
      if (frameChars.length === 0) return;
      const anchor =
        frameChars.find((c) => c.id === selectedCharacterId) ?? frameChars[0];
      const anchorScale = anchor.pose.scale > 0.01 ? anchor.pose.scale : 1;
      const desiredRatio = Math.max(0.25, Math.min(2.5, targetScale)) / anchorScale;
      if (!Number.isFinite(desiredRatio) || Math.abs(desiredRatio - 1) < 0.0001) return;

      if (shouldCommit) commitHistory();
      setProject((prev) => {
        const frames = prev.frames.map((frame, fIdx) => {
          if (!allFrames && fIdx !== currentFrameIndex) return frame;
          if (frame.characters.length === 0) return frame;
          // Keep every character in this frame within [0.25, 2.5] using a shared ratio
          let ratio = desiredRatio;
          if (ratio > 1) {
            const maxAllowed = Math.min(
              ...frame.characters.map((c) => 2.5 / Math.max(0.01, c.pose.scale))
            );
            ratio = Math.min(ratio, maxAllowed);
          } else {
            const minAllowed = Math.max(
              ...frame.characters.map((c) => 0.25 / Math.max(0.01, c.pose.scale))
            );
            ratio = Math.max(ratio, minAllowed);
          }
          if (Math.abs(ratio - 1) < 0.0001) return frame;
          const centerX =
            frame.characters.reduce((sum, c) => sum + c.pose.x, 0) /
            frame.characters.length;
          return {
            ...frame,
            characters: frame.characters.map((ch) => {
              const oldScale = ch.pose.scale;
              const newScale = Math.round(oldScale * ratio * 1000) / 1000;
              const feetBase = getFeetBaseOffset(ch);
              const nextY = ch.pose.y - (newScale - oldScale) * feetBase;
              const nextX = centerX + (ch.pose.x - centerX) * ratio;
              return {
                ...ch,
                pose: {
                  ...ch.pose,
                  scale: newScale,
                  x: Math.round(nextX * 100) / 100,
                  y: Math.round(nextY * 100) / 100,
                },
              };
            }),
          };
        });
        return { ...prev, frames };
      });
    },
    [commitHistory, currentFrame?.characters, currentFrameIndex, selectedCharacterId]
  );

  const handleResetCharacterScales = useCallback(
    (scope: "one" | "all", allFrames = false) => {
      commitHistory();
      setProject((prev) => ({
        ...prev,
        frames: prev.frames.map((frame, fIdx) => {
          if (scope === "one") {
            if (fIdx !== currentFrameIndex) return frame;
            return {
              ...frame,
              characters: frame.characters.map((ch) => {
                if (ch.id !== selectedCharacterId) return ch;
                const feetBase = getFeetBaseOffset(ch);
                const nextY = ch.pose.y - (1 - ch.pose.scale) * feetBase;
                return {
                  ...ch,
                  pose: { ...ch.pose, scale: 1, y: Math.round(nextY * 100) / 100 },
                };
              }),
            };
          }
          if (!allFrames && fIdx !== currentFrameIndex) return frame;
          return {
            ...frame,
            characters: frame.characters.map((ch) => {
              const feetBase = getFeetBaseOffset(ch);
              const nextY = ch.pose.y - (1 - ch.pose.scale) * feetBase;
              return {
                ...ch,
                pose: { ...ch.pose, scale: 1, y: Math.round(nextY * 100) / 100 },
              };
            }),
          };
        }),
      }));
    },
    [commitHistory, currentFrameIndex, selectedCharacterId]
  );

  const handleRenameCharacter = useCallback(
    (id: string, nextName: string) => {
      const trimmed = nextName.trim();
      if (!trimmed) return;
      const existing = currentFrame?.characters.find((c) => c.id === id);
      if (existing && existing.name === trimmed) return;
      commitHistory();
      setProject((prev) => ({
        ...prev,
        frames: prev.frames.map((f) => ({
          ...f,
          characters: f.characters.map((c) =>
            c.id === id ? { ...c, name: trimmed } : c
          ),
        })),
      }));
    },
    [commitHistory, currentFrame?.characters]
  );

  const handleDeleteCharacter = useCallback(
    (id: string) => {
      if ((currentFrame?.characters.length ?? 0) <= 1) return;
      commitHistory();
      setProject((prev) => ({
        ...prev,
        frames: prev.frames.map((f) => ({
          ...f,
          characters: f.characters.filter((c) => c.id !== id),
        })),
      }));
    },
    [commitHistory, currentFrame?.characters.length]
  );

  const handleUploadBackdrop = useCallback(
    (file: File) => {
      const reader = new FileReader();
      reader.onload = () => {
        const url = typeof reader.result === "string" ? reader.result : null;
        if (!url) return;
        setProject((prev) => ({
          ...prev,
          backdrop: "custom",
          customBackdropUrl: url,
          customBackdropTransform: { ...DEFAULT_BACKDROP_TRANSFORM },
        }));
        showToast("Updated custom background");
      };
      reader.readAsDataURL(file);
    },
    [showToast]
  );

  const handleChangeBackdropTransform = useCallback(
    (patch: Partial<BackdropTransform>) => {
      setProject((prev) => ({
        ...prev,
        backdrop: prev.customBackdropUrl ? "custom" : prev.backdrop,
        customBackdropTransform: {
          ...DEFAULT_BACKDROP_TRANSFORM,
          ...(prev.customBackdropTransform ?? {}),
          ...patch,
        },
      }));
    },
    []
  );

  const handleResetBackdropTransform = useCallback(() => {
    setProject((prev) => ({
      ...prev,
      customBackdropTransform: { ...DEFAULT_BACKDROP_TRANSFORM },
    }));
  }, []);

  const restoreProjectMedia = useCallback(
    async (targetProj: StudioProject, options?: { silent?: boolean }) => {
      const seq = ++mediaRestoreSeqRef.current;
      const restored: string[] = [];
      const missing: string[] = [];
      let restoredVideoRec: StoredMediaRecord | null = null;
      let resolvedVideoId: string | null = null;
      let resolvedAudioId: string | null = null;

      // 1. Restore reference video from browser storage (IndexedDB)
      const rv = targetProj.referenceVideo ?? null;
      if (rv) {
        const nextSettings: ReferenceVideoSettings = {
          ...DEFAULT_REF_VIDEO_SETTINGS,
          ...(rv.settings ?? {}),
        };
        refVideoSettingsRef.current = nextSettings;
        setRefVideoSettings(nextSettings);

        let rec = rv.storageId ? await loadMediaFile(rv.storageId) : null;
        if (!rec && rv.name) {
          rec = await findMediaByName(rv.name, "video");
        }
        if (seq !== mediaRestoreSeqRef.current) return;

        if (rec) {
          restoredVideoRec = rec;
          resolvedVideoId = rec.id;
          const file = new File([rec.blob], rec.name || rv.name, {
            type: rec.type || rec.blob.type || "video/mp4",
          });
          setRefVideoFile(file);
          setRefVideoUrl(URL.createObjectURL(file));
          setRefVideoMeta({
            name: rv.name || rec.name,
            durationSec: rv.durationSec || 0,
          });
          restored.push("video");
        } else {
          setRefVideoFile(null);
          setRefVideoUrl(null);
          setRefVideoMeta(null);
          setVideoEl(null);
          missing.push(`video "${rv.name}"`);
        }
      } else {
        setRefVideoFile(null);
        setRefVideoUrl(null);
        setRefVideoMeta(null);
        setVideoEl(null);
      }

      // 2. Restore audio track from browser storage (IndexedDB), linked video, or dataUrl fallback
      const aud = targetProj.audio ?? null;
      if (!aud) {
        stopAudioSource();
        loadedAudioUrlRef.current = null;
        setAudioBuffer(null);
        setWaveformPeaks([]);
      } else {
        let decodedBuf: AudioBuffer | null = null;
        let resolvedKey: string | null = null;

        let audRec = aud.storageId ? await loadMediaFile(aud.storageId) : null;
        if (!audRec && aud.linkedToVideo && restoredVideoRec) {
          audRec = restoredVideoRec;
        }
        if (!audRec && aud.name && !aud.dataUrl) {
          audRec =
            (await findMediaByName(aud.name, "audio")) ??
            (await findMediaByName(aud.name, "video"));
        }
        if (seq !== mediaRestoreSeqRef.current) return;

        if (audRec) {
          try {
            const ab = await audRec.blob.arrayBuffer();
            decodedBuf = await decodeAudioFromArrayBuffer(ab);
            resolvedAudioId = audRec.id;
            resolvedKey = audRec.id;
          } catch {
            decodedBuf = null;
          }
        }
        if (!decodedBuf && aud.dataUrl) {
          try {
            decodedBuf = await decodeAudioFromDataUrl(aud.dataUrl);
            resolvedKey = aud.dataUrl;
          } catch {
            decodedBuf = null;
          }
        }
        if (seq !== mediaRestoreSeqRef.current) return;

        if (decodedBuf) {
          stopAudioSource();
          loadedAudioUrlRef.current = resolvedKey;
          setAudioBuffer(decodedBuf);
          setWaveformPeaks(computeWaveformPeaks(decodedBuf, 180));
          restored.push("audio");
        } else {
          stopAudioSource();
          loadedAudioUrlRef.current = null;
          setAudioBuffer(null);
          setWaveformPeaks([]);
          missing.push(`audio "${aud.name}"`);
        }
      }

      // Backfill resolved IndexedDB storage IDs (e.g. legacy JSON matched by filename)
      if (
        (resolvedVideoId && targetProj.referenceVideo && targetProj.referenceVideo.storageId !== resolvedVideoId) ||
        (resolvedAudioId && targetProj.audio && targetProj.audio.storageId !== resolvedAudioId)
      ) {
        setProject((prev) => ({
          ...prev,
          referenceVideo:
            prev.referenceVideo && resolvedVideoId && prev.referenceVideo.name === targetProj.referenceVideo?.name
              ? { ...prev.referenceVideo, storageId: resolvedVideoId }
              : prev.referenceVideo,
          audio:
            prev.audio && resolvedAudioId && prev.audio.name === targetProj.audio?.name
              ? { ...prev.audio, storageId: resolvedAudioId }
              : prev.audio,
        }));
      }

      if (missing.length > 0) {
        showToast(`Could not find in storage: ${missing.join(", ")} (re-import to relink)`);
      } else if (!options?.silent) {
        if (restored.length > 0) {
          showToast(`Loaded "${targetProj.name || "Project"}" with ${restored.join(" + ")}`);
        } else {
          showToast(`Loaded "${targetProj.name || "Project"}"`);
        }
      } else if (restored.length > 0) {
        showToast(`Restored ${restored.join(" + ")} from storage`);
      }
    },
    [showToast, stopAudioSource]
  );

  // Restore saved audio & reference video from IndexedDB on initial load
  useEffect(() => {
    if (didInitialRestoreRef.current) return;
    didInitialRestoreRef.current = true;
    if (initialProject.audio || initialProject.referenceVideo) {
      void restoreProjectMedia(initialProject, { silent: true });
    }
  }, [initialProject, restoreProjectMedia]);

  const handleUploadAudio = useCallback(
    async (file: File, options?: { linkToVideo?: boolean; initialSettings?: ReferenceVideoSettings }) => {
      try {
        const ab = await file.arrayBuffer();
        const buf = await decodeAudioFromArrayBuffer(ab);
        const peaks = computeWaveformPeaks(buf, 180);
        const linked = Boolean(options?.linkToVideo);
        const existingVideoId = linked ? refVideoMetaRef.current?.storageId ?? null : null;
        const storageId = existingVideoId ?? uid("aud");
        const saved = existingVideoId
          ? true
          : await saveMediaFile(storageId, file, {
              name: file.name,
              type: file.type,
              kind: file.type.startsWith("video/") ? "video" : "audio",
            });
        const canPersistDataUrl = file.size < 1_500_000 && !file.type.startsWith("video/");
        const dataUrl = canPersistDataUrl ? await fileToDataUrl(file) : null;
        const s = options?.initialSettings;

        stopAudioSource();
        loadedAudioUrlRef.current = saved ? storageId : dataUrl;
        setAudioBuffer(buf);
        setWaveformPeaks(peaks);
        setProject((prev) => ({
          ...prev,
          audio: {
            name: file.name,
            storageId: saved ? storageId : null,
            dataUrl,
            durationSec: buf.duration,
            volume: 1,
            offsetSec: linked && s ? s.offsetSec : 0,
            muted: false,
            trimStartSec: linked && s ? s.trimStartSec : 0,
            trimEndSec:
              linked && s && s.trimEndSec > (s.trimStartSec ?? 0)
                ? Math.min(buf.duration, s.trimEndSec)
                : buf.duration,
            linkedToVideo: linked,
          },
        }));
        showToast(
          saved
            ? `Saved audio: ${file.name}`
            : `Imported audio: ${file.name} (session only)`
        );
      } catch {
        showToast(
          file.type.startsWith("video/")
            ? "Could not extract audio from that video"
            : "Could not decode that audio file"
        );
      }
    },
    [showToast, stopAudioSource]
  );

  const handleUploadReferenceVideo = useCallback(
    async (file: File) => {
      const storageId = uid("vid");
      const nextUrl = URL.createObjectURL(file);
      const nextSettings: ReferenceVideoSettings = {
        ...refVideoSettingsRef.current,
        visible: true,
        offsetSec: 0,
        trimStartSec: 0,
        trimEndSec: 0,
        linkAudio: true,
      };
      refVideoSettingsRef.current = nextSettings;
      setRefVideoFile(file);
      setRefVideoUrl(nextUrl);
      setRefVideoMeta({ name: file.name, durationSec: 0 });
      setRefVideoSettings(nextSettings);

      const savedPromise = saveMediaFile(storageId, file, {
        name: file.name,
        type: file.type,
        kind: "video",
      });

      // Automatically pull the video's exact audio track onto the timeline, locked to video trim & offset
      try {
        const [saved, ab] = await Promise.all([savedPromise, file.arrayBuffer()]);
        const persistedId = saved ? storageId : null;
        setProject((prev) => ({
          ...prev,
          referenceVideo: {
            name: file.name,
            storageId: persistedId,
            durationSec: 0,
            settings: nextSettings,
          },
        }));

        const buf = await decodeAudioFromArrayBuffer(ab);
        const peaks = computeWaveformPeaks(buf, 180);
        stopAudioSource();
        loadedAudioUrlRef.current = persistedId;
        setAudioBuffer(buf);
        setWaveformPeaks(peaks);
        setProject((prev) => ({
          ...prev,
          audio: {
            name: file.name,
            storageId: persistedId,
            dataUrl: null,
            durationSec: buf.duration,
            volume: 1,
            offsetSec: 0,
            muted: false,
            trimStartSec: 0,
            trimEndSec: buf.duration,
            linkedToVideo: true,
          },
        }));
        showToast(
          saved
            ? `Saved video + synced audio: ${file.name}`
            : `Loaded video + synced audio: ${file.name}`
        );
      } catch {
        const saved = await savedPromise;
        setProject((prev) => ({
          ...prev,
          referenceVideo: {
            name: file.name,
            storageId: saved ? storageId : null,
            durationSec: 0,
            settings: nextSettings,
          },
        }));
        showToast(`Loaded video: ${file.name} (no audio track found)`);
      }
    },
    [showToast, stopAudioSource]
  );

  const handleChangeRefVideoSettings = useCallback(
    (patch: Partial<ReferenceVideoSettings>) => {
      const next: ReferenceVideoSettings = {
        ...refVideoSettingsRef.current,
        ...patch,
      };
      refVideoSettingsRef.current = next;
      setRefVideoSettings(next);

      const shouldSync =
        next.linkAudio &&
        (patch.trimStartSec !== undefined ||
          patch.trimEndSec !== undefined ||
          patch.offsetSec !== undefined ||
          patch.linkAudio === true);

      setProject((p) => {
        const nextRefVideo = p.referenceVideo
          ? { ...p.referenceVideo, settings: next }
          : p.referenceVideo;

        if (!shouldSync || !p.audio) {
          return nextRefVideo === p.referenceVideo ? p : { ...p, referenceVideo: nextRefVideo };
        }
        if (!p.audio.linkedToVideo && patch.linkAudio !== true) {
          return nextRefVideo === p.referenceVideo ? p : { ...p, referenceVideo: nextRefVideo };
        }
        const maxAudioDur = p.audio.durationSec;
        const nextEnd =
          next.trimEndSec > next.trimStartSec
            ? Math.min(maxAudioDur, next.trimEndSec)
            : maxAudioDur;
        return {
          ...p,
          referenceVideo: nextRefVideo,
          audio: {
            ...p.audio,
            linkedToVideo: true,
            offsetSec: next.offsetSec,
            trimStartSec: Math.max(0, Math.min(maxAudioDur, next.trimStartSec)),
            trimEndSec: nextEnd,
          },
        };
      });
    },
    []
  );

  const handleExtractVideoAudio = useCallback(() => {
    if (!refVideoFile) return;
    handleUploadAudio(refVideoFile, {
      linkToVideo: refVideoSettingsRef.current.linkAudio,
      initialSettings: refVideoSettingsRef.current,
    });
  }, [refVideoFile, handleUploadAudio]);

  const handleRemoveReferenceVideo = useCallback(() => {
    if (videoEl) {
      try {
        videoEl.pause();
      } catch {
        // ignore
      }
    }
    setRefVideoFile(null);
    setRefVideoUrl(null);
    setRefVideoMeta(null);
    setVideoEl(null);
    setProject((prev) => ({ ...prev, referenceVideo: null }));
    showToast("Removed reference video");
  }, [showToast, videoEl]);

  const handleUpdateAudio = useCallback((patch: Partial<AudioTrackData>) => {
    const curAudio = audioMetaRef.current;
    if (!curAudio) return;
    const mirrorToVideo =
      Boolean(curAudio.linkedToVideo) &&
      refVideoSettingsRef.current.linkAudio &&
      (patch.offsetSec !== undefined ||
        patch.trimStartSec !== undefined ||
        patch.trimEndSec !== undefined);

    let nextVs: ReferenceVideoSettings | null = null;
    if (mirrorToVideo) {
      nextVs = {
        ...refVideoSettingsRef.current,
        ...(patch.offsetSec !== undefined ? { offsetSec: patch.offsetSec } : {}),
        ...(patch.trimStartSec !== undefined ? { trimStartSec: patch.trimStartSec } : {}),
        ...(patch.trimEndSec !== undefined ? { trimEndSec: patch.trimEndSec } : {}),
      };
      refVideoSettingsRef.current = nextVs;
      setRefVideoSettings(nextVs);
    }

    setProject((prev) => {
      if (!prev.audio) return prev;
      return {
        ...prev,
        audio: { ...prev.audio, ...patch },
        ...(nextVs && prev.referenceVideo
          ? {
              referenceVideo: {
                ...prev.referenceVideo,
                settings: nextVs,
              },
            }
          : {}),
      };
    });
  }, []);

  const handleRemoveAudio = useCallback(() => {
    stopAudioSource();
    loadedAudioUrlRef.current = null;
    setAudioBuffer(null);
    setWaveformPeaks([]);
    setProject((prev) => ({ ...prev, audio: null }));
    showToast("Removed audio track");
  }, [showToast, stopAudioSource]);

  const handleChangeLighting = useCallback((patch: Partial<LightingSettings>) => {
    setProject((prev) => ({
      ...prev,
      lighting: {
        ...DEFAULT_LIGHTING,
        ...(prev.lighting ?? {}),
        ...patch,
        presetId: "custom",
      },
    }));
  }, []);

  const handleSelectLightingPreset = useCallback((presetId: string) => {
    const preset = LIGHTING_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setProject((prev) => ({
      ...prev,
      lighting: { ...preset.settings },
    }));
  }, []);

  // Custom vector backgrounds & props handlers
  const handleCreateCustomAsset = useCallback((kind: CustomAssetKind) => {
    setIsPlaying(false);
    setAssetEditor({
      open: true,
      asset: createBlankCustomAsset(kind),
      isNew: true,
    });
  }, []);

  const handleEditCustomAsset = useCallback(
    (assetId: string) => {
      const target = customAssets.find((a) => a.id === assetId);
      if (!target) {
        showToast("Asset not found");
        return;
      }
      setIsPlaying(false);
      setAssetEditor({
        open: true,
        asset: target,
        isNew: false,
      });
    },
    [customAssets, showToast]
  );

  const handleSaveCustomAsset = useCallback(
    (savedAsset: CustomAsset, options?: { addToStage?: boolean }) => {
      invalidateAssetCache(savedAsset.id);
      const isNewAsset = assetEditor.isNew;
      setCustomAssets((prev) => {
        const exists = prev.some((a) => a.id === savedAsset.id);
        return exists
          ? prev.map((a) => (a.id === savedAsset.id ? savedAsset : a))
          : [savedAsset, ...prev];
      });

      let addedPropId: string | null = null;
      if (options?.addToStage && savedAsset.kind === "prop" && isNewAsset) {
        const newInst = createPropInstanceFromAsset(savedAsset);
        addedPropId = newInst.id;
      }

      commitHistory(isNewAsset ? `Create ${savedAsset.kind}` : `Update ${savedAsset.name}`);
      setProject((prev) => {
        const existingAssets = prev.customAssets ?? [];
        const nextAssets = existingAssets.some((a) => a.id === savedAsset.id)
          ? existingAssets.map((a) => (a.id === savedAsset.id ? savedAsset : a))
          : [savedAsset, ...existingAssets];

        const nextFrames = prev.frames.map((frame, fIdx) => {
          let frameProps = frame.props?.map((p) =>
            p.assetId === savedAsset.id ? { ...p, name: savedAsset.name } : p
          );
          if (addedPropId && fIdx === currentFrameIndex) {
            const inst = createPropInstanceFromAsset(savedAsset, { id: addedPropId });
            frameProps = [...(frameProps ?? []), inst];
          }
          return frameProps ? { ...frame, props: frameProps } : frame;
        });

        return {
          ...prev,
          customAssets: nextAssets,
          ...(options?.addToStage && savedAsset.kind === "background"
            ? { backdrop: "custom-asset" as BackdropId, customBackdropAssetId: savedAsset.id }
            : {}),
          frames: nextFrames,
        };
      });

      if (addedPropId) {
        setSelectedPropId(addedPropId);
      }
      setAssetEditor({ open: false, asset: null, isNew: false });
      showToast(
        isNewAsset
          ? savedAsset.kind === "background"
            ? `Saved background "${savedAsset.name}"`
            : `Saved prop "${savedAsset.name}"`
          : `Updated "${savedAsset.name}"`
      );
    },
    [assetEditor.isNew, commitHistory, currentFrameIndex, showToast]
  );

  const handleDuplicateCustomAsset = useCallback(
    (assetId: string) => {
      const target = customAssets.find((a) => a.id === assetId);
      if (!target) return;
      const copy = duplicateCustomAsset(target);
      setCustomAssets((prev) => [copy, ...prev]);
      setProject((prev) => ({
        ...prev,
        customAssets: [copy, ...(prev.customAssets ?? [])],
      }));
      showToast(`Duplicated "${target.name}"`);
    },
    [customAssets, showToast]
  );

  const handleDeleteCustomAsset = useCallback(
    (assetId: string) => {
      const target = customAssets.find((a) => a.id === assetId);
      if (!target) return;
      commitHistory(`Delete ${target.name}`);
      invalidateAssetCache(assetId);
      setCustomAssets((prev) => prev.filter((a) => a.id !== assetId));
      setProject((prev) => ({
        ...prev,
        customAssets: (prev.customAssets ?? []).filter((a) => a.id !== assetId),
        ...(prev.customBackdropAssetId === assetId
          ? { backdrop: "paper-white" as BackdropId, customBackdropAssetId: null }
          : {}),
        frames: prev.frames.map((frame) =>
          frame.props
            ? { ...frame, props: frame.props.filter((p) => p.assetId !== assetId) }
            : frame
        ),
      }));
      setSelectedPropId((cur) => {
        if (!cur) return null;
        const prop = currentFrame?.props?.find((p) => p.id === cur);
        return prop?.assetId === assetId ? null : cur;
      });
      showToast(`Deleted "${target.name}"`);
    },
    [commitHistory, currentFrame, customAssets, showToast]
  );

  const handleSelectCustomBackdropAsset = useCallback((assetId: string) => {
    setProject((prev) => ({
      ...prev,
      backdrop: "custom-asset",
      customBackdropAssetId: assetId,
    }));
  }, []);

  const handleChangeCustomAssetQuality = useCallback(
    (assetId: string, qualityPreset: AssetQualityPresetId) => {
      const target = customAssets.find((a) => a.id === assetId);
      if (!target || (target.qualityPreset ?? "standard") === qualityPreset) return;
      const updated: CustomAsset = {
        ...target,
        qualityPreset,
        updatedAt: Date.now(),
      };
      const preset = getAssetQualityPreset(qualityPreset);
      const dims = getAssetRenderDimensions(updated);
      invalidateAssetCache(assetId);
      commitHistory(`Set ${target.name} quality to ${preset.label}`);
      setCustomAssets((prev) => prev.map((a) => (a.id === assetId ? updated : a)));
      setProject((prev) => ({
        ...prev,
        customAssets: (prev.customAssets ?? []).some((a) => a.id === assetId)
          ? (prev.customAssets ?? []).map((a) => (a.id === assetId ? updated : a))
          : [updated, ...(prev.customAssets ?? [])],
      }));
      showToast(`"${target.name}" quality: ${preset.label} (${dims.width}×${dims.height})`);
    },
    [commitHistory, customAssets, showToast]
  );

  const handleAddPropToStage = useCallback(
    (assetId: string) => {
      const asset = customAssets.find((a) => a.id === assetId);
      if (!asset) return;
      commitHistory(`Add Prop "${asset.name}"`);
      const inst = createPropInstanceFromAsset(asset);
      setProject((prev) => ({
        ...prev,
        customAssets: mergeCustomAssets(prev.customAssets ?? [], [asset]),
        frames: prev.frames.map((f, idx) =>
          idx === currentFrameIndex ? { ...f, props: [...(f.props ?? []), inst] } : f
        ),
      }));
      setSelectedPropId(inst.id);
      showToast(`Added "${asset.name}" to frame`);
    },
    [commitHistory, currentFrameIndex, customAssets, showToast]
  );

  const handleUpdateProp = useCallback(
    (
      propId: string,
      updater: (prev: PropInstance) => PropInstance,
      shouldCommit = false,
      actionLabel = "Transform Prop"
    ) => {
      if (shouldCommit) commitHistory(actionLabel);
      setProject((prev) => ({
        ...prev,
        frames: prev.frames.map((f, idx) =>
          idx === currentFrameIndex && f.props
            ? {
                ...f,
                props: f.props.map((p) => (p.id === propId ? updater(p) : p)),
              }
            : f
        ),
      }));
    },
    [commitHistory, currentFrameIndex]
  );

  const handleDeleteProp = useCallback(
    (propId: string) => {
      commitHistory("Remove Prop");
      setProject((prev) => ({
        ...prev,
        frames: prev.frames.map((f, idx) =>
          idx === currentFrameIndex && f.props
            ? { ...f, props: f.props.filter((p) => p.id !== propId) }
            : f
        ),
      }));
      setSelectedPropId((cur) => (cur === propId ? null : cur));
    },
    [commitHistory, currentFrameIndex]
  );

  const handleDuplicateProp = useCallback(
    (propId: string) => {
      const src = currentFrame?.props?.find((p) => p.id === propId);
      if (!src) return;
      commitHistory("Duplicate Prop");
      const copy: PropInstance = {
        ...src,
        id: uid("pi"),
        x: src.x + 24,
        y: src.y + 24,
      };
      setProject((prev) => ({
        ...prev,
        frames: prev.frames.map((f, idx) =>
          idx === currentFrameIndex ? { ...f, props: [...(f.props ?? []), copy] } : f
        ),
      }));
      setSelectedPropId(copy.id);
      showToast(`Duplicated "${src.name}"`);
    },
    [commitHistory, currentFrame, currentFrameIndex, showToast]
  );

  const handleMovePropOrder = useCallback(
    (propId: string, dir: -1 | 1) => {
      const props = currentFrame?.props ?? [];
      const index = props.findIndex((p) => p.id === propId);
      const target = index + dir;
      if (index < 0 || target < 0 || target >= props.length) return;
      commitHistory("Reorder Prop");
      setProject((prev) => ({
        ...prev,
        frames: prev.frames.map((f, idx) => {
          if (idx !== currentFrameIndex || !f.props) return f;
          const next = [...f.props];
          const [moved] = next.splice(index, 1);
          next.splice(target, 0, moved);
          return { ...f, props: next };
        }),
      }));
    },
    [commitHistory, currentFrame, currentFrameIndex]
  );

  const handleApplyPropToAllFrames = useCallback(
    (propId: string) => {
      const src = currentFrame?.props?.find((p) => p.id === propId);
      if (!src) return;
      commitHistory(`Copy "${src.name}" to All Frames`);
      setProject((prev) => ({
        ...prev,
        frames: prev.frames.map((f) => {
          const existing = f.props ?? [];
          const hasSame = existing.some((p) => p.id === src.id);
          return {
            ...f,
            props: hasSame
              ? existing.map((p) => (p.id === src.id ? { ...src } : p))
              : [...existing, { ...src }],
          };
        }),
      }));
      showToast(`Copied "${src.name}" to all frames`);
    },
    [commitHistory, currentFrame, showToast]
  );

  const handleNewProject = useCallback(() => {
    commitHistory();
    setIsPlaying(false);
    stopAudioSource();
    mediaRestoreSeqRef.current++;
    loadedAudioUrlRef.current = null;
    setAudioBuffer(null);
    setWaveformPeaks([]);
    if (videoEl) {
      try {
        videoEl.pause();
      } catch {
        // ignore
      }
    }
    setRefVideoFile(null);
    setRefVideoUrl(null);
    setRefVideoMeta(null);
    setVideoEl(null);
    const nextVs = { ...DEFAULT_REF_VIDEO_SETTINGS };
    refVideoSettingsRef.current = nextVs;
    setRefVideoSettings(nextVs);
    const fresh: StudioProject = {
      name: "Untitled Skit",
      fps: 8,
      stageWidth: STAGE_WIDTH,
      stageHeight: STAGE_HEIGHT,
      backdrop: "paper-white",
      customBackdropUrl: null,
      customBackdropAssetId: null,
      customAssets,
      customBackdropTransform: { ...DEFAULT_BACKDROP_TRANSFORM },
      lighting: { ...DEFAULT_LIGHTING },
      audio: null,
      referenceVideo: null,
      frames: [
        {
          id: uid("frm"),
          durationMultiplier: 1,
          characters: [
            {
              id: uid("chr"),
              name: CHARACTER_FULL_NAMES.cartman,
              pose: createDefaultPose(),
            },
          ],
        },
      ],
    };
    setProject(fresh);
    setCurrentFrameIndex(0);
    setSelectedCharacterId(fresh.frames[0].characters[0].id);
    setSelectedPropId(null);
    showToast("Started new project");
  }, [commitHistory, customAssets, showToast, stopAudioSource, videoEl]);

  const handleSaveJson = useCallback(() => {
    const toSave: StudioProject = {
      ...project,
      customAssets: mergeCustomAssets(customAssets, project.customAssets),
      referenceVideo: project.referenceVideo
        ? {
            ...project.referenceVideo,
            durationSec: refVideoMeta?.durationSec || project.referenceVideo.durationSec,
            settings: refVideoSettingsRef.current,
          }
        : null,
    };
    const blob = new Blob([JSON.stringify(toSave, null, 2)], {
      type: "application/json",
    });
    const safeName =
      project.name.trim().toLowerCase().replace(/[^a-z0-9-_]+/g, "-") ||
      "cutout-project";
    triggerBlobDownload(blob, `${safeName}.json`);
    showToast("Saved project JSON");
  }, [customAssets, project, refVideoMeta, showToast]);

  const handleLoadJsonFile = useCallback(
    async (file: File) => {
      const isZip =
        file.name.toLowerCase().endsWith(".zip") ||
        file.type === "application/zip" ||
        file.type === "application/x-zip-compressed";

      if (isZip) {
        try {
          const { project: hydrated, restoredAudio, restoredVideo } =
            await importProjectZipBundle(file);
          const mergedAssets = mergeCustomAssets(customAssets, hydrated.customAssets);
          const loaded: StudioProject = {
            ...hydrated,
            backdrop: sanitizeBackdrop(hydrated.backdrop),
            customBackdropAssetId: hydrated.customBackdropAssetId ?? null,
            customAssets: mergedAssets,
            customBackdropTransform: {
              ...DEFAULT_BACKDROP_TRANSFORM,
              ...(hydrated.customBackdropTransform ?? {}),
            },
            lighting: { ...DEFAULT_LIGHTING, ...(hydrated.lighting ?? {}) },
            referenceVideo: hydrated.referenceVideo
              ? {
                  ...hydrated.referenceVideo,
                  settings: {
                    ...DEFAULT_REF_VIDEO_SETTINGS,
                    ...(hydrated.referenceVideo.settings ?? {}),
                  },
                }
              : null,
          };
          commitHistory("Open ZIP Bundle");
          setIsPlaying(false);
          setCustomAssets(mergedAssets);
          setProject(loaded);
          setCurrentFrameIndex(0);
          setSelectedFrameIndices([0]);
          setSelectedCharacterId(loaded.frames[0]?.characters[0]?.id ?? null);
          setSelectedPropId(null);
          await restoreProjectMedia(loaded);
          const parts = [
            restoredVideo ? "video" : null,
            restoredAudio ? "audio" : null,
          ].filter(Boolean);
          showToast(
            parts.length > 0
              ? `Opened bundle "${loaded.name}" with ${parts.join(" + ")}`
              : `Opened bundle "${loaded.name}"`
          );
        } catch {
          showToast("Could not open ZIP bundle");
        }
        return;
      }

      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed = JSON.parse(String(reader.result)) as StudioProject;
          if (!parsed.frames || !Array.isArray(parsed.frames) || parsed.frames.length === 0) {
            throw new Error("Invalid project file");
          }
          const mergedAssets = mergeCustomAssets(customAssets, parsed.customAssets);
          const loaded: StudioProject = {
            ...parsed,
            backdrop: sanitizeBackdrop(parsed.backdrop),
            customBackdropAssetId: parsed.customBackdropAssetId ?? null,
            customAssets: mergedAssets,
            customBackdropTransform: {
              ...DEFAULT_BACKDROP_TRANSFORM,
              ...(parsed.customBackdropTransform ?? {}),
            },
            lighting: { ...DEFAULT_LIGHTING, ...(parsed.lighting ?? {}) },
            referenceVideo: parsed.referenceVideo
              ? {
                  ...parsed.referenceVideo,
                  settings: {
                    ...DEFAULT_REF_VIDEO_SETTINGS,
                    ...(parsed.referenceVideo.settings ?? {}),
                  },
                }
              : null,
          };
          commitHistory("Open Project");
          setIsPlaying(false);
          setCustomAssets(mergedAssets);
          setProject(loaded);
          setCurrentFrameIndex(0);
          setSelectedFrameIndices([0]);
          setSelectedCharacterId(loaded.frames[0]?.characters[0]?.id ?? null);
          setSelectedPropId(null);
          void restoreProjectMedia(loaded);
        } catch {
          showToast("Could not read project JSON");
        }
      };
      reader.readAsText(file);
    },
    [commitHistory, customAssets, restoreProjectMedia, showToast]
  );

  // Project Library & Portable ZIP Bundle handlers
  const handleExportZipBundle = useCallback(async () => {
    try {
      const toExport: StudioProject = {
        ...project,
        customAssets: mergeCustomAssets(customAssets, project.customAssets),
        referenceVideo: project.referenceVideo
          ? {
              ...project.referenceVideo,
              durationSec: refVideoMeta?.durationSec || project.referenceVideo.durationSec,
              settings: refVideoSettingsRef.current,
            }
          : null,
      };
      const result = await exportProjectZipBundle(toExport);
      triggerBlobDownload(result.blob, result.filename);
      const extras = [
        result.includedVideo ? "video" : null,
        result.includedAudio ? "audio" : null,
      ].filter(Boolean);
      showToast(
        extras.length > 0
          ? `Exported bundle with ${extras.join(" + ")}`
          : "Exported project ZIP bundle"
      );
    } catch {
      showToast("Could not create ZIP bundle");
    }
  }, [customAssets, project, refVideoMeta, showToast]);

  const handleSaveCurrentToLibrary = useCallback(async () => {
    const id = project.id || uid("proj");
    let thumbnailDataUrl: string | null = null;
    try {
      const firstFrame = project.frames[0];
      if (firstFrame && atlasReady) {
        const c = document.createElement("canvas");
        c.width = 320;
        c.height = 180;
        renderFrameToCanvas(
          c,
          firstFrame,
          project.backdrop,
          customBackdropImage,
          project.lighting ?? DEFAULT_LIGHTING,
          project.customBackdropTransform,
          null,
          undefined,
          false,
          0,
          customAssets,
          project.customBackdropAssetId ?? null
        );
        thumbnailDataUrl = c.toDataURL("image/jpeg", 0.78);
      }
    } catch {
      thumbnailDataUrl = null;
    }

    const updatedProj: StudioProject = {
      ...project,
      id,
      customAssets: mergeCustomAssets(customAssets, project.customAssets),
      referenceVideo: project.referenceVideo
        ? {
            ...project.referenceVideo,
            durationSec: refVideoMeta?.durationSec || project.referenceVideo.durationSec,
            settings: refVideoSettingsRef.current,
          }
        : null,
    };

    const totalSlots = updatedProj.frames.reduce(
      (sum, f) => sum + Math.max(1, f.durationMultiplier),
      0
    );
    const saved = await saveProjectRecord({
      id,
      name: updatedProj.name || "Untitled Skit",
      fps: updatedProj.fps,
      frameCount: updatedProj.frames.length,
      totalDurationSec: totalSlots / Math.max(1, updatedProj.fps),
      thumbnailDataUrl,
      updatedAt: Date.now(),
      project: updatedProj,
    });
    if (saved) {
      setProject(updatedProj);
      showToast(`Saved "${updatedProj.name}" to library`);
    } else {
      showToast("Could not save project to library");
    }
  }, [atlasReady, customAssets, customBackdropImage, project, refVideoMeta, showToast]);

  const handleOpenLibraryProject = useCallback(
    (record: SavedProjectRecord) => {
      commitHistory("Open Library Project");
      setIsPlaying(false);
      const mergedAssets = mergeCustomAssets(customAssets, record.project.customAssets);
      const loaded: StudioProject = {
        ...record.project,
        id: record.id,
        backdrop: sanitizeBackdrop(record.project.backdrop),
        customBackdropAssetId: record.project.customBackdropAssetId ?? null,
        customAssets: mergedAssets,
        customBackdropTransform: {
          ...DEFAULT_BACKDROP_TRANSFORM,
          ...(record.project.customBackdropTransform ?? {}),
        },
        lighting: { ...DEFAULT_LIGHTING, ...(record.project.lighting ?? {}) },
        frames: normalizeFramesCharacterNames(record.project.frames),
      };
      setCustomAssets(mergedAssets);
      setProject(loaded);
      setCurrentFrameIndex(0);
      setSelectedFrameIndices([0]);
      setSelectedCharacterId(loaded.frames[0]?.characters[0]?.id ?? null);
      setSelectedPropId(null);
      void restoreProjectMedia(loaded);
    },
    [commitHistory, customAssets, restoreProjectMedia]
  );

  const handleDuplicateLibraryProject = useCallback(
    async (record: SavedProjectRecord) => {
      const nextId = uid("proj");
      const nextName = `${record.name} (Copy)`;
      await saveProjectRecord({
        ...record,
        id: nextId,
        name: nextName,
        updatedAt: Date.now(),
        project: { ...JSON.parse(JSON.stringify(record.project)), id: nextId, name: nextName },
      });
      showToast(`Duplicated "${record.name}"`);
    },
    [showToast]
  );

  // Global keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA") return;
      if (assetEditor.open) return;
      if (exportOpen || shortcutsOpen) {
        if (e.key === "Escape") {
          setExportOpen(false);
          setShortcutsOpen(false);
        }
        return;
      }

      if (e.code === "Space") {
        e.preventDefault();
        setIsPlaying((p) => !p);
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        setIsPlaying(false);
        setCurrentFrameIndex((i) => Math.max(0, i - 1));
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        setIsPlaying(false);
        setCurrentFrameIndex((i) => Math.min(project.frames.length - 1, i + 1));
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "y") {
        e.preventDefault();
        handleRedo();
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "d") {
        e.preventDefault();
        handleDuplicateFrame();
      } else if (!e.metaKey && !e.ctrlKey && e.key === "1") {
        setRigMode("pose");
      } else if (!e.metaKey && !e.ctrlKey && e.key === "2") {
        setRigMode("move");
      } else if (!e.metaKey && !e.ctrlKey && e.key === "3") {
        setRigMode("rotate");
      } else if (!e.metaKey && !e.ctrlKey && e.key === "4") {
        setRigMode("pivot");
      } else if (!e.metaKey && !e.ctrlKey && e.key === "5") {
        setRigMode("pan");
      } else if (!e.metaKey && !e.ctrlKey && ["w", "a", "s", "d"].includes(e.key.toLowerCase()) && selectedCharacter && !selectedCharacter.locked) {
        const step = e.shiftKey ? 10 : 1;
        const k = e.key.toLowerCase();
        const dx = k === "a" ? -step : k === "d" ? step : 0;
        const dy = k === "w" ? -step : k === "s" ? step : 0;
        e.preventDefault();
        handleUpdatePose(selectedCharacter.id, (p) => {
          if (selectedPart === "root") return { ...p, x: p.x + dx, y: p.y + dy };
          if (selectedPart === "head") return { ...p, head: { ...p.head, offsetX: p.head.offsetX + dx, offsetY: p.head.offsetY + dy } };
          if (selectedPart === "hat" && p.hat) return { ...p, hat: { ...p.hat, offsetX: p.hat.offsetX + dx, offsetY: p.hat.offsetY + dy } };
          if (selectedPart === "collar" && p.collar) return { ...p, collar: { ...p.collar, offsetX: p.collar.offsetX + dx, offsetY: p.collar.offsetY + dy } };
          if (selectedPart === "spatula" && p.spatula) return { ...p, spatula: { ...p.spatula, offsetX: p.spatula.offsetX + dx, offsetY: p.spatula.offsetY + dy } };
          if (selectedPart === "torso") return { ...p, torso: { ...p.torso, offsetX: p.torso.offsetX + dx, offsetY: p.torso.offsetY + dy } };
          if (selectedPart === "legs") return { ...p, legs: { ...p.legs, offsetX: p.legs.offsetX + dx, offsetY: p.legs.offsetY + dy } };
          if (selectedPart === "leftArm") return { ...p, leftArm: { ...p.leftArm, offsetX: p.leftArm.offsetX + dx, offsetY: p.leftArm.offsetY + dy } };
          if (selectedPart === "rightArm") return { ...p, rightArm: { ...p.rightArm, offsetX: p.rightArm.offsetX + dx, offsetY: p.rightArm.offsetY + dy } };
          if (selectedPart === "leftHand") return { ...p, leftHand: { ...p.leftHand, offsetX: p.leftHand.offsetX + dx, offsetY: p.leftHand.offsetY + dy } };
          if (selectedPart === "rightHand") return { ...p, rightHand: { ...p.rightHand, offsetX: p.rightHand.offsetX + dx, offsetY: p.rightHand.offsetY + dy } };
          if (selectedPart === "crossedArms") return { ...p, crossedArms: { ...p.crossedArms, offsetX: p.crossedArms.offsetX + dx, offsetY: p.crossedArms.offsetY + dy } };
          if (selectedPart === "eyes") return { ...p, eyes: { ...p.eyes, offsetX: p.eyes.offsetX + dx, offsetY: p.eyes.offsetY + dy } };
          if (selectedPart === "leftBrow") return { ...p, leftBrow: { ...p.leftBrow, offsetX: p.leftBrow.offsetX + dx, offsetY: p.leftBrow.offsetY + dy } };
          if (selectedPart === "rightBrow") return { ...p, rightBrow: { ...p.rightBrow, offsetX: p.rightBrow.offsetX + dx, offsetY: p.rightBrow.offsetY + dy } };
          if (selectedPart === "mouth") return { ...p, mouth: { ...p.mouth, offsetX: p.mouth.offsetX + dx, offsetY: p.mouth.offsetY + dy } };
          return p;
        });
      } else if (!e.metaKey && !e.ctrlKey && e.key.toLowerCase() === "n") {
        e.preventDefault();
        handleAddFrame();
      } else if (!e.metaKey && !e.ctrlKey && e.key.toLowerCase() === "o") {
        setOnionSkin((o) => ({ ...o, enabled: !o.enabled }));
      } else if (!e.metaKey && !e.ctrlKey && e.key.toLowerCase() === "p") {
        setShowPivots((v) => !v);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    assetEditor.open,
    exportOpen,
    shortcutsOpen,
    project.frames.length,
    selectedCharacter,
    selectedPart,
    handleUndo,
    handleRedo,
    handleAddFrame,
    handleDuplicateFrame,
    handleUpdatePose,
  ]);

  const activeLighting = useMemo(
    () => project.lighting ?? DEFAULT_LIGHTING,
    [project.lighting]
  );
  const activeBackdropTransform = useMemo<BackdropTransform>(
    () => ({
      ...DEFAULT_BACKDROP_TRANSFORM,
      ...(project.customBackdropTransform ?? {}),
    }),
    [project.customBackdropTransform]
  );
  const currentFrameTimeSec = useMemo(() => {
    const slots = project.frames
      .slice(0, currentFrameIndex)
      .reduce((sum, f) => sum + Math.max(1, f.durationMultiplier), 0);
    return slots / Math.max(1, project.fps);
  }, [project.frames, currentFrameIndex, project.fps]);

  if (atlasError) {
    return (
      <div className="h-screen w-screen flex items-center justify-center bg-neutral-100 text-neutral-950 p-6">
        <div className="rounded-lg bg-white border border-neutral-200 max-w-sm text-center space-y-2 p-6">
          <h1 className="text-sm font-semibold">Could not load sprites</h1>
          <p className="text-xs text-neutral-500">{atlasError}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="h-screen w-screen flex flex-col overflow-hidden bg-neutral-100 text-neutral-950">
      <input
        ref={jsonInputRef}
        type="file"
        accept="application/json,.json,.zip,application/zip"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void handleLoadJsonFile(f);
          e.target.value = "";
        }}
      />

      {refVideoUrl && (
        <video
          ref={setVideoEl}
          src={refVideoUrl}
          playsInline
          muted
          preload="auto"
          aria-hidden="true"
          className="fixed -left-[9999px] -top-[9999px] w-[160px] h-[90px] opacity-[0.001] pointer-events-none"
          onLoadedMetadata={(e) => {
            const dur = e.currentTarget.duration;
            if (Number.isFinite(dur) && dur > 0) {
              setRefVideoMeta((prev) => (prev ? { ...prev, durationSec: dur } : prev));
              const cur = refVideoSettingsRef.current;
              const nextSettings =
                cur.trimEndSec <= 0 ? { ...cur, trimEndSec: Number(dur.toFixed(2)) } : cur;
              if (nextSettings !== cur) {
                refVideoSettingsRef.current = nextSettings;
                setRefVideoSettings(nextSettings);
              }
              setProject((prev) =>
                prev.referenceVideo
                  ? {
                      ...prev,
                      referenceVideo: {
                        ...prev.referenceVideo,
                        durationSec: dur,
                        settings: nextSettings,
                      },
                      ...(prev.audio?.linkedToVideo &&
                      nextSettings.linkAudio &&
                      nextSettings !== cur
                        ? {
                            audio: {
                              ...prev.audio,
                              trimEndSec: Math.min(prev.audio.durationSec, nextSettings.trimEndSec),
                            },
                          }
                        : {}),
                    }
                  : prev
              );
            }
          }}
        />
      )}

      <StudioHeader
        projectName={project.name}
        onNewProject={handleNewProject}
        onOpenProjects={() => {
          setProjectsModalTab("projects");
          setProjectsModalOpen(true);
        }}
        onSaveJson={handleSaveJson}
        onExportBundle={() => void handleExportZipBundle()}
        onLoadJson={() => jsonInputRef.current?.click()}
        onOpenShortcuts={() => setShortcutsOpen(true)}
        onOpenExport={() => {
          setIsPlaying(false);
          setExportOpen(true);
        }}
      />

      {/* Main Workspace: Stage + Right Inspector */}
      <main className="flex-1 min-h-0 flex overflow-hidden relative">
        {!atlasReady ? (
          <div className="flex-1 flex flex-col items-center justify-center gap-2.5 text-neutral-500">
            <Loader2 className="w-5 h-5 animate-spin text-neutral-950" />
            <span className="text-xs font-medium">
              Loading sprite sheets...
            </span>
          </div>
        ) : (
          <>
            <StageViewport
              frames={project.frames}
              currentFrameIndex={currentFrameIndex}
              fps={project.fps}
              isPlaying={isPlaying}
              backdrop={project.backdrop}
              customBackdropImage={customBackdropImage}
              customBackdropTransform={activeBackdropTransform}
              customBackdropAssetId={project.customBackdropAssetId ?? null}
              customAssets={customAssets}
              selectedPropId={selectedPropId}
              onSelectProp={setSelectedPropId}
              onUpdateProp={handleUpdateProp}
              onEditCustomAsset={handleEditCustomAsset}
              onSelectCustomBackdropAsset={handleSelectCustomBackdropAsset}
              lighting={activeLighting}
              onionSkin={onionSkin}
              refVideoEl={videoEl}
              refVideoSettings={refVideoSettings}
              hasRefVideo={Boolean(refVideoUrl)}
              playbackClockRef={playbackClockRef}
              onToggleRefVideoVisible={() =>
                handleChangeRefVideoSettings({ visible: !refVideoSettingsRef.current.visible })
              }
              onToggleRefVideoInvert={() =>
                handleChangeRefVideoSettings({
                  invertColors: !refVideoSettingsRef.current.invertColors,
                })
              }
              showPivots={showPivots}
              rigMode={rigMode}
              showOutlineRef={showOutlineRef}
              outlineRefId={outlineRefId}
              outlineOpacity={outlineOpacity}
              selectedCharacterId={selectedCharacter?.id ?? null}
              selectedPart={selectedPart}
              canUndo={history.length > 0}
              canRedo={future.length > 0}
              undoLabel={history[history.length - 1]?.label ?? null}
              redoLabel={future[0]?.label ?? null}
              onSelectCharacter={setSelectedCharacterId}
              onSelectPart={setSelectedPart}
              onChangeRigMode={setRigMode}
              onToggleOutlineRef={() => setShowOutlineRef((v) => !v)}
              onChangeOutlineRefId={setOutlineRefId}
              onChangeOutlineOpacity={setOutlineOpacity}
              onUpdatePose={handleUpdatePose}
              onTogglePivots={() => setShowPivots((v) => !v)}
              onToggleOnionSkin={() =>
                setOnionSkin((o) => ({ ...o, enabled: !o.enabled }))
              }
              onToggleShadow={() => {
                if (!selectedCharacter) return;
                const turningOn = !selectedCharacter.pose.showPaperShadow;
                if (turningOn) {
                  commitHistory("Toggle Shadow");
                  setProject((prev) => ({
                    ...prev,
                    lighting: ensureVisibleShadowLighting(prev.lighting),
                    frames: prev.frames.map((f, idx) =>
                      idx !== currentFrameIndex
                        ? f
                        : {
                            ...f,
                            characters: f.characters.map((ch) => {
                              if (ch.id !== selectedCharacter.id) return ch;
                              const parts =
                                ch.pose.shadowParts && hasAnyEnabledShadowPart(ch.pose.shadowParts)
                                  ? { ...DEFAULT_SHADOW_PARTS, ...ch.pose.shadowParts }
                                  : { ...DEFAULT_SHADOW_PARTS };
                              return {
                                ...ch,
                                pose: { ...ch.pose, showPaperShadow: true, shadowParts: parts },
                              };
                            }),
                          }
                    ),
                  }));
                } else {
                  handleUpdatePose(
                    selectedCharacter.id,
                    (p) => ({ ...p, showPaperShadow: false }),
                    true,
                    "Toggle Shadow"
                  );
                }
              }}
              onFlipCharacter={() => {
                if (!selectedCharacter) return;
                handleUpdatePose(
                  selectedCharacter.id,
                  (p) => ({ ...p, flipX: !p.flipX }),
                  true,
                  "Flip Character"
                );
              }}
              onChangeBackdrop={(id: BackdropId) =>
                setProject((prev) => ({ ...prev, backdrop: id }))
              }
              onChangeBackdropTransform={handleChangeBackdropTransform}
              onResetPose={() => {
                if (!selectedCharacter) return;
                handleUpdatePose(
                  selectedCharacter.id,
                  (p) => {
                    const fresh = createPoseForCharacter(selectedCharacter.characterId ?? "cartman");
                    return { ...fresh, x: p.x, y: p.y, scale: p.scale, flipX: p.flipX };
                  },
                  true,
                  "Reset Pose"
                );
              }}
              onUndo={handleUndo}
              onRedo={handleRedo}
              onCommitHistory={commitHistory}
            />

            <PartInspector
              atlasReady={atlasReady}
              characters={currentFrame?.characters ?? []}
              selectedCharacter={selectedCharacter}
              selectedPart={selectedPart}
              backdrop={project.backdrop}
              lighting={activeLighting}
              projectName={project.name}
              width={layout.inspectorWidth}
              collapsed={layout.inspectorCollapsed}
              onResizeWidth={(w) =>
                setLayout((prev) => ({
                  ...prev,
                  inspectorWidth: clamp(w, MIN_INSPECTOR_WIDTH, MAX_INSPECTOR_WIDTH),
                }))
              }
              onResetWidth={() =>
                setLayout((prev) => ({ ...prev, inspectorWidth: DEFAULT_INSPECTOR_WIDTH }))
              }
              onToggleCollapse={() =>
                setLayout((prev) => ({
                  ...prev,
                  inspectorCollapsed: !prev.inspectorCollapsed,
                }))
              }
              onSelectPart={setSelectedPart}
              onSelectCharacter={setSelectedCharacterId}
              onAddCharacter={handleAddCharacter}
              onDeleteCharacter={handleDeleteCharacter}
              onRenameCharacter={handleRenameCharacter}
              onToggleLockCharacter={handleToggleLockCharacter}
              onScaleCharacter={handleScaleCharacter}
              onScaleAllCharacters={handleScaleAllCharacters}
              onResetCharacterScales={handleResetCharacterScales}
              onUpdatePose={handleUpdatePose}
              onApplyPreset={handleApplyPreset}
              onChangeBackdrop={(id: BackdropId) =>
                setProject((prev) => ({ ...prev, backdrop: id }))
              }
              onUploadBackdrop={handleUploadBackdrop}
              hasCustomBackdrop={Boolean(customBackdropImage)}
              backdropTransform={activeBackdropTransform}
              onChangeBackdropTransform={handleChangeBackdropTransform}
              onResetBackdropTransform={handleResetBackdropTransform}
              refVideoMeta={refVideoMeta}
              refVideoSettings={refVideoSettings}
              currentFrameTimeSec={currentFrameTimeSec}
              onUploadReferenceVideo={handleUploadReferenceVideo}
              onChangeRefVideoSettings={handleChangeRefVideoSettings}
              onExtractVideoAudio={handleExtractVideoAudio}
              onRemoveReferenceVideo={handleRemoveReferenceVideo}
              hasMissingRefVideo={Boolean(project.referenceVideo && !refVideoUrl)}
              missingRefVideoName={project.referenceVideo?.name ?? null}
              onChangeLighting={handleChangeLighting}
              onSelectLightingPreset={handleSelectLightingPreset}
              shadowStatus={shadowStatus}
              onApplyShadowsAll={handleApplyShadowsAll}
              onChangeProjectName={(name) =>
                setProject((prev) => ({ ...prev, name }))
              }
              customPresets={customPresets}
              hasCopiedPose={Boolean(copiedPose)}
              hasCopiedPart={Boolean(copiedPart)}
              totalFrames={project.frames.length}
              currentFrameIndex={currentFrameIndex}
              selectedFrameCount={selectedFrameIndices.length}
              onCopyPose={handleCopyPose}
              onPastePose={handlePastePose}
              onCopyPart={handleCopyPart}
              onPastePart={handlePastePart}
              onOffsetPartsAcrossFrames={handleOffsetPartsAcrossFrames}
              onSaveCustomPreset={handleSaveCustomPreset}
              onApplyCustomPreset={handleApplyCustomPreset}
              onDeleteCustomPreset={handleDeleteCustomPreset}
              onMoveCharacterLayer={handleMoveCharacterLayer}
              frameCamera={currentFrame?.camera ?? DEFAULT_CAMERA}
              onChangeCamera={handleChangeCamera}
              onApplyCameraToAll={handleApplyCameraToAll}
              onInterpolateCameraSelected={handleInterpolateCameraSelected}
              onOpenStoragePanel={() => {
                setProjectsModalTab("storage");
                setProjectsModalOpen(true);
              }}
              customAssets={customAssets}
              customBackdropAssetId={project.customBackdropAssetId ?? null}
              frameProps={currentFrame?.props ?? []}
              selectedPropId={selectedPropId}
              onSelectProp={setSelectedPropId}
              onCreateCustomAsset={handleCreateCustomAsset}
              onEditCustomAsset={handleEditCustomAsset}
              onDuplicateCustomAsset={handleDuplicateCustomAsset}
              onDeleteCustomAsset={handleDeleteCustomAsset}
              onSelectCustomBackdropAsset={handleSelectCustomBackdropAsset}
              onChangeCustomAssetQuality={handleChangeCustomAssetQuality}
              onAddPropToStage={handleAddPropToStage}
              onUpdateProp={handleUpdateProp}
              onDeleteProp={handleDeleteProp}
              onDuplicateProp={handleDuplicateProp}
              onMovePropOrder={handleMovePropOrder}
              onApplyPropToAllFrames={handleApplyPropToAllFrames}
            />
          </>
        )}

        {/* Quiet transient toast */}
        {toast && (
          <div className="pointer-events-none absolute bottom-4 left-1/2 -translate-x-1/2 z-40 px-3.5 py-1.5 rounded-md bg-neutral-950 text-xs font-medium text-white shadow-sm">
            {toast}
          </div>
        )}
      </main>

      <TimelinePanel
        atlasReady={atlasReady}
        frames={project.frames}
        currentFrameIndex={currentFrameIndex}
        selectedFrameIndices={selectedFrameIndices}
        fps={project.fps}
        isPlaying={isPlaying}
        loop={loop}
        backdrop={project.backdrop}
        customBackdropImage={customBackdropImage}
        customBackdropTransform={activeBackdropTransform}
        customBackdropAssetId={project.customBackdropAssetId ?? null}
        customAssets={customAssets}
        lighting={activeLighting}
        onionSkin={onionSkin}
        audio={project.audio ?? null}
        hasAudioBuffer={Boolean(audioBuffer)}
        audioScrubEnabled={audioScrubEnabled}
        waveformPeaks={waveformPeaks}
        height={layout.timelineHeight}
        collapsed={layout.timelineCollapsed}
        onResizeHeight={(h) =>
          setLayout((prev) => ({
            ...prev,
            timelineHeight: clamp(h, MIN_TIMELINE_HEIGHT, MAX_TIMELINE_HEIGHT),
          }))
        }
        onResetHeight={() =>
          setLayout((prev) => ({ ...prev, timelineHeight: DEFAULT_TIMELINE_HEIGHT }))
        }
        onToggleCollapse={() =>
          setLayout((prev) => ({
            ...prev,
            timelineCollapsed: !prev.timelineCollapsed,
          }))
        }
        onSelectFrame={handleSelectFrame}
        onClearFrameSelection={() => setSelectedFrameIndices([currentFrameIndex])}
        onReorderFrames={handleReorderFrames}
        onTogglePlay={() => setIsPlaying((p) => !p)}
        onToggleLoop={() => setLoop((l) => !l)}
        onChangeFps={(fps) => setProject((prev) => ({ ...prev, fps }))}
        onAddFrame={handleAddFrame}
        onDuplicateFrame={handleDuplicateFrame}
        onOpenTween={() => {
          setIsPlaying(false);
          setTweenOpen(true);
        }}
        onOpenAutoAnimate={() => {
          setIsPlaying(false);
          setAutoAnimateOpen(true);
        }}
        onDeleteFrame={handleDeleteFrame}
        onMoveFrame={handleMoveFrame}
        onChangeHold={handleChangeHold}
        onSetFrameMarker={handleSetFrameMarker}
        onChangeOnionSkin={setOnionSkin}
        onUploadAudio={handleUploadAudio}
        onUpdateAudio={handleUpdateAudio}
        onRemoveAudio={handleRemoveAudio}
        onToggleAudioScrub={() => setAudioScrubEnabled((v) => !v)}
      />

      <ExportModal
        open={exportOpen}
        frames={project.frames}
        defaultFps={project.fps}
        backdrop={project.backdrop}
        customBackdropImage={customBackdropImage}
        customBackdropTransform={activeBackdropTransform}
        customBackdropAssetId={project.customBackdropAssetId ?? null}
        customAssets={customAssets}
        lighting={activeLighting}
        refVideoEl={videoEl}
        refVideoSettings={refVideoSettings}
        projectName={project.name}
        audio={project.audio ?? null}
        audioBuffer={audioBuffer}
        onClose={() => setExportOpen(false)}
      />

      <TweenModal
        open={tweenOpen}
        frameA={project.frames[currentFrameIndex] ?? null}
        frameB={project.frames[currentFrameIndex + 1] ?? null}
        fps={project.fps}
        backdrop={project.backdrop}
        customBackdropImage={customBackdropImage}
        customBackdropTransform={activeBackdropTransform}
        customBackdropAssetId={project.customBackdropAssetId ?? null}
        customAssets={customAssets}
        lighting={activeLighting}
        onClose={() => setTweenOpen(false)}
        onInsert={handleInsertTweenFrames}
      />

      <AutoAnimateModal
        open={autoAnimateOpen}
        characterName={selectedCharacter?.name ?? "Character"}
        selectedCount={selectedFrameIndices.length}
        totalFrames={project.frames.length}
        onClose={() => setAutoAnimateOpen(false)}
        onApplyBlink={handleApplyBlink}
      />

      <ProjectsModal
        open={projectsModalOpen}
        initialTab={projectsModalTab}
        currentProject={project}
        onClose={() => setProjectsModalOpen(false)}
        onSaveCurrentToLibrary={handleSaveCurrentToLibrary}
        onOpenLibraryProject={handleOpenLibraryProject}
        onDuplicateLibraryProject={handleDuplicateLibraryProject}
        onNewProject={handleNewProject}
        onImportFile={() => jsonInputRef.current?.click()}
        onExportZip={() => void handleExportZipBundle()}
      />

      <ShortcutsModal
        open={shortcutsOpen}
        onClose={() => setShortcutsOpen(false)}
      />

      <AssetEditorModal
        open={assetEditor.open}
        initialAsset={assetEditor.asset}
        isNew={assetEditor.isNew}
        onClose={() => setAssetEditor({ open: false, asset: null, isNew: false })}
        onSave={handleSaveCustomAsset}
      />
    </div>
  );
}
