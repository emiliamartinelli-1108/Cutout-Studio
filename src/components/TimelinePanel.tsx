import { memo, useEffect, useRef, useState } from "react";
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Copy,
  Flag,
  Layers,
  Music,
  Pause,
  Play,
  Plus,
  Repeat,
  SkipBack,
  Sparkles,
  Trash2,
  Upload,
  Volume2,
  VolumeX,
  Wand2,
  X,
} from "lucide-react";
import {
  type AnimationFrame,
  type AudioTrackData,
  type BackdropId,
  type BackdropTransform,
  type CustomAsset,
  type LightingSettings,
  type OnionSkinSettings,
  resolveMediaTrim,
} from "../types/studio";
import { renderFrameToCanvas } from "../engine/exporter";
import { NumericValueInput } from "./NumericValueInput";

interface TimelinePanelProps {
  atlasReady: boolean;
  frames: AnimationFrame[];
  currentFrameIndex: number;
  selectedFrameIndices: number[];
  fps: number;
  isPlaying: boolean;
  loop: boolean;
  backdrop: BackdropId;
  customBackdropImage: HTMLImageElement | null;
  customBackdropTransform?: BackdropTransform;
  customBackdropAssetId?: string | null;
  customAssets?: CustomAsset[];
  lighting: LightingSettings;
  onionSkin: OnionSkinSettings;
  audio: AudioTrackData | null;
  hasAudioBuffer: boolean;
  audioScrubEnabled: boolean;
  waveformPeaks: number[];
  height: number;
  collapsed: boolean;
  onResizeHeight: (height: number) => void;
  onResetHeight: () => void;
  onToggleCollapse: () => void;
  onSelectFrame: (index: number, modifiers?: { shift?: boolean; meta?: boolean }) => void;
  onClearFrameSelection: () => void;
  onReorderFrames: (fromIndices: number[], targetIndex: number) => void;
  onTogglePlay: () => void;
  onToggleLoop: () => void;
  onChangeFps: (fps: number) => void;
  onAddFrame: () => void;
  onDuplicateFrame: () => void;
  onOpenTween: () => void;
  onOpenAutoAnimate: () => void;
  onDeleteFrame: () => void;
  onMoveFrame: (dir: -1 | 1) => void;
  onChangeHold: (multiplier: number) => void;
  onSetFrameMarker: (index: number, marker: string) => void;
  onChangeOnionSkin: (updater: (prev: OnionSkinSettings) => OnionSkinSettings) => void;
  onUploadAudio: (file: File) => void;
  onUpdateAudio: (patch: Partial<AudioTrackData>) => void;
  onRemoveAudio: () => void;
  onToggleAudioScrub: () => void;
}

interface FrameThumbProps {
  frame: AnimationFrame;
  frameIndex: number;
  atlasReady: boolean;
  backdrop: BackdropId;
  customBackdropImage: HTMLImageElement | null;
  customBackdropTransform?: BackdropTransform;
  customBackdropAssetId?: string | null;
  customAssets?: CustomAsset[];
  lighting: LightingSettings;
  isPlaying: boolean;
}

const FrameThumb = memo(function FrameThumb({
  frame,
  frameIndex,
  atlasReady,
  backdrop,
  customBackdropImage,
  customBackdropTransform,
  customBackdropAssetId,
  customAssets,
  lighting,
  isPlaying,
}: FrameThumbProps) {
  const ref = useRef<HTMLCanvasElement | null>(null);
  const hasRenderedRef = useRef(false);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas || !atlasReady) return;
    if (isPlaying && hasRenderedRef.current) return;
    renderFrameToCanvas(
      canvas,
      frame,
      backdrop,
      customBackdropImage,
      lighting,
      customBackdropTransform,
      null,
      undefined,
      false,
      frameIndex,
      customAssets,
      customBackdropAssetId
    );
    hasRenderedRef.current = true;
  }, [
    frame,
    frameIndex,
    atlasReady,
    backdrop,
    customBackdropImage,
    customBackdropTransform,
    customBackdropAssetId,
    customAssets,
    lighting,
    isPlaying,
  ]);

  return (
    <canvas
      ref={ref}
      width={160}
      height={90}
      className="block w-full h-full object-cover rounded-[3px]"
    />
  );
});

interface AudioWaveformProps {
  peaks: number[];
  audioDurationSec: number;
  totalDurationSec: number;
  offsetSec: number;
  trimStartSec?: number;
  trimEndSec?: number;
  playheadSec: number;
  muted: boolean;
  onSeekRatio: (ratio: number) => void;
}

