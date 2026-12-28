import { useState } from "react";
import { Sparkles, X } from "lucide-react";

interface AutoAnimateModalProps {
  open: boolean;
  characterName: string;
  selectedCount: number;
  totalFrames: number;
  onClose: () => void;
  onApplyBlink: (opts: {
    scope: "selected" | "all";
    intervalFrames: number;
    blinkLength: number;
  }) => void;
}

export function AutoAnimateModal({
  open,
  characterName,
  selectedCount,
  totalFrames,
  onClose,
  onApplyBlink,
}: AutoAnimateModalProps) {
  const [scope, setScope] = useState<"selected" | "all">(selectedCount > 1 ? "selected" : "all");
  const [intervalFrames, setIntervalFrames] = useState(14);
  const [blinkLength, setBlinkLength] = useState(2);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-neutral-950/50 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-sm rounded-xl bg-white border border-neutral-200 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-4 py-3 border-b border-neutral-200 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-neutral-950" />
            <h2 className="text-sm font-semibold text-neutral-950">
              Auto-Blink ({characterName})
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded text-neutral-500 hover:text-neutral-950 cursor-pointer"
            aria-label="Close auto-blink dialog"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-4">
          <div className="space-y-1.5">
            <span className="block text-xs font-medium text-neutral-700">Apply to</span>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => setScope("all")}
                className={`py-1.5 rounded-md text-xs font-medium border cursor-pointer ${
                  scope === "all"
                    ? "bg-neutral-950 text-white border-neutral-950"
                    : "bg-white text-neutral-700 border-neutral-200"
                }`}
              >
                All Frames ({totalFrames})
              </button>
              <button
                type="button"
                onClick={() => setScope("selected")}
                disabled={selectedCount <= 1}
                className={`py-1.5 rounded-md text-xs font-medium border cursor-pointer disabled:opacity-40 disabled:pointer-events-none ${
                  scope === "selected"
                    ? "bg-neutral-950 text-white border-neutral-950"
                    : "bg-white text-neutral-700 border-neutral-200"
                }`}
              >
                Selected ({selectedCount})
              </button>
            </div>
          </div>

          <div className="space-y-3">
            <div className="space-y-1">
              <div className="flex justify-between text-xs">
                <span className="text-neutral-600">Blink every</span>
                <span className="font-mono-num font-semibold">{intervalFrames} frames</span>
              </div>
              <input
                type="range"
                min={4}
                max={40}
                value={intervalFrames}
                onChange={(e) => setIntervalFrames(Number(e.target.value))}
                className="studio-slider w-full"
              />
            </div>
            <div className="space-y-1">
              <div className="flex justify-between text-xs">
                <span className="text-neutral-600">Blink duration</span>
                <span className="font-mono-num font-semibold">
                  {blinkLength} frame{blinkLength > 1 ? "s" : ""}
                </span>
              </div>
              <input
                type="range"
                min={1}
                max={3}
                value={blinkLength}
                onChange={(e) => setBlinkLength(Number(e.target.value))}
                className="studio-slider w-full"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-neutral-100">
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1.5 rounded-md text-xs font-medium text-neutral-700 border border-neutral-200 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                onApplyBlink({ scope, intervalFrames, blinkLength });
                onClose();
              }}
              className="px-3.5 py-1.5 rounded-md text-xs font-medium bg-neutral-950 text-white hover:bg-neutral-800 cursor-pointer"
            >
              Apply Blinks
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
