import { Play, RotateCcw, Home, Trophy, X, Film, ChevronRight } from 'lucide-react';
import { TEAMS, TRACKS } from '../game/data';
import { formatLapTime } from '../game/raceLogic';
import type {
  ChampionshipState,
  GameSettings,
  GraphicsQuality,
  StandingEntry,
  TrackBestRecord,
} from '../game/types';
import { TitleEmblem } from './TitleEmblem';

export function StartupOverlay({ onSkip }: { onSkip: () => void }) {
  return (
    <div
      className="fixed inset-0 z-40 flex flex-col items-center justify-center bg-[#06080d]/70 p-6 cursor-pointer"
      onClick={onSkip}
    >
      <div className="flex flex-col items-center gap-6 max-w-md w-full">
        <TitleEmblem />
        <div className="flex items-center gap-3">
          {[0, 1, 2, 3, 4].map((i) => (
            <div
              key={i}
              className="w-5 h-5 rounded-full bg-red-600 shadow-[0_0_18px_rgba(230,57,70,0.8)]"
              style={{ animation: `gantryPulse 0.45s ease-out ${i * 0.14}s both` }}
            />
          ))}
        </div>
        <div className="w-full h-1 bg-white/10 rounded overflow-hidden">
          <div
            className="h-full bg-[#e63946] origin-left"
            style={{ animation: 'startupBar 2.0s cubic-bezier(0.16, 1, 0.3, 1) forwards' }}
          />
        </div>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onSkip();
          }}
          className="text-xs font-semibold tracking-widest uppercase text-slate-300 hover:text-white cursor-pointer"
        >
          Click or Press Any Key to Enter Garage
        </button>
      </div>
    </div>
  );
}

export function PauseModal({
  onResume,
  onRestart,
  onOpenSettings,
  onMainMenu,
  onStartReplay,
  replayAvailable,
}: {
  onResume: () => void;
  onRestart: () => void;
  onOpenSettings: () => void;
  onMainMenu: () => void;
  onStartReplay: () => void;
  replayAvailable: boolean;
}) {
  return (
    <div className="fixed inset-0 z-30 bg-black/55 flex items-center justify-center p-4">
      <div className="hud-panel-solid rounded-xl w-full max-w-sm p-6 flex flex-col gap-3">
        <h2 className="font-display text-2xl font-bold text-white tracking-wider text-center">
          RACE PAUSED
        </h2>
        <button
          type="button"
          onClick={onResume}
          className="w-full py-2.5 px-4 rounded-lg bg-[#e63946] hover:bg-[#ff4b58] text-white font-display font-bold tracking-wider flex items-center justify-center gap-2 cursor-pointer"
        >
          <Play className="w-4 h-4 fill-current" />
          <span>Resume Race</span>
        </button>
        {replayAvailable && (
          <button
            type="button"
            onClick={onStartReplay}
            className="w-full py-2.5 px-4 rounded-lg bg-white/10 hover:bg-white/15 text-amber-300 font-semibold flex items-center justify-center gap-2 cursor-pointer"
          >
            <Film className="w-4 h-4" />
            <span>Watch Last Replay</span>
          </button>
        )}
        <button
          type="button"
          onClick={onRestart}
          className="w-full py-2.5 px-4 rounded-lg bg-white/10 hover:bg-white/15 text-white font-semibold flex items-center justify-center gap-2 cursor-pointer"
        >
          <RotateCcw className="w-4 h-4" />
          <span>Restart Race</span>
        </button>
        <button
          type="button"
          onClick={onOpenSettings}
          className="w-full py-2.5 px-4 rounded-lg bg-white/10 hover:bg-white/15 text-slate-200 font-semibold cursor-pointer"
        >
          Settings
        </button>
        <button
          type="button"
          onClick={onMainMenu}
          className="w-full py-2.5 px-4 rounded-lg bg-white/5 hover:bg-white/10 text-slate-300 font-semibold flex items-center justify-center gap-2 cursor-pointer"
        >
          <Home className="w-4 h-4" />
          <span>Return to Garage</span>
        </button>
      </div>
    </div>
  );
}

