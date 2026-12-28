import { useState } from "react";
import { Check, Download, Film, Image as ImageIcon, Loader2, Music, X } from "lucide-react";
import {
  type AnimationFrame,
  type AudioTrackData,
  type BackdropId,
  type BackdropTransform,
  type CustomAsset,
  type LightingSettings,
  type ReferenceVideoSettings,
} from "../types/studio";
import {
  type ExportQuality,
  exportToGif,
  exportToMp4,
  triggerBlobDownload,
} from "../engine/exporter";

interface ExportModalProps {
  open: boolean;
  frames: AnimationFrame[];
  defaultFps: number;
  backdrop: BackdropId;
  customBackdropImage: HTMLImageElement | null;
  customBackdropTransform?: BackdropTransform;
  customBackdropAssetId?: string | null;
  customAssets?: CustomAsset[];
  lighting: LightingSettings;
  refVideoEl?: HTMLVideoElement | null;
  refVideoSettings?: ReferenceVideoSettings;
  projectName: string;
  audio?: AudioTrackData | null;
  audioBuffer?: AudioBuffer | null;
  onClose: () => void;
}

const RESOLUTIONS = [
  { id: "640", label: "640 × 360 (Compact)", w: 640, h: 360 },
  { id: "960", label: "960 × 540 (Balanced)", w: 960, h: 540 },
  { id: "1280", label: "1280 × 720 (HD)", w: 1280, h: 720 },
  { id: "1920", label: "1920 × 1080 (Full HD)", w: 1920, h: 1080 },
];

const QUALITIES: { id: ExportQuality; label: string; hint: string }[] = [
  { id: "standard", label: "Standard", hint: "Smaller file" },
  { id: "high", label: "High", hint: "Sharp · 192k audio" },
  { id: "master", label: "Master", hint: "Max · 256k audio" },
];