function AudioWaveform({
  peaks,
  audioDurationSec,
  totalDurationSec,
  offsetSec,
  trimStartSec = 0,
  trimEndSec,
  playheadSec,
  muted,
  onSeekRatio,
}: AudioWaveformProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = Math.max(100, Math.round(rect.width * dpr));
    const height = Math.max(20, Math.round(rect.height * dpr));
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }

    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, width, height);

    const safeTotal = Math.max(0.1, totalDurationSec);
    const safeDur = Math.max(0.01, audioDurationSec);
    const trim = resolveMediaTrim(safeDur, trimStartSec, trimEndSec);
    const startX = (offsetSec / safeTotal) * width;
    const audioW = (trim.length / safeTotal) * width;

    const clampedStart = Math.max(0, startX);
    const clampedEnd = Math.min(width, startX + audioW);
    if (clampedEnd > clampedStart) {
      ctx.fillStyle = muted ? "rgba(113,113,122,0.1)" : "rgba(10,10,10,0.06)";
      ctx.fillRect(clampedStart, 2 * dpr, clampedEnd - clampedStart, height - 4 * dpr);
      ctx.strokeStyle = muted ? "#a1a1aa" : "#18181b";
      ctx.lineWidth = 1 * dpr;
      ctx.strokeRect(
        clampedStart + 0.5,
        2 * dpr + 0.5,
        Math.max(1, clampedEnd - clampedStart - 1),
        height - 4 * dpr - 1
      );
    }

    if (peaks.length > 0 && audioW > 1 && trim.length > 0) {
      const startIdx = Math.max(0, Math.floor((trim.start / safeDur) * peaks.length));
      const endIdx = Math.min(peaks.length, Math.max(startIdx + 1, Math.ceil((trim.end / safeDur) * peaks.length)));
      const slicedCount = Math.max(1, endIdx - startIdx);
      const midY = height / 2;
      const maxBarH = (height - 8 * dpr) / 2;
      const barStep = audioW / slicedCount;
      const barW = Math.max(1.5 * dpr, barStep * 0.65);

      ctx.fillStyle = muted ? "#a1a1aa" : "#0a0a0a";
      for (let k = 0; k < slicedCount; k++) {
        const bx = startX + k * barStep;
        if (bx + barW < 0 || bx > width) continue;
        const amp = Math.max(0.08, peaks[startIdx + k] ?? 0) * maxBarH;
        ctx.fillRect(bx, midY - amp, barW, amp * 2);
      }
    }

    const px = Math.max(0, Math.min(width - 2 * dpr, (playheadSec / safeTotal) * width));
    ctx.fillStyle = "#0a0a0a";
    ctx.fillRect(px, 0, 2 * dpr, height);
  }, [peaks, audioDurationSec, totalDurationSec, offsetSec, trimStartSec, trimEndSec, playheadSec, muted]);

  return (
    <canvas
      ref={canvasRef}
      onClick={(e) => {
        const rect = e.currentTarget.getBoundingClientRect();
        if (rect.width <= 0) return;
        const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
        onSeekRatio(ratio);
      }}
      className="w-full h-7 rounded bg-neutral-50 border border-neutral-200 cursor-pointer block"
      title="Click waveform to jump to a frame"
    />
  );
}

const FPS_OPTIONS = [4, 6, 8, 10, 12, 15, 24];

