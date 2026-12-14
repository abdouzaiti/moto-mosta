import React from 'react';
import { Play, Wrench } from 'lucide-react';
import { getMotorcycleById } from '../config/motorcycles';
import type { BikeCustomization } from '../config/types';

interface TitleOverlayProps {
  customization: BikeCustomization;
  onStartRiding: () => void;
  onOpenGarage: () => void;
}

export const TitleOverlay: React.FC<TitleOverlayProps> = ({
  customization,
  onStartRiding,
  onOpenGarage,
}) => {
  const bike = getMotorcycleById(customization.bikeId);

  return (
    <div className="fixed inset-0 z-30 pointer-events-none flex flex-col justify-between p-6 sm:p-10 bg-gradient-to-t from-[#05080f]/80 via-transparent to-[#05080f]/45">
      {/* Top Brand Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="font-display italic font-bold text-4xl sm:text-5xl tracking-wider text-white drop-shadow-[0_4px_16px_rgba(0,0,0,0.6)]">
            MOTOHORIZON
          </h1>
          <p className="text-xs sm:text-sm text-slate-200/90 mt-1">
            Mostaganem, Algeria · Corniche Salamandre Open-World Cruising
          </p>
        </div>
      </div>

      {/* Bottom Primary Launch Dock */}
      <div className="pointer-events-auto flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="max-w-md">
          <div className="text-xs text-amber-300 font-medium">
            {bike.name} · {bike.subtitle}
          </div>
          <p className="text-xs sm:text-sm text-slate-200/90 mt-1 leading-relaxed">
            No races, no timers, no limits. Cruise Corniche Salamandre (صلامندر), Mostaganem
            waterfront, NAFTAL plazas, Dahra mountain switchbacks, and Cap Ivi at your own pace.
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
