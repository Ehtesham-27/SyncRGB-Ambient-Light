import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { SakugaInput, SakugaSlider } from '../sakuga/SakugaComponents';

interface ColorWheelPickerProps {
  value: string;
  isCustomActive: boolean;
  onSelectColor: (hex: string) => void;
  onActivateCustom?: () => void;
}

export interface PresetColor {
  name: string;
  hex: string;
}

export const QUICK_COLOR_PRESETS: PresetColor[] = [
  { name: 'Red', hex: '#ff0000' },
  { name: 'Orange', hex: '#ff6a00' },
  { name: 'Yellow', hex: '#ffd400' },
  { name: 'Green', hex: '#00e639' },
  { name: 'Cyan', hex: '#00e5ff' },
  { name: 'Blue', hex: '#0055ff' },
  { name: 'Purple', hex: '#8b5cf6' },
  { name: 'Pink', hex: '#ec4899' },
  { name: 'White', hex: '#ffffff' },
];

export function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '').trim();
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return [139, 92, 246];
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

export function rgbToHex(r: number, g: number, b: number): string {
  const clampByte = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  return `#${clampByte(r).toString(16).padStart(2, '0')}${clampByte(g).toString(16).padStart(2, '0')}${clampByte(b).toString(16).padStart(2, '0')}`;
}