export function TimelinePanel({
  atlasReady,
  frames,
  currentFrameIndex,
  selectedFrameIndices,
  fps,
  isPlaying,
  loop,
  backdrop,
  customBackdropImage,
  customBackdropTransform,
  customBackdropAssetId,
  customAssets,
  lighting,
  onionSkin,
  audio,
  hasAudioBuffer,
  audioScrubEnabled,
  waveformPeaks,
  height,
  collapsed,
  onResizeHeight,
  onResetHeight,
  onToggleCollapse,
  onSelectFrame,
  onClearFrameSelection,
  onReorderFrames,
  onTogglePlay,
  onToggleLoop,
  onChangeFps,
  onAddFrame,
  onDuplicateFrame,
  onOpenTween,
  onOpenAutoAnimate,
  onDeleteFrame,
  onMoveFrame,
  onChangeHold,
  onSetFrameMarker,
  onChangeOnionSkin,
  onUploadAudio,
  onUpdateAudio,
  onRemoveAudio,
  onToggleAudioScrub,
}: TimelinePanelProps) {
  const [showOnionSettings, setShowOnionSettings] = useState(false);
  const [markerPopoverOpen, setMarkerPopoverOpen] = useState(false);
  const [markerDraft, setMarkerDraft] = useState("");
  const [isResizing, setIsResizing] = useState(false);
  const [draggingIdx, setDraggingIdx] = useState<number | null>(null);
  const [dropTargetIdx, setDropTargetIdx] = useState<number | null>(null);
  const audioInputRef = useRef<HTMLInputElement | null>(null);
  const resizeStartRef = useRef<{ y: number; startH: number } | null>(null);

  const handleResizePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    resizeStartRef.current = { y: e.clientY, startH: height };
    setIsResizing(true);
  };

  const handleResizePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!resizeStartRef.current) return;
    const dy = resizeStartRef.current.y - e.clientY;
    onResizeHeight(resizeStartRef.current.startH + dy);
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

  const thumbH = Math.max(40, Math.min(240, height - 118));
  const thumbW = Math.round(thumbH * (16 / 9));

  const activeFrame = frames[currentFrameIndex];
  const safeFps = Math.max(1, fps);
  const totalSlots = frames.reduce(
    (sum, f) => sum + Math.max(1, f.durationMultiplier),
    0
  );
  const totalSeconds = totalSlots / safeFps;
  const slotsBeforeCurrent = frames
    .slice(0, currentFrameIndex)
    .reduce((sum, f) => sum + Math.max(1, f.durationMultiplier), 0);
  const playheadSec = slotsBeforeCurrent / safeFps;
  const canTween = currentFrameIndex < frames.length - 1;
  const selectedSet = new Set(selectedFrameIndices);
  const multiSelected = selectedFrameIndices.length > 1;

  const openMarkerEditor = () => {
    setMarkerDraft(activeFrame?.marker ?? "");
    setMarkerPopoverOpen((v) => !v);
  };

  const commitMarker = () => {
    onSetFrameMarker(currentFrameIndex, markerDraft.trim());
    setMarkerPopoverOpen(false);
  };

  const handleSeekRatio = (ratio: number) => {
    const targetSlot = ratio * totalSlots;
    let acc = 0;
    for (let i = 0; i < frames.length; i++) {
      acc += Math.max(1, frames[i].durationMultiplier);
      if (targetSlot < acc) {
        onSelectFrame(i);
        return;
      }
    }
    onSelectFrame(Math.max(0, frames.length - 1));
  };

  return (
    <section
      aria-label="Animation timeline"
      style={collapsed ? undefined : { height }}
      className={`shrink-0 border-t border-neutral-200 bg-white flex flex-col select-none relative z-10 ${
        collapsed ? "h-10" : ""
      }`}
    >
      {/* Top Drag Resize Handle */}
      {!collapsed && (
        <div
          role="separator"
          aria-orientation="horizontal"
          aria-label="Resize frames timeline panel"
          aria-valuenow={Math.round(height)}
          aria-valuemin={128}
          aria-valuemax={440}
          onPointerDown={handleResizePointerDown}
          onPointerMove={handleResizePointerMove}
          onPointerUp={handleResizePointerUp}
          onPointerCancel={handleResizePointerUp}
          onDoubleClick={onResetHeight}
          title="Drag to resize · Double-click to reset"
          className="group absolute left-0 right-0 -top-1.5 h-3 z-20 cursor-row-resize touch-none flex items-center justify-center"
        >
          <div
            className={`h-[3px] w-14 rounded-full transition-colors ${
              isResizing
                ? "bg-neutral-950"
                : "bg-transparent group-hover:bg-neutral-400"
            }`}
          />
        </div>
      )}

      <input
        ref={audioInputRef}
        type="file"
        accept="audio/*,video/*,.mp3,.wav,.ogg,.m4a,.mp4,.webm,.mov"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) onUploadAudio(f);
          e.target.value = "";
        }}
      />

      {showOnionSettings && (
        <div className="absolute bottom-full mb-1.5 left-4 z-30 w-64 rounded-lg bg-white border border-neutral-200 shadow-lg p-3.5 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-neutral-950">
              Onion Skinning
            </span>
            <button
              type="button"
              onClick={() =>
                onChangeOnionSkin((o) => ({ ...o, enabled: !o.enabled }))
              }
              className={`px-2 py-0.5 rounded text-[11px] font-medium cursor-pointer border ${
                onionSkin.enabled
                  ? "bg-neutral-950 text-white border-neutral-950"
                  : "bg-white text-neutral-600 border-neutral-200"
              }`}
            >
              {onionSkin.enabled ? "On" : "Off"}
            </button>
          </div>

          <div className="space-y-2 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="text-neutral-600">Previous frames</span>
              <div className="flex gap-1">
                {[0, 1, 2, 3].map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => onChangeOnionSkin((o) => ({ ...o, prevCount: n }))}
                    className={`w-6 h-6 rounded text-[11px] font-mono-num cursor-pointer border ${
                      onionSkin.prevCount === n
                        ? "bg-neutral-950 text-white border-neutral-950"
                        : "bg-white text-neutral-600 border-neutral-200 hover:border-neutral-400"
                    }`}
                  >
                    {n}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between gap-2">
              <span className="text-neutral-600">Next frames</span>
              <div className="flex gap-1">
                {[0, 1, 2, 3].map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => onChangeOnionSkin((o) => ({ ...o, nextCount: n }))}
                    className={`w-6 h-6 rounded text-[11px] font-mono-num cursor-pointer border ${
                      onionSkin.nextCount === n
                        ? "bg-neutral-950 text-white border-neutral-950"
                        : "bg-white text-neutral-600 border-neutral-200 hover:border-neutral-400"
                    }`}
                  >
                    {n}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center gap-2 pt-1">
              <span className="text-neutral-500 w-14">Opacity</span>
              <input
                type="range"
                min={0.1}
                max={0.75}
                step={0.05}
                value={onionSkin.opacity}
                onChange={(e) =>
                  onChangeOnionSkin((o) => ({
                    ...o,
                    opacity: Number(e.target.value),
                  }))
                }
                className="studio-slider flex-1"
              />
              <NumericValueInput
                value={onionSkin.opacity}
                min={0.1}
                max={0.75}
                step={0.05}
                displayScale={100}
                suffix="%"
                ariaLabel="Onion skin opacity"
                className="w-16"
                onChange={(v) =>
                  onChangeOnionSkin((o) => ({
                    ...o,
                    opacity: v,
                  }))
                }
              />
            </div>

            <label className="flex items-center justify-between pt-1 cursor-pointer">
              <span className="text-neutral-600">Color tint</span>
              <input
                type="checkbox"
                checked={onionSkin.tintEnabled}
                onChange={(e) =>
                  onChangeOnionSkin((o) => ({ ...o, tintEnabled: e.target.checked }))
                }
                className="accent-neutral-950 w-3.5 h-3.5 cursor-pointer"
              />
            </label>
          </div>
        </div>
      )}

      {markerPopoverOpen && activeFrame && (
        <div className="absolute bottom-full mb-1.5 right-4 z-30 w-64 rounded-lg bg-white border border-neutral-200 shadow-lg p-3 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-neutral-950">
              Frame {currentFrameIndex + 1} Marker
            </span>
            <button
              type="button"
              onClick={() => setMarkerPopoverOpen(false)}
              className="p-0.5 text-neutral-400 hover:text-neutral-950 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <input
            type="text"
            autoFocus
            value={markerDraft}
            onChange={(e) => setMarkerDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") commitMarker();
              if (e.key === "Escape") setMarkerPopoverOpen(false);
            }}
            placeholder="e.g. Walk in, Punchline, Cue SFX"
            className="w-full px-2.5 py-1.5 rounded-md text-xs border border-neutral-200 focus:outline-none focus:ring-1 focus:ring-neutral-950"
          />
          <div className="flex items-center justify-between gap-2">
            {activeFrame.marker ? (
              <button
                type="button"
                onClick={() => {
                  onSetFrameMarker(currentFrameIndex, "");
                  setMarkerPopoverOpen(false);
                }}
                className="text-[11px] text-neutral-500 hover:text-red-600 cursor-pointer"
              >
                Clear
              </button>
            ) : (
              <span />
            )}
            <button
              type="button"
              onClick={commitMarker}
              className="px-2.5 py-1 rounded text-[11px] font-medium bg-neutral-950 text-white hover:bg-neutral-800 cursor-pointer"
            >
              Save Note
            </button>
          </div>
        </div>
      )}

      {/* Timeline Controls Bar — grouped into Transport, Timing/Guides, Frame Actions, Order & Collapse */}
      <div className="h-10 shrink-0 px-4 flex items-center justify-between gap-3 border-b border-neutral-200 bg-white overflow-x-auto">
        <div className="flex items-center gap-2 shrink-0">
          {/* Transport */}
          <div className="flex items-center gap-0.5 shrink-0">
            <button
              type="button"
              onClick={() => onSelectFrame(0)}
              className="inline-flex items-center justify-center w-7 h-7 rounded-md text-neutral-600 hover:text-neutral-950 hover:bg-neutral-100 transition-colors cursor-pointer"
              title="Go to first frame"
              aria-label="Go to first frame"
            >
              <SkipBack className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={() => onSelectFrame(Math.max(0, currentFrameIndex - 1))}
              className="inline-flex items-center justify-center w-7 h-7 rounded-md text-neutral-600 hover:text-neutral-950 hover:bg-neutral-100 transition-colors cursor-pointer"
              title="Previous frame (Left Arrow)"
              aria-label="Previous frame"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={onTogglePlay}
              className="inline-flex items-center gap-1.5 h-7 px-3 mx-0.5 rounded-md text-xs font-medium bg-neutral-950 text-white hover:bg-neutral-800 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              title="Play or pause (Space)"
            >
              {isPlaying ? (
                <>
                  <Pause className="w-3 h-3" /> Pause
                </>
              ) : (
                <>
                  <Play className="w-3 h-3" /> Play
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() =>
                onSelectFrame(Math.min(frames.length - 1, currentFrameIndex + 1))
              }
              className="inline-flex items-center justify-center w-7 h-7 rounded-md text-neutral-600 hover:text-neutral-950 hover:bg-neutral-100 transition-colors cursor-pointer"
              title="Next frame (Right Arrow)"
              aria-label="Next frame"
            >
              <ChevronRight className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={onToggleLoop}
              className={`inline-flex items-center justify-center w-7 h-7 rounded-md transition-colors cursor-pointer border ${
                loop
                  ? "bg-neutral-950 text-white border-neutral-950"
                  : "bg-white text-neutral-500 border-neutral-200 hover:text-neutral-950 hover:border-neutral-400"
              }`}
              title="Loop playback"
              aria-label="Loop playback"
            >
              <Repeat className="w-3 h-3" />
            </button>
          </div>

          <span className="h-4 w-px bg-neutral-200 shrink-0" aria-hidden="true" />

          {/* Timing & Counter */}
          <div className="flex items-center gap-2 shrink-0">
            <div className="flex items-center gap-1">
              <label htmlFor="fps-select" className="text-[11px] font-medium text-neutral-500">
                FPS
              </label>
              <select
                id="fps-select"
                value={fps}
                onChange={(e) => onChangeFps(Number(e.target.value))}
                className="font-mono-num h-7 bg-white text-neutral-950 font-medium text-[11px] px-1.5 rounded-md border border-neutral-200 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-neutral-950 cursor-pointer"
              >
                {FPS_OPTIONS.map((v) => (
                  <option key={v} value={v}>
                    {v}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-1 font-mono-num text-[11px] text-neutral-900 whitespace-nowrap">
              <span className="font-medium">
                {String(currentFrameIndex + 1).padStart(2, "0")}/
                {String(frames.length).padStart(2, "0")}
              </span>
              <span className="text-neutral-400 hidden sm:inline">
                · {totalSeconds.toFixed(1)}s
              </span>
            </div>
          </div>

          <span className="h-4 w-px bg-neutral-200 hidden sm:inline-block shrink-0" aria-hidden="true" />

          {/* Onion Skin & Multi-Selection */}
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setShowOnionSettings((v) => !v)}
              className={`hidden sm:inline-flex items-center gap-1 h-7 px-2.5 rounded-md text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap border ${
                showOnionSettings || onionSkin.enabled
                  ? "bg-neutral-950 text-white border-neutral-950"
                  : "bg-white text-neutral-600 border-neutral-200 hover:text-neutral-950 hover:border-neutral-400"
              }`}
            >
              <Layers className="w-3 h-3" />
              Onion
            </button>

            {multiSelected && (
              <button
                type="button"
                onClick={onClearFrameSelection}
                className="inline-flex items-center gap-1 h-6 px-2 rounded bg-neutral-950 text-white text-[10px] font-medium cursor-pointer whitespace-nowrap"
                title="Click to clear multi-selection"
              >
                {selectedFrameIndices.length} selected ×
              </button>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {/* Hold Beats */}
          {activeFrame && (
            <div className="hidden lg:flex items-center gap-1.5 shrink-0">
              <span className="text-[11px] font-medium text-neutral-500">Hold</span>
              <div className="flex items-center gap-0.5 p-0.5 h-7 rounded-md bg-neutral-100 border border-neutral-200">
                {[1, 2, 3, 4].map((h) => (
                  <button
                    key={h}
                    type="button"
                    onClick={() => onChangeHold(h)}
                    className={`h-full px-1.5 rounded text-[11px] font-medium font-mono-num transition-colors cursor-pointer ${
                      activeFrame.durationMultiplier === h
                        ? "bg-neutral-950 text-white"
                        : "text-neutral-600 hover:text-neutral-950"
                    }`}
                    title={
                      multiSelected
                        ? `Set ${h}x hold on ${selectedFrameIndices.length} selected frames`
                        : `Hold this frame for ${h} beat${h > 1 ? "s" : ""}`
                    }
                  >
                    {h}x
                  </button>
                ))}
              </div>
            </div>
          )}

          <span className="h-4 w-px bg-neutral-200 hidden lg:inline-block shrink-0" aria-hidden="true" />

          {/* Frame Creation & Tools */}
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={onAddFrame}
              className="inline-flex items-center gap-1 h-7 px-2 rounded-md text-[11px] font-medium bg-white text-neutral-900 border border-neutral-200 hover:border-neutral-400 cursor-pointer whitespace-nowrap"
              title="Add frame after current (N)"
            >
              <Plus className="w-3 h-3" /> Add
            </button>

            <button
              type="button"
              onClick={onDuplicateFrame}
              className="inline-flex items-center gap-1 h-7 px-2 rounded-md text-[11px] font-medium bg-white text-neutral-900 border border-neutral-200 hover:border-neutral-400 cursor-pointer whitespace-nowrap"
              title={
                multiSelected
                  ? `Duplicate ${selectedFrameIndices.length} selected frames`
                  : "Duplicate current frame (Ctrl+D)"
              }
            >
              <Copy className="w-3 h-3" /> Dup
            </button>

            <button
              type="button"
              onClick={onOpenTween}
              disabled={!canTween}
              className="inline-flex items-center gap-1 h-7 px-2 rounded-md text-[11px] font-medium bg-white text-neutral-900 border border-neutral-200 hover:border-neutral-400 disabled:opacity-35 disabled:pointer-events-none cursor-pointer whitespace-nowrap"
              title="Preview and insert eased in-between frames to the next frame"
            >
              <Wand2 className="w-3 h-3" /> Tween
            </button>

            <button
              type="button"
              onClick={onOpenAutoAnimate}
              className="inline-flex items-center gap-1 h-7 px-2 rounded-md text-[11px] font-medium bg-white text-neutral-900 border border-neutral-200 hover:border-neutral-400 cursor-pointer whitespace-nowrap"
              title="Generate auto-blinks across frames"
            >
              <Sparkles className="w-3 h-3" /> Auto
            </button>

            <button
              type="button"
              onClick={openMarkerEditor}
              className={`inline-flex items-center justify-center w-7 h-7 rounded-md border cursor-pointer transition-colors ${
                activeFrame?.marker || markerPopoverOpen
                  ? "bg-amber-100 border-amber-400 text-amber-900"
                  : "bg-white border-neutral-200 text-neutral-600 hover:text-neutral-950 hover:border-neutral-400"
              }`}
              title={activeFrame?.marker ? `Marker: ${activeFrame.marker}` : "Add marker/note to frame"}
              aria-label="Frame marker"
            >
              <Flag className="w-3.5 h-3.5" />
            </button>
          </div>

          <span className="h-4 w-px bg-neutral-200 shrink-0" aria-hidden="true" />

          {/* Frame Reorder & Remove */}
          <div className="inline-flex items-center h-7 rounded-md border border-neutral-200 bg-white overflow-hidden divide-x divide-neutral-200 shrink-0">
            <button
              type="button"
              onClick={() => onMoveFrame(-1)}
              disabled={currentFrameIndex === 0}
              className="inline-flex items-center justify-center w-7 h-full text-neutral-600 hover:text-neutral-950 hover:bg-neutral-100 disabled:opacity-30 disabled:pointer-events-none cursor-pointer"
              title="Move frame left"
              aria-label="Move frame left"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onMoveFrame(1)}
              disabled={currentFrameIndex === frames.length - 1}
              className="inline-flex items-center justify-center w-7 h-full text-neutral-600 hover:text-neutral-950 hover:bg-neutral-100 disabled:opacity-30 disabled:pointer-events-none cursor-pointer"
              title="Move frame right"
              aria-label="Move frame right"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={onDeleteFrame}
              disabled={frames.length <= 1}
              className="inline-flex items-center justify-center w-7 h-full text-neutral-600 hover:text-red-600 hover:bg-red-50 disabled:opacity-30 disabled:pointer-events-none cursor-pointer"
              title={
                multiSelected
                  ? `Delete ${selectedFrameIndices.length} selected frames`
                  : "Delete current frame"
              }
              aria-label="Delete frame"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>

          <button
            type="button"
            onClick={onToggleCollapse}
            className="inline-flex items-center justify-center w-7 h-7 rounded-md text-neutral-600 hover:text-neutral-950 hover:bg-neutral-100 border border-neutral-200 bg-white cursor-pointer shrink-0"
            title={collapsed ? "Expand frames panel" : "Minimize frames panel"}
            aria-label={collapsed ? "Expand frames panel" : "Minimize frames panel"}
          >
            {collapsed ? (
              <ChevronUp className="w-3.5 h-3.5" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5" />
            )}
          </button>
        </div>
      </div>

      {/* Horizontal Filmstrip with Drag-and-Drop Reorder, Multi-Select, and Markers */}
      {!collapsed && (
        <div
          className="flex-1 min-h-0 overflow-x-auto overflow-y-hidden px-4 py-2 flex items-center gap-2.5 bg-neutral-50"
          onDragOver={(e) => e.preventDefault()}
        >
          {frames.map((frame, idx) => {
            const isCurrent = idx === currentFrameIndex;
            const isInMulti = selectedSet.has(idx) && !isCurrent;
            const isPrevOnion =
              onionSkin.enabled &&
              !isPlaying &&
              idx < currentFrameIndex &&
              currentFrameIndex - idx <= onionSkin.prevCount;
            const isNextOnion =
              onionSkin.enabled &&
              !isPlaying &&
              idx > currentFrameIndex &&
              idx - currentFrameIndex <= onionSkin.nextCount;
            const isDropBefore = dropTargetIdx === idx && draggingIdx !== null && draggingIdx !== idx;

            return (
              <div
                key={frame.id}
                draggable
                onDragStart={(e) => {
                  setDraggingIdx(idx);
                  e.dataTransfer.effectAllowed = "move";
                  e.dataTransfer.setData("text/plain", String(idx));
                }}
                onDragOver={(e) => {
                  e.preventDefault();
                  e.dataTransfer.dropEffect = "move";
                  if (dropTargetIdx !== idx) setDropTargetIdx(idx);
                }}
                onDragLeave={() => {
                  if (dropTargetIdx === idx) setDropTargetIdx(null);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  if (draggingIdx !== null) {
                    const sources = selectedSet.has(draggingIdx)
                      ? selectedFrameIndices
                      : [draggingIdx];
                    onReorderFrames(sources, idx);
                  }
                  setDraggingIdx(null);
                  setDropTargetIdx(null);
                }}
                onDragEnd={() => {
                  setDraggingIdx(null);
                  setDropTargetIdx(null);
                }}
                className={`relative shrink-0 ${draggingIdx === idx ? "opacity-45" : ""}`}
              >
                {isDropBefore && (
                  <div className="absolute -left-1.5 top-0 bottom-0 w-1 rounded-full bg-neutral-950 z-20" />
                )}

                {frame.marker && (
                  <div
                    className="absolute -top-2.5 left-1 max-w-[92%] z-10 px-1.5 py-0.5 rounded bg-amber-300 text-amber-950 text-[9px] font-semibold leading-none truncate shadow-sm cursor-pointer"
                    title={`Marker: ${frame.marker}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelectFrame(idx);
                      setMarkerDraft(frame.marker ?? "");
                      setMarkerPopoverOpen(true);
                    }}
                  >
                    {frame.marker}
                  </div>
                )}

                <button
                  type="button"
                  onClick={(e) =>
                    onSelectFrame(idx, {
                      shift: e.shiftKey,
                      meta: e.metaKey || e.ctrlKey,
                    })
                  }
                  style={{ width: thumbW, height: thumbH }}
                  className={`group relative block rounded-md p-[2px] transition-[box-shadow,background-color] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-950 ${
                    isCurrent
                      ? "ring-2 ring-neutral-950 bg-neutral-950"
                      : isInMulti
                      ? "ring-2 ring-blue-500 bg-blue-500/20"
                      : isPrevOnion || isNextOnion
                      ? "ring-1 ring-neutral-500 bg-neutral-200"
                      : "ring-1 ring-neutral-200 hover:ring-neutral-400 bg-white"
                  }`}
                  title={`Frame ${idx + 1}${frame.durationMultiplier > 1 ? ` (Hold ${frame.durationMultiplier}x)` : ""}${frame.marker ? ` · ${frame.marker}` : ""} — Drag to reorder · Shift-click to multi-select`}
                >
                  <div className="w-full h-full overflow-hidden rounded-[4px] bg-white">
                    <FrameThumb
                      frame={frame}
                      frameIndex={idx}
                      atlasReady={atlasReady}
                      backdrop={backdrop}
                      customBackdropImage={customBackdropImage}
                      customBackdropTransform={customBackdropTransform}
                      customBackdropAssetId={customBackdropAssetId}
                      customAssets={customAssets}
                      lighting={lighting}
                      isPlaying={isPlaying}
                    />
                  </div>
                  <div className="absolute bottom-1 left-1.5 right-1.5 flex items-center justify-between pointer-events-none">
                    <span className="font-mono-num text-[10px] font-medium px-1.5 py-0.5 rounded bg-neutral-950/85 text-white">
                      {idx + 1}
                    </span>
                    <div className="flex items-center gap-1">
                      {frame.camera &&
                        (frame.camera.zoom !== 1 ||
                          frame.camera.panX !== 0 ||
                          frame.camera.panY !== 0 ||
                          frame.camera.shake > 0) && (
                          <span className="text-[9px] font-semibold px-1 py-0.5 rounded bg-white/90 text-neutral-900 border border-neutral-300">
                            CAM
                          </span>
                        )}
                      {frame.durationMultiplier > 1 && (
                        <span className="font-mono-num text-[10px] font-medium px-1.5 py-0.5 rounded bg-white/95 text-neutral-950 border border-neutral-300">
                          {frame.durationMultiplier}x
                        </span>
                      )}
                    </div>
                  </div>
                </button>
              </div>
            );
          })}

          <button
            type="button"
            onClick={onAddFrame}
            style={{ width: Math.max(72, Math.round(thumbW * 0.72)), height: thumbH }}
            className="shrink-0 rounded-md border border-dashed border-neutral-300 hover:border-neutral-950 bg-white hover:bg-neutral-50 flex flex-col items-center justify-center gap-1 text-neutral-500 hover:text-neutral-950 transition-colors cursor-pointer"
            title="Add new frame"
          >
            <Plus className="w-4 h-4" />
            {thumbH >= 60 && <span className="text-[11px] font-medium">New Frame</span>}
          </button>
        </div>
      )}

      {/* Audio Track Lane */}
      {!collapsed && (
        <div className="h-[46px] shrink-0 px-4 border-t border-neutral-200 bg-white flex items-center gap-3">
          <div className="flex items-center gap-1.5 text-[11px] font-medium text-neutral-600 shrink-0 w-[62px]">
            <Music className="w-3.5 h-3.5 text-neutral-900" />
            <span>Audio</span>
          </div>

          {!audio ? (
            <div className="flex-1 flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => audioInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-medium bg-neutral-950 text-white hover:bg-neutral-800 transition-colors cursor-pointer whitespace-nowrap"
              >
                <Upload className="w-3 h-3" />
                Add Audio / Video
              </button>
              <span className="text-[11px] text-neutral-400 truncate">
                MP3, WAV, OGG, M4A, or import audio from MP4 / WebM / MOV
              </span>
            </div>
          ) : (
            <div className="flex-1 flex items-center gap-2 min-w-0">
              <div className="shrink-0 max-w-[130px] hidden sm:flex flex-col leading-tight">
                <span
                  className="text-[11px] font-medium text-neutral-900 truncate"
                  title={audio.name}
                >
                  {audio.name}
                </span>
                <span className="font-mono-num text-[10px] text-neutral-500">
                  {hasAudioBuffer ? (
                    (() => {
                      const trim = resolveMediaTrim(
                        audio.durationSec,
                        audio.trimStartSec,
                        audio.trimEndSec
                      );
                      const isTrimmed =
                        trim.start > 0.01 || trim.end < audio.durationSec - 0.05;
                      return isTrimmed
                        ? `${trim.length.toFixed(1)}s trimmed`
                        : `${audio.durationSec.toFixed(1)}s`;
                    })()
                  ) : (
                    <span className="text-amber-700 font-medium">Missing file</span>
                  )}
                </span>
              </div>

              {!hasAudioBuffer ? (
                <div className="flex-1 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => audioInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-medium bg-amber-100 text-amber-900 border border-amber-400 hover:bg-amber-200 cursor-pointer whitespace-nowrap"
                  >
                    <Upload className="w-3 h-3" />
                    Relink Audio File
                  </button>
                  <span className="text-[11px] text-neutral-500 truncate hidden md:inline">
                    File not found in this browser’s storage
                  </span>
                </div>
              ) : (
                <div className="flex-1 min-w-[100px]">
                  <AudioWaveform
                    peaks={waveformPeaks}
                    audioDurationSec={audio.durationSec}
                    totalDurationSec={totalSeconds}
                    offsetSec={audio.offsetSec}
                    trimStartSec={audio.trimStartSec}
                    trimEndSec={audio.trimEndSec}
                    playheadSec={playheadSec}
                    muted={audio.muted}
                    onSeekRatio={handleSeekRatio}
                  />
                </div>
              )}

              {hasAudioBuffer && (
                <button
                  type="button"
                  onClick={onToggleAudioScrub}
                  className={`hidden md:inline-flex items-center h-7 px-2.5 rounded-md text-[11px] font-medium border cursor-pointer shrink-0 transition-colors ${
                    audioScrubEnabled
                      ? "bg-neutral-950 text-white border-neutral-950"
                      : "bg-white text-neutral-600 border-neutral-200 hover:border-neutral-400 hover:text-neutral-950"
                  }`}
                  title="Hear a short audio snippet when stepping frames"
                >
                  Scrub
                </button>
              )}

              <span className="h-4 w-px bg-neutral-200 shrink-0" aria-hidden="true" />

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => onUpdateAudio({ muted: !audio.muted })}
                  className={`inline-flex items-center justify-center w-7 h-7 rounded-md border transition-colors cursor-pointer ${
                    audio.muted
                      ? "bg-neutral-950 text-white border-neutral-950"
                      : "bg-white text-neutral-700 border-neutral-200 hover:border-neutral-400"
                  }`}
                  title={audio.muted ? "Unmute audio" : "Mute audio"}
                  aria-label={audio.muted ? "Unmute audio" : "Mute audio"}
                >
                  {audio.muted ? (
                    <VolumeX className="w-3.5 h-3.5" />
                  ) : (
                    <Volume2 className="w-3.5 h-3.5" />
                  )}
                </button>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={audio.muted ? 0 : audio.volume}
                  onChange={(e) =>
                    onUpdateAudio({
                      volume: Number(e.target.value),
                      muted: false,
                    })
                  }
                  className="studio-slider w-14 hidden lg:block"
                  aria-label="Audio volume"
                  title={`Volume ${Math.round(audio.volume * 100)}%`}
                />
              </div>

              <div className="hidden xl:flex items-center gap-1.5 shrink-0">
                <label htmlFor="audio-offset" className="text-[11px] font-medium text-neutral-500">
                  Start
                </label>
                <NumericValueInput
                  id="audio-offset"
                  value={Number(audio.offsetSec.toFixed(2))}
                  min={-600}
                  max={600}
                  step={0.05}
                  suffix="s"
                  ariaLabel="Audio start offset"
                  title="Start offset in seconds"
                  className="w-[62px]"
                  onChange={(v) =>
                    onUpdateAudio({ offsetSec: Number.isFinite(v) ? Number(v.toFixed(2)) : 0 })
                  }
                />
              </div>

              <span className="h-4 w-px bg-neutral-200 shrink-0" aria-hidden="true" />

              <div className="inline-flex items-center h-7 rounded-md border border-neutral-200 bg-white overflow-hidden divide-x divide-neutral-200 shrink-0">
                <button
                  type="button"
                  onClick={() => audioInputRef.current?.click()}
                  className="inline-flex items-center justify-center w-7 h-full text-neutral-600 hover:text-neutral-950 hover:bg-neutral-100 cursor-pointer"
                  title="Replace or relink audio file"
                  aria-label="Replace audio file"
                >
                  <Upload className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={onRemoveAudio}
                  className="inline-flex items-center justify-center w-7 h-full text-neutral-600 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                  title="Remove audio track"
                  aria-label="Remove audio track"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
