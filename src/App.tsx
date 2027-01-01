/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useRef, useState } from 'react';
import { GarageMenu } from './components/GarageMenu';
import {
  PauseModal,
  RecordsModal,
  ResultsModal,
  SettingsModal,
  StartupOverlay,
  TutorialModal,
} from './components/Modals';
import { OfflineIndicator } from './components/OfflineIndicator';
import { RaceHud } from './components/RaceHud';
import { DEFAULT_SETTINGS, TEAMS, TRACKS } from './game/data';
import { ApexRaceEngine } from './game/engine';
import { loadBestRecords, loadSettings, saveSettings } from './game/raceLogic';
import type {
  Difficulty,
  GameMode,
  GamePhase,
  GameSettings,
  HudSnapshot,
  TrackBestRecord,
  WeatherTime,
} from './game/types';

type ActiveModal = 'none' | 'settings' | 'tutorial' | 'records';

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<ApexRaceEngine | null>(null);

  const [settings, setSettings] = useState<GameSettings>(() => loadSettings(DEFAULT_SETTINGS));
  const [phase, setPhase] = useState<GamePhase>('startup');
  const [mode, setMode] = useState<GameMode>('quick');
  const [trackId, setTrackId] = useState<string>(TRACKS[0].id);
  const [teamId, setTeamId] = useState<string>(TEAMS[0].id);
  const [weather, setWeather] = useState<WeatherTime>('day');
  const [difficulty, setDifficulty] = useState<Difficulty>('normal');
  const [hud, setHud] = useState<HudSnapshot | null>(null);
  const [minimapPath, setMinimapPath] = useState<Array<{ nx: number; ny: number }>>([]);
  const [modal, setModal] = useState<ActiveModal>('none');
  const [bestRecords, setBestRecords] = useState<Record<string, TrackBestRecord>>(() => loadBestRecords());

  // Initialize Three.js engine exactly once
  useEffect(() => {
    const el = mountRef.current;
    if (!el) return;

    const params = new URLSearchParams(window.location.search);
    const autostart = params.get('autostart') === '1';

    const engine = new ApexRaceEngine(el, loadSettings(DEFAULT_SETTINGS), {
      onHudUpdate: (snapshot) => {
        setHud(snapshot);
      },
      onPhaseChange: (nextPhase) => {
        setPhase(nextPhase);
        if (nextPhase === 'title' || nextPhase === 'gameover') {
          setBestRecords(loadBestRecords());
        }
      },
    });
    engineRef.current = engine;
    setMinimapPath(engine.getTrackMinimapPath());

    if (autostart) {
      engine.startRace(true);
    } else {
      engine.setPhase('startup');
      const timer = window.setTimeout(() => {
        setPhase((cur) => {
          if (cur === 'startup') {
            engine.setPhase('title');
            return 'title';
          }
          return cur;
        });
      }, 2200);
      return () => {
        window.clearTimeout(timer);
        engine.dispose();
        engineRef.current = null;
      };
    }

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  // Keyboard shortcuts during startup & title screen
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (modal !== 'none') {
        if (e.code === 'Escape') setModal('none');
        return;
      }
      if (phase === 'startup') {
        engineRef.current?.triggerStartupSound();
        engineRef.current?.setPhase('title');
      } else if (phase === 'title' && (e.code === 'Enter' || e.code === 'Space')) {
        e.preventDefault();
        engineRef.current?.startRace(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [phase, modal]);

  const handleChangeMode = (m: GameMode) => {
    setMode(m);
    engineRef.current?.setConfig({ mode: m });
  };

  const handleChangeTrack = (id: string) => {
    setTrackId(id);
    engineRef.current?.setConfig({ trackId: id });
    if (engineRef.current) setMinimapPath(engineRef.current.getTrackMinimapPath());
  };

  const handleChangeTeam = (id: string) => {
    setTeamId(id);
    engineRef.current?.setConfig({ teamId: id });
  };

  const handleChangeWeather = (w: WeatherTime) => {
    setWeather(w);
    engineRef.current?.setConfig({ weather: w });
  };

  const handleChangeDifficulty = (d: Difficulty) => {
    setDifficulty(d);
    engineRef.current?.setConfig({ difficulty: d });
  };

  const handleSettingsChange = (next: GameSettings) => {
    setSettings(next);
    saveSettings(next);
    engineRef.current?.updateSettings(next);
  };

  const handleStartRace = () => {
    (document.activeElement as HTMLElement | null)?.blur?.();
    engineRef.current?.startRace(false);
    if (engineRef.current) setMinimapPath(engineRef.current.getTrackMinimapPath());
  };

  const handleSkipStartup = () => {
    engineRef.current?.triggerStartupSound();
    engineRef.current?.setPhase('title');
  };

  return (
    <main className="relative w-screen h-screen overflow-hidden bg-[#080a0f]">
      {/* Isolated Full-Bleed WebGL Viewport */}
      <div ref={mountRef} className="fixed inset-0 w-full h-full z-0" />

      {/* Startup Intro Animation */}
      {phase === 'startup' && <StartupOverlay onSkip={handleSkipStartup} />}

      {/* Main Menu & Garage over live rotating 3D car */}
      {phase === 'title' && (
        <GarageMenu
          mode={mode}
          trackId={trackId}
          teamId={teamId}
          weather={weather}
          difficulty={difficulty}
          bestRecords={bestRecords}
          onChangeMode={handleChangeMode}
          onChangeTrack={handleChangeTrack}
          onChangeTeam={handleChangeTeam}
          onChangeWeather={handleChangeWeather}
          onChangeDifficulty={handleChangeDifficulty}
          onStartRace={handleStartRace}
          onOpenSettings={() => setModal('settings')}
          onOpenTutorial={() => setModal('tutorial')}
          onOpenRecords={() => setModal('records')}
        />
      )}

      {/* Active Race / Countdown / Replay HUD */}
      {(phase === 'countdown' || phase === 'playing' || phase === 'replay') && hud && (
        <RaceHud
          hud={hud}
          minimapPath={minimapPath}
          showFps={settings.showFps}
          onCycleCamera={() => engineRef.current?.cycleCamera()}
          onPause={() => engineRef.current?.setPhase('paused')}
          onToggleMute={() => engineRef.current?.toggleMute()}
          onResetCar={() => engineRef.current?.resetPlayerCar()}
          onStartReplay={() => engineRef.current?.startReplay()}
          onExitReplay={() => engineRef.current?.exitReplay()}
          onTouchInput={(p) => engineRef.current?.setTouchInput(p)}
        />
      )}

      {/* Pause Modal */}
      {phase === 'paused' && (
        <PauseModal
          replayAvailable={Boolean(hud?.replayAvailable)}
          onResume={() => engineRef.current?.setPhase('playing')}
          onRestart={() => engineRef.current?.startRace(false)}
          onStartReplay={() => engineRef.current?.startReplay()}
          onOpenSettings={() => setModal('settings')}
          onMainMenu={() => engineRef.current?.returnToMenu()}
        />
      )}

      {/* Race Results / Championship Standings Modal */}
      {phase === 'gameover' && hud && (
        <ResultsModal
          standings={hud.standings}
          championship={hud.championship}
          trackName={hud.trackName}
          isChampionship={mode === 'championship'}
          onRestart={() => engineRef.current?.startRace(false)}
          onNextRound={() => {
            engineRef.current?.nextChampionshipRace();
            if (engineRef.current) setMinimapPath(engineRef.current.getTrackMinimapPath());
          }}
          onMainMenu={() => engineRef.current?.returnToMenu()}
        />
      )}

      {/* Settings / Tutorial / Records Modals */}
      {modal === 'settings' && (
        <SettingsModal
          settings={settings}
          onChange={handleSettingsChange}
          onClose={() => setModal('none')}
        />
      )}
      {modal === 'tutorial' && <TutorialModal onClose={() => setModal('none')} />}
      {modal === 'records' && (
        <RecordsModal records={bestRecords} onClose={() => setModal('none')} />
      )}

      {/* Offline PWA connectivity toast */}
      <OfflineIndicator />
    </main>
  );
}
