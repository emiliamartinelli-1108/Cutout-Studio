import React, { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeftRight, Pipette, Plus, Trash2, X } from "lucide-react";
import { type VectorGradient, type VectorGradientStop } from "../types/studio";
import {
  formatCssColor,
  gradientToCss,
  isColorTransparent,
  parseCssColor,
  rgbToHexString,
} from "../engine/customAssets";

export const CHECKERBOARD_CSS =
  "repeating-conic-gradient(#e4e4e7 0% 25%, #fafafa 0% 50%) 0 0 / 10px 10px";

const GRADIENT_PRESETS: { label: string; gradient: VectorGradient }[] = [
  {
    label: "Sky",
    gradient: {
      type: "linear",
      angle: 90,
      stops: [
        { offset: 0, color: "#38bdf8" },
        { offset: 1, color: "#e0f2fe" },
      ],
    },
  },
  {
    label: "Sunset",
    gradient: {
      type: "linear",
      angle: 45,
      stops: [
        { offset: 0, color: "#f97316" },
        { offset: 0.5, color: "#ec4899" },
        { offset: 1, color: "#6366f1" },
      ],
    },
  },
  {
    label: "Paper",
    gradient: {
      type: "linear",
      angle: 90,
      stops: [
        { offset: 0, color: "#ffffff" },
        { offset: 1, color: "#d4d4d8" },
      ],
    },
  },
  {
    label: "Glow",
    gradient: {
      type: "radial",
      angle: 0,
      stops: [
        { offset: 0, color: "#fef08a" },
        { offset: 1, color: "#f59e0b" },
      ],
    },
  },
  {
    label: "Fade",
    gradient: {
      type: "linear",
      angle: 90,
      stops: [
        { offset: 0, color: "#0a0a0a" },
        { offset: 1, color: "rgba(10, 10, 10, 0)" },
      ],
    },
  },
];