export function rgbToHsv(r: number, g: number, b: number): { h: number; s: number; v: number } {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const d = max - min;
  let h = 0;
  if (d !== 0) {
    if (max === rn) h = ((gn - bn) / d) % 6;
    else if (max === gn) h = (bn - rn) / d + 2;
    else h = (rn - gn) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  const s = max === 0 ? 0 : (d / max) * 100;
  const v = max * 100;
  return { h, s, v };
}

export function hsvToRgb(h: number, s: number, v: number): [number, number, number] {
  const hn = ((h % 360) + 360) % 360;
  const sn = Math.max(0, Math.min(100, s)) / 100;
  const vn = Math.max(0, Math.min(100, v)) / 100;
  const c = vn * sn;
  const x = c * (1 - Math.abs(((hn / 60) % 2) - 1));
  const m = vn - c;
  let rp = 0;
  let gp = 0;
  let bp = 0;
  if (hn < 60) {
    rp = c; gp = x; bp = 0;
  } else if (hn < 120) {
    rp = x; gp = c; bp = 0;
  } else if (hn < 180) {
    rp = 0; gp = c; bp = x;
  } else if (hn < 240) {
    rp = 0; gp = x; bp = c;
  } else if (hn < 300) {
    rp = x; gp = 0; bp = c;
  } else {
    rp = c; gp = 0; bp = x;
  }
  return [
    Math.round((rp + m) * 255),
    Math.round((gp + m) * 255),
    Math.round((bp + m) * 255),
  ];
}

const WHEEL_SIZE = 184;

export const ColorWheelPicker: React.FC<ColorWheelPickerProps> = ({
  value,
  isCustomActive,
  onSelectColor,
  onActivateCustom,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const draggingWheel = useRef(false);
  const draggingVal = useRef(false);
  const throttleTimerRef = useRef<number | null>(null);
  const queuedHexRef = useRef<string | null>(null);

  const initialRgb = useMemo(() => hexToRgb(value), [value]);
  const [hsv, setHsv] = useState<{ h: number; s: number; v: number }>(() =>
    rgbToHsv(initialRgb[0], initialRgb[1], initialRgb[2])
  );
  const [hexDraft, setHexDraft] = useState<string>(value.toUpperCase());

  // Sync external color updates (e.g., reset or config reload) without clobbering hue when V=0 or S=0
  useEffect(() => {
    const clean = value.trim().toLowerCase();
    setHexDraft(clean.toUpperCase());
    const [r, g, b] = hexToRgb(clean);
    const parsed = rgbToHsv(r, g, b);
    setHsv((prev) => {
      const prevHex = rgbToHex(...hsvToRgb(prev.h, prev.s, prev.v));
      if (prevHex === clean) return prev;
      return {
        h: parsed.s > 0.5 ? parsed.h : prev.h,
        s: parsed.v > 0.5 ? parsed.s : prev.s,
        v: parsed.v,
      };
    });
  }, [value]);

  const emitThrottledColor = useCallback(
    (hex: string) => {
      queuedHexRef.current = hex;
      if (throttleTimerRef.current !== null) return;
      onSelectColor(hex);
      throttleTimerRef.current = window.setTimeout(() => {
        throttleTimerRef.current = null;
        if (queuedHexRef.current && queuedHexRef.current !== hex) {
          onSelectColor(queuedHexRef.current);
        }
      }, 45);
    },
    [onSelectColor]
  );

  useEffect(() => {
    return () => {
      if (throttleTimerRef.current !== null) {
        window.clearTimeout(throttleTimerRef.current);
      }
    };
  }, []);

  // Draw HSV circular wheel whenever brightness V changes
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const img = ctx.createImageData(WHEEL_SIZE, WHEEL_SIZE);
    const data = img.data;
    const cx = WHEEL_SIZE / 2;
    const cy = WHEEL_SIZE / 2;
    const radius = WHEEL_SIZE / 2 - 2;
    const valScale = Math.max(0.08, hsv.v);

    for (let y = 0; y < WHEEL_SIZE; y++) {
      for (let x = 0; x < WHEEL_SIZE; x++) {
        const dx = x - cx;
        const dy = y - cy;
        const dist = Math.hypot(dx, dy);
        const idx = (y * WHEEL_SIZE + x) * 4;
        if (dist > radius + 1) {
          data[idx + 3] = 0;
          continue;
        }
        let angle = (Math.atan2(dy, dx) * 180) / Math.PI;
        if (angle < 0) angle += 360;
        const sat = Math.min(100, (dist / radius) * 100);
        const [r, g, b] = hsvToRgb(angle, sat, valScale);
        data[idx] = r;
        data[idx + 1] = g;
        data[idx + 2] = b;
        // Soft 1px outer anti-aliasing
        data[idx + 3] = dist > radius ? Math.max(0, Math.round((1 - (dist - radius)) * 255)) : 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  }, [hsv.v]);

  const applyHsv = useCallback(
    (next: { h: number; s: number; v: number }, immediate = false) => {
      setHsv(next);
      const [r, g, b] = hsvToRgb(next.h, next.s, next.v);
      const hex = rgbToHex(r, g, b);
      setHexDraft(hex.toUpperCase());
      if (immediate) {
        onSelectColor(hex);
      } else {
        emitThrottledColor(hex);
      }
    },
    [emitThrottledColor, onSelectColor]
  );

  const handleWheelPointer = useCallback(
    (clientX: number, clientY: number) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const rect = canvas.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const radius = rect.width / 2 - 2;
      const dx = clientX - cx;
      const dy = clientY - cy;
      let angle = (Math.atan2(dy, dx) * 180) / Math.PI;
      if (angle < 0) angle += 360;
      const dist = Math.min(radius, Math.hypot(dx, dy));
      const sat = Math.round((dist / radius) * 100);
      applyHsv({ h: Math.round(angle), s: sat, v: Math.max(15, hsv.v) });
    },
    [applyHsv, hsv.v]
  );

  const hexError = useMemo(() => {
    const t = hexDraft.trim();
    if (!/^#?[0-9a-fA-F]{6}$/.test(t)) {
      return 'Enter a valid 6-digit HEX color (e.g. #8B5CF6)';
    }
    return null;
  }, [hexDraft]);

  const displayHex = useMemo(() => {
    const [r, g, b] = hsvToRgb(hsv.h, hsv.s, hsv.v);
    return rgbToHex(r, g, b);
  }, [hsv]);
  const [dispR, dispG, dispB] = useMemo(() => hexToRgb(displayHex), [displayHex]);

  // Indicator marker position on the circular wheel
  const markerPos = useMemo(() => {
    const rNorm = (hsv.s / 100) * (WHEEL_SIZE / 2 - 4);
    const rad = (hsv.h * Math.PI) / 180;
    return {
      x: WHEEL_SIZE / 2 + Math.cos(rad) * rNorm,
      y: WHEEL_SIZE / 2 + Math.sin(rad) * rNorm,
    };
  }, [hsv.h, hsv.s]);

  const pureHueHex = useMemo(() => {
    const [r, g, b] = hsvToRgb(hsv.h, hsv.s, 100);
    return rgbToHex(r, g, b);
  }, [hsv.h, hsv.s]);

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-5 lg:flex-row lg:items-center">
        {/* Interactive Circular Color Wheel + Vertical Brightness Strip */}
        <div className="flex items-center gap-4">
          <div
            className="relative shrink-0 select-none"
            style={{ width: WHEEL_SIZE, height: WHEEL_SIZE }}
          >
            <canvas
              ref={canvasRef}
              width={WHEEL_SIZE}
              height={WHEEL_SIZE}
              role="slider"
              tabIndex={0}
              aria-label="Keyboard color wheel hue and saturation picker"
              aria-valuetext={`${displayHex.toUpperCase()} Hue ${Math.round(hsv.h)} degrees`}
              className="cursor-crosshair rounded-full border border-violet-400/35 shadow-[0_0_24px_-6px_rgba(139,92,246,0.55)] focus:outline-2 focus:outline-violet-400"
              onPointerDown={(e) => {
                draggingWheel.current = true;
                e.currentTarget.setPointerCapture(e.pointerId);
                handleWheelPointer(e.clientX, e.clientY);
              }}
              onPointerMove={(e) => {
                if (draggingWheel.current) handleWheelPointer(e.clientX, e.clientY);
              }}
              onPointerUp={(e) => {
                draggingWheel.current = false;
                if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                  e.currentTarget.releasePointerCapture(e.pointerId);
                }
              }}
              onKeyDown={(e) => {
                if (e.key === 'ArrowRight') {
                  e.preventDefault();
                  applyHsv({ ...hsv, h: (hsv.h + 10) % 360 }, true);
                } else if (e.key === 'ArrowLeft') {
                  e.preventDefault();
                  applyHsv({ ...hsv, h: (hsv.h + 350) % 360 }, true);
                } else if (e.key === 'ArrowUp') {
                  e.preventDefault();
                  applyHsv({ ...hsv, s: Math.min(100, hsv.s + 5) }, true);
                } else if (e.key === 'ArrowDown') {
                  e.preventDefault();
                  applyHsv({ ...hsv, s: Math.max(0, hsv.s - 5) }, true);
                }
              }}
            />
            <span
              aria-hidden="true"
              className="pointer-events-none absolute h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-[0_0_6px_rgba(0,0,0,0.85)]"
              style={{
                left: `${markerPos.x}px`,
                top: `${markerPos.y}px`,
                backgroundColor: displayHex,
              }}
            />
          </div>

          {/* Vertical Brightness Bar */}
          <div className="flex flex-col items-center gap-1.5">
            <div
              role="slider"
              tabIndex={0}
              aria-label="Color brightness bar"
              aria-valuemin={5}
              aria-valuemax={100}
              aria-valuenow={Math.round(hsv.v)}
              className="relative h-[164px] w-6 cursor-ns-resize rounded-full border border-white/20 shadow-inner focus:outline-2 focus:outline-violet-400"
              style={{
                background: `linear-gradient(to bottom, ${pureHueHex}, #000000)`,
              }}
              onPointerDown={(e) => {
                draggingVal.current = true;
                e.currentTarget.setPointerCapture(e.pointerId);
                const rect = e.currentTarget.getBoundingClientRect();
                const pct = Math.max(5, Math.min(100, Math.round((1 - (e.clientY - rect.top) / rect.height) * 100)));
                applyHsv({ ...hsv, v: pct });
              }}
              onPointerMove={(e) => {
                if (!draggingVal.current) return;
                const rect = e.currentTarget.getBoundingClientRect();
                const pct = Math.max(5, Math.min(100, Math.round((1 - (e.clientY - rect.top) / rect.height) * 100)));
                applyHsv({ ...hsv, v: pct });
              }}
              onPointerUp={(e) => {
                draggingVal.current = false;
                if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                  e.currentTarget.releasePointerCapture(e.pointerId);
                }
              }}
            >
              <span
                aria-hidden="true"
                className="pointer-events-none absolute left-1/2 h-3 w-7 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-[#130f26]"
                style={{ top: `${Math.max(4, Math.min(96, 100 - hsv.v))}%` }}
              />
            </div>
            <span className="font-mono text-[10px] text-[var(--text-muted)]">
              {Math.round(hsv.v)}%
            </span>
          </div>
        </div>

        {/* Preview, HEX, RGB, Saturation & Brightness Sliders */}
        <div className="min-w-0 flex-1 space-y-3">
          <div className="flex flex-wrap items-center gap-3 rounded-xl border border-white/[0.08] bg-white/[0.03] p-3">
            <div
              data-testid="custom-color-preview"
              className="h-12 w-12 shrink-0 rounded-xl border-2 border-white/25 transition-colors duration-100"
              style={{
                backgroundColor: displayHex,
                boxShadow: `0 0 20px -4px ${displayHex}`,
              }}
              aria-label={`Selected custom color preview ${displayHex.toUpperCase()}`}
            />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span className="font-mono text-sm font-bold text-white" data-testid="custom-color-rgb">
                  RGB({dispR}, {dispG}, {dispB})
                </span>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${
                    isCustomActive
                      ? 'border border-violet-400/50 bg-violet-500/25 text-violet-100'
                      : 'bg-white/10 text-[var(--text-muted)]'
                  }`}
                >
                  {isCustomActive ? 'Custom Active' : 'Palette Mode'}
                </span>
              </div>
              <div className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                HSV({Math.round(hsv.h)}deg, {Math.round(hsv.s)}%, {Math.round(hsv.v)}%)
                {!isCustomActive && (
                  <button
                    type="button"
                    onClick={() => onActivateCustom?.()}
                    className="ml-2 font-semibold text-violet-300 underline hover:text-white"
                  >
                    Use on Keyboard
                  </button>
                )}
              </div>
            </div>
          </div>

          <SakugaInput
            label="HEX Color"
            value={hexDraft}
            placeholder="#8B5CF6"
            error={hexError}
            onInput={(nextVal) => {
              setHexDraft(nextVal.toUpperCase());
              const t = nextVal.trim();
              if (/^#?[0-9a-fA-F]{6}$/.test(t)) {
                const normalized = (t.startsWith('#') ? t : `#${t}`).toLowerCase();
                onSelectColor(normalized);
              }
            }}
          />

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <SakugaSlider
              label="Saturation"
              min={0}
              max={100}
              step={1}
              unit="%"
              value={Math.round(hsv.s)}
              onChange={(sVal) => applyHsv({ ...hsv, s: Math.round(sVal) })}
            />
            <SakugaSlider
              label="Color Brightness"
              min={5}
              max={100}
              step={1}
              unit="%"
              value={Math.round(hsv.v)}
              onChange={(vVal) => applyHsv({ ...hsv, v: Math.round(vVal) })}
            />
          </div>
        </div>
      </div>

      {/* Quick Color Presets */}
      <div>
        <div className="mb-2 text-xs font-semibold text-white">Quick Color Presets</div>
        <div className="flex flex-wrap gap-2">
          {QUICK_COLOR_PRESETS.map((preset) => {
            const active = isCustomActive && displayHex.toLowerCase() === preset.hex.toLowerCase();
            return (
              <button
                key={preset.name}
                type="button"
                aria-label={`Preset ${preset.name}`}
                onClick={() => onSelectColor(preset.hex)}
                className={`inline-flex items-center gap-2 rounded-xl border px-2.5 py-1.5 text-xs font-medium transition ${
                  active
                    ? 'border-violet-400 bg-violet-500/25 text-white shadow-[0_0_14px_-4px_rgba(139,92,246,0.75)]'
                    : 'border-white/10 bg-white/[0.03] text-[var(--text-secondary)] hover:border-white/25 hover:text-white'
                }`}
              >
                <span
                  className="h-3.5 w-3.5 rounded-full border border-white/30"
                  style={{ backgroundColor: preset.hex }}
                />
                {preset.name}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
