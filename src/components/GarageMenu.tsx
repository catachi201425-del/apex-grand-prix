import { CloudRain, Moon, Play, Settings, Sun, Sunrise, Trophy, BookOpen, Flag } from 'lucide-react';
import { TEAMS, TRACKS } from '../game/data';
import { formatLapTime } from '../game/raceLogic';
import type {
  Difficulty,
  GameMode,
  TrackBestRecord,
  WeatherTime,
} from '../game/types';
import { PWAInstallButton } from './PWAInstallButton';
import { TitleEmblem } from './TitleEmblem';

interface GarageMenuProps {
  mode: GameMode;
  trackId: string;
  teamId: string;
  weather: WeatherTime;
  difficulty: Difficulty;
  bestRecords: Record<string, TrackBestRecord>;
  onChangeMode: (m: GameMode) => void;
  onChangeTrack: (id: string) => void;
  onChangeTeam: (id: string) => void;
  onChangeWeather: (w: WeatherTime) => void;
  onChangeDifficulty: (d: Difficulty) => void;
  onStartRace: () => void;
  onOpenSettings: () => void;
  onOpenTutorial: () => void;
  onOpenRecords: () => void;
}

const WEATHER_OPTIONS: Array<{ id: WeatherTime; label: string; icon: typeof Sun }> = [
  { id: 'day', label: 'Day', icon: Sun },
  { id: 'sunset', label: 'Sunset', icon: Sunrise },
  { id: 'night', label: 'Night', icon: Moon },
  { id: 'rain', label: 'Rain', icon: CloudRain },
];

