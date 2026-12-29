import { useEffect, useMemo, useRef, useState } from "react";
import { Play, Pause, Wand2, X } from "lucide-react";
import {
  type AnimationFrame,
  type BackdropId,
  type BackdropTransform,
  type CustomAsset,
  type EasingId,
  type LightingSettings,
} from "../types/studio";
import { applyEasing, interpolateCamera, interpolatePose, uid } from "../engine/poseDefaults";
import { renderFrameToCanvas } from "../engine/exporter";

interface TweenModalProps {
  open: boolean;
  frameA: AnimationFrame | null;
  frameB: AnimationFrame | null;
  fps: number;
  backdrop: BackdropId;
  customBackdropImage: HTMLImageElement | null;
  customBackdropTransform?: BackdropTransform;
  customBackdropAssetId?: string | null;
  customAssets?: CustomAsset[];
  lighting: LightingSettings;
  onClose: () => void;
  onInsert: (count: number, easing: EasingId) => void;
}

const EASINGS: { id: EasingId; label: string }[] = [
  { id: "linear", label: "Linear" },
  { id: "ease-in", label: "Ease In" },
  { id: "ease-out", label: "Ease Out" },
  { id: "ease-in-out", label: "Ease In-Out" },
  { id: "bounce", label: "Bounce" },
];

export function TweenModal({
  open,
  frameA,
  frameB,
  fps,
  backdrop,
  customBackdropImage,
  customBackdropTransform,
  customBackdropAssetId = null,
  customAssets = [],
  lighting,
  onClose,
  onInsert,
}: TweenModalProps) {
  const [count, setCount] = useState(2);
  const [easing, setEasing] = useState<EasingId>("ease-in-out");
  const [playing, setPlaying] = useState(true);
  const [previewIdx, setPreviewIdx] = useState(0);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const previewFrames = useMemo<AnimationFrame[]>(() => {
    if (!frameA || !frameB) return [];
    const list: AnimationFrame[] = [frameA];
    for (let k = 1; k <= count; k++) {
      const rawT = k / (count + 1);
      const easedT = applyEasing(rawT, easing);
      list.push({
        id: uid("prev"),
        durationMultiplier: 1,
        camera: interpolateCamera(frameA.camera, frameB.camera, easedT),
        props: frameA.props ? frameA.props.map((p) => ({ ...p })) : undefined,
        characters: frameA.characters.map((ca) => {
          const cb = frameB.characters.find((c) => c.id === ca.id);
          return cb
            ? { ...ca, pose: interpolatePose(ca.pose, cb.pose, rawT, easing) }
            : ca;
        }),
      });
    }
    list.push(frameB);
    return list;
  }, [frameA, frameB, count, easing]);

  useEffect(() => {
    if (!open || !playing || previewFrames.length <= 1) return;
    const ms = Math.max(60, Math.round(1000 / Math.max(1, fps)));
    const id = window.setInterval(() => {
      setPreviewIdx((i) => (i + 1) % previewFrames.length);
    }, ms);
    return () => window.clearInterval(id);
  }, [open, playing, previewFrames.length, fps]);

  useEffect(() => {
    if (!open) return;
    const canvas = canvasRef.current;
    const frame = previewFrames[previewIdx % Math.max(1, previewFrames.length)];
    if (!canvas || !frame) return;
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
      previewIdx,
      customAssets,
      customBackdropAssetId
    );
  }, [
    open,
    previewFrames,
    previewIdx,
    backdrop,
    customBackdropImage,
    customBackdropTransform,
    customBackdropAssetId,
    customAssets,
    lighting,
  ]);

  if (!open || !frameA || !frameB) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-neutral-950/50 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-xl bg-white border border-neutral-200 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-4 py-3 border-b border-neutral-200 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Wand2 className="w-4 h-4 text-neutral-950" />
            <h2 className="text-sm font-semibold text-neutral-950">
              Generate Tween Frames
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded text-neutral-500 hover:text-neutral-950 cursor-pointer"
            aria-label="Close tween dialog"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-4">
          <div className="relative rounded-lg overflow-hidden border border-neutral-200 bg-neutral-100 aspect-video">
            <canvas ref={canvasRef} width={640} height={360} className="w-full h-full block" />
            <div className="absolute bottom-2 left-2 right-2 flex items-center justify-between">
              <button
                type="button"
                onClick={() => setPlaying((p) => !p)}
                className="inline-flex items-center gap-1 px-2 py-1 rounded bg-neutral-950/85 text-white text-[11px] font-medium cursor-pointer"
              >
                {playing ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                {playing ? "Pause" : "Play"}
              </button>
              <span className="font-mono-num text-[10px] px-2 py-1 rounded bg-neutral-950/85 text-white">
                {previewIdx === 0
                  ? "Frame A"
                  : previewIdx === previewFrames.length - 1
                  ? "Frame B"
                  : `In-between ${previewIdx}/${count}`}
              </span>
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-neutral-700">In-between frames</span>
              <span className="font-mono-num font-semibold text-neutral-950">{count}</span>
            </div>
            <input
              type="range"
              min={1}
              max={8}
              step={1}
              value={count}
              onChange={(e) => {
                setCount(Number(e.target.value));
                setPreviewIdx(0);
              }}
              className="studio-slider w-full"
            />
          </div>

          <div className="space-y-1.5">
            <span className="block text-xs font-medium text-neutral-700">Easing curve</span>
            <div className="grid grid-cols-5 gap-1">
              {EASINGS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setEasing(item.id);
                    setPreviewIdx(0);
                  }}
                  className={`py-1.5 px-1 rounded-md text-[10px] font-medium border cursor-pointer transition-colors ${
                    easing === item.id
                      ? "bg-neutral-950 text-white border-neutral-950"
                      : "bg-white text-neutral-700 border-neutral-200 hover:border-neutral-400"
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-neutral-100">
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1.5 rounded-md text-xs font-medium text-neutral-700 border border-neutral-200 hover:border-neutral-400 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                onInsert(count, easing);
                onClose();
              }}
              className="px-3.5 py-1.5 rounded-md text-xs font-medium bg-neutral-950 text-white hover:bg-neutral-800 cursor-pointer"
            >
              Insert {count} Frame{count > 1 ? "s" : ""}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
