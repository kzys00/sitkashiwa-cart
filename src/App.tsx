import { useCallback, useEffect, useRef, useState } from 'react';
import { GarageLobby } from './components/GarageLobby';
import { GarageViewport } from './components/GarageViewport';
import { RaceHud } from './components/RaceHud';
import { RaceViewport } from './components/RaceViewport';
import { PauseModal, ResultsModal } from './components/ResultsModal';
import { ReplayTheater } from './components/ReplayTheater';
import { SettingsModal } from './components/SettingsModal';
import { TitleMenu } from './components/TitleMenu';
import { soundEngine } from './game/audio';
import {
  cycleGameEdition,
  EDITION_META,
  getAvailableChassisIds,
  getAvailableTireIds,
  loadSettings,
  PLAYER_COLORS,
  saveSettings,
} from './game/catalog';
import type {
  ChassisId,
  GameScreen,
  GameSettings,
  NetMessage,
  PlayerLobbyInfo,
  PlayMode,
  RaceHudState,
  RaceReplayData,
  RaceResultEntry,
  RoomSettings,
  TireId,
} from './game/types';
import { normalizeRoomCode, PeerRoomManager } from './net/peerManager';

const INITIAL_ROOM_SETTINGS: RoomSettings = {
  edition: 'shiba',
  courseId: 'outer',
  laps: 3,
  cpuCount: 3,
  cpuDifficulty: 'normal',
  itemsEnabled: true,
};

const INITIAL_HUD: RaceHudState = {
  countdown: 3,
  rank: 1,
  totalRacers: 4,
  lap: 1,
  totalLaps: 3,
  speedKmh: 0,
  heldItem: null,
  boostActive: false,
  slowActive: false,
  spinActive: false,
  shieldActive: false,
  starActive: false,
  slipstreamPct: 0,
  elapsedMs: 0,
  localFinished: false,
  finishedCount: 0,
  localFinishTimeMs: null,
  minimapKarts: [],
  nameplates: [],
};

const DEFAULT_NAMES = new Set(
  Object.values(EDITION_META).map((m) => m.defaultPlayerName)
);

