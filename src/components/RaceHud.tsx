import { useState } from 'react';
import { Camera, Pause, RotateCcw, Volume2, VolumeX, Zap, Film, CircleDot } from 'lucide-react';
import { formatLapTime } from '../game/raceLogic';
import type { HudSnapshot, InputState } from '../game/types';
import { SteeringWheel } from './SteeringWheel';

interface RaceHudProps {
  hud: HudSnapshot;
  minimapPath: Array<{ nx: number; ny: number }>;
  showFps: boolean;
  onCycleCamera: () => void;
  onPause: () => void;
  onToggleMute: () => void;
  onResetCar: () => void;
  onStartReplay: () => void;
  onExitReplay: () => void;
  onTouchInput: (partial: Partial<InputState>) => void;
}

export function RaceHud({
  hud,
  minimapPath,
  showFps,
  onCycleCamera,
  onPause,
  onToggleMute,
  onResetCar,
  onStartReplay,
  onExitReplay,
  onTouchInput,
}: RaceHudProps) {
  const [wheelOverride, setWheelOverride] = useState(false);
  const pathPoints = minimapPath
    .map((p) => `${(p.nx * 100).toFixed(1)},${(p.ny * 100).toFixed(1)}`)
    .join(' ');

  const rpmRatio = Math.max(0, Math.min(1, (hud.rpm - 5000) / 9700));
  const showSpeedBlur = hud.speedKmh > 250 || hud.boosting;

  const gearDisplay = hud.gear === -1 ? 'R' : hud.gear === 0 ? 'N' : String(hud.gear);
  const tyrePct = Math.round((1 - hud.tyreWear) * 100);
  const damagePct = Math.round((1 - hud.damage.total) * 100);

  return (
    <div className="fixed inset-0 z-10 pointer-events-none flex flex-col justify-between p-3 md:p-4">
      {/* Subtle radial motion-blur speed lines at very high speed / boost */}
      {showSpeedBlur && hud.phase === 'playing' && (
        <div
          className="fixed inset-0 pointer-events-none"
          style={{
            background:
              hud.boosting
                ? 'radial-gradient(circle at center, transparent 58%, rgba(56,189,248,0.18) 100%)'
                : 'radial-gradient(circle at center, transparent 64%, rgba(255,255,255,0.11) 100%)',
          }}
        />
      )}

      {/* TOP BAR: Position / Lap / Times (Left), Mirror / Banner / Countdown (Center), Utility Icons (Right) */}
      <div className="flex items-start justify-between gap-2">
        {/* Left Cluster: Position, Lap, Lap Time */}
        <div className="hud-panel rounded-lg px-3.5 py-2 flex items-center gap-4">
          <div className="flex flex-col leading-none">
            <span className="text-[10px] font-semibold tracking-widest text-slate-400">POS</span>
            <div className="flex items-baseline gap-0.5 font-display font-extrabold text-white">
              <span className="text-2xl md:text-3xl font-mono-num">{hud.position}</span>
              <span className="text-xs text-slate-400 font-mono-num">/{hud.totalCars}</span>
            </div>
          </div>

          <div className="h-7 w-px bg-white/15" />

          <div className="flex flex-col leading-none">
            <span className="text-[10px] font-semibold tracking-widest text-slate-400">LAP</span>
            <div className="flex items-baseline gap-0.5 font-display font-bold text-white">
              <span className="text-xl md:text-2xl font-mono-num">{hud.lap}</span>
              <span className="text-xs text-slate-400 font-mono-num">/{hud.totalLaps}</span>
            </div>
          </div>

          <div className="hidden sm:block h-7 w-px bg-white/15" />

          <div className="hidden sm:flex flex-col leading-tight">
            <span className="font-mono-num text-sm font-bold text-white">
              {formatLapTime(hud.currentLapMs)}
            </span>
            <span className="font-mono-num text-[11px] text-amber-300">
              Best {formatLapTime(hud.bestLapMs)}
            </span>
          </div>

          {hud.penaltySeconds > 0 && (
            <div className="px-2 py-0.5 rounded bg-red-600/90 text-white text-xs font-mono-num font-bold">
              +{hud.penaltySeconds}s
            </div>
          )}
        </div>

        {/* Center Top: Cockpit Mirror + Countdown Lights + Event Banner (stacked cleanly, never overlapping) */}
        <div className="flex flex-col items-center gap-1.5">
          {hud.camera === 'cockpit' && hud.phase === 'playing' && (
            <div className="w-48 h-7 rounded border border-white/25 bg-slate-950/85 flex items-center justify-center text-[10px] tracking-widest text-slate-300 font-mono-num">
              <span>REAR · {hud.position === 1 ? 'CLEAR' : `P${hud.position} PACK`}</span>
            </div>
          )}

          {hud.phase === 'countdown' && (
            <div className="hud-panel rounded-lg px-4 py-2.5 flex items-center gap-2.5">
              {[1, 2, 3, 4, 5].map((i) => (
                <div
                  key={i}
                  className={`w-6 h-6 rounded-full border border-white/20 transition-colors ${
                    i <= hud.countdownValue ? 'bg-red-500 shadow-[0_0_16px_rgba(239,68,68,0.85)]' : 'bg-red-950/60'
                  }`}
                />
              ))}
            </div>
          )}

          {hud.wrongWay && hud.phase === 'playing' && (
            <div className="px-4 py-1.5 rounded bg-red-600 text-white font-display font-bold text-sm tracking-widest">
              WRONG WAY
            </div>
          )}

          {hud.pitStopping && (
            <div className="hud-panel rounded-lg px-4 py-2 flex flex-col items-center gap-1 min-w-[180px]">
              <span className="text-xs font-display font-bold text-amber-400">
                PIT STOP SERVICE
              </span>
              <div className="w-full h-1.5 rounded bg-slate-800 overflow-hidden">
                <div
                  className="h-full bg-amber-400 transition-transform origin-left"
                  style={{ transform: `scaleX(${hud.pitProgress})` }}
                />
              </div>
            </div>
          )}

          {hud.drifting && hud.phase === 'playing' && (
            <div className="px-3 py-1 rounded bg-amber-500/90 text-slate-950 font-display font-extrabold text-xs md:text-sm tracking-wider flex items-center gap-2">
              <span>DRIFT</span>
              <span className="font-mono-num">{Math.abs(Math.round(hud.driftAngleDeg))}°</span>
            </div>
          )}

          {hud.bannerText && !hud.pitStopping && hud.phase !== 'countdown' && (
            <div
              className={`px-3.5 py-1 rounded text-xs md:text-sm font-display font-bold tracking-wider uppercase hud-text-shadow ${
                hud.bannerTone === 'warning'
                  ? 'bg-red-600/85 text-white'
                  : hud.bannerTone === 'positive'
                    ? 'bg-emerald-600/85 text-white'
                    : hud.bannerTone === 'accent'
                      ? 'bg-amber-500/90 text-slate-950'
                      : 'hud-panel text-slate-100'
              }`}
            >
              {hud.bannerText}
            </div>
          )}
        </div>

        {/* Right Cluster: FPS + Compact Icon Actions */}
        <div className="pointer-events-auto flex items-center gap-1.5">
          {showFps && (
            <div className="hud-panel rounded-md px-2 py-1.5 text-[11px] font-mono-num text-slate-300 hidden sm:flex items-center gap-1.5">
              <span>{hud.fps} FPS</span>
            </div>
          )}
          {hud.phase === 'replay' ? (
            <button
              type="button"
              onClick={(e) => {
                e.currentTarget.blur();
                onExitReplay();
              }}
              className="hud-panel rounded-md px-3 py-1.5 text-xs font-semibold text-amber-300 hover:bg-slate-800 cursor-pointer"
            >
              Exit Replay
            </button>
          ) : (
            <>
              {hud.replayAvailable && (
                <button
                  type="button"
                  tabIndex={-1}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onStartReplay();
                  }}
                  aria-label="Crash replay"
                  title="Crash replay"
                  className="hud-panel rounded-md w-9 h-9 flex items-center justify-center text-slate-200 hover:text-amber-300 cursor-pointer"
                >
                  <Film className="w-4 h-4" />
                </button>
              )}
              <button
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  setWheelOverride((v) => !v);
                }}
                aria-label="Toggle steering wheel"
                title="Steering wheel"
                className={`hud-panel rounded-md w-9 h-9 hidden lg:flex items-center justify-center cursor-pointer ${
                  wheelOverride ? 'text-amber-400 border-amber-400/50' : 'text-slate-200 hover:text-white'
                }`}
              >
                <CircleDot className="w-4 h-4" />
              </button>
              <button
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onCycleCamera();
                }}
                aria-label="Switch camera"
                title="Camera [C]"
                className="hud-panel rounded-md w-9 h-9 flex items-center justify-center text-slate-200 hover:text-white cursor-pointer"
              >
                <Camera className="w-4 h-4" />
              </button>
              <button
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onResetCar();
                }}
                aria-label="Reset car"
                title="Reset [R]"
                className="hud-panel rounded-md w-9 h-9 flex items-center justify-center text-slate-200 hover:text-white cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
              </button>
              <button
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onToggleMute();
                }}
                aria-label={hud.muted ? 'Unmute audio' : 'Mute audio'}
                title="Mute [M]"
                className="hud-panel rounded-md w-9 h-9 flex items-center justify-center text-slate-200 hover:text-white cursor-pointer"
              >
                {hud.muted ? <VolumeX className="w-4 h-4 text-red-400" /> : <Volume2 className="w-4 h-4" />}
              </button>
              <button
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onPause();
                }}
                aria-label="Pause race"
                title="Pause [P]"
                className="hud-panel rounded-md w-9 h-9 flex items-center justify-center text-slate-200 hover:text-white cursor-pointer"
              >
                <Pause className="w-4 h-4" />
              </button>
            </>
          )}
        </div>
      </div>

      {/* BOTTOM BAR: Minimap (Left), Telemetry Cluster (Right) + Touch Controls (Mobile/Touch) */}
      <div className="flex items-end justify-between gap-2">
        {/* Bottom-Left: Bus Simulator Indonesia-style Steering Wheel & Circuit Minimap */}
        <div className="flex items-end gap-2.5">
          {/* Draggable Steering Wheel (replaces arrow buttons on mobile/landscape, toggleable on desktop) */}
          <div className={`pointer-events-auto ${wheelOverride ? 'flex' : 'flex lg:hidden'} items-center`}>
            <SteeringWheel
              size={140}
              onSteerChange={(steer) => onTouchInput({ steer })}
            />
          </div>

          <div
            data-testid="minimap"
            className="flex hud-panel rounded-lg p-1.5 lg:p-2.5 flex-col items-center border border-white/15"
          >
            <svg viewBox="0 0 100 100" className="w-[72px] h-[72px] sm:w-20 sm:h-20 lg:w-32 lg:h-32">
              {/* Outer dark kerb / border */}
              <polygon
                points={pathPoints}
                fill="none"
                stroke="rgba(15,23,42,0.9)"
                strokeWidth="9.5"
                strokeLinejoin="round"
                strokeLinecap="round"
              />
              {/* Wide tarmac track ribbon */}
              <polygon
                points={pathPoints}
                fill="none"
                stroke="rgba(148,163,184,0.45)"
                strokeWidth="5.8"
                strokeLinejoin="round"
                strokeLinecap="round"
              />
              {/* Crisp racing centerline */}
              <polygon
                points={pathPoints}
                fill="none"
                stroke="rgba(248,250,252,0.28)"
                strokeWidth="1.2"
                strokeLinejoin="round"
              />
              {/* Start / Finish checkered bar */}
              {minimapPath.length >= 2 && (() => {
                const p0 = minimapPath[0];
                const p1 = minimapPath[1];
                const dx = p1.nx - p0.nx;
                const dy = p1.ny - p0.ny;
                const len = Math.max(0.001, Math.hypot(dx, dy));
                const nx = (-dy / len) * 5.2;
                const ny = (dx / len) * 5.2;
                const cx = p0.nx * 100;
                const cy = p0.ny * 100;
                return (
                  <g>
                    <line
                      x1={cx - nx}
                      y1={cy - ny}
                      x2={cx + nx}
                      y2={cy + ny}
                      stroke="#ffffff"
                      strokeWidth="2.8"
                    />
                    <line
                      x1={cx - nx}
                      y1={cy - ny}
                      x2={cx + nx}
                      y2={cy + ny}
                      stroke="#e63946"
                      strokeWidth="2.2"
                      strokeDasharray="2 2"
                    />
                  </g>
                );
              })()}
              {/* Opponent dots first, player directional chevron on top */}
              {hud.minimapCars
                .filter((c) => !c.isPlayer)
                .map((c) => (
                  <circle
                    key={c.id}
                    cx={c.nx * 100}
                    cy={c.ny * 100}
                    r={c.isGhost ? 3.2 : 2.9}
                    fill={c.color}
                    stroke={c.isGhost ? '#ffffff' : 'rgba(0,0,0,0.65)'}
                    strokeWidth={0.9}
                  />
                ))}
              {hud.minimapCars
                .filter((c) => c.isPlayer)
                .map((c) => {
                  // World XZ heading=0 is +Z (down in world Z -> -ny upward on SVG); map to SVG rotation deg
                  const svgAngleDeg = (Math.atan2(Math.sin(c.heading), -Math.cos(c.heading)) * 180) / Math.PI;
                  return (
                    <g
                      key={c.id}
                      transform={`translate(${(c.nx * 100).toFixed(1)}, ${(c.ny * 100).toFixed(1)}) rotate(${svgAngleDeg.toFixed(1)})`}
                    >
                      <polygon
                        points="0,-6.2 4.4,4.2 0,2.2 -4.4,4.2"
                        fill="#ffffff"
                        stroke="#e63946"
                        strokeWidth="1.4"
                        strokeLinejoin="round"
                      />
                    </g>
                  );
                })}
            </svg>
            <div className="text-[9px] lg:text-[10px] text-slate-300 font-semibold tracking-wide truncate max-w-[92px] lg:max-w-[128px]">
              {hud.trackName}
              <span className="hidden lg:inline text-slate-400"> · {hud.camera.toUpperCase()}</span>
            </div>
          </div>
        </div>

        {/* Bottom-Right: Speedometer, Gear, RPM, ERS Boost, Tyre & Damage */}
        <div className="flex flex-col items-end gap-2">
          {/* Mobile Landscape Gas / Brake / Boost / Drift Pedals */}
          <div className="pointer-events-auto flex lg:hidden items-end gap-2 touch-none select-none">
            <button
              type="button"
              aria-label="Boost"
              onPointerDown={() => onTouchInput({ boost: true })}
              onPointerUp={() => onTouchInput({ boost: false })}
              onPointerLeave={() => onTouchInput({ boost: false })}
              onPointerCancel={() => onTouchInput({ boost: false })}
              className="w-12 h-12 rounded-xl bg-sky-500/80 border border-sky-200/40 active:bg-sky-400 text-slate-950 font-display font-bold text-xs flex items-center justify-center"
            >
              <Zap className="w-5 h-5" />
            </button>
            <button
              type="button"
              aria-label="Drift"
              onPointerDown={() => onTouchInput({ drift: true })}
              onPointerUp={() => onTouchInput({ drift: false })}
              onPointerLeave={() => onTouchInput({ drift: false })}
              onPointerCancel={() => onTouchInput({ drift: false })}
              className="w-12 h-12 rounded-xl bg-amber-500/80 border border-amber-200/40 active:bg-amber-400 text-slate-950 font-display font-bold text-[10px]"
            >
              DRIFT
            </button>
            <button
              type="button"
              aria-label="Brake"
              onPointerDown={() => onTouchInput({ brake: 1 })}
              onPointerUp={() => onTouchInput({ brake: 0 })}
              onPointerLeave={() => onTouchInput({ brake: 0 })}
              onPointerCancel={() => onTouchInput({ brake: 0 })}
              className="w-14 h-16 rounded-xl bg-red-600/85 border border-red-300/40 active:bg-red-500 text-white font-display font-bold text-xs"
            >
              BRK
            </button>
            <button
              type="button"
              aria-label="Accelerate"
              onPointerDown={() => onTouchInput({ throttle: 1 })}
              onPointerUp={() => onTouchInput({ throttle: 0 })}
              onPointerLeave={() => onTouchInput({ throttle: 0 })}
              onPointerCancel={() => onTouchInput({ throttle: 0 })}
              className="w-16 h-20 rounded-xl bg-emerald-600/85 border border-emerald-300/40 active:bg-emerald-500 text-white font-display font-bold text-xs"
            >
              GAS
            </button>
          </div>

          {/* Telemetry Readout Card */}
          <div className="hud-panel rounded-lg px-3.5 py-2.5 flex flex-col gap-1.5 min-w-[215px]">
            {/* RPM LED Strip */}
            <div className="grid grid-cols-12 gap-0.5 h-1.5">
              {Array.from({ length: 12 }).map((_, i) => {
                const lit = i < Math.round(rpmRatio * 12);
                const col = i < 5 ? 'bg-emerald-400' : i < 9 ? 'bg-amber-400' : 'bg-red-500';
                return (
                  <div
                    key={i}
                    className={`rounded-sm ${lit ? col : 'bg-white/10'}`}
                  />
                );
              })}
            </div>

            <div className="flex items-center justify-between gap-4">
              <div className="flex items-baseline gap-1.5">
                <span className="font-mono-num text-3xl md:text-4xl font-bold text-white leading-none">
                  {hud.speedKmh}
                </span>
                <span className="text-[10px] font-semibold text-slate-400">KM/H</span>
              </div>

              <div className="flex flex-col items-center leading-none bg-white/8 px-2.5 py-1 rounded">
                <span className="text-[9px] text-slate-400 font-semibold">GEAR</span>
                <span className={`font-display text-2xl font-extrabold ${hud.boosting ? 'text-sky-300' : 'text-amber-400'}`}>
                  {gearDisplay}
                </span>
              </div>
            </div>

            {/* ERS Boost bar */}
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-semibold text-sky-300 w-7">ERS</span>
              <div className="flex-1 h-1.5 rounded bg-white/10 overflow-hidden">
                <div
                  className={`h-full transition-transform origin-left ${hud.boosting ? 'bg-sky-300' : 'bg-sky-500'}`}
                  style={{ transform: `scaleX(${hud.ers / 100})` }}
                />
              </div>
              <span className="font-mono-num text-[10px] text-slate-300 w-7 text-right">
                {hud.ers}%
              </span>
            </div>

            {/* Compact Tyre / Aero / Slipstream Status */}
            <div className="flex items-center justify-between text-[10px] font-mono-num pt-0.5 text-slate-300">
              <span className={tyrePct < 35 ? 'text-red-400' : ''}>TYRE {tyrePct}%</span>
              <span className={damagePct < 70 ? 'text-amber-400' : ''}>BODY {damagePct}%</span>
              {hud.drifting ? (
                <span className="text-amber-400 font-bold">SLIDE</span>
              ) : hud.slipstream > 0.15 ? (
                <span className="text-sky-300 font-bold">DRAFT</span>
              ) : hud.inPitLane ? (
                <span className="text-amber-400 font-bold">PIT</span>
              ) : (
                <span>{hud.tyreTemp}°C</span>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
