import React from 'react';
import { Download, Maximize2, Minimize2, Play, Wrench } from 'lucide-react';
import { getMotorcycleById } from '../config/motorcycles';
import type { BikeCustomization } from '../config/types';

interface TitleOverlayProps {
  customization: BikeCustomization;
  isFullscreen: boolean;
  isStandalone: boolean;
  isInstallable: boolean;
  onStartRiding: () => void;
  onOpenGarage: () => void;
  onToggleFullscreen: () => void;
  onInstallApp: () => void;
}

export const TitleOverlay: React.FC<TitleOverlayProps> = ({
  customization,
  isFullscreen,
  isStandalone,
  isInstallable,
  onStartRiding,
  onOpenGarage,
  onToggleFullscreen,
  onInstallApp,
}) => {
  const bike = getMotorcycleById(customization.bikeId);

  return (
    <div className="fixed inset-0 z-30 pointer-events-none flex flex-col justify-between p-6 sm:p-10 pt-[max(1.5rem,env(safe-area-inset-top))] pb-[max(1.5rem,env(safe-area-inset-bottom))] bg-gradient-to-t from-[#05080f]/80 via-transparent to-[#05080f]/45">
      {/* Top Brand Header + Full Screen / Install Action */}
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="font-display italic font-bold text-4xl sm:text-5xl tracking-wider text-white drop-shadow-[0_4px_16px_rgba(0,0,0,0.6)]">
            MOTOHORIZON
          </h1>
          <p className="text-xs sm:text-sm text-slate-200/90 mt-1">
            Mostaganem, Algeria · Corniche Salamandre &amp; Plage Sablettes
          </p>
        </div>

        {!isStandalone && (
          <div className="pointer-events-auto flex items-center gap-2 shrink-0">
            {isInstallable && (
              <button
                type="button"
                onClick={onInstallApp}
                title="Install Full-Screen App"
                className="h-10 px-3.5 rounded-xl bg-amber-400/20 hover:bg-amber-400/30 border border-amber-400/60 text-xs font-semibold text-amber-200 flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
              >
                <Download className="w-4 h-4" />
                <span className="hidden sm:inline">Install App</span>
              </button>
            )}
            <button
              type="button"
              onClick={onToggleFullscreen}
              title={isFullscreen ? 'Exit Full Screen' : 'Full Screen (Hide Browser Bar)'}
              className={`h-10 px-3.5 rounded-xl border text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                isFullscreen
                  ? 'bg-amber-400/20 border-amber-400/70 text-amber-200'
                  : 'bg-[#090e18]/80 hover:bg-[#131d2e] border-white/20 text-white'
              }`}
            >
              {isFullscreen ? (
                <>
                  <Minimize2 className="w-4 h-4" />
                  <span>Exit Full</span>
                </>
              ) : (
                <>
                  <Maximize2 className="w-4 h-4 text-amber-400" />
                  <span>Full Screen</span>
                </>
              )}
            </button>
          </div>
        )}
      </div>

      {/* Bottom Primary Launch Dock */}
      <div className="pointer-events-auto flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="max-w-md">
          <div className="text-xs text-amber-300 font-medium">
            {bike.name} · {bike.subtitle}
          </div>
          <p className="text-xs sm:text-sm text-slate-200/90 mt-1 leading-relaxed">
            No races, no timers, no limits. Cruise Corniche Salamandre (صلامندر), Route Côtière,
            and Plage Sablettes at your own pace.
          </p>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={onOpenGarage}
            className="h-12 px-5 rounded-xl bg-[#090e18]/85 hover:bg-[#131d2e] border border-white/20 text-sm font-semibold text-white flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Wrench className="w-4 h-4 text-sky-400" />
            Garage
          </button>

          <button
            type="button"
            onClick={onStartRiding}
            className="h-12 px-7 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-sm font-bold flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Play className="w-4 h-4 fill-current" />
            Start Riding
          </button>
        </div>
      </div>
    </div>
  );
};
