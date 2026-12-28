import React, { useEffect, useState } from 'react';
import {
  Camera,
  CloudRain,
  CloudSun,
  Download,
  MapPin,
  Maximize2,
  Minimize2,
  Moon,
  Play,
  RotateCcw,
  SlidersHorizontal,
  Sun,
  Sunset,
  Wrench,
  X,
} from 'lucide-react';
import type { GameSettings, TelemetryData, WeatherType, WorldPOI } from '../../config/types';
import { GoogleMapsCoastalPanel } from '../maps/GoogleMapsCoastalPanel';
import { SettingsPanel } from '../settings/SettingsPanel';

interface PauseMenuProps {
  pois: WorldPOI[];
  telemetry: TelemetryData;
  settings: GameSettings;
  initialTab?: PauseTab;
  isFullscreen: boolean;
  isStandalone: boolean;
  isInstallable: boolean;
  gyroSupported: boolean;
  onSettingsChange: (next: GameSettings) => void;
  onToggleGyro: (enable: boolean) => Promise<void> | void;
  onCalibrateGyro: () => void;
  onToggleCamera: () => void;
  onToggleSunset: () => void;
  onCycleTime: () => void;
  onCycleWeather: () => void;
  onToggleFullscreen: () => void;
  onInstallApp: () => void;
  onResume: () => void;
  onOpenGarage: () => void;
  onFastTravel: (poi: WorldPOI) => void;
  onResetBike: () => void;
}

export type PauseTab = 'settings' | 'map' | 'controls';