export function GarageMenu({
  mode,
  trackId,
  teamId,
  weather,
  difficulty,
  bestRecords,
  onChangeMode,
  onChangeTrack,
  onChangeTeam,
  onChangeWeather,
  onChangeDifficulty,
  onStartRace,
  onOpenSettings,
  onOpenTutorial,
  onOpenRecords,
}: GarageMenuProps) {
  const selectedTeam = TEAMS.find((t) => t.id === teamId) ?? TEAMS[0];
  const selectedTrack = TRACKS.find((t) => t.id === trackId) ?? TRACKS[0];
  const trackRec = bestRecords[trackId];

  return (
    <div className="fixed inset-0 z-20 pointer-events-none flex flex-col justify-between p-4 md:p-7">
      {/* Top Row: Title Emblem & Compact Utility Buttons */}
      <div className="flex items-start justify-between gap-4">
        <div className="pointer-events-auto hud-panel rounded-lg px-4 py-3">
          <TitleEmblem />
          <div className="mt-1.5 flex items-center gap-2 text-xs text-slate-300">
            <span className="font-semibold text-white">{selectedTeam.name}</span>
            <span aria-hidden="true">·</span>
            <span>{selectedTeam.driverName} #{selectedTeam.number}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-num text-amber-300">
              Best {formatLapTime(trackRec?.bestLapMs ?? null)}
            </span>
          </div>
        </div>

        <div className="pointer-events-auto flex items-center gap-2">
          <PWAInstallButton />
          <button
            type="button"
            onClick={onOpenRecords}
            className="hud-panel rounded-lg px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-800/90 hover:text-white transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            aria-label="Best times"
          >
            <Trophy className="w-4 h-4 text-amber-400" />
            <span className="hidden sm:inline">Records</span>
          </button>
          <button
            type="button"
            onClick={onOpenTutorial}
            className="hud-panel rounded-lg px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-800/90 hover:text-white transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            aria-label="How to play"
          >
            <BookOpen className="w-4 h-4 text-sky-400" />
            <span className="hidden sm:inline">Tutorial</span>
          </button>
          <button
            type="button"
            onClick={onOpenSettings}
            className="hud-panel rounded-lg px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-800/90 hover:text-white transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            aria-label="Settings"
          >
            <Settings className="w-4 h-4 text-slate-300" />
            <span className="hidden sm:inline">Settings</span>
          </button>
        </div>
      </div>

      {/* Bottom Unified Garage & Launch Dock (leaves center 3D car showcase completely open!) */}
      <div className="pointer-events-auto mx-auto w-full max-w-5xl hud-panel rounded-xl p-3.5 md:p-4 flex flex-col gap-3">
        <div className="grid grid-cols-1 md:grid-cols-[1.2fr_1.4fr_1fr] gap-3 items-start">
          {/* Column 1: Mode & Difficulty */}
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between text-[11px] font-semibold tracking-wider text-slate-400">
              <span>Race mode</span>
              <span>Difficulty</span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {([
                ['quick', 'Quick Race'],
                ['championship', 'Championship'],
                ['timetrial', 'Time Trial'],
              ] as Array<[GameMode, string]>).map(([m, label]) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => onChangeMode(m)}
                  className={`px-2.5 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    mode === m
                      ? 'bg-[#e63946] text-white'
                      : 'bg-white/6 text-slate-300 hover:bg-white/12'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="flex gap-1.5">
              {(['easy', 'normal', 'hard'] as Difficulty[]).map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => onChangeDifficulty(d)}
                  className={`flex-1 px-2 py-1 rounded-md text-[11px] font-semibold capitalize transition-colors cursor-pointer ${
                    difficulty === d
                      ? 'bg-amber-500 text-slate-950'
                      : 'bg-white/6 text-slate-300 hover:bg-white/12'
                  }`}
                >
                  {d}
                </button>
              ))}
            </div>
          </div>

          {/* Column 2: Track & Weather */}
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between text-[11px] font-semibold tracking-wider text-slate-400">
              <span>Circuit ({selectedTrack.lengthLabel} · {selectedTrack.laps} laps)</span>
              <span>Conditions</span>
            </div>
            <div className="flex gap-1.5">
              {TRACKS.map((tr) => (
                <button
                  key={tr.id}
                  type="button"
                  onClick={() => onChangeTrack(tr.id)}
                  className={`flex-1 px-2 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer truncate flex items-center justify-center gap-1 ${
                    trackId === tr.id
                      ? 'bg-white text-slate-950'
                      : 'bg-white/6 text-slate-300 hover:bg-white/12'
                  }`}
                >
                  <Flag className="w-3 h-3 shrink-0" />
                  <span className="truncate">{tr.name}</span>
                </button>
              ))}
            </div>
            <div className="flex gap-1.5">
              {WEATHER_OPTIONS.map((w) => {
                const Icon = w.icon;
                return (
                  <button
                    key={w.id}
                    type="button"
                    onClick={() => onChangeWeather(w.id)}
                    className={`flex-1 px-2 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer flex items-center justify-center gap-1 ${
                      weather === w.id
                        ? 'bg-sky-400 text-slate-950'
                        : 'bg-white/6 text-slate-300 hover:bg-white/12'
                    }`}
                  >
                    <Icon className="w-3 h-3" />
                    <span>{w.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Column 3: Start CTA */}
          <div className="flex flex-col justify-between gap-2 h-full">
            <div className="text-[11px] text-slate-400 leading-snug hidden md:block">
              {selectedTrack.description}
            </div>
            <button
              type="button"
              data-start="true"
              onClick={onStartRace}
              className="w-full py-3 px-5 rounded-lg bg-[#e63946] hover:bg-[#ff4b58] active:scale-[0.99] text-white font-display font-bold text-base tracking-wider uppercase transition-all flex items-center justify-center gap-2 cursor-pointer shadow-lg shadow-red-900/40"
            >
              <Play className="w-5 h-5 fill-current" />
              <span>Start Race</span>
            </button>
          </div>
        </div>

        {/* Team Livery Selector Strip */}
        <div className="pt-2 border-t border-white/10 flex flex-col gap-1.5">
          <div className="flex items-center justify-between text-[11px] text-slate-400">
            <span className="font-semibold">Garage Livery</span>
            <span className="text-slate-300">
              {selectedTeam.name} · {selectedTeam.driverName} (#{selectedTeam.number})
            </span>
          </div>
          <div className="flex gap-1.5 overflow-x-auto pb-0.5">
            {TEAMS.map((t) => {
              const active = t.id === teamId;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => onChangeTeam(t.id)}
                  aria-label={`Select team ${t.name}`}
                  className={`shrink-0 px-2.5 py-1.5 rounded-md border text-[11px] font-semibold transition-all flex items-center gap-2 cursor-pointer ${
                    active
                      ? 'border-white bg-white/15 text-white'
                      : 'border-white/10 bg-white/4 text-slate-300 hover:bg-white/10'
                  }`}
                >
                  <span
                    className="w-3 h-3 rounded-sm shrink-0 border border-white/30"
                    style={{ backgroundColor: t.primaryColor }}
                  />
                  <span className="whitespace-nowrap">{t.shortName}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Flat control hint */}
        <div className="text-center text-[11px] text-slate-400 pt-0.5">
          WASD / Arrows Drive · Space Drift · Shift Boost · C Camera · P Pause · R Reset
        </div>
      </div>
    </div>
  );
}