export function SettingsModal({
  settings,
  onChange,
  onClose,
}: {
  settings: GameSettings;
  onChange: (next: GameSettings) => void;
  onClose: () => void;
}) {
  const update = <K extends keyof GameSettings>(key: K, val: GameSettings[K]) => {
    onChange({ ...settings, [key]: val });
  };

  return (
    <div className="fixed inset-0 z-40 bg-black/65 flex items-center justify-center p-4">
      <div className="hud-panel-solid rounded-xl w-full max-w-md p-6 flex flex-col gap-4">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-xl font-bold text-white tracking-wide">Settings</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="text-slate-400 hover:text-white p-1 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Graphics Quality */}
        <div className="flex flex-col gap-1.5">
          <span className="text-xs font-semibold text-slate-300">Graphics quality</span>
          <div className="grid grid-cols-4 gap-1.5">
            {(['auto', 'low', 'medium', 'high'] as GraphicsQuality[]).map((q) => (
              <button
                key={q}
                type="button"
                onClick={() => update('graphics', q)}
                className={`py-1.5 rounded text-xs font-semibold capitalize cursor-pointer ${
                  settings.graphics === q
                    ? 'bg-sky-400 text-slate-950'
                    : 'bg-white/8 text-slate-300 hover:bg-white/15'
                }`}
              >
                {q}
              </button>
            ))}
          </div>
        </div>

        {/* Volume */}
        <div className="flex flex-col gap-1">
          <div className="flex justify-between text-xs text-slate-300">
            <label htmlFor="setting-volume" className="font-semibold">Master volume</label>
            <span className="font-mono-num">{Math.round(settings.volume * 100)}%</span>
          </div>
          <input
            id="setting-volume"
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={settings.volume}
            onChange={(e) => update('volume', Number(e.target.value))}
            className="accent-[#e63946] cursor-pointer"
          />
        </div>

        {/* Steering Sensitivity */}
        <div className="flex flex-col gap-1">
          <div className="flex justify-between text-xs text-slate-300">
            <label htmlFor="setting-sens" className="font-semibold">Steering sensitivity</label>
            <span className="font-mono-num">{settings.sensitivity.toFixed(1)}x</span>
          </div>
          <input
            id="setting-sens"
            type="range"
            min={0.6}
            max={2.0}
            step={0.1}
            value={settings.sensitivity}
            onChange={(e) => update('sensitivity', Number(e.target.value))}
            className="accent-[#e63946] cursor-pointer"
          />
        </div>

        {/* Toggle options */}
        <div className="grid grid-cols-2 gap-2 pt-1">
          {([
            ['commentary', 'Voice commentary'],
            ['tiltSteering', 'Mobile tilt steering'],
            ['vibration', 'Vibration feedback'],
            ['showFps', 'FPS counter'],
          ] as Array<[keyof GameSettings, string]>).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => update(key, !settings[key] as never)}
              className={`px-3 py-2 rounded-lg text-xs font-semibold text-left border transition-colors cursor-pointer ${
                settings[key]
                  ? 'border-emerald-400/60 bg-emerald-500/15 text-emerald-200'
                  : 'border-white/10 bg-white/5 text-slate-400'
              }`}
            >
              {label}: {settings[key] ? 'On' : 'Off'}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={onClose}
          className="mt-1 py-2.5 rounded-lg bg-[#e63946] hover:bg-[#ff4b58] text-white font-display font-bold tracking-wider cursor-pointer"
        >
          Save & Close
        </button>
      </div>
    </div>
  );
}

export function TutorialModal({ onClose }: { onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-40 bg-black/65 flex items-center justify-center p-4">
      <div className="hud-panel-solid rounded-xl w-full max-w-lg p-6 flex flex-col gap-4">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-xl font-bold text-white tracking-wide">How to Drive</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close tutorial"
            className="text-slate-400 hover:text-white p-1 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs text-slate-300">
          <div className="bg-white/5 rounded-lg p-3 space-y-1">
            <div className="font-semibold text-white">PC Controls</div>
            <div>W / Up Arrow: Throttle</div>
            <div>S / Down Arrow: Brake / Reverse</div>
            <div>A / D or Left / Right: Steer</div>
            <div>Space: Drift / Handbrake</div>
            <div>Shift: ERS Boost</div>
            <div>C: Cycle Camera (Chase / T-Cam / Cockpit)</div>
            <div>P or Esc: Pause · R: Reset Car · M: Mute</div>
          </div>
          <div className="bg-white/5 rounded-lg p-3 space-y-1">
            <div className="font-semibold text-white">Race Strategy</div>
            <div>Draft closely behind rivals for slipstream speed.</div>
            <div>Brake early before red/white apex curbs.</div>
            <div>Enter the pit lane on the final sector to fit fresh tyres and repair wing damage.</div>
            <div>Stay off grass and gravel to avoid +2s track limits penalties.</div>
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="py-2.5 rounded-lg bg-[#e63946] hover:bg-[#ff4b58] text-white font-display font-bold tracking-wider cursor-pointer"
        >
          Got It
        </button>
      </div>
    </div>
  );
}

