import React from 'react';
import { Compass, RotateCcw, Volume2, VolumeX } from 'lucide-react';
import { GRAPHICS_PRESETS } from '../../config/graphicsPresets';
import type { GameSettings, GraphicsPresetId, WeatherType } from '../../config/types';

interface SettingsPanelProps {
  settings: GameSettings;
  onChange: (next: GameSettings) => void;
  onToggleGyro?: (enable: boolean) => Promise<void> | void;
  onCalibrateGyro?: () => void;
  gyroSupported?: boolean;
}

const PRESET_ORDER: GraphicsPresetId[] = ['ultra', 'high', 'medium', 'low'];

const TIME_PRESETS: { label: string; hour: number; isSunsetMode?: boolean }[] = [
  { label: 'Dawn', hour: 6.35 },
  { label: 'Noon', hour: 12.5 },
  { label: 'Golden Hour', hour: 16.4 },
  { label: 'Sunset Mode', hour: 17.88, isSunsetMode: true },
  { label: 'Night', hour: 22.5 },
];

const WEATHER_OPTIONS: { id: WeatherType; label: string }[] = [
  { id: 'clear', label: 'Clear Sky' },
  { id: 'overcast', label: 'Coastal Mist' },
  { id: 'rain', label: 'Mostaganem Rain' },
];

