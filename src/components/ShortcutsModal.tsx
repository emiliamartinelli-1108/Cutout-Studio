import { X } from "lucide-react";

interface ShortcutsModalProps {
  open: boolean;
  onClose: () => void;
}

const SHORTCUTS = [
  { keys: "Space", action: "Play / Pause animation" },
  { keys: "← / →", action: "Previous / Next frame" },
  { keys: "W A S D", action: "Nudge selected part (Shift = 10px)" },
  { keys: "1–5", action: "Pose / Move / Rotate / Pivot / Pan" },
  { keys: "Wheel", action: "Zoom stage in & out" },
  { keys: "Alt + Drag", action: "Pan around stage" },
  { keys: "N", action: "Add new frame" },
  { keys: "Ctrl / ⌘ + D", action: "Duplicate current frame" },
  { keys: "O", action: "Toggle onion skinning" },
  { keys: "P", action: "Show / hide handles" },
  { keys: "Shift + Drag", action: "Snap joint rotation to 5°" },
  { keys: "Ctrl / ⌘ + Z", action: "Undo" },
  { keys: "Ctrl / ⌘ + Y", action: "Redo" },
];

export function ShortcutsModal({ open, onClose }: ShortcutsModalProps) {
  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Keyboard shortcuts"
      className="fixed inset-0 z-50 flex items-center justify-center bg-neutral-950/50 p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-sm rounded-xl bg-white border border-neutral-200 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-3.5 flex items-center justify-between border-b border-neutral-200">
          <h2 className="text-sm font-semibold text-neutral-950">
            Keyboard Shortcuts
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-md text-neutral-500 hover:text-neutral-950 hover:bg-neutral-100 cursor-pointer"
            aria-label="Close shortcuts"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-5 divide-y divide-neutral-100">
          {SHORTCUTS.map((s) => (
            <div
              key={s.keys}
              className="py-2 flex items-center justify-between gap-4 text-xs"
            >
              <span className="text-neutral-600">{s.action}</span>
              <kbd className="font-mono-num px-1.5 py-0.5 rounded bg-neutral-100 border border-neutral-200 text-neutral-900 whitespace-nowrap">
                {s.keys}
              </kbd>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