export function RecordsModal({
  records,
  onClose,
}: {
  records: Record<string, TrackBestRecord>;
  onClose: () => void;
}) {
  return (
    <div className="fixed inset-0 z-40 bg-black/65 flex items-center justify-center p-4">
      <div className="hud-panel-solid rounded-xl w-full max-w-lg p-6 flex flex-col gap-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Trophy className="w-5 h-5 text-amber-400" />
            <h2 className="font-display text-xl font-bold text-white">Saved Best Times</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close records"
            className="text-slate-400 hover:text-white p-1 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="divide-y divide-white/10">
          {TRACKS.map((tr) => {
            const rec = records[tr.id];
            const team = TEAMS.find((t) => t.id === rec?.teamId);
            return (
              <div key={tr.id} className="py-3 flex items-center justify-between text-sm">
                <div>
                  <div className="font-semibold text-white">{tr.name}</div>
                  <div className="text-xs text-slate-400">
                    {tr.country} · {tr.lengthLabel}
                    {team ? ` · ${team.shortName}` : ''}
                  </div>
                </div>
                <div className="text-right font-mono-num">
                  <div className="text-amber-300 font-bold">{formatLapTime(rec?.bestLapMs ?? null)}</div>
                  <div className="text-[11px] text-slate-400">
                    Race {formatLapTime(rec?.bestRaceMs ?? null)}
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        <button
          type="button"
          onClick={onClose}
          className="py-2.5 rounded-lg bg-white/10 hover:bg-white/15 text-white font-semibold cursor-pointer"
        >
          Close
        </button>
      </div>
    </div>
  );
}

export function ResultsModal({
  standings,
  championship,
  trackName,
  isChampionship,
  onRestart,
  onNextRound,
  onMainMenu,
}: {
  standings: StandingEntry[];
  championship: ChampionshipState;
  trackName: string;
  isChampionship: boolean;
  onRestart: () => void;
  onNextRound: () => void;
  onMainMenu: () => void;
}) {
  const player = standings.find((s) => s.isPlayer);
  const pos = player?.position ?? 10;
  const hasMoreRounds = isChampionship && championship.completedTrackIds.length < championship.totalRounds;

  return (
    <div className="fixed inset-0 z-30 bg-black/70 flex items-center justify-center p-4">
      <div className="hud-panel-solid rounded-xl w-full max-w-2xl p-6 flex flex-col gap-4 max-h-[90vh]">
        <div className="flex items-start justify-between">
          <div>
            <div className="text-xs font-semibold tracking-widest uppercase text-amber-400">
              {trackName} · Checkered Flag
            </div>
            <h2 className="font-display text-3xl font-extrabold text-white">
              {pos === 1 ? 'Grand Prix Winner!' : pos <= 3 ? `Podium Finish · P${pos}` : `Finished P${pos}`}
            </h2>
          </div>
          <div className="text-right font-mono-num">
            <div className="text-xs text-slate-400">Best Lap</div>
            <div className="text-lg font-bold text-amber-300">{formatLapTime(player?.bestLapMs ?? null)}</div>
          </div>
        </div>

        <div className="overflow-y-auto border border-white/10 rounded-lg divide-y divide-white/8">
          {standings.map((s) => (
            <div
              key={s.teamId}
              className={`px-3 py-2 flex items-center justify-between text-xs ${
                s.isPlayer ? 'bg-red-600/20 text-white font-semibold' : 'text-slate-300'
              }`}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="font-mono-num w-5 text-slate-400">{s.position}</span>
                <span
                  className="w-2.5 h-2.5 rounded-sm shrink-0"
                  style={{ backgroundColor: s.color }}
                />
                <span className="truncate">{s.driverName}</span>
                <span className="text-slate-400 hidden sm:inline truncate">· {s.teamName}</span>
              </div>
              <div className="flex items-center gap-4 font-mono-num shrink-0">
                <span className="hidden sm:inline text-slate-400">{formatLapTime(s.bestLapMs)}</span>
                <span className="w-16 text-right">
                  {s.position === 1 ? 'Leader' : `+${s.gapSeconds.toFixed(1)}s`}
                </span>
                {isChampionship && (
                  <span className="w-12 text-right text-amber-300">{s.points} pts</span>
                )}
              </div>
            </div>
          ))}
        </div>

        <div className="flex flex-wrap gap-2 justify-end pt-1">
          <button
            type="button"
            onClick={onMainMenu}
            className="px-4 py-2.5 rounded-lg bg-white/10 hover:bg-white/15 text-slate-200 font-semibold cursor-pointer"
          >
            Garage
          </button>
          <button
            type="button"
            onClick={onRestart}
            className="px-4 py-2.5 rounded-lg bg-white/15 hover:bg-white/20 text-white font-semibold cursor-pointer"
          >
            Race Again
          </button>
          {hasMoreRounds && (
            <button
              type="button"
              onClick={onNextRound}
              className="px-5 py-2.5 rounded-lg bg-[#e63946] hover:bg-[#ff4b58] text-white font-display font-bold flex items-center gap-1 cursor-pointer"
            >
              <span>Next Round</span>
              <ChevronRight className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
