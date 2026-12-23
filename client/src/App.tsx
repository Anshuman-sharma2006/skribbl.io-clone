import { useCallback, useEffect, useState, type CSSProperties } from 'react';
import { ArrowLeft, Brush, CircleHelp, Wifi, WifiOff } from 'lucide-react';
import { GameScreen } from './features/game/GameScreen';
import { HomeScreen } from './features/room/HomeScreen';
import { RoomLobby } from './features/room/RoomLobby';
import { useGameSession } from './hooks/useGameSession';
import type {
  PlayerAvatarId,
  PublicRoom,
  RoomSettings,
} from './types/game';
import './App.css';

function getSavedName(): string {
  try {
    return window.localStorage.getItem('doodle-player-name') ?? '';
  } catch {
    return '';
  }
}

type BackgroundDoodle = {
  id: number;
  symbol: '✳' | '✦';
  color: 'coral' | 'sunshine';
  left: number;
  top: number;
  delay: number;
  duration: number;
  size: number;
};

function App() {
  const session = useGameSession();
  const getPublicRooms = session.getPublicRooms;
  const leaveRoom = session.leaveRoom;
  const [backgroundDoodles] = useState<BackgroundDoodle[]>(() =>
    Array.from({ length: 20 }, (_, id) => ({
      id,
      symbol: id % 2 === 0 ? '✳' : '✦',
      color: id % 2 === 0 ? 'coral' : 'sunshine',
      left: 3 + Math.random() * 94,
      top: 4 + Math.random() * 92,
      delay: Math.random() * 8,
      duration: 6 + Math.random() * 5,
      size: 15 + Math.random() * 14,
    })),
  );
  const [playerName, setPlayerName] = useState(getSavedName);
  const [hasEnteredName, setHasEnteredName] = useState(false);
  const [publicRooms, setPublicRooms] = useState<PublicRoom[]>([]);
  const [roomsLoading, setRoomsLoading] = useState(false);
  const [roomsError, setRoomsError] = useState<string | null>(null);

  useEffect(() => {
    try {
      window.localStorage.setItem('doodle-player-name', playerName);
    } catch {
      // The name remains available in component state if storage is disabled.
    }
  }, [playerName]);

  const refreshRooms = useCallback(async () => {
    setRoomsLoading(true);
    setRoomsError(null);
    try {
      setPublicRooms(await getPublicRooms());
    } catch (error) {
      setRoomsError(
        error instanceof Error ? error.message : 'Could not load open rooms.',
      );
    } finally {
      setRoomsLoading(false);
    }
  }, [getPublicRooms]);

  useEffect(() => {
    if (session.connection !== 'connected' || session.room) return;
    const initialLoad = window.setTimeout(() => void refreshRooms(), 0);
    const intervalId = window.setInterval(() => void refreshRooms(), 20_000);
    return () => {
      window.clearTimeout(initialLoad);
      window.clearInterval(intervalId);
    };
  }, [refreshRooms, session.connection, session.room]);

  useEffect(() => {
    if (!session.room) return;
    const url = new URL(window.location.href);
    url.searchParams.set('room', session.room.id);
    window.history.replaceState({}, '', url);
  }, [session.room]);

  const connectionLabel = {
    connecting: 'Connecting',
    connected: 'Online',
    reconnecting: 'Reconnecting',
    offline: 'Offline',
  }[session.connection];

  const handleCreateRoom = async (
    name: string,
    avatarId: PlayerAvatarId,
    settings: RoomSettings,
  ) => {
    setPlayerName(name);
    await session.createRoom(name, avatarId, settings);
  };

  const handleJoinRoom = async (
    name: string,
    roomId: string,
    avatarId: PlayerAvatarId,
  ) => {
    setPlayerName(name);
    await session.joinRoom(roomId, name, avatarId);
  };

  const handleSpectateRoom = async (roomId: string) => {
    await session.spectateRoom(roomId);
  };

  const handleReturnToRoomScreen = useCallback(() => {
    setHasEnteredName(true);
    leaveRoom();
  }, [leaveRoom]);

  return (
    <div className="app-shell">
      <div className="site-doodle-layer" aria-hidden="true">
        {backgroundDoodles.map((doodle) => {
          const style: CSSProperties = {
            left: `${doodle.left}%`,
            top: `${doodle.top}%`,
            animationDelay: `-${doodle.delay}s`,
            animationDuration: `${doodle.duration}s`,
            fontSize: `${doodle.size}px`,
          };

          return (
            <span
              key={doodle.id}
              className={`site-doodle site-doodle--${doodle.color}`}
              style={style}
            >
              {doodle.symbol}
            </span>
          );
        })}
      </div>
      <div className="app-content">
        <a className="skip-link" href="#main-content">Skip to content</a>
        <header className="site-header">
          <a
            href="/"
            className="brand-lockup"
            aria-label="Doodle Club home"
            onClick={(event) => {
              if (session.room) {
                event.preventDefault();
                session.leaveRoom();
              }
            }}
          >
            <span className="brand-mark"><Brush size={18} strokeWidth={2.5} /></span>
            <span>doodle<span>club</span><i>.</i></span>
          </a>
          <div className="header-right">
            {session.room && (
              <div className="header-room">
                <span>ROOM</span>
                <strong>{session.room.id}</strong>
              </div>
            )}
            <div
              className={`connection-pill connection-pill--${session.connection}`}
              role="status"
              aria-live="polite"
            >
              {session.connection === 'connected' ? <Wifi size={14} /> : <WifiOff size={14} />}
              <span>{connectionLabel}</span>
            </div>
            {session.room ? (
              <button className="header-leave" type="button" onClick={session.leaveRoom}>
                <ArrowLeft size={15} /> Leave
              </button>
            ) : (
              <span className="header-note"><CircleHelp size={15} /> Terrible art welcome</span>
            )}
          </div>
        </header>

        {session.error && (
          <div className="global-alert" role="alert">
            <span>{session.error}</span>
            <button type="button" onClick={session.clearError} aria-label="Dismiss error">×</button>
          </div>
        )}

        <div id="main-content">
          {!session.room ? (
            <HomeScreen
              connection={session.connection}
              playerName={playerName}
              initiallyEnteredName={hasEnteredName}
              rooms={publicRooms}
              roomsLoading={roomsLoading}
              roomsError={roomsError}
              onPlayerNameChange={setPlayerName}
              onNameEntered={() => setHasEnteredName(true)}
              onRefreshRooms={() => void refreshRooms()}
              onCreateRoom={handleCreateRoom}
              onJoinRoom={handleJoinRoom}
              onSpectateRoom={handleSpectateRoom}
            />
          ) : !session.gameState || session.gameState.phase === 'lobby' ? (
            session.playerId ? (
              <RoomLobby
                room={session.room}
                playerId={session.playerId}
                onStartGame={session.startGame}
                onOpenVsScreen={session.openVsScreen}
                onCloseVsScreen={session.closeVsScreen}
                onKickPlayer={session.kickPlayer}
                onBanPlayer={session.banPlayer}
                onReportPlayer={session.reportPlayer}
                onGetRoomReports={session.getRoomReports}
                onVoteKickPlayer={session.voteKickPlayer}
                reports={session.reports}
                voteKickStates={session.voteKickStates}
                onLeaveRoom={session.leaveRoom}
              />
            ) : (
              <main className="joining-state" aria-live="polite">
                <span className="waiting-spinner" />
                <h1>Joining the room…</h1>
                <p>Getting your seat ready.</p>
              </main>
            )
          ) : session.playerId || session.isSpectator ? (
            <GameScreen
              room={session.room}
              playerId={session.playerId ?? ''}
              isSpectator={session.isSpectator}
              gameState={session.gameState}
              wordOptions={session.wordOptions}
              secretWord={session.secretWord}
              roundEnd={session.roundEnd}
              gameOver={session.gameOver}
              messages={session.messages}
              drawingActions={session.drawingActions}
              remainingSeconds={session.remainingSeconds}
              onLeaveRoom={handleReturnToRoomScreen}
              onChooseWord={session.chooseWord}
              onGuess={session.sendGuess}
              onChat={session.sendChat}
              onDrawStart={session.sendDrawStart}
              onDrawMove={session.sendDrawMove}
              onDrawEnd={session.sendDrawEnd}
              onClearCanvas={session.clearCanvas}
              onUndoStroke={session.undoStroke}
            />
          ) : null}
        </div>
      </div>
    </div>
  );
}

export default App;
