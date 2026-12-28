import React from 'react';
import { AlertTriangle, ChevronLeft, ChevronRight, Fuel } from 'lucide-react';
import type { TelemetryData } from '../../config/types';

interface TachometerHUDProps {
  telemetry: TelemetryData;
  useMetric: boolean;
  onToggleTurnSignal?: (target: 'left' | 'right' | 'hazard') => void;
  onToggleHeadlight?: () => void;
}

export const TachometerHUD: React.FC<TachometerHUDProps> = ({
  telemetry,
  useMetric,
  onToggleTurnSignal,
  onToggleHeadlight,
}) => {
  const {
    speedKmh,
    rpm,
    maxRpm,
    redlineRpm,
    gear,
    fuelPercent,
    leanAngleDeg,
    turnSignal,
    turnSignalLit,
    headlightMode,
  } = telemetry;

  const displaySpeed = useMetric ? speedKmh : Math.round(speedKmh * 0.621371);
  const unitLabel = useMetric ? 'KM/H' : 'MPH';

  const leftActive = turnSignal === 'left' || turnSignal === 'hazard';
  const rightActive = turnSignal === 'right' || turnSignal === 'hazard';
  const leftGlowing = leftActive && turnSignalLit;
  const rightGlowing = rightActive && turnSignalLit;
  const hazardActive = turnSignal === 'hazard';

  // Radial gauge math: sweeps from 135° (bottom-left) to 385° (right-bottom) = 250° arc
  const startAngleDeg = 135;
  const sweepDeg = 235;
  const cx = 92;
  const cy = 92;
  const radius = 74;

  const rpmRatio = Math.max(0, Math.min(1, rpm / maxRpm));
  const redlineRatio = redlineRpm / maxRpm;

  const polarToCartesian = (angleDeg: number, r: number) => {
    const rad = (angleDeg * Math.PI) / 180;
    return {
      x: cx + r * Math.cos(rad),
      y: cy + r * Math.sin(rad),
    };
  };

  const describeArc = (startFraction: number, endFraction: number, r: number) => {
    const a0 = startAngleDeg + startFraction * sweepDeg;
    const a1 = startAngleDeg + endFraction * sweepDeg;
    const p0 = polarToCartesian(a0, r);
    const p1 = polarToCartesian(a1, r);
    const largeArc = a1 - a0 > 180 ? 1 : 0;
    return `M ${p0.x.toFixed(1)} ${p0.y.toFixed(1)} A ${r} ${r} 0 ${largeArc} 1 ${p1.x.toFixed(1)} ${p1.y.toFixed(1)}`;
  };

  const needleAngle = startAngleDeg + rpmRatio * sweepDeg;
  const needleTip = polarToCartesian(needleAngle, radius - 6);
  const needleTail = polarToCartesian(needleAngle, radius - 34);

  const isNearRedline = rpm >= redlineRpm * 0.92;
  const isLowFuel = fuelPercent < 18;
  const absLean = Math.round(Math.abs(leanAngleDeg));

  const majorTicks = Math.round(maxRpm / 1000);
  const tickIndices = Array.from({ length: majorTicks + 1 }, (_, i) => i);

  return (
    <div
      className="pointer-events-none select-none flex flex-col items-end [@media(max-height:540px)]:items-center"
      aria-label="Motorcycle telemetry cluster"
    >
      <div className="relative w-[126px] h-[118px] sm:w-[192px] sm:h-[180px] [@media(max-height:540px)]:w-[96px] [@media(max-height:540px)]:h-[90px]">
        <svg viewBox="0 0 184 176" className="w-full h-full overflow-visible">
          {/* Subtle dark dial backing disc */}
          <circle cx={cx} cy={cy} r={82} fill="rgba(8, 12, 20, 0.56)" />

          {/* Background RPM track */}
          <path
            d={describeArc(0, 1, radius)}
            fill="none"
            stroke="rgba(255,255,255,0.16)"
            strokeWidth="7"
            strokeLinecap="butt"
          />

          {/* Redline zone arc */}
          <path
            d={describeArc(redlineRatio, 1, radius)}
            fill="none"
            stroke="#ef4444"
            strokeWidth="7"
            strokeOpacity="0.82"
          />

          {/* Live active RPM arc */}
          {rpmRatio > 0.01 && (
            <path
              d={describeArc(0, rpmRatio, radius)}
              fill="none"
              stroke={isNearRedline ? '#ef4444' : '#f8fafc'}
              strokeWidth="7"
              strokeOpacity="0.95"
            />
          )}

          {/* Major RPM numbered ticks */}
          {tickIndices.map((idx) => {
            const frac = idx / majorTicks;
            const ang = startAngleDeg + frac * sweepDeg;
            const pOuter = polarToCartesian(ang, radius - 5);
            const pInner = polarToCartesian(ang, radius - 13);
            const pText = polarToCartesian(ang, radius - 22);
            const inRed = frac >= redlineRatio;
            const showNum = majorTicks <= 11 || idx % 2 === 0;
            return (
              <g key={idx}>
                <line
                  x1={pOuter.x}
                  y1={pOuter.y}
                  x2={pInner.x}
                  y2={pInner.y}
                  stroke={inRed ? '#f87171' : 'rgba(255,255,255,0.65)'}
                  strokeWidth={showNum ? '1.6' : '1'}
                />
                {showNum && (
                  <text
                    x={pText.x}
                    y={pText.y + 3}
                    fill={inRed ? '#f87171' : 'rgba(241,245,249,0.78)'}
                    fontSize="8.5"
                    fontWeight="600"
                    textAnchor="middle"
                    className="font-telemetry"
                  >
                    {idx}
                  </text>
                )}
              </g>
            );
          })}

          {/* Crisp Forza-style tachometer needle */}
          <line
            x1={needleTail.x}
            y1={needleTail.y}
            x2={needleTip.x}
            y2={needleTip.y}
            stroke={isNearRedline ? '#ef4444' : '#ffffff'}
            strokeWidth="2.6"
            strokeLinecap="round"
          />

          {/* Center Gear Circle (Forza teal/amber ring) */}
          <circle
            cx={cx}
            cy={cy - 2}
            r={17}
            fill="rgba(10, 16, 26, 0.85)"
            stroke={isNearRedline ? '#ef4444' : '#38bdf8'}
            strokeWidth="2.2"
          />
          <text
            x={cx}
            y={cy + 5}
            fill="#ffffff"
            fontSize="20"
            fontWeight="700"
            textAnchor="middle"
            className="font-display"
          >
            {gear === 0 ? 'N' : gear}
          </text>
        </svg>

        {/* Bottom-right large italic digital Speedometer readout */}
        <div className="absolute right-1 bottom-0.5 flex flex-col items-end">
          <span className="text-[8px] sm:text-[10px] [@media(max-height:540px)]:text-[7px] font-semibold tracking-wider text-slate-300 leading-none">
            {unitLabel}
          </span>
          <span className="font-display italic font-bold text-[30px] sm:text-[48px] [@media(max-height:540px)]:text-[24px] leading-[0.88] tracking-tight text-white tabular-nums drop-shadow-[0_2px_6px_rgba(0,0,0,0.85)]">
            {String(displaySpeed).padStart(3, '0')}
          </span>
        </div>
      </div>

      {/* Slim Clignotants (Left / Hazard / Right) + Fuel Gauge & Lean Bar */}
      <div className="mt-1 [@media(max-height:540px)]:mt-0.5 flex items-center gap-1.5 sm:gap-2 px-1.5 sm:px-2 py-0.5 sm:py-1 rounded-md bg-[#080c14]/78 border border-white/10">
        {onToggleTurnSignal && (
          <div className="pointer-events-auto flex items-center gap-0.5 pr-1 border-r border-white/10">
            <button
              type="button"
              onClick={() => onToggleTurnSignal('left')}
              aria-label="Left Turn Signal"
              title="Clignotant Gauche (Z / [)"
              className={`h-5 w-5 sm:h-6 sm:w-6 [@media(max-height:540px)]:h-5 [@media(max-height:540px)]:w-5 rounded flex items-center justify-center transition-colors cursor-pointer ${
                leftGlowing
                  ? 'bg-amber-400 text-slate-950 shadow-[0_0_8px_rgba(251,191,36,0.9)]'
                  : leftActive
                    ? 'bg-amber-500/25 text-amber-300 border border-amber-400/50'
                    : 'bg-white/[0.04] hover:bg-white/[0.12] text-slate-300'
              }`}
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={() => onToggleTurnSignal('hazard')}
              aria-label="Hazard Lights"
              title="Feux de Détresse / Warnings (H)"
              className={`h-5 w-5 sm:h-6 sm:w-6 [@media(max-height:540px)]:h-5 [@media(max-height:540px)]:w-5 rounded flex items-center justify-center transition-colors cursor-pointer ${
                hazardActive && turnSignalLit
                  ? 'bg-red-500 text-white shadow-[0_0_8px_rgba(239,68,68,0.85)]'
                  : hazardActive
                    ? 'bg-red-500/30 text-red-300 border border-red-400/50'
                    : 'bg-white/[0.04] hover:bg-white/[0.12] text-slate-400'
              }`}
            >
              <AlertTriangle className="w-3 h-3" />
            </button>

            <button
              type="button"
              onClick={() => onToggleTurnSignal('right')}
              aria-label="Right Turn Signal"
              title="Clignotant Droit (X / ])"
              className={`h-5 w-5 sm:h-6 sm:w-6 [@media(max-height:540px)]:h-5 [@media(max-height:540px)]:w-5 rounded flex items-center justify-center transition-colors cursor-pointer ${
                rightGlowing
                  ? 'bg-amber-400 text-slate-950 shadow-[0_0_8px_rgba(251,191,36,0.9)]'
                  : rightActive
                    ? 'bg-amber-500/25 text-amber-300 border border-amber-400/50'
                    : 'bg-white/[0.04] hover:bg-white/[0.12] text-slate-300'
              }`}
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {onToggleHeadlight && (
          <div className="pointer-events-auto flex items-center pr-1 border-r border-white/10">
            <button
              type="button"
              onClick={onToggleHeadlight}
              aria-label={`Headlights: ${headlightMode}`}
              title={`Lights (L): ${
                headlightMode === 'off'
                  ? 'Off'
                  : headlightMode === 'low'
                    ? 'Low Beam'
                    : 'High Beam'
              }`}
              className={`h-5 w-6 sm:h-6 sm:w-7 [@media(max-height:540px)]:h-5 [@media(max-height:540px)]:w-6 rounded flex items-center justify-center transition-colors cursor-pointer ${
                headlightMode === 'high'
                  ? 'bg-sky-400 text-slate-950 shadow-[0_0_9px_rgba(56,189,248,0.9)]'
                  : headlightMode === 'low'
                    ? 'bg-emerald-400/90 text-slate-950 shadow-[0_0_7px_rgba(52,211,153,0.75)]'
                    : 'bg-white/[0.04] hover:bg-white/[0.12] text-slate-400'
              }`}
            >
              <svg
                viewBox="0 0 24 24"
                className="w-3.5 h-3.5 sm:w-4 sm:h-4"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                {/* Headlamp housing D-shape */}
                <path d="M12 6c-3.5 0-5 2.7-5 6s1.5 6 5 6h2V6h-2z" />
                {headlightMode === 'high' ? (
                  <>
                    <line x1="17" y1="8" x2="22" y2="8" />
                    <line x1="17" y1="12" x2="22" y2="12" />
                    <line x1="17" y1="16" x2="22" y2="16" />
                  </>
                ) : (
                  <>
                    <line x1="17" y1="8.5" x2="22" y2="10.2" />
                    <line x1="17" y1="12" x2="22" y2="13.7" />
                    <line x1="17" y1="15.5" x2="22" y2="17.2" />
                  </>
                )}
              </svg>
            </button>
          </div>
        )}

        <div className="flex items-center gap-1.5">
          <Fuel className={`w-3 h-3 sm:w-3.5 sm:h-3.5 ${isLowFuel ? 'text-red-400' : 'text-amber-400'}`} />
          <div className="w-10 sm:w-14 [@media(max-height:540px)]:w-8 h-1.5 bg-white/15 rounded-full overflow-hidden">
            <div
              className={`h-full rounded-full transition-colors ${isLowFuel ? 'bg-red-500' : 'bg-amber-400'}`}
              style={{ width: `${Math.max(0, Math.min(100, fuelPercent))}%` }}
            />
          </div>
          <span className="font-telemetry text-[10px] sm:text-[11px] [@media(max-height:540px)]:text-[9px] text-slate-200 w-6 sm:w-7 text-right">
            {Math.round(fuelPercent)}%
          </span>
        </div>
        <span className="text-white/20 [@media(max-height:540px)]:hidden">·</span>
        <span className="font-telemetry text-[10px] sm:text-[11px] text-slate-300 [@media(max-height:540px)]:hidden">
          {absLean}° lean
        </span>
      </div>
    </div>
  );
};
