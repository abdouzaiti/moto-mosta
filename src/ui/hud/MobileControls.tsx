import React, { useRef } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { ControlInput } from '../../config/types';

interface MobileControlsProps {
  onControlChange: (partial: Partial<ControlInput>) => void;
}

export const MobileControls: React.FC<MobileControlsProps> = ({ onControlChange }) => {
  const leftHeld = useRef(false);
  const rightHeld = useRef(false);

  const syncSteer = () => {
    const steer = (rightHeld.current ? 1 : 0) - (leftHeld.current ? 1 : 0);
    onControlChange({ steer });
  };

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-0 z-20 flex items-end justify-between p-4 pb-6">
      {/* Left Hand: Steering Controls */}
      <div className="pointer-events-auto flex items-center gap-3">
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
          className="w-16 h-16 rounded-2xl bg-[#080c14]/75 active:bg-amber-500/80 border border-white/20 flex items-center justify-center text-white active:text-slate-950 transition-colors touch-none"
        >
          <ChevronLeft className="w-8 h-8" />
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
          className="w-16 h-16 rounded-2xl bg-[#080c14]/75 active:bg-amber-500/80 border border-white/20 flex items-center justify-center text-white active:text-slate-950 transition-colors touch-none"
        >
          <ChevronRight className="w-8 h-8" />
        </button>
      </div>

      {/* Right Hand: Brake & Throttle Pedals */}
      <div className="pointer-events-auto flex items-end gap-3">
        <button
          type="button"
          aria-label="Brake"
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            onControlChange({ brake: 1 });
          }}
          onPointerUp={() => onControlChange({ brake: 0 })}
          onPointerCancel={() => onControlChange({ brake: 0 })}
          className="w-16 h-16 rounded-2xl bg-[#080c14]/75 active:bg-red-500/85 border border-red-400/40 flex flex-col items-center justify-center text-red-200 active:text-white font-semibold text-xs tracking-wide transition-colors touch-none"
        >
          BRAKE
        </button>

        <button
          type="button"
          aria-label="Throttle"
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            onControlChange({ throttle: 1 });
          }}
          onPointerUp={() => onControlChange({ throttle: 0 })}
          onPointerCancel={() => onControlChange({ throttle: 0 })}
          className="w-16 h-24 rounded-2xl bg-[#080c14]/75 active:bg-amber-400/90 border border-amber-400/50 flex flex-col items-center justify-center text-amber-200 active:text-slate-950 font-bold text-xs tracking-wide transition-colors touch-none"
        >
          GAS
        </button>
      </div>
    </div>
  );
};
