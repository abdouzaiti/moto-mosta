import React from 'react';
import {
  Camera,
  CloudRain,
  CloudSun,
  Maximize2,
  Menu,
  Minimize2,
  Moon,
  RotateCcw,
  Sun,
  Sunset,
  Wrench,
} from 'lucide-react';
import type { GameMode, TelemetryData, WeatherType } from '../../config/types';

interface TopOverlayHUDProps {
  telemetry: TelemetryData;
  gameMode: GameMode;
  notification: string | null;
  isFullscreen: boolean;
  isStandalone: boolean;
  onToggleCamera: () => void;
  onOpenGarage: () => void;
  onOpenPause: () => void;
  onCycleWeather: () => void;
  onCycleTime: () => void;
  onToggleSunset: () => void;
  onToggleFullscreen: () => void;
  onInteract: () => void;
  onResetBike: () => void;
}

function formatClock(hours: number): string {
  const h = Math.floor(hours) % 24;
  const m = Math.floor((hours - Math.floor(hours)) * 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function weatherIcon(weather: WeatherType) {
  if (weather === 'rain') return <CloudRain className="w-4 h-4 text-sky-300" />;
  if (weather === 'overcast') return <CloudSun className="w-4 h-4 text-slate-300" />;
  return <Sun className="w-4 h-4 text-amber-300" />;
}

export const TopOverlayHUD: React.FC<TopOverlayHUDProps> = ({
  telemetry,
  gameMode,
  notification,
  isFullscreen,
  isStandalone,
  onToggleCamera,
  onOpenGarage,
  onOpenPause,
  onCycleWeather,
  onCycleTime,
  onToggleSunset,
  onToggleFullscreen,
  onInteract,
  onResetBike,
}) => {
  const isNight = telemetry.timeOfDay < 6 || telemetry.timeOfDay >= 19.5;
  const isSunset = telemetry.timeOfDay >= 17.25 && telemetry.timeOfDay <= 18.2;

  return (
    <>
      {/* Top Bar: Quiet left metadata + compact right icon actions (safe-area aware for notched phones) */}
      <div className="pointer-events-none fixed top-0 left-0 right-0 z-20 flex items-start justify-between p-3 sm:p-5 pt-[max(0.75rem,env(safe-area-inset-top))] pl-[max(0.75rem,env(safe-area-inset-left))] pr-[max(0.75rem,env(safe-area-inset-right))]">
        {/* Top-left: Quiet wordmark & clock/weather */}
        <div className="pointer-events-auto flex items-center gap-3 px-3 py-1.5 rounded-lg bg-[#080c14]/75 border border-white/10">
          <span className="font-display font-bold tracking-wider text-base text-white whitespace-nowrap">
            MOTOHORIZON
          </span>
          <span className="text-white/25 text-xs">·</span>
          <span className="font-telemetry text-xs text-slate-300 whitespace-nowrap">
            {formatClock(telemetry.timeOfDay)}
          </span>
          <span className="text-white/25 text-xs hidden sm:inline">·</span>
          <span className="text-xs text-slate-300 capitalize hidden sm:inline whitespace-nowrap">
            {isSunset && telemetry.weather === 'clear' ? 'Sunset' : telemetry.weather}
          </span>
        </div>

        {/* Top-right: Minimal functional toolbar */}
        {gameMode === 'riding' && (
          <div className="pointer-events-auto flex items-center gap-1.5">
            <button
              type="button"
              onClick={onToggleCamera}
              title="Switch Camera (C)"
              className="h-9 px-3 rounded-lg bg-[#080c14]/75 hover:bg-[#131c2b] border border-white/12 text-xs font-medium text-slate-100 flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Camera className="w-4 h-4 text-amber-400" />
              <span className="hidden md:inline">
                {telemetry.cameraMode === 'first_person' ? 'Cockpit' : 'Chase'}
              </span>
            </button>

            <button
              type="button"
              onClick={onOpenGarage}
              title="Open Garage (G)"
              className="h-9 px-3 rounded-lg bg-[#080c14]/75 hover:bg-[#131c2b] border border-white/12 text-xs font-medium text-slate-100 flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Wrench className="w-4 h-4 text-sky-400" />
              <span className="hidden md:inline">Garage</span>
            </button>

            <button
              type="button"
              onClick={onToggleSunset}
              title="Toggle Sunset Mode"
              className={`h-9 px-3 rounded-lg border text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                isSunset && telemetry.weather === 'clear'
                  ? 'bg-gradient-to-r from-orange-500/30 to-rose-500/30 border-orange-400/75 text-amber-100'
                  : 'bg-[#080c14]/75 hover:bg-[#131c2b] border-white/12 text-slate-100'
              }`}
            >
              <Sunset
                className={`w-4 h-4 ${
                  isSunset && telemetry.weather === 'clear' ? 'text-orange-300' : 'text-orange-400'
                }`}
              />
              <span className="hidden sm:inline">Sunset</span>
            </button>

            <button
              type="button"
              onClick={onCycleTime}
              title="Cycle Time of Day"
              className="h-9 w-9 rounded-lg bg-[#080c14]/75 hover:bg-[#131c2b] border border-white/12 flex items-center justify-center transition-colors cursor-pointer"
            >
              {isNight ? (
                <Moon className="w-4 h-4 text-indigo-300" />
              ) : isSunset ? (
                <Sunset className="w-4 h-4 text-orange-400" />
              ) : (
                <Sun className="w-4 h-4 text-amber-300" />
              )}
            </button>

            <button
              type="button"
              onClick={onCycleWeather}
              title="Cycle Weather"
              className="h-9 w-9 rounded-lg bg-[#080c14]/75 hover:bg-[#131c2b] border border-white/12 flex items-center justify-center transition-colors cursor-pointer"
            >
              {weatherIcon(telemetry.weather)}
            </button>

            {!isStandalone && (
              <button
                type="button"
                onClick={onToggleFullscreen}
                title={isFullscreen ? 'Exit Full Screen' : 'Full Screen (Hide Browser Bar)'}
                className={`h-9 w-9 rounded-lg border flex items-center justify-center transition-colors cursor-pointer ${
                  isFullscreen
                    ? 'bg-amber-400/20 border-amber-400/70 text-amber-300'
                    : 'bg-[#080c14]/75 hover:bg-[#131c2b] border-white/12 text-slate-100'
                }`}
              >
                {isFullscreen ? (
                  <Minimize2 className="w-4 h-4" />
                ) : (
                  <Maximize2 className="w-4 h-4" />
                )}
              </button>
            )}

            <button
              type="button"
              onClick={onResetBike}
              title="Reset Bike to Road (R)"
              className="h-9 w-9 rounded-lg bg-[#080c14]/75 hover:bg-[#131c2b] border border-white/12 flex items-center justify-center text-slate-200 transition-colors cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={onOpenPause}
              title="Menu & Settings (ESC)"
              className="h-9 px-3 rounded-lg bg-[#080c14]/80 hover:bg-[#131c2b] border border-white/15 text-xs font-medium text-white flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Menu className="w-4 h-4" />
              <span className="hidden sm:inline">Menu</span>
            </button>
          </div>
        )}
      </div>

      {/* Transient Toast Notification (top center, unobtrusive) */}
      {notification && (
        <div className="pointer-events-none fixed top-16 left-1/2 -translate-x-1/2 z-30">
          <div className="px-4 py-1.5 rounded-lg bg-[#080c14]/85 border border-white/15 text-xs sm:text-sm font-medium text-slate-100 whitespace-nowrap">
            {notification}
          </div>
        </div>
      )}

      {/* Interactive POI Prompt (Gas Station, Roadside Cafe, Scenic Overlook) */}
      {gameMode === 'riding' && telemetry.nearbyPoi && telemetry.nearbyPoi.actionLabel && (
        <div className="fixed bottom-28 sm:bottom-10 left-1/2 -translate-x-1/2 z-20">
          <button
            type="button"
            onClick={onInteract}
            className="flex items-center gap-3 px-4 py-2.5 rounded-lg bg-[#090e18]/90 hover:bg-[#131c2e] border border-amber-400/50 text-left transition-colors cursor-pointer"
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
