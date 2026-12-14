import React, { useRef } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { ControlInput } from '../../config/types';

interface MobileControlsProps {
  gyroSteering?: boolean;
  onControlChange: (partial: Partial<ControlInput>) => void;
}

export const MobileControls: React.FC<MobileControlsProps> = ({
  gyroSteering = false,
  onControlChange,
}) => {
  const leftHeld = useRef(false);
  const rightHeld = useRef(false);

  const syncSteer = () => {
    const steer = (rightHeld.current ? 1 : 0) - (leftHeld.current ? 1 : 0);
    onControlChange({ steer });
  };

  const brakeButton = (
    <button
      type="button"
      aria-label="Brake"
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        onControlChange({ brake: 1 });
      }}
      onPointerUp={() => onControlChange({ brake: 0 })}
      onPointerCancel={() => onControlChange({ brake: 0 })}
      className="w-16 h-16 [@media(max-height:540px)]:w-14 [@media(max-height:540px)]:h-14 rounded-2xl bg-[#080c14]/70 active:bg-red-500/85 border border-red-400/40 flex flex-col items-center justify-center text-red-200 active:text-white font-semibold text-xs [@media(max-height:540px)]:text-[11px] tracking-wide transition-colors touch-none"
    >
      BRAKE
    </button>
  );

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-0 z-20 flex items-end justify-between px-4 pb-5 [@media(max-height:540px)]:px-3 [@media(max-height:540px)]:pb-3 pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] pb-[max(0.75rem,env(safe-area-inset-bottom))]">
      {/* Left Hand: Steering Buttons OR ergonomic Left Brake when Gyroscope Tilt is active */}
      <div className="pointer-events-auto flex items-center gap-2.5">
        {gyroSteering ? (
          brakeButton
        ) : (
          <>
            <button
              type="button"
              aria-label="Steer Left"
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                leftHeld.current = true;
                syncSteer();
              }}
              onPointerUp={() => {
                leftHeld.current = false;
                syncSteer();
              }}
              onPointerCancel={() => {
                leftHeld.current = false;
                syncSteer();
              }}
              className="w-16 h-16 [@media(max-height:540px)]:w-14 [@media(max-height:540px)]:h-14 rounded-2xl bg-[#080c14]/70 active:bg-amber-500/80 border border-white/20 flex items-center justify-center text-white active:text-slate-950 transition-colors touch-none"
            >
              <ChevronLeft className="w-7 h-7" />
            </button>

            <button
              type="button"
              aria-label="Steer Right"
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                rightHeld.current = true;
                syncSteer();
              }}
              onPointerUp={() => {
                rightHeld.current = false;
                syncSteer();
              }}
              onPointerCancel={() => {
                rightHeld.current = false;
                syncSteer();
              }}
              className="w-16 h-16 [@media(max-height:540px)]:w-14 [@media(max-height:540px)]:h-14 rounded-2xl bg-[#080c14]/70 active:bg-amber-500/80 border border-white/20 flex items-center justify-center text-white active:text-slate-950 transition-colors touch-none"
            >
              <ChevronRight className="w-7 h-7" />
            </button>
          </>
        )}
      </div>

      {/* Right Hand: Brake & Gas (or Gas alone on right thumb in Gyroscope Tilt mode) */}
      <div className="pointer-events-auto flex items-end gap-2.5">
        {!gyroSteering && brakeButton}

        <button
          type="button"
          aria-label="Throttle"
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            onControlChange({ throttle: 1 });
          }}
          onPointerUp={() => onControlChange({ throttle: 0 })}
          onPointerCancel={() => onControlChange({ throttle: 0 })}
          className="w-16 h-24 [@media(max-height:540px)]:w-14 [@media(max-height:540px)]:h-20 rounded-2xl bg-[#080c14]/70 active:bg-amber-400/90 border border-amber-400/50 flex flex-col items-center justify-center text-amber-200 active:text-slate-950 font-bold text-xs [@media(max-height:540px)]:text-[11px] tracking-wide transition-colors touch-none"
        >
          GAS
        </button>
      </div>
    </div>
  );
};