export const SettingsPanel: React.FC<SettingsPanelProps> = ({
  settings,
  onChange,
  onToggleGyro,
  onCalibrateGyro,
  gyroSupported = true,
}) => {
  const updateAudio = (partial: Partial<GameSettings['audio']>) => {
    onChange({
      ...settings,
      audio: { ...settings.audio, ...partial },
    });
  };

  const handleSelectGyro = (enable: boolean) => {
    if (onToggleGyro) {
      void onToggleGyro(enable);
    } else {
      onChange({ ...settings, gyroSteering: enable });
    }
  };

  return (
    <div className="space-y-6 text-sm">
      {/* Riding Steering Mode (Touch Buttons vs Gyroscope Tilt) */}
      <section>
        <div className="flex items-center justify-between mb-2">
          <div className="flex items-center gap-2">
            <Compass className="w-4 h-4 text-amber-400" />
            <h3 className="font-semibold text-white">Riding Steering</h3>
          </div>
          {settings.gyroSteering && onCalibrateGyro && (
            <button
              type="button"
              onClick={onCalibrateGyro}
              className="px-2.5 py-1 rounded-md bg-white/[0.06] hover:bg-white/[0.12] border border-white/12 text-[11px] font-medium text-slate-200 flex items-center gap-1 cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              Calibrate Center
            </button>
          )}
        </div>
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => handleSelectGyro(false)}
            className={`py-2.5 px-3 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
              !settings.gyroSteering
                ? 'bg-amber-400 text-slate-950 border-amber-300'
                : 'bg-white/[0.04] text-slate-300 border-white/10 hover:bg-white/[0.08]'
            }`}
          >
            Touch Buttons
          </button>
          <button
            type="button"
            onClick={() => handleSelectGyro(true)}
            className={`py-2.5 px-3 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
              settings.gyroSteering
                ? 'bg-amber-400 text-slate-950 border-amber-300'
                : 'bg-white/[0.04] text-slate-300 border-white/10 hover:bg-white/[0.08]'
            }`}
          >
            Gyroscope Tilt
          </button>
        </div>
        <p className="mt-1.5 text-[11px] text-slate-400">
          {!gyroSupported
            ? 'Gyroscope sensors are available on phones and tablets.'
            : settings.gyroSteering
              ? 'Tilt your phone left or right to lean the motorcycle. Brake moves to left thumb, Gas stays on right.'
              : 'Steer with on-screen arrows or switch to Gyroscope Tilt on your phone.'}
        </p>
      </section>

      {/* Graphics Quality Presets */}
      <section className="pt-4 border-t border-white/10">
        <div className="flex items-center justify-between mb-2">
          <h3 className="font-semibold text-white">Graphics Quality</h3>
          <span className="text-xs text-slate-400">
            {GRAPHICS_PRESETS[settings.graphicsPreset].description}
          </span>
        </div>
        <div className="grid grid-cols-4 gap-2">
          {PRESET_ORDER.map((id) => {
            const p = GRAPHICS_PRESETS[id];
            const active = settings.graphicsPreset === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => onChange({ ...settings, graphicsPreset: id })}
                className={`py-2 px-3 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
                  active
                    ? 'bg-amber-400 text-slate-950 border-amber-300'
                    : 'bg-white/[0.04] text-slate-300 border-white/10 hover:bg-white/[0.08]'
                }`}
              >
                {p.label}
              </button>
            );
          })}
        </div>
      </section>

      {/* Atmosphere & Weather */}
      <section className="space-y-3 pt-4 border-t border-white/10">
        <div className="flex items-center justify-between">
          <h3 className="font-semibold text-white">Time of Day & Weather</h3>
          <button
            type="button"
            onClick={() => onChange({ ...settings, autoTimeCycle: !settings.autoTimeCycle })}
            className={`px-3 py-1 rounded-md text-xs font-medium border transition-colors cursor-pointer ${
              settings.autoTimeCycle
                ? 'bg-sky-500/20 border-sky-400 text-sky-200'
                : 'bg-white/[0.04] border-white/10 text-slate-300'
            }`}
          >
            Dynamic Day/Night: {settings.autoTimeCycle ? 'On' : 'Paused'}
          </button>
        </div>

        <div className="flex items-center gap-3">
          <input
            type="range"
            min={0}
            max={23.95}
            step={0.1}
            value={settings.timeOfDay}
            onChange={(e) =>
              onChange({ ...settings, timeOfDay: parseFloat(e.target.value) })
            }
            className="moto-slider flex-1"
          />
          <span className="font-telemetry text-xs text-slate-200 w-12 text-right">
            {String(Math.floor(settings.timeOfDay)).padStart(2, '0')}:
            {String(Math.floor((settings.timeOfDay % 1) * 60)).padStart(2, '0')}
          </span>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {TIME_PRESETS.map((tp) => {
            const active = Math.abs(settings.timeOfDay - tp.hour) < 0.35;
            return (
              <button
                key={tp.label}
                type="button"
                onClick={() =>
                  onChange(
                    tp.isSunsetMode
                      ? {
                          ...settings,
                          timeOfDay: tp.hour,
                          weather: 'clear',
                          autoTimeCycle: false,
                        }
                      : { ...settings, timeOfDay: tp.hour },
                  )
                }
                className={`px-2.5 py-1 rounded-md border text-xs font-medium transition-colors cursor-pointer ${
                  active && tp.isSunsetMode
                    ? 'bg-gradient-to-r from-orange-500/35 to-rose-500/35 border-orange-400 text-amber-100'
                    : active
                      ? 'bg-amber-400/20 border-amber-400/70 text-amber-200'
                      : tp.isSunsetMode
                        ? 'bg-orange-500/10 hover:bg-orange-500/20 border-orange-400/35 text-orange-200'
                        : 'bg-white/[0.05] hover:bg-white/[0.1] border-white/10 text-slate-200'
                }`}
              >
                {tp.label}
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-3 gap-2 pt-1">
          {WEATHER_OPTIONS.map((w) => {
            const active = settings.weather === w.id;
            return (
              <button
                key={w.id}
                type="button"
                onClick={() => onChange({ ...settings, weather: w.id })}
                className={`py-2 px-3 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
                  active
                    ? 'bg-sky-500/20 border-sky-400 text-white'
                    : 'bg-white/[0.04] border-white/10 text-slate-300 hover:bg-white/[0.08]'
                }`}
              >
                {w.label}
              </button>
            );
          })}
        </div>
      </section>

      {/* Camera, Units & Touch Controls */}
      <section className="space-y-3 pt-4 border-t border-white/10">
        <h3 className="font-semibold text-white">Camera & Interface</h3>
        <div className="flex items-center justify-between gap-4">
          <span className="text-xs text-slate-300">Chase Camera Distance</span>
          <div className="flex items-center gap-3 w-52">
            <input
              type="range"
              min={0.75}
              max={1.45}
              step={0.05}
              value={settings.cameraDistance}
              onChange={(e) =>
                onChange({ ...settings, cameraDistance: parseFloat(e.target.value) })
              }
              className="moto-slider flex-1"
            />
            <span className="font-telemetry text-xs text-slate-200 w-10 text-right">
              {Math.round(settings.cameraDistance * 100)}%
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <span className="text-xs text-slate-300">Speed Unit</span>
            <div className="flex p-0.5 rounded-lg bg-white/[0.05] border border-white/10">
              <button
                type="button"
                onClick={() => onChange({ ...settings, useMetric: true })}
                className={`px-2.5 py-1 rounded text-xs font-medium cursor-pointer ${
                  settings.useMetric ? 'bg-amber-400 text-slate-950' : 'text-slate-300'
                }`}
              >
                KM/H
              </button>
              <button
                type="button"
                onClick={() => onChange({ ...settings, useMetric: false })}
                className={`px-2.5 py-1 rounded text-xs font-medium cursor-pointer ${
                  !settings.useMetric ? 'bg-amber-400 text-slate-950' : 'text-slate-300'
                }`}
              >
                MPH
              </button>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-xs text-slate-300">Touch Controls</span>
            <div className="flex p-0.5 rounded-lg bg-white/[0.05] border border-white/10">
              {(['auto', 'on', 'off'] as const).map((opt) => (
                <button
                  key={opt}
                  type="button"
                  onClick={() => onChange({ ...settings, showTouchControls: opt })}
                  className={`px-2.5 py-1 rounded text-xs font-medium capitalize cursor-pointer ${
                    settings.showTouchControls === opt
                      ? 'bg-amber-400 text-slate-950'
                      : 'text-slate-300'
                  }`}
                >
                  {opt}
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Audio Mixer */}
      <section className="space-y-3 pt-4 border-t border-white/10">
        <div className="flex items-center justify-between">
          <h3 className="font-semibold text-white">Audio Settings</h3>
          <button
            type="button"
            onClick={() => updateAudio({ muted: !settings.audio.muted })}
            className="px-3 py-1 rounded-md bg-white/[0.05] hover:bg-white/[0.1] border border-white/10 text-xs text-slate-200 flex items-center gap-1.5 cursor-pointer"
          >
            {settings.audio.muted ? (
              <>
                <VolumeX className="w-3.5 h-3.5 text-red-400" /> Muted
              </>
            ) : (
              <>
                <Volume2 className="w-3.5 h-3.5 text-amber-400" /> Sound On
              </>
            )}
          </button>
        </div>

        {(
          [
            { key: 'masterVolume', label: 'Master Volume' },
            { key: 'engineVolume', label: 'Engine & Exhaust' },
            { key: 'windVolume', label: 'Wind & Tires' },
            { key: 'ambienceVolume', label: 'Mediterranean Ambience' },
          ] as const
        ).map((item) => (
          <div key={item.key} className="flex items-center justify-between gap-4">
            <span className="text-xs text-slate-300">{item.label}</span>
            <div className="flex items-center gap-3 w-52">
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={settings.audio[item.key]}
                onChange={(e) =>
                  updateAudio({ [item.key]: parseFloat(e.target.value) })
                }
                className="moto-slider flex-1"
              />
              <span className="font-telemetry text-xs text-slate-200 w-10 text-right">
                {Math.round(settings.audio[item.key] * 100)}%
              </span>
            </div>
          </div>
        ))}
      </section>
    </div>
  );
};