function formatClock(hours: number): string {
  const h = Math.floor(hours) % 24;
  const m = Math.floor((hours - Math.floor(hours)) * 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function weatherLabel(weather: WeatherType): string {
  if (weather === 'rain') return 'Rain';
  if (weather === 'overcast') return 'Mist';
  return 'Clear';
}

export const PauseMenu: React.FC<PauseMenuProps> = ({
  pois,
  telemetry,
  settings,
  initialTab = 'settings',
  isFullscreen,
  isStandalone,
  isInstallable,
  gyroSupported,
  onSettingsChange,
  onToggleGyro,
  onCalibrateGyro,
  onToggleCamera,
  onToggleSunset,
  onCycleTime,
  onCycleWeather,
  onToggleFullscreen,
  onInstallApp,
  onResume,
  onOpenGarage,
  onFastTravel,
  onResetBike,
}) => {
  const [tab, setTab] = useState<PauseTab>(initialTab);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  const isNight = settings.timeOfDay < 6 || settings.timeOfDay >= 19.5;
  const isSunset =
    settings.timeOfDay >= 17.25 && settings.timeOfDay <= 18.2 && settings.weather === 'clear';

  return (
    <div className="fixed inset-0 z-40 bg-[#05080f]/82 flex items-center justify-center p-2.5 sm:p-4">
      <div className="w-full max-w-[780px] max-h-[94dvh] rounded-2xl bg-[#0c121e] border border-white/15 flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-4 sm:px-6 py-3 sm:py-4 border-b border-white/10 shrink-0">
          <div>
            <div className="flex items-center gap-2.5">
              <h2 className="font-display font-bold text-xl sm:text-2xl tracking-wide text-white">
                MOTOHORIZON
              </h2>
              <span className="font-telemetry text-xs text-slate-300 px-2 py-0.5 rounded bg-white/[0.06] border border-white/10">
                {formatClock(settings.timeOfDay)}
              </span>
            </div>
            <p className="text-[11px] sm:text-xs text-slate-400">
              Mostaganem, Algeria · Free-Roam Cruise
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onResume}
              className="h-9 px-3.5 sm:px-4 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              Resume
            </button>
            <button
              type="button"
              aria-label="Close menu"
              onClick={onResume}
              className="h-9 w-9 rounded-lg bg-white/[0.04] hover:bg-white/[0.1] border border-white/10 flex items-center justify-center text-slate-300 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Quick Ride Actions Bar (All Former Top-Screen Controls Moved Cleanly Here) */}
        <div className="px-4 sm:px-6 py-2.5 bg-white/[0.02] border-b border-white/10 shrink-0 overflow-x-auto">
          <div className="flex items-center gap-1.5 min-w-max">
            <button
              type="button"
              onClick={onToggleCamera}
              className="h-8 px-2.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.12] border border-white/12 text-xs font-medium text-slate-100 flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Camera className="w-3.5 h-3.5 text-amber-400" />
              {telemetry.cameraMode === 'first_person' ? 'Cockpit View' : 'Chase View'}
            </button>

            <button
              type="button"
              onClick={onOpenGarage}
              className="h-8 px-2.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.12] border border-white/12 text-xs font-medium text-slate-100 flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Wrench className="w-3.5 h-3.5 text-sky-400" />
              Garage
            </button>

            <button
              type="button"
              onClick={onToggleSunset}
              className={`h-8 px-2.5 rounded-lg border text-xs font-medium flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                isSunset
                  ? 'bg-gradient-to-r from-orange-500/35 to-rose-500/35 border-orange-400/80 text-amber-100'
                  : 'bg-white/[0.05] hover:bg-white/[0.12] border-white/12 text-slate-100'
              }`}
            >
              <Sunset className="w-3.5 h-3.5 text-orange-400" />
              Sunset
            </button>

            <button
              type="button"
              onClick={onCycleTime}
              className="h-8 px-2.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.12] border border-white/12 text-xs font-medium text-slate-100 flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              {isNight ? (
                <Moon className="w-3.5 h-3.5 text-indigo-300" />
              ) : isSunset ? (
                <Sunset className="w-3.5 h-3.5 text-orange-400" />
              ) : (
                <Sun className="w-3.5 h-3.5 text-amber-300" />
              )}
              Time
            </button>

            <button
              type="button"
              onClick={onCycleWeather}
              className="h-8 px-2.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.12] border border-white/12 text-xs font-medium text-slate-100 flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              {settings.weather === 'rain' ? (
                <CloudRain className="w-3.5 h-3.5 text-sky-300" />
              ) : settings.weather === 'overcast' ? (
                <CloudSun className="w-3.5 h-3.5 text-slate-300" />
              ) : (
                <Sun className="w-3.5 h-3.5 text-amber-300" />
              )}
              {weatherLabel(settings.weather)}
            </button>

            {!isStandalone && (
              <button
                type="button"
                onClick={onToggleFullscreen}
                className={`h-8 px-2.5 rounded-lg border text-xs font-medium flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                  isFullscreen
                    ? 'bg-amber-400/20 border-amber-400/70 text-amber-200'
                    : 'bg-white/[0.05] hover:bg-white/[0.12] border-white/12 text-slate-100'
                }`}
              >
                {isFullscreen ? (
                  <Minimize2 className="w-3.5 h-3.5" />
                ) : (
                  <Maximize2 className="w-3.5 h-3.5" />
                )}
                {isFullscreen ? 'Exit Full' : 'Full Screen'}
              </button>
            )}

            {!isStandalone && isInstallable && (
              <button
                type="button"
                onClick={onInstallApp}
                className="h-8 px-2.5 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/45 text-xs font-medium text-sky-200 flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                Install App
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                onResetBike();
                onResume();
              }}
              className="h-8 px-2.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.12] border border-white/12 text-xs font-medium text-slate-100 flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5 text-slate-300" />
              Reset Road
            </button>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="flex items-center gap-1 px-4 sm:px-6 pt-2 border-b border-white/10 shrink-0 overflow-x-auto">
          {(
            [
              { id: 'settings', label: 'Parameters', icon: SlidersHorizontal },
              { id: 'map', label: 'Google Map & POIs', icon: MapPin },
              { id: 'controls', label: 'Controls', icon: RotateCcw },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`px-3.5 py-2 text-xs font-semibold border-b-2 flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'border-amber-400 text-white'
                    : 'border-transparent text-slate-400 hover:text-slate-200'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>

        {/* Tab Body */}
        <div className="p-4 sm:p-6 overflow-y-auto flex-1">
          {tab === 'settings' && (
            <SettingsPanel
              settings={settings}
              onChange={onSettingsChange}
              onToggleGyro={onToggleGyro}
              onCalibrateGyro={onCalibrateGyro}
              gyroSupported={gyroSupported}
            />
          )}

          {tab === 'map' && (
            <div className="space-y-5">
              <GoogleMapsCoastalPanel telemetry={telemetry} useMetric={settings.useMetric} />

              <div className="pt-4 border-t border-white/10 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-amber-300">
                      In-Game Coastal Fast Travel
                    </h3>
                    <p className="text-xs text-slate-400 mt-0.5">
                      Teleport your motorcycle to any Mostaganem road, beach, station, or overlook.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onResetBike();
                      onResume();
                    }}
                    className="px-3 py-1.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] border border-white/12 text-xs text-slate-200 flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Return to Road
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {pois.map((poi) => (
                    <button
                      key={poi.id}
                      type="button"
                      onClick={() => onFastTravel(poi)}
                      className="p-3 rounded-xl bg-white/[0.03] hover:bg-white/[0.08] border border-white/10 text-left flex items-center justify-between gap-3 transition-colors cursor-pointer"
                    >
                      <div>
                        <div className="text-sm font-semibold text-white">{poi.name}</div>
                        <div className="text-xs text-slate-400 mt-0.5">{poi.subtitle}</div>
                      </div>
                      <span className="text-xs font-medium text-amber-400 whitespace-nowrap">
                        Ride Here
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {tab === 'controls' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 text-sm">
              <div className="space-y-2">
                <h3 className="font-semibold text-white mb-2.5">PC Keyboard Controls</h3>
                {[
                  ['W / Up Arrow', 'Accelerate'],
                  ['S / Down Arrow', 'Brake & Slow Reverse (Feu de stop)'],
                  ['A / D or Left / Right', 'Steer & Lean Motorcycle'],
                  ['Z / [ and X / ]', 'Left / Right Clignotants (Blinkers)'],
                  ['H', 'Hazard Lights (Warnings)'],
                  ['C', 'Switch First-Person / Chase Camera'],
                  ['E', 'Refuel at Gas Station / Rest at Café'],
                  ['G', 'Open 3D Garage & Customization'],
                  ['M', 'Open Interactive Google Map'],
                  ['R', 'Return Motorcycle to Nearest Road'],
                  ['ESC', 'Menu & Parameters'],
                ].map(([key, action]) => (
                  <div
                    key={key}
                    className="flex items-center justify-between py-1.5 border-b border-white/[0.06]"
                  >
                    <span className="font-telemetry text-xs text-amber-300">{key}</span>
                    <span className="text-xs text-slate-300">{action}</span>
                  </div>
                ))}
              </div>

              <div className="space-y-3">
                <h3 className="font-semibold text-white mb-2.5">Phone & Gyroscope Controls</h3>
                <p className="text-xs text-slate-300 leading-relaxed">
                  Use Touch Buttons or switch to <strong className="text-amber-300">Gyroscope Tilt</strong>{' '}
                  in Parameters to lean your motorcycle naturally by tilting your phone left and right.
                </p>
                <p className="text-xs text-slate-400 leading-relaxed">
                  In Gyroscope mode, Brake moves to your left thumb and Gas stays on your right thumb
                  so you can hold your phone comfortably with both hands. Drag anywhere on the screen
                  to look around freely!
                </p>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