function rgbToHsv(r: number, g: number, b: number): { h: number; s: number; v: number } {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const d = max - min;
  let h = 0;
  if (d > 0) {
    if (max === rn) h = ((gn - bn) / d) % 6;
    else if (max === gn) h = (bn - rn) / d + 2;
    else h = (rn - gn) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  const s = max === 0 ? 0 : d / max;
  return { h, s, v: max };
}

function hsvToRgb(h: number, s: number, v: number): { r: number; g: number; b: number } {
  const hh = ((h % 360) + 360) % 360;
  const c = v * s;
  const x = c * (1 - Math.abs(((hh / 60) % 2) - 1));
  const m = v - c;
  let rn = 0;
  let gn = 0;
  let bn = 0;
  if (hh < 60) [rn, gn, bn] = [c, x, 0];
  else if (hh < 120) [rn, gn, bn] = [x, c, 0];
  else if (hh < 180) [rn, gn, bn] = [0, c, x];
  else if (hh < 240) [rn, gn, bn] = [0, x, c];
  else if (hh < 300) [rn, gn, bn] = [x, 0, c];
  else [rn, gn, bn] = [c, 0, x];
  return {
    r: Math.round((rn + m) * 255),
    g: Math.round((gn + m) * 255),
    b: Math.round((bn + m) * 255),
  };
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function interpolateHexForStop(stops: VectorGradientStop[], offset: number): string {
  const sorted = [...stops].sort((a, b) => a.offset - b.offset);
  if (sorted.length === 0) return "#000000";
  if (offset <= sorted[0].offset) return sorted[0].color;
  if (offset >= sorted[sorted.length - 1].offset) return sorted[sorted.length - 1].color;
  for (let i = 0; i < sorted.length - 1; i++) {
    const a = sorted[i];
    const b = sorted[i + 1];
    if (offset >= a.offset && offset <= b.offset) {
      const span = Math.max(0.0001, b.offset - a.offset);
      const t = (offset - a.offset) / span;
      const ca = parseCssColor(a.color);
      const cb = parseCssColor(b.color);
      return formatCssColor({
        r: ca.r + (cb.r - ca.r) * t,
        g: ca.g + (cb.g - ca.g) * t,
        b: ca.b + (cb.b - ca.b) * t,
        a: ca.a + (cb.a - ca.a) * t,
      });
    }
  }
  return "#888888";
}

interface ColorSpectrumProps {
  color: string;
  onChange: (css: string) => void;
  onCommitStart?: () => void;
  allowTransparent?: boolean;
  onSaveColor?: (css: string) => void;
  onRequestEyedropper?: () => void;
}

const ColorSpectrum: React.FC<ColorSpectrumProps> = ({
  color,
  onChange,
  onCommitStart,
  allowTransparent = true,
  onSaveColor,
  onRequestEyedropper,
}) => {
  const parsed = useMemo(() => parseCssColor(color), [color]);
  const [hsv, setHsv] = useState(() => rgbToHsv(parsed.r, parsed.g, parsed.b));
  const [alpha, setAlpha] = useState(() => parsed.a);
  const [textVal, setTextVal] = useState(() =>
    isColorTransparent(color) ? "transparent" : color
  );
  const lastEmittedRef = useRef<string>(color);
  const svBoxRef = useRef<HTMLDivElement | null>(null);
  const draggingSvRef = useRef(false);

  // Sync external color updates (when switching shapes or gradient stops)
  useEffect(() => {
    if (color === lastEmittedRef.current) return;
    lastEmittedRef.current = color;
    const p = parseCssColor(color);
    const nextHsv = rgbToHsv(p.r, p.g, p.b);
    setHsv((prev) => ({
      h: nextHsv.s === 0 && p.a > 0 ? prev.h : nextHsv.h,
      s: p.a === 0 ? prev.s : nextHsv.s,
      v: p.a === 0 ? prev.v : nextHsv.v,
    }));
    setAlpha(p.a);
    setTextVal(isColorTransparent(color) ? "transparent" : color);
  }, [color]);

  const emitColor = (h: number, s: number, v: number, a: number) => {
    const rgb = hsvToRgb(h, s, v);
    const css = formatCssColor({ ...rgb, a });
    lastEmittedRef.current = css;
    setTextVal(css);
    onChange(css);
  };

  const updateSvFromClient = (clientX: number, clientY: number) => {
    const el = svBoxRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const s = clamp((clientX - rect.left) / Math.max(1, rect.width), 0, 1);
    const v = 1 - clamp((clientY - rect.top) / Math.max(1, rect.height), 0, 1);
    const nextA = alpha <= 0.005 ? 1 : alpha;
    setHsv((prev) => ({ ...prev, s, v }));
    setAlpha(nextA);
    emitColor(hsv.h, s, v, nextA);
  };

  const pureHueHex = useMemo(() => rgbToHexString(hsvToRgb(hsv.h, 1, 1)), [hsv.h]);
  const solidPreviewHex = useMemo(
    () => rgbToHexString(hsvToRgb(hsv.h, hsv.s, hsv.v)),
    [hsv.h, hsv.s, hsv.v]
  );

  return (
    <div className="space-y-2.5">
      {/* 2D Saturation × Brightness Canvas */}
      <div
        ref={svBoxRef}
        onPointerDown={(e) => {
          e.preventDefault();
          onCommitStart?.();
          draggingSvRef.current = true;
          e.currentTarget.setPointerCapture(e.pointerId);
          updateSvFromClient(e.clientX, e.clientY);
        }}
        onPointerMove={(e) => {
          if (!draggingSvRef.current) return;
          updateSvFromClient(e.clientX, e.clientY);
        }}
        onPointerUp={() => {
          draggingSvRef.current = false;
        }}
        className="relative h-32 w-full rounded-md border border-neutral-300 overflow-hidden cursor-crosshair select-none touch-none"
        style={{
          background: `linear-gradient(to top, #000000, transparent), linear-gradient(to right, #ffffff, ${pureHueHex})`,
        }}
      >
        <div
          className="absolute w-3.5 h-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-[0_0_0_1px_rgba(0,0,0,0.65)] pointer-events-none"
          style={{
            left: `${hsv.s * 100}%`,
            top: `${(1 - hsv.v) * 100}%`,
            backgroundColor: solidPreviewHex,
          }}
        />
      </div>

      {/* Hue Slider */}
      <div className="flex items-center gap-2">
        <span className="w-9 text-[10px] font-medium text-neutral-500">Hue</span>
        <input
          type="range"
          min={0}
          max={360}
          value={Math.round(hsv.h)}
          onPointerDown={() => onCommitStart?.()}
          onChange={(e) => {
            const h = Number(e.target.value);
            const nextA = alpha <= 0.005 ? 1 : alpha;
            setHsv((prev) => ({ ...prev, h }));
            setAlpha(nextA);
            emitColor(h, hsv.s, hsv.v, nextA);
          }}
          className="flex-1 h-2.5 rounded-full appearance-none cursor-pointer border border-neutral-300"
          style={{
            background:
              "linear-gradient(to right, #ff0000, #ffff00, #00ff00, #00ffff, #0000ff, #ff00ff, #ff0000)",
          }}
          aria-label="Hue"
        />
      </div>

      {/* Alpha / Transparency Slider */}
      {allowTransparent && (
        <div className="flex items-center gap-2">
          <span className="w-9 text-[10px] font-medium text-neutral-500">Alpha</span>
          <div
            className="relative flex-1 h-2.5 rounded-full border border-neutral-300 overflow-hidden"
            style={{ background: CHECKERBOARD_CSS }}
          >
            <div
              className="absolute inset-0 pointer-events-none"
              style={{
                background: `linear-gradient(to right, rgba(0,0,0,0), ${solidPreviewHex})`,
              }}
            />
            <input
              type="range"
              min={0}
              max={100}
              value={Math.round(alpha * 100)}
              onPointerDown={() => onCommitStart?.()}
              onChange={(e) => {
                const a = Number(e.target.value) / 100;
                setAlpha(a);
                emitColor(hsv.h, hsv.s, hsv.v, a);
              }}
              className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
              aria-label="Color opacity"
            />
            <div
              className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-2.5 h-2.5 rounded-full bg-white border border-neutral-900 shadow pointer-events-none"
              style={{ left: `${alpha * 100}%` }}
            />
          </div>
          <span className="w-8 text-right font-mono-num text-[10px] text-neutral-600">
            {Math.round(alpha * 100)}%
          </span>
        </div>
      )}

      {/* Exact CSS Hex / RGBA Input + Native Picker + Save Swatch */}
      <div className="flex items-center gap-1.5">
        <div
          className="relative w-6 h-6 rounded border border-neutral-300 overflow-hidden shrink-0"
          style={{ background: CHECKERBOARD_CSS }}
          title="System color picker"
        >
          <div
            className="absolute inset-0 pointer-events-none"
            style={{
              backgroundColor: alpha <= 0.005 ? "transparent" : formatCssColor({ ...hsvToRgb(hsv.h, hsv.s, hsv.v), a: alpha }),
            }}
          />
          <input
            type="color"
            value={solidPreviewHex}
            onChange={(e) => {
              onCommitStart?.();
              const p = parseCssColor(e.target.value);
              const nextHsv = rgbToHsv(p.r, p.g, p.b);
              const nextA = alpha <= 0.005 ? 1 : alpha;
              setHsv(nextHsv);
              setAlpha(nextA);
              emitColor(nextHsv.h, nextHsv.s, nextHsv.v, nextA);
            }}
            className="absolute inset-0 w-10 h-10 -top-2 -left-2 opacity-0 cursor-pointer"
          />
        </div>
        <input
          type="text"
          value={textVal}
          onChange={(e) => {
            const raw = e.target.value;
            setTextVal(raw);
            const trimmed = raw.trim().toLowerCase();
            if (
              trimmed === "transparent" ||
              /^#([0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/.test(trimmed) ||
              /^rgba?\(\s*[\d.]+\s*[,\s]\s*[\d.]+\s*[,\s]\s*[\d.]+(\s*[,/]\s*[\d.]+)?\s*\)$/.test(
                trimmed
              )
            ) {
              const p = parseCssColor(trimmed);
              const css = formatCssColor(p);
              const nextHsv = rgbToHsv(p.r, p.g, p.b);
              setHsv(nextHsv);
              setAlpha(p.a);
              lastEmittedRef.current = css;
              onChange(css);
            }
          }}
          className="flex-1 min-w-0 h-6 px-1.5 rounded border border-neutral-300 bg-white font-mono-num text-[10px] text-neutral-800 focus-visible:outline-none focus-visible:border-neutral-950"
          placeholder="#rrggbb or rgba(...)"
          aria-label="Color code"
        />
        {allowTransparent && (
          <button
            type="button"
            onClick={() => {
              onCommitStart?.();
              setAlpha(0);
              const css = "transparent";
              lastEmittedRef.current = css;
              setTextVal(css);
              onChange(css);
            }}
            title="Set fully transparent"
            className={`h-6 px-1.5 rounded border text-[10px] font-medium cursor-pointer shrink-0 ${
              alpha <= 0.005
                ? "bg-neutral-950 text-white border-neutral-950"
                : "bg-white text-neutral-600 border-neutral-200 hover:border-neutral-400"
            }`}
          >
            Clear
          </button>
        )}
        {onRequestEyedropper && (
          <button
            type="button"
            onClick={onRequestEyedropper}
            title="Pick color from vector canvas"
            aria-label="Pick color from canvas"
            className="w-6 h-6 inline-flex items-center justify-center rounded border border-neutral-200 bg-white text-neutral-700 hover:border-neutral-950 hover:text-neutral-950 cursor-pointer shrink-0"
          >
            <Pipette className="w-3 h-3" />
          </button>
        )}
        {onSaveColor && (
          <button
            type="button"
            onClick={() => {
              const css = formatCssColor({ ...hsvToRgb(hsv.h, hsv.s, hsv.v), a: alpha });
              onSaveColor(css);
            }}
            title="Save color to My Colors"
            className="w-6 h-6 inline-flex items-center justify-center rounded border border-neutral-200 bg-white text-neutral-700 hover:border-neutral-950 cursor-pointer shrink-0"
          >
            <Plus className="w-3 h-3" />
          </button>
        )}
      </div>
    </div>
  );
};

export interface VectorColorPickerProps {
  label: string;
  color: string;
  gradient: VectorGradient | null;
  allowGradient?: boolean;
  allowTransparent?: boolean;
  onCommitStart?: () => void;
  onChangeColor: (nextColor: string) => void;
  onChangeGradient: (nextGradient: VectorGradient | null) => void;
  onSaveCustomColor?: (css: string) => void;
  onRequestEyedropper?: (onPicked: (css: string) => void) => void;
  compact?: boolean;
}

export const VectorColorPicker: React.FC<VectorColorPickerProps> = ({
  label,
  color,
  gradient,
  allowGradient = true,
  allowTransparent = true,
  onCommitStart,
  onChangeColor,
  onChangeGradient,
  onSaveCustomColor,
  onRequestEyedropper,
  compact = false,
}) => {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number }>({ top: 80, left: 80 });
  const [activeStopIdx, setActiveStopIdx] = useState(0);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const gradBarRef = useRef<HTMLDivElement | null>(null);
  const draggingStopRef = useRef<number | null>(null);

  const mode: "solid" | "linear" | "radial" = gradient ? gradient.type : "solid";

  // Close on outside click or Escape
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (
        popoverRef.current?.contains(target) ||
        triggerRef.current?.contains(target)
      ) {
        return;
      }
      setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        setOpen(false);
      }
    };
    window.addEventListener("pointerdown", onDown);
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("pointerdown", onDown);
      window.removeEventListener("keydown", onKey, true);
    };
  }, [open]);

  const toggleOpen = () => {
    if (!open && triggerRef.current) {
      const rect = triggerRef.current.getBoundingClientRect();
      const popW = 264;
      const popH = 420;
      const left = clamp(rect.left, 12, Math.max(12, window.innerWidth - popW - 12));
      const top =
        rect.bottom + popH + 12 < window.innerHeight
          ? rect.bottom + 6
          : Math.max(12, window.innerHeight - popH - 12);
      setPos({ top, left });
    }
    setOpen((o) => !o);
  };

  const ensureGradient = (type: "linear" | "radial"): VectorGradient => {
    if (gradient && gradient.stops.length >= 2) {
      return { ...gradient, type };
    }
    const base = isColorTransparent(color) ? "#2B974C" : color;
    return {
      type,
      angle: 90,
      stops: [
        { offset: 0, color: base },
        { offset: 1, color: "#ffffff" },
      ],
    };
  };

  const stops = gradient?.stops ?? [];
  const safeStopIdx = Math.min(activeStopIdx, Math.max(0, stops.length - 1));
  const activeStop = stops[safeStopIdx] ?? null;

  const updateStopAt = (idx: number, patch: Partial<VectorGradientStop>) => {
    if (!gradient) return;
    const nextStops = gradient.stops.map((s, i) => (i === idx ? { ...s, ...patch } : s));
    onChangeGradient({ ...gradient, stops: nextStops });
  };

  const addStopAtOffset = (offset: number) => {
    if (!gradient) return;
    onCommitStart?.();
    const newStop: VectorGradientStop = {
      offset: clamp(Math.round(offset * 100) / 100, 0, 1),
      color: interpolateHexForStop(gradient.stops, offset),
    };
    const nextStops = [...gradient.stops, newStop];
    onChangeGradient({ ...gradient, stops: nextStops });
    setActiveStopIdx(nextStops.length - 1);
  };

  const removeStop = (idx: number) => {
    if (!gradient || gradient.stops.length <= 2) return;
    onCommitStart?.();
    const nextStops = gradient.stops.filter((_, i) => i !== idx);
    onChangeGradient({ ...gradient, stops: nextStops });
    setActiveStopIdx(Math.max(0, Math.min(idx, nextStops.length - 1)));
  };

  const reverseStops = () => {
    if (!gradient) return;
    onCommitStart?.();
    const nextStops = gradient.stops
      .map((s) => ({ ...s, offset: Math.round((1 - s.offset) * 100) / 100 }))
      .sort((a, b) => a.offset - b.offset);
    onChangeGradient({ ...gradient, stops: nextStops });
    setActiveStopIdx(0);
  };

  const swatchBackground = gradient ? gradientToCss(gradient) : color;
  const isTransparent = !gradient && isColorTransparent(color);

  return (
    <div className="relative inline-flex items-center gap-1.5">
      {!compact && (
        <span className="text-[11px] font-medium text-neutral-500">{label}</span>
      )}
      <button
        ref={triggerRef}
        type="button"
        onClick={toggleOpen}
        title={`${label} color, transparency & gradient`}
        className={`relative w-6 h-6 rounded border overflow-hidden cursor-pointer shrink-0 transition-all ${
          open
            ? "border-neutral-950 ring-1 ring-neutral-950"
            : "border-neutral-300 hover:border-neutral-500"
        }`}
        style={{ background: CHECKERBOARD_CSS }}
      >
        {isTransparent ? (
          <span className="absolute inset-0 flex items-center justify-center">
            <span className="w-[140%] h-[1.5px] bg-red-500 -rotate-45 block" />
          </span>
        ) : (
          <span
            className="absolute inset-0 block"
            style={{ background: swatchBackground }}
          />
        )}
      </button>

      {open && (
        <div
          ref={popoverRef}
          style={{ top: pos.top, left: pos.left }}
          className="fixed z-[90] w-[264px] rounded-xl border border-neutral-200 bg-white shadow-2xl p-3 space-y-3 text-[12px]"
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold text-neutral-700">
              {label} Paint
            </span>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="w-5 h-5 inline-flex items-center justify-center rounded text-neutral-400 hover:text-neutral-950 cursor-pointer"
              aria-label="Close color picker"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Solid | Linear | Radial Toggle */}
          {allowGradient && (
            <div className="grid grid-cols-3 p-0.5 rounded-md bg-neutral-100 border border-neutral-200/80">
              {(
                [
                  { id: "solid", label: "Solid" },
                  { id: "linear", label: "Linear" },
                  { id: "radial", label: "Radial" },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    onCommitStart?.();
                    if (t.id === "solid") {
                      if (gradient?.stops[0]) onChangeColor(gradient.stops[0].color);
                      onChangeGradient(null);
                    } else {
                      onChangeGradient(ensureGradient(t.id));
                      setActiveStopIdx(0);
                    }
                  }}
                  className={`h-6 rounded text-[11px] font-medium cursor-pointer transition-colors ${
                    mode === t.id
                      ? "bg-white text-neutral-950 shadow-sm"
                      : "text-neutral-500 hover:text-neutral-950"
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          )}

          {/* Solid Color Picker */}
          {mode === "solid" && (
            <ColorSpectrum
              color={color}
              allowTransparent={allowTransparent}
              onCommitStart={onCommitStart}
              onChange={(css) => {
                onChangeGradient(null);
                onChangeColor(css);
              }}
              onSaveColor={onSaveCustomColor}
              onRequestEyedropper={
                onRequestEyedropper
                  ? () => {
                      setOpen(false);
                      onRequestEyedropper((picked) => {
                        onCommitStart?.();
                        onChangeGradient(null);
                        onChangeColor(picked);
                      });
                    }
                  : undefined
              }
            />
          )}

          {/* Gradient Picker */}
          {gradient && (
            <div className="space-y-2.5">
              {/* Interactive Gradient Bar */}
              <div className="space-y-1">
                <div className="flex items-center justify-between text-[10px] text-neutral-500">
                  <span>Click bar to add stop</span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={reverseStops}
                      title="Reverse gradient"
                      className="w-5 h-5 inline-flex items-center justify-center rounded border border-neutral-200 bg-white text-neutral-600 hover:border-neutral-950 cursor-pointer"
                    >
                      <ArrowLeftRight className="w-2.5 h-2.5" />
                    </button>
                    <button
                      type="button"
                      disabled={gradient.stops.length <= 2}
                      onClick={() => removeStop(safeStopIdx)}
                      title="Delete selected stop"
                      className="w-5 h-5 inline-flex items-center justify-center rounded border border-neutral-200 bg-white text-red-500 hover:border-red-400 disabled:opacity-30 cursor-pointer"
                    >
                      <Trash2 className="w-2.5 h-2.5" />
                    </button>
                  </div>
                </div>
                <div
                  ref={gradBarRef}
                  onPointerDown={(e) => {
                    const el = gradBarRef.current;
                    if (!el) return;
                    const rect = el.getBoundingClientRect();
                    const off = clamp((e.clientX - rect.left) / Math.max(1, rect.width), 0, 1);
                    // Only add stop if click didn't hit an existing handle
                    if ((e.target as HTMLElement).dataset.stopHandle !== "true") {
                      addStopAtOffset(off);
                    }
                  }}
                  onPointerMove={(e) => {
                    if (draggingStopRef.current === null || !gradBarRef.current) return;
                    const rect = gradBarRef.current.getBoundingClientRect();
                    const off = clamp(
                      Math.round(((e.clientX - rect.left) / Math.max(1, rect.width)) * 100) / 100,
                      0,
                      1
                    );
                    updateStopAt(draggingStopRef.current, { offset: off });
                  }}
                  onPointerUp={() => {
                    draggingStopRef.current = null;
                  }}
                  className="relative h-7 w-full rounded-md border border-neutral-300 cursor-copy select-none touch-none"
                  style={{ background: CHECKERBOARD_CSS }}
                >
                  <div
                    className="absolute inset-0 rounded-[5px] pointer-events-none"
                    style={{
                      background: gradientToCss({ ...gradient, type: "linear", angle: 0 }),
                    }}
                  />
                  {gradient.stops.map((st, idx) => {
                    const isSel = idx === safeStopIdx;
                    return (
                      <button
                        key={idx}
                        type="button"
                        data-stop-handle="true"
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          onCommitStart?.();
                          setActiveStopIdx(idx);
                          draggingStopRef.current = idx;
                          gradBarRef.current?.setPointerCapture(e.pointerId);
                        }}
                        style={{
                          left: `${st.offset * 100}%`,
                          background: CHECKERBOARD_CSS,
                        }}
                        className={`absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-3.5 h-5 rounded-sm border-2 cursor-ew-resize overflow-hidden shadow ${
                          isSel
                            ? "border-neutral-950 ring-1 ring-white scale-110 z-10"
                            : "border-white z-0"
                        }`}
                        title={`Stop ${Math.round(st.offset * 100)}%`}
                      >
                        <span
                          className="absolute inset-0 pointer-events-none"
                          style={{ backgroundColor: st.color }}
                        />
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Angle Control for Linear Gradients */}
              {gradient.type === "linear" && (
                <div className="space-y-1">
                  <div className="flex items-center gap-2 text-[10px]">
                    <span className="w-9 text-neutral-500 font-medium">Angle</span>
                    <input
                      type="range"
                      min={0}
                      max={360}
                      step={5}
                      value={Math.round(gradient.angle)}
                      onPointerDown={() => onCommitStart?.()}
                      onChange={(e) =>
                        onChangeGradient({ ...gradient, angle: Number(e.target.value) })
                      }
                      className="studio-slider flex-1"
                      aria-label="Gradient angle"
                    />
                    <span className="w-8 text-right font-mono-num text-neutral-600">
                      {Math.round(gradient.angle)}°
                    </span>
                  </div>
                  <div className="grid grid-cols-6 gap-1">
                    {[0, 45, 90, 135, 180, 270].map((deg) => (
                      <button
                        key={deg}
                        type="button"
                        onClick={() => {
                          onCommitStart?.();
                          onChangeGradient({ ...gradient, angle: deg });
                        }}
                        className={`h-5 rounded border text-[9px] font-mono-num cursor-pointer ${
                          Math.round(gradient.angle) === deg
                            ? "bg-neutral-950 text-white border-neutral-950"
                            : "bg-neutral-50 text-neutral-600 border-neutral-200 hover:border-neutral-400"
                        }`}
                      >
                        {deg}°
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Starter Gradient Presets */}
              <div className="flex items-center gap-1">
                {GRADIENT_PRESETS.map((p) => (
                  <button
                    key={p.label}
                    type="button"
                    onClick={() => {
                      onCommitStart?.();
                      onChangeGradient(JSON.parse(JSON.stringify(p.gradient)));
                      setActiveStopIdx(0);
                    }}
                    title={`${p.label} gradient preset`}
                    className="flex-1 h-5 rounded border border-neutral-300 overflow-hidden cursor-pointer hover:border-neutral-950"
                    style={{ background: CHECKERBOARD_CSS }}
                  >
                    <span
                      className="block w-full h-full"
                      style={{ background: gradientToCss(p.gradient) }}
                    />
                  </button>
                ))}
              </div>

              {/* Active Stop Color & Transparency Editor */}
              {activeStop && (
                <div className="pt-2 border-t border-neutral-100">
                  <div className="text-[10px] font-medium text-neutral-500 mb-1.5 flex items-center justify-between">
                    <span>Selected Stop</span>
                    <span className="font-mono-num">{Math.round(activeStop.offset * 100)}%</span>
                  </div>
                  <ColorSpectrum
                    color={activeStop.color}
                    allowTransparent
                    onCommitStart={onCommitStart}
                    onChange={(css) => updateStopAt(safeStopIdx, { color: css })}
                    onSaveColor={onSaveCustomColor}
                    onRequestEyedropper={
                      onRequestEyedropper
                        ? () => {
                            setOpen(false);
                            onRequestEyedropper((picked) => {
                              onCommitStart?.();
                              updateStopAt(safeStopIdx, { color: picked });
                            });
                          }
                        : undefined
                    }
                  />
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
