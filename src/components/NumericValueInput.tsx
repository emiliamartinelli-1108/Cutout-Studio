import { useEffect, useState } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";

interface NumericValueInputProps {
  id?: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  suffix?: string;
  displayScale?: number;
  ariaLabel?: string;
  title?: string;
  className?: string;
  onChange: (val: number) => void;
}

function getDecimals(step: number, displayScale: number): number {
  const scaled = Math.abs(step * displayScale);
  if (Number.isInteger(scaled) && scaled >= 1) return 0;
  const str = scaled.toString();
  const dot = str.indexOf(".");
  if (dot === -1) return 0;
  return Math.min(3, str.length - dot - 1);
}

function formatNumber(val: number, decimals: number): string {
  if (!Number.isFinite(val)) return "0";
  return decimals === 0 ? String(Math.round(val)) : val.toFixed(decimals);
}

export function NumericValueInput({
  id,
  value,
  min,
  max,
  step = 1,
  suffix = "",
  displayScale = 1,
  ariaLabel,
  title,
  className = "w-[68px]",
  onChange,
}: NumericValueInputProps) {
  const decimals = getDecimals(step, displayScale);
  const scaledValue = value * displayScale;
  const scaledMin = min * displayScale;
  const scaledMax = max * displayScale;
  const scaledStep = step * displayScale;

  const [focused, setFocused] = useState(false);
  const [draft, setDraft] = useState(() => formatNumber(scaledValue, decimals));

  useEffect(() => {
    if (!focused) {
      setDraft(formatNumber(scaledValue, decimals));
    }
  }, [scaledValue, decimals, focused]);

  const commitValue = (raw: string) => {
    const cleaned = raw.trim();
    if (cleaned === "" || cleaned === "-" || cleaned === ".") {
      setDraft(formatNumber(scaledValue, decimals));
      return;
    }
    const parsed = Number(cleaned);
    if (!Number.isFinite(parsed)) {
      setDraft(formatNumber(scaledValue, decimals));
      return;
    }
    const clampedScaled = Math.max(scaledMin, Math.min(scaledMax, parsed));
    const finalVal = clampedScaled / displayScale;
    onChange(Number(finalVal.toFixed(4)));
    setDraft(formatNumber(clampedScaled, decimals));
  };

  const stepValue = (direction: 1 | -1, multiplier = 1) => {
    const cur = focused ? Number(draft) : scaledValue;
    const base = Number.isFinite(cur) ? cur : scaledValue;
    const nextScaled = Math.max(
      scaledMin,
      Math.min(scaledMax, base + direction * scaledStep * multiplier)
    );
    const nextText = formatNumber(nextScaled, decimals);
    setDraft(nextText);
    onChange(Number((nextScaled / displayScale).toFixed(4)));
  };

  const atMin = scaledValue <= scaledMin + 1e-6;
  const atMax = scaledValue >= scaledMax - 1e-6;

  return (
    <div
      title={title}
      className={`inline-flex items-center justify-end gap-0.5 rounded pl-1 pr-0.5 py-0 border transition-colors shrink-0 ${
        focused
          ? "bg-white border-neutral-950 ring-1 ring-neutral-950"
          : "bg-white/70 border-neutral-200 hover:border-neutral-400 hover:bg-white"
      } ${className}`}
    >
      <input
        id={id}
        type="text"
        inputMode="decimal"
        aria-label={ariaLabel}
        value={draft}
        onFocus={(e) => {
          setFocused(true);
          const cur = formatNumber(scaledValue, decimals);
          setDraft(cur);
          e.currentTarget.select();
        }}
        onChange={(e) => {
          const next = e.target.value;
          setDraft(next);
          if (next === "" || next === "-" || next === "." || next === "-.") return;
          const parsed = Number(next);
          if (Number.isFinite(parsed) && parsed >= scaledMin && parsed <= scaledMax) {
            onChange(Number((parsed / displayScale).toFixed(4)));
          }
        }}
        onBlur={() => {
          setFocused(false);
          commitValue(draft);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            commitValue(draft);
            e.currentTarget.blur();
          } else if (e.key === "Escape") {
            setDraft(formatNumber(scaledValue, decimals));
            setFocused(false);
            e.currentTarget.blur();
          } else if (e.key === "ArrowUp" || e.key === "ArrowDown") {
            e.preventDefault();
            stepValue(e.key === "ArrowUp" ? 1 : -1, e.shiftKey ? 10 : 1);
          }
        }}
        className="font-mono-num text-[11px] text-neutral-900 bg-transparent text-right w-full min-w-0 outline-none py-0.5"
      />
      {suffix && (
        <span className="font-mono-num text-[10px] text-neutral-500 select-none shrink-0">
          {suffix}
        </span>
      )}
      <div className="flex flex-col border-l border-neutral-200 ml-0.5 -mr-0.5 shrink-0 self-stretch">
        <button
          type="button"
          tabIndex={-1}
          disabled={atMax}
          onMouseDown={(e) => e.preventDefault()}
          onClick={(e) => stepValue(1, e.shiftKey ? 10 : 1)}
          aria-label={ariaLabel ? `Increase ${ariaLabel}` : "Increase value"}
          title="Increase (Shift+click for 10x)"
          className="flex-1 flex items-center justify-center w-3.5 text-neutral-500 hover:text-neutral-950 hover:bg-neutral-100 disabled:opacity-25 disabled:pointer-events-none cursor-pointer leading-none rounded-tr-[3px]"
        >
          <ChevronUp className="w-2.5 h-2.5 stroke-[2.25]" />
        </button>
        <button
          type="button"
          tabIndex={-1}
          disabled={atMin}
          onMouseDown={(e) => e.preventDefault()}
          onClick={(e) => stepValue(-1, e.shiftKey ? 10 : 1)}
          aria-label={ariaLabel ? `Decrease ${ariaLabel}` : "Decrease value"}
          title="Decrease (Shift+click for 10x)"
          className="flex-1 flex items-center justify-center w-3.5 text-neutral-500 hover:text-neutral-950 hover:bg-neutral-100 disabled:opacity-25 disabled:pointer-events-none cursor-pointer leading-none border-t border-neutral-100 rounded-br-[3px]"
        >
          <ChevronDown className="w-2.5 h-2.5 stroke-[2.25]" />
        </button>
      </div>
    </div>
  );
}