export function ExportModal({
  open,
  frames,
  defaultFps,
  backdrop,
  customBackdropImage,
  customBackdropTransform,
  customBackdropAssetId = null,
  customAssets = [],
  lighting,
  refVideoEl = null,
  refVideoSettings,
  projectName,
  audio = null,
  audioBuffer = null,
  onClose,
}: ExportModalProps) {
  const [format, setFormat] = useState<"mp4" | "gif">("mp4");
  const [resId, setResId] = useState("1280");
  const [quality, setQuality] = useState<ExportQuality>("high");
  const [fps, setFps] = useState(defaultFps);
  const [gifLoop, setGifLoop] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [progress, setProgress] = useState(0);
  const [statusLabel, setStatusLabel] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [doneMessage, setDoneMessage] = useState<string | null>(null);

  if (!open) return null;

  const selectedRes = RESOLUTIONS.find((r) => r.id === resId) ?? RESOLUTIONS[1];
  const totalFrames = frames.reduce(
    (s, f) => s + Math.max(1, Math.round(f.durationMultiplier)),
    0
  );
  const durationSec = (totalFrames / Math.max(1, fps)).toFixed(1);

  const handleExport = async () => {
    setExporting(true);
    setError(null);
    setDoneMessage(null);
    setProgress(0);
    setStatusLabel("Preparing frames...");

    try {
      const common = {
        format,
        quality,
        frames,
        fps,
        width: selectedRes.w,
        height: selectedRes.h,
        backdrop,
        customBackdropImage,
        customBackdropTransform,
        customBackdropAssetId,
        customAssets,
        lighting,
        refVideoEl,
        refVideoSettings,
        projectName,
        gifLoop,
        audioBuffer,
        audioVolume: audio?.volume ?? 1,
        audioOffsetSec: audio?.offsetSec ?? 0,
        audioTrimStartSec: audio?.trimStartSec ?? 0,
        audioTrimEndSec: audio?.trimEndSec,
        audioMuted: audio?.muted ?? false,
        onProgress: (p: number, label: string) => {
          setProgress(p);
          setStatusLabel(label);
        },
      };

      const result =
        format === "gif" ? await exportToGif(common) : await exportToMp4(common);

      triggerBlobDownload(result.blob, result.filename);
      if (result.actualFormat === "webm") {
        setDoneMessage(
          `Downloaded ${result.filename}${result.includedAudio ? " with original audio" : " (video only)"} (${result.videoBitrateMbps ?? ""} Mbps).`
        );
      } else if (format === "mp4" && audio && !audio.muted && audioBuffer) {
        setDoneMessage(
          result.includedAudio
            ? `Downloaded ${result.filename} · ${result.videoBitrateMbps ?? ""} Mbps + ${result.audioBitrateKbps ?? 192}k AAC audio.`
            : `Downloaded ${result.filename} (browser lacks AAC encoder — video only).`
        );
      } else {
        setDoneMessage(
          `Downloaded ${result.filename}${result.videoBitrateMbps ? ` · ${result.videoBitrateMbps} Mbps` : ""}`
        );
      }
      setProgress(1);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Export failed. Try lowering resolution or exporting as GIF."
      );
    } finally {
      setExporting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Export animation"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
    >
      <div className="w-full max-w-md rounded-lg bg-white border border-neutral-200 shadow-lg overflow-hidden">
        <div className="px-5 py-3.5 flex items-center justify-between border-b border-neutral-200">
          <h2 className="text-sm font-semibold text-neutral-950">
            Export Animation
          </h2>
          <button
            type="button"
            onClick={onClose}
            disabled={exporting}
            className="p-1 rounded-md text-neutral-500 hover:text-neutral-950 hover:bg-neutral-100 disabled:opacity-30 cursor-pointer"
            aria-label="Close export modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              disabled={exporting}
              onClick={() => setFormat("mp4")}
              className={`p-3 rounded-md border text-left transition-colors cursor-pointer ${
                format === "mp4"
                  ? "bg-neutral-950 border-neutral-950 text-white"
                  : "bg-white border-neutral-200 text-neutral-600 hover:border-neutral-400 hover:text-neutral-950"
              }`}
            >
              <Film className="w-4 h-4 mb-1.5" />
              <div className="text-xs font-semibold">MP4 Video</div>
              <div className="text-[11px] opacity-70">H.264 playback</div>
            </button>

            <button
              type="button"
              disabled={exporting}
              onClick={() => setFormat("gif")}
              className={`p-3 rounded-md border text-left transition-colors cursor-pointer ${
                format === "gif"
                  ? "bg-neutral-950 border-neutral-950 text-white"
                  : "bg-white border-neutral-200 text-neutral-600 hover:border-neutral-400 hover:text-neutral-950"
              }`}
            >
              <ImageIcon className="w-4 h-4 mb-1.5" />
              <div className="text-xs font-semibold">Animated GIF</div>
              <div className="text-[11px] opacity-70">Share anywhere</div>
            </button>
          </div>

          <div className="space-y-3">
            <div>
              <label
                htmlFor="export-res"
                className="block text-xs font-medium text-neutral-700 mb-1.5"
              >
                Resolution
              </label>
              <select
                id="export-res"
                value={resId}
                disabled={exporting}
                onChange={(e) => setResId(e.target.value)}
                className="w-full px-3 py-2 rounded-md text-xs font-medium bg-white text-neutral-950 border border-neutral-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-950"
              >
                {RESOLUTIONS.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.label}
                  </option>
                ))}
              </select>
            </div>

            {format === "mp4" && (
              <div>
                <span className="block text-xs font-medium text-neutral-700 mb-1.5">
                  Quality
                </span>
                <div className="grid grid-cols-3 gap-1.5">
                  {QUALITIES.map((q) => {
                    const active = quality === q.id;
                    return (
                      <button
                        key={q.id}
                        type="button"
                        disabled={exporting}
                        onClick={() => setQuality(q.id)}
                        className={`px-2 py-1.5 rounded-md border text-center transition-colors cursor-pointer ${
                          active
                            ? "bg-neutral-950 border-neutral-950 text-white"
                            : "bg-white border-neutral-200 text-neutral-700 hover:border-neutral-400"
                        }`}
                      >
                        <div className="text-[11px] font-semibold">{q.label}</div>
                        <div className="text-[10px] opacity-70">{q.hint}</div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="flex items-center justify-between gap-4">
              <div className="flex-1">
                <label
                  htmlFor="export-fps"
                  className="block text-xs font-medium text-neutral-700 mb-1.5"
                >
                  Frame Rate (FPS)
                </label>
                <select
                  id="export-fps"
                  value={fps}
                  disabled={exporting}
                  onChange={(e) => setFps(Number(e.target.value))}
                  className="w-full font-mono-num px-3 py-2 rounded-md text-xs font-medium bg-white text-neutral-950 border border-neutral-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-950"
                >
                  {[4, 6, 8, 10, 12, 15, 24, 30].map((v) => (
                    <option key={v} value={v}>
                      {v} fps
                    </option>
                  ))}
                </select>
              </div>

              {format === "gif" && (
                <label className="flex items-center gap-2 pt-5 text-xs text-neutral-700 cursor-pointer whitespace-nowrap">
                  <input
                    type="checkbox"
                    checked={gifLoop}
                    disabled={exporting}
                    onChange={(e) => setGifLoop(e.target.checked)}
                    className="accent-neutral-950 w-3.5 h-3.5 cursor-pointer"
                  />
                  Loop forever
                </label>
              )}
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="text-xs text-neutral-500 flex items-center gap-2 font-mono-num">
              <span>{frames.length} keyframes</span>
              <span aria-hidden="true">·</span>
              <span>{totalFrames} beats</span>
              <span aria-hidden="true">·</span>
              <span>{durationSec}s</span>
            </div>

            {format === "mp4" && audio && (
              <div className="flex items-center gap-1.5 text-[11px] text-neutral-600">
                <Music className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">
                  {audio.muted
                    ? "Audio muted — video will export silent."
                    : audioBuffer
                    ? `Includes audio: ${audio.name} (${Math.round(audioBuffer.sampleRate / 1000)} kHz AAC)`
                    : "Audio not loaded in session — video only."}
                </span>
              </div>
            )}
          </div>

          {exporting && (
            <div className="space-y-1.5 pt-1">
              <div className="h-1.5 rounded-full bg-neutral-200 overflow-hidden">
                <div
                  className="h-full bg-neutral-950 transition-all duration-150"
                  style={{ width: `${Math.round(progress * 100)}%` }}
                />
              </div>
              <div className="flex items-center justify-between text-[11px] text-neutral-500">
                <span>{statusLabel}</span>
                <span className="font-mono-num">{Math.round(progress * 100)}%</span>
              </div>
            </div>
          )}

          {doneMessage && (
            <div className="flex items-center gap-2 text-xs text-neutral-900 bg-neutral-100 border border-neutral-300 rounded-md px-3 py-2">
              <Check className="w-4 h-4 shrink-0" />
              <span>{doneMessage}</span>
            </div>
          )}

          {error && (
            <div className="text-xs text-neutral-950 bg-neutral-100 border border-neutral-950 rounded-md px-3 py-2">
              {error}
            </div>
          )}
        </div>

        <div className="px-5 py-3 border-t border-neutral-200 flex items-center justify-end gap-2 bg-neutral-50">
          <button
            type="button"
            disabled={exporting}
            onClick={onClose}
            className="px-3.5 py-1.5 rounded-md text-xs font-medium text-neutral-600 hover:text-neutral-950 hover:bg-neutral-200/70 cursor-pointer"
          >
            Close
          </button>
          <button
            type="button"
            disabled={exporting}
            onClick={handleExport}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md text-xs font-medium text-white bg-neutral-950 hover:bg-neutral-800 disabled:opacity-60 cursor-pointer"
          >
            {exporting ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                Exporting...
              </>
            ) : (
              <>
                <Download className="w-3.5 h-3.5" />
                Download {format.toUpperCase()}
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