export default function App() {
  const autostart =
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).get('autostart') === '1';

  const [screen, setScreen] = useState<GameScreen>(autostart ? 'playing' : 'title');
  const [playMode, setPlayMode] = useState<PlayMode>('solo');
  const [playerName, setPlayerName] = useState('芝柏レーサー');
  const [chassisId, setChassisId] = useState<ChassisId>('standard');
  const [tireId, setTireId] = useState<TireId>('normal');
  const [isReady, setIsReady] = useState(false);

  const [roomSettings, setRoomSettings] = useState<RoomSettings>(INITIAL_ROOM_SETTINGS);
  const [roomId, setRoomId] = useState('');
  const [localPlayerId, setLocalPlayerId] = useState('local_p1');
  const [lobbyPlayers, setLobbyPlayers] = useState<PlayerLobbyInfo[]>([
    {
      id: 'local_p1',
      name: '芝柏レーサー',
      color: PLAYER_COLORS[0],
      chassisId: 'standard',
      tireId: 'normal',
      ready: false,
      isHost: true,
      isCpu: false,
    },
  ]);

  const [gameSettings, setGameSettings] = useState<GameSettings>(() => loadSettings());
  const [showSettingsModal, setShowSettingsModal] = useState(false);

  const [netStatus, setNetStatus] = useState<'idle' | 'connecting' | 'connected' | 'error'>('idle');
  const [netError, setNetError] = useState<string | null>(null);

  const [raceSessionId, setRaceSessionId] = useState(1);
  const [hud, setHud] = useState<RaceHudState>(INITIAL_HUD);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);
  const [raceResults, setRaceResults] = useState<RaceResultEntry[]>([]);
  const [raceReplay, setRaceReplay] = useState<RaceReplayData | null>(null);

  const peerManagerRef = useRef<PeerRoomManager | null>(null);
  const raceNetHandlerRef = useRef<((msg: NetMessage) => void) | null>(null);

  const registerNetHandler = useCallback((handler: (msg: NetMessage) => void) => {
    raceNetHandlerRef.current = handler;
  }, []);

  // Sync body[data-state] and audio mute
  useEffect(() => {
    document.body.dataset.state = screen;
  }, [screen]);

  useEffect(() => {
    soundEngine.setMuted(gameSettings.muted);
  }, [gameSettings.muted]);

  useEffect(() => {
    soundEngine.setBgmCourse(roomSettings.courseId);
  }, [roomSettings.courseId]);

  // Switch Mario-Kart-style multi-course BGM across Title, Garage, Race, and Results/Replay
  useEffect(() => {
    if (screen === 'title') {
      soundEngine.setBgmMode('title');
    } else if (screen === 'lobby') {
      soundEngine.setBgmMode('garage');
    } else if (screen === 'playing') {
      const isFinalLap = hud.lap >= roomSettings.laps && roomSettings.laps > 1;
      soundEngine.setBgmMode(isFinalLap ? 'race_final' : 'race');
    } else if (screen === 'gameover' || screen === 'replay') {
      soundEngine.setBgmMode('results');
    } else {
      soundEngine.setBgmMode('none');
    }
  }, [screen, hud.lap, roomSettings.laps]);

  // Global keyboard shortcuts (Escape / P pause, M mute)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      const isInputFocused = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';

      if (e.code === 'KeyM' && !isInputFocused && !showSettingsModal) {
        setGameSettings((prev) => {
          const next = { ...prev, muted: !prev.muted };
          saveSettings(next);
          return next;
        });
      }

      if (e.code === 'Escape' || (e.code === 'KeyP' && !isInputFocused)) {
        if (showSettingsModal) {
          setShowSettingsModal(false);
          return;
        }
        setScreen((prev) => {
          if (prev === 'playing') return 'paused';
          if (prev === 'paused') return 'playing';
          return prev;
        });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showSettingsModal]);

  const clampPartsForEdition = (edition: RoomSettings['edition'], c: ChassisId, t: TireId) => {
    const availC = getAvailableChassisIds(edition);
    const availT = getAvailableTireIds(edition);
    return {
      nextC: availC.includes(c) ? c : availC[0],
      nextT: availT.includes(t) ? t : availT[0],
    };
  };

  const handleCycleEdition = () => {
    soundEngine.playClick();
    const nextEdition = cycleGameEdition(roomSettings.edition);
    const meta = EDITION_META[nextEdition];
    setRoomSettings((prev) => ({
      ...prev,
      edition: nextEdition,
      courseId: meta.defaultCourseId,
    }));
    const { nextC, nextT } = clampPartsForEdition(nextEdition, chassisId, tireId);
    setChassisId(nextC);
    setTireId(nextT);
    setPlayerName((prevName) =>
      DEFAULT_NAMES.has(prevName.trim()) ? meta.defaultPlayerName : prevName
    );
  };

  const ensurePeerManager = () => {
    if (peerManagerRef.current) {
      peerManagerRef.current.destroy();
    }
    setNetError(null);
    const mgr = new PeerRoomManager({
      onStatusChange: (status, errMsg) => {
        setNetStatus(status);
        setNetError(errMsg ?? null);
      },
      onLobbyUpdate: (players, settings, myId) => {
        setLobbyPlayers(players);
        setRoomSettings(settings);
        setLocalPlayerId(myId);
        const me = players.find((p) => p.id === myId);
        if (me) {
          setIsReady(me.ready);
          setChassisId(me.chassisId);
          setTireId(me.tireId);
        }
      },
      onRaceStart: (settings, players) => {
        setRoomSettings(settings);
        setLobbyPlayers(players);
        setRaceSessionId((id) => id + 1);
        setScreen('playing');
      },
      onRaceMessage: (msg) => {
        raceNetHandlerRef.current?.(msg);
      },
      onReturnToLobby: () => {
        setIsReady(false);
        setScreen('lobby');
      },
    });
    peerManagerRef.current = mgr;
    return mgr;
  };

  useEffect(() => {
    return () => {
      peerManagerRef.current?.destroy();
    };
  }, []);

  const handlePlaySolo = () => {
    soundEngine.playClick();
    peerManagerRef.current?.destroy();
    peerManagerRef.current = null;
    const { nextC, nextT } = clampPartsForEdition(roomSettings.edition, chassisId, tireId);
    setChassisId(nextC);
    setTireId(nextT);
    setPlayMode('solo');
    setRoomId('');
    setLocalPlayerId('local_p1');
    setIsReady(false);
    setLobbyPlayers([
      {
        id: 'local_p1',
        name: playerName.trim() || EDITION_META[roomSettings.edition].defaultPlayerName,
        color: PLAYER_COLORS[0],
        chassisId: nextC,
        tireId: nextT,
        ready: false,
        isHost: true,
        isCpu: false,
      },
    ]);
    setScreen('lobby');
  };

  const handleCreateRoom = async (name: string) => {
    soundEngine.playClick();
    const mgr = ensurePeerManager();
    const { nextC, nextT } = clampPartsForEdition(roomSettings.edition, chassisId, tireId);
    setChassisId(nextC);
    setTireId(nextT);
    try {
      const code = await mgr.createRoom(
        name,
        nextC,
        nextT,
        roomSettings.edition,
        roomSettings.courseId
      );
      setPlayMode('host');
      setRoomId(code);
      setIsReady(false);
      setScreen('lobby');
    } catch {
      // error state handled via PeerRoomManager callback
    }
  };

  const handleJoinRoom = async (targetCode: string, name: string) => {
    soundEngine.playClick();
    const mgr = ensurePeerManager();
    const normalized = normalizeRoomCode(targetCode);
    try {
      await mgr.joinRoom(normalized, name, chassisId, tireId);
      setPlayMode('client');
      setRoomId(mgr.getRoomId() || normalized);
      setIsReady(false);
      setScreen('lobby');
    } catch {
      // error state handled via PeerRoomManager callback
    }
  };

  const handleSelectChassis = (nextChassis: ChassisId) => {
    soundEngine.playClick();
    setChassisId(nextChassis);
    if (playMode === 'solo') {
      setLobbyPlayers((prev) =>
        prev.map((p) => (p.id === localPlayerId ? { ...p, chassisId: nextChassis } : p))
      );
    } else {
      peerManagerRef.current?.updateLocalPlayer(nextChassis, tireId, isReady);
    }
  };

  const handleSelectTire = (nextTire: TireId) => {
    soundEngine.playClick();
    setTireId(nextTire);
    if (playMode === 'solo') {
      setLobbyPlayers((prev) =>
        prev.map((p) => (p.id === localPlayerId ? { ...p, tireId: nextTire } : p))
      );
    } else {
      peerManagerRef.current?.updateLocalPlayer(chassisId, nextTire, isReady);
    }
  };

  const handleUpdateRoomSettings = (next: RoomSettings) => {
    soundEngine.playClick();
    setRoomSettings(next);
    if (playMode === 'host') {
      peerManagerRef.current?.updateHostSettings(next);
    }
  };

  const handleToggleReady = () => {
    soundEngine.playClick();
    if (playMode === 'solo') {
      setLobbyPlayers((prev) =>
        prev.map((p) => (p.id === localPlayerId ? { ...p, chassisId, tireId, ready: true } : p))
      );
      setRaceSessionId((id) => id + 1);
      setScreen('playing');
    } else {
      const nextReady = !isReady;
      setIsReady(nextReady);
      peerManagerRef.current?.updateLocalPlayer(chassisId, tireId, nextReady);
    }
  };

  const handleLeaveToTitle = () => {
    soundEngine.playClick();
    peerManagerRef.current?.destroy();
    peerManagerRef.current = null;
    setNetStatus('idle');
    setNetError(null);
    setIsReady(false);
    setPlayMode('solo');
    setScreen('title');
  };

  const handleSaveSettings = (next: GameSettings) => {
    setGameSettings(next);
    saveSettings(next);
  };

  const handleRaceFinish = useCallback((results: RaceResultEntry[], replay: RaceReplayData) => {
    setRaceResults(results);
    setRaceReplay(replay);
    setScreen('gameover');
  }, []);

  const localColor =
    lobbyPlayers.find((p) => p.id === localPlayerId)?.color ?? PLAYER_COLORS[0];

  return (
    <main className="relative w-full h-full overflow-hidden bg-slate-950">
      {screen === 'lobby' ? (
        <GarageViewport
          chassisId={chassisId}
          tireId={tireId}
          playerColor={localColor}
          quality={gameSettings.quality}
        />
      ) : screen === 'replay' && raceReplay ? (
        <ReplayTheater
          replay={raceReplay}
          quality={gameSettings.quality}
          onBackToResults={() => setScreen('gameover')}
          onReturnTitle={handleLeaveToTitle}
        />
      ) : (
        <RaceViewport
          screen={screen}
          raceSessionId={raceSessionId}
          settings={roomSettings}
          lobbyPlayers={lobbyPlayers}
          localPlayerId={localPlayerId}
          bindings={gameSettings.bindings}
          steerSensitivity={gameSettings.steerSensitivity}
          quality={gameSettings.quality}
          peerManager={peerManagerRef.current}
          onHudUpdate={setHud}
          onRaceFinish={handleRaceFinish}
          onStatusBanner={setStatusBanner}
          registerNetHandler={registerNetHandler}
        />
      )}

      {screen === 'title' && (
        <TitleMenu
          edition={roomSettings.edition}
          onCycleEdition={handleCycleEdition}
          playerName={playerName}
          onChangePlayerName={setPlayerName}
          onPlaySolo={handlePlaySolo}
          onCreateRoom={handleCreateRoom}
          onJoinRoom={handleJoinRoom}
          onOpenSettings={() => setShowSettingsModal(true)}
          netStatus={netStatus}
          netError={netError}
          onClearNetError={() => setNetError(null)}
        />
      )}

      {screen === 'lobby' && (
        <GarageLobby
          playMode={playMode}
          roomId={roomId}
          localPlayerId={localPlayerId}
          players={lobbyPlayers}
          settings={roomSettings}
          chassisId={chassisId}
          tireId={tireId}
          isReady={isReady}
          netError={playMode === 'client' ? netError : null}
          onSelectChassis={handleSelectChassis}
          onSelectTire={handleSelectTire}
          onUpdateSettings={handleUpdateRoomSettings}
          onToggleReady={handleToggleReady}
          onLeaveLobby={handleLeaveToTitle}
          onOpenKeyConfig={() => setShowSettingsModal(true)}
        />
      )}

      {(screen === 'playing' || screen === 'paused') && (
        <RaceHud
          hud={hud}
          courseId={roomSettings.courseId}
          bindings={gameSettings.bindings}
          muted={gameSettings.muted}
          statusBanner={statusBanner}
          onToggleMute={() => {
            const next = { ...gameSettings, muted: !gameSettings.muted };
            handleSaveSettings(next);
          }}
          onPause={() => setScreen('paused')}
        />
      )}

      {screen === 'paused' && (
        <PauseModal
          playMode={playMode}
          onResume={() => setScreen('playing')}
          onRestart={() => {
            if (playMode !== 'solo') return;
            setRaceSessionId((id) => id + 1);
            setScreen('playing');
          }}
          onOpenSettings={() => setShowSettingsModal(true)}
          onReturnTitle={handleLeaveToTitle}
        />
      )}

      {screen === 'gameover' && (
        <ResultsModal
          results={raceResults}
          playMode={playMode}
          isHost={playMode !== 'client'}
          hasReplay={Boolean(raceReplay && raceReplay.frames.length > 0)}
          onWatchReplay={() => {
            if (raceReplay && raceReplay.frames.length > 0) {
              soundEngine.playClick();
              setScreen('replay');
            }
          }}
          onPlayAgain={() => {
            if (playMode !== 'solo') return;
            setRaceSessionId((id) => id + 1);
            setScreen('playing');
          }}
          onReturnLobby={() => {
            if (playMode === 'host') {
              peerManagerRef.current?.sendReturnToLobby();
            } else {
              setIsReady(false);
              setScreen('lobby');
            }
          }}
          onReturnTitle={handleLeaveToTitle}
        />
      )}

      {showSettingsModal && (
        <SettingsModal
          settings={gameSettings}
          onSave={handleSaveSettings}
          onClose={() => setShowSettingsModal(false)}
        />
      )}
    </main>
  );
}
