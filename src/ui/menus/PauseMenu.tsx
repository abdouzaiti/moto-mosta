import React, { useState } from 'react';
import { MapPin, Play, RotateCcw, SlidersHorizontal, Wrench, X } from 'lucide-react';
import type { GameSettings, WorldPOI } from '../../config/types';
import { SettingsPanel } from '../settings/SettingsPanel';

interface PauseMenuProps {
  pois: WorldPOI[];
  settings: GameSettings;
  onSettingsChange: (next: GameSettings) => void;
  onResume: () => void;
  onOpenGarage: () => void;
  onFastTravel: (poi: WorldPOI) => void;
  onResetBike: () => void;
}

type PauseTab = 'map' | 'settings' | 'controls';

export const PauseMenu: React.FC<PauseMenuProps> = ({
  pois,
  settings,
  onSettingsChange,
  onResume,
  onOpenGarage,
  onFastTravel,
  onResetBike,
}) => {
  const [tab, setTab] = useState<PauseTab>('map');

  return (
    <div className="fixed inset-0 z-40 bg-[#05080f]/80 flex items-center justify-center p-4">
      <div className="w-full max-w-[780px] max-h-[90vh] rounded-2xl bg-[#0c121e] border border-white/15 flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/10">
          <div>
            <h2 className="font-display font-bold text-2xl tracking-wide text-white">
              MOTOHORIZON
            </h2>
            <p className="text-xs text-slate-400">
              Mostaganem, Algeria · Free-Roam Cruise
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onOpenGarage}
              className="h-9 px-3.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/12 text-xs font-medium text-white flex items-center gap-1.5 cursor-pointer"
            >
              <Wrench className="w-3.5 h-3.5 text-sky-400" />
              Garage
            </button>
            <button
              type="button"
              onClick={onResume}
              className="h-9 px-4 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              Resume Ride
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

        {/* Navigation Tabs */}
        <div className="flex items-center gap-1 px-6 pt-3 border-b border-white/10">
          {(
            [
              { id: 'map', label: 'Mostaganem Destinations', icon: MapPin },
              { id: 'settings', label: 'Graphics, World & Audio', icon: SlidersHorizontal },
              { id: 'controls', label: 'Riding Controls', icon: RotateCcw },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`px-4 py-2.5 text-xs font-semibold border-b-2 flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap ${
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
        <div className="p-6 overflow-y-auto flex-1">
          {tab === 'map' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <p className="text-xs text-slate-300">
                  Fast travel to any coastal road, mountain pass, village, gas station, or cliff overlook.
                </p>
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
                    className="p-3.5 rounded-xl bg-white/[0.03] hover:bg-white/[0.08] border border-white/10 text-left flex items-center justify-between gap-3 transition-colors cursor-pointer"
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
          )}

          {tab === 'settings' && (
            <SettingsPanel settings={settings} onChange={onSettingsChange} />
          )}

          {tab === 'controls' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 text-sm">
              <div className="space-y-2.5">
                <h3 className="font-semibold text-white mb-3">PC Keyboard Controls</h3>
                {[
                  ['W / Up Arrow', 'Accelerate'],
                  ['S / Down Arrow', 'Brake & Slow Reverse'],
                  ['A / D or Left / Right', 'Steer & Lean Motorcycle'],
                  ['C', 'Switch First-Person / Chase Camera'],
                  ['E', 'Refuel at Gas Station / Rest at Café'],
                  ['G', 'Open 3D Garage & Customization'],
                  ['R', 'Return Motorcycle to Nearest Road'],
                  ['ESC', 'Pause Menu & World Settings'],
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
                <h3 className="font-semibold text-white mb-3">Android & Touch Devices</h3>
                <p className="text-xs text-slate-300 leading-relaxed">
                  Touch controls appear automatically on mobile screens and tablets. Use the left
                  steering pads to lean into curves and the right Gas and Brake pedals simultaneously
                  for smooth throttle control.
                </p>
                <p className="text-xs text-slate-400 leading-relaxed">
                  Tip: Switch to the Low graphics preset in Settings on mobile devices for peak
                  responsiveness and battery life.
                </p>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
