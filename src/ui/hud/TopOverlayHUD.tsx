import React from 'react';
import { Map as MapIcon, Menu } from 'lucide-react';
import type { GameMode, TelemetryData } from '../../config/types';

interface TopOverlayHUDProps {
  telemetry: TelemetryData;
  gameMode: GameMode;
  notification: string | null;
  onOpenPause: () => void;
  onOpenMap?: () => void;
  onInteract: () => void;
}

export const TopOverlayHUD: React.FC<TopOverlayHUDProps> = ({
  telemetry,
  gameMode,
  notification,
  onOpenPause,
  onOpenMap,
  onInteract,
}) => {
  return (
    <>
      {/* Ultra-Clean Top Screen: ONLY compact Map & Menu buttons in top-right */}
      {gameMode === 'riding' && (
        <div className="pointer-events-none fixed top-0 right-0 z-20 p-3 sm:p-5 pt-[max(0.65rem,env(safe-area-inset-top))] pr-[max(0.65rem,env(safe-area-inset-right))] flex items-center gap-2">
          {onOpenMap && (
            <button
              type="button"
              onClick={onOpenMap}
              aria-label="Open Google Map & Navigation"
              title="Google Map & Navigation (M)"
              className="pointer-events-auto h-10 w-10 [@media(max-height:540px)]:h-9 [@media(max-height:540px)]:w-9 rounded-xl bg-[#080c14]/72 hover:bg-[#131c2b] border border-white/15 text-amber-300 flex items-center justify-center transition-colors cursor-pointer"
            >
              <MapIcon className="w-5 h-5" />
            </button>
          )}
          <button
            type="button"
            onClick={onOpenPause}
            aria-label="Open Menu & Parameters"
            title="Menu & Parameters (ESC)"
            className="pointer-events-auto h-10 w-10 [@media(max-height:540px)]:h-9 [@media(max-height:540px)]:w-9 rounded-xl bg-[#080c14]/72 hover:bg-[#131c2b] border border-white/15 text-white flex items-center justify-center transition-colors cursor-pointer"
          >
            <Menu className="w-5 h-5" />
          </button>
        </div>
      )}

      {/* Transient Toast Notification (top center, unobtrusive) */}
      {notification && (
        <div className="pointer-events-none fixed top-3.5 left-1/2 -translate-x-1/2 z-30">
          <div className="px-3.5 py-1.5 rounded-lg bg-[#080c14]/85 border border-white/15 text-xs sm:text-sm font-medium text-slate-100 whitespace-nowrap">
            {notification}
          </div>
        </div>
      )}

      {/* Interactive Book Prompt when parked near Dostoevsky's book on the 3rd bench */}
      {gameMode === 'riding' && telemetry.nearBook && (
        <div className="fixed bottom-28 [@media(max-height:540px)]:bottom-20 sm:bottom-10 left-1/2 -translate-x-1/2 z-20">
          <button
            type="button"
            onClick={onInteract}
            className="flex items-center gap-3 px-4 py-2 rounded-lg bg-[#0d0a09]/92 hover:bg-[#1a1412] border border-red-500/50 text-left transition-colors cursor-pointer shadow-xl"
          >
            <img
              src="/assets/aistudio/image_bee59f14.png"
              alt="الجريمة والعقاب"
              className="w-7 h-10 object-cover rounded-[2px] border border-white/15 shrink-0"
            />
            <div className="flex flex-col" dir="rtl">
              <span className="text-xs font-bold text-amber-100 whitespace-nowrap font-arabic-book">
                الجريمة والعِقاب — دوستويفسكي
              </span>
              <span className="text-[11px] text-stone-300 whitespace-nowrap">
                انقر على الكتاب أو اضغط E للقراءة
              </span>
            </div>
          </button>
        </div>
      )}

      {/* Interactive POI Prompt (Gas Station, Roadside Cafe, Scenic Overlook) */}
      {gameMode === 'riding' && !telemetry.nearBook && telemetry.nearbyPoi && telemetry.nearbyPoi.actionLabel && (
        <div className="fixed bottom-28 [@media(max-height:540px)]:bottom-20 sm:bottom-10 left-1/2 -translate-x-1/2 z-20">
          <button
            type="button"
            onClick={onInteract}
            className="flex items-center gap-3 px-4 py-2 rounded-lg bg-[#090e18]/90 hover:bg-[#131c2e] border border-amber-400/50 text-left transition-colors cursor-pointer"
          >
            <span className="w-7 h-7 rounded bg-amber-400 text-slate-950 font-telemetry font-bold text-xs flex items-center justify-center shrink-0">
              E
            </span>
            <div className="flex flex-col">
              <span className="text-xs font-semibold text-white whitespace-nowrap">
                {telemetry.nearbyPoi.actionLabel}
              </span>
              <span className="text-[11px] text-slate-300 whitespace-nowrap">
                {telemetry.nearbyPoi.name}
              </span>
            </div>
          </button>
        </div>
      )}

      {/* Vista Rest Mode Return Bar */}
      {gameMode === 'vista' && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-20">
          <button
            type="button"
            onClick={onInteract}
            className="px-5 py-2.5 rounded-lg bg-[#090e18]/85 hover:bg-[#131c2e] border border-white/20 text-sm font-medium text-white transition-colors cursor-pointer"
          >
            Return to Motorcycle (E)
          </button>
        </div>
      )}
    </>
  );
};
