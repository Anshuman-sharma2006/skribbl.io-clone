import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  Clock3,
  DoorOpen,
  Eye,
  LockKeyhole,
  Palette,
  RefreshCw,
  Sparkles,
  UsersRound,
} from 'lucide-react';
import chillFrogAvatar from '../../assets/chill_frog_avatar.jpeg';
import neonGhostAvatar from '../../assets/neon_ghost_avatar.jpeg';
import painterCatAvatar from '../../assets/painter_cat_avatar.jpeg';
import pixelRobotAvatar from '../../assets/pixel_robot_avatar.jpeg';
import sketchFoxAvatar from '../../assets/sketch_fox_avatar.jpeg';
import type {
  PlayerAvatarId,
  PublicRoom,
  RoomSettings,
} from '../../types/game';

interface HomeScreenProps {
  connection: 'connecting' | 'connected' | 'reconnecting' | 'offline';
  playerName: string;
  initiallyEnteredName: boolean;
  rooms: PublicRoom[];
  roomsLoading: boolean;
  roomsError: string | null;
  onPlayerNameChange: (name: string) => void;
  onNameEntered: () => void;
  onRefreshRooms: () => void;
  onCreateRoom: (
    name: string,
    avatarId: PlayerAvatarId,
    settings: RoomSettings,
  ) => Promise<void>;
  onJoinRoom: (
    name: string,
    roomId: string,
    avatarId: PlayerAvatarId,
  ) => Promise<void>;
  onSpectateRoom: (roomId: string) => Promise<void>;
}

const DEFAULT_SETTINGS: RoomSettings = {
  maxPlayers: 8,
  rounds: 3,
  drawTime: 80,
  wordCount: 3,
  hints: 2,
  wordMode: 'normal',
  isPrivate: false,
  allowSpectators: false,
};

const avatarOptions = [
  { id: 'frog', name: 'Chill Frog', image: chillFrogAvatar },
  { id: 'cat', name: 'Painter Cat', image: painterCatAvatar },
  { id: 'fox', name: 'Sketch Fox', image: sketchFoxAvatar },
  { id: 'robot', name: 'Pixel Robot', image: pixelRobotAvatar },
  { id: 'ghost', name: 'Neon Ghost', image: neonGhostAvatar },
] as const;

type AvatarId = (typeof avatarOptions)[number]['id'];

function getSavedAvatar(): AvatarId {
  try {
    const savedAvatar = window.localStorage.getItem('doodle-player-avatar');
    return avatarOptions.find((avatar) => avatar.id === savedAvatar)?.id ?? 'frog';
  } catch {
    return 'frog';
  }
}

function getErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong.';
}

export function HomeScreen({
  connection,
  playerName,
  initiallyEnteredName,
  rooms,
  roomsLoading,
  roomsError,
  onPlayerNameChange,
  onNameEntered,
  onRefreshRooms,
  onCreateRoom,
  onJoinRoom,
  onSpectateRoom,
}: HomeScreenProps) {
  const [hasEnteredName, setHasEnteredName] = useState(initiallyEnteredName);
  const [selectedAvatarId, setSelectedAvatarId] = useState<AvatarId>(getSavedAvatar);
  const [settings, setSettings] = useState(DEFAULT_SETTINGS);
  const [joinCode, setJoinCode] = useState(
    new URLSearchParams(window.location.search).get('room')?.toUpperCase() ?? '',
  );
  const [pendingAction, setPendingAction] = useState<
    'create' | 'join' | 'spectate' | null
  >(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const entryHeadingRef = useRef<HTMLHeadingElement>(null);
  const selectedAvatar =
    avatarOptions.find((avatar) => avatar.id === selectedAvatarId) ?? avatarOptions[0];

  useEffect(() => {
    if (hasEnteredName) {
      entryHeadingRef.current?.focus({ preventScroll: true });
    }
  }, [hasEnteredName]);

  useEffect(() => {
    try {
      window.localStorage.setItem('doodle-player-avatar', selectedAvatarId);
    } catch {
      // The selected avatar remains available in component state if storage is disabled.
    }
  }, [selectedAvatarId]);

  const setSetting = <K extends keyof RoomSettings>(
    key: K,
    value: RoomSettings[K],
  ) => setSettings((current) => ({ ...current, [key]: value }));

  function continueToPlay(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = playerName.trim();
    if (!name) return;
    onPlayerNameChange(name);
    onNameEntered();
    setHasEnteredName(true);
  }

  function editName() {
    setActionError(null);
    setHasEnteredName(false);
  }

  async function createRoom(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPendingAction('create');
    setActionError(null);
    try {
      await onCreateRoom(playerName.trim(), selectedAvatarId, settings);
    } catch (error) {
      setActionError(getErrorMessage(error));
    } finally {
      setPendingAction(null);
    }
  }

  async function joinRoom(code = joinCode) {
    setPendingAction('join');
    setActionError(null);
    try {
      await onJoinRoom(
        playerName.trim(),
        code.trim().toUpperCase(),
        selectedAvatarId,
      );
    } catch (error) {
      setActionError(getErrorMessage(error));
    } finally {
      setPendingAction(null);
    }
  }

  async function spectateRoom(roomId: string) {
    setPendingAction('spectate');
    setActionError(null);
    try {
      await onSpectateRoom(roomId);
    } catch (error) {
      setActionError(getErrorMessage(error));
    } finally {
      setPendingAction(null);
    }
  }

  const canPlay =
    playerName.trim().length > 0 &&
    connection === 'connected' &&
    pendingAction === null;
  let playDisabledReason: string | null = null;
  if (pendingAction === 'create') {
    playDisabledReason = 'Setting up your room…';
  } else if (pendingAction === 'join') {
    playDisabledReason = 'Joining your room…';
  } else if (!playerName.trim()) {
    playDisabledReason = 'Enter your name to create or join a room.';
  } else if (connection === 'connecting') {
    playDisabledReason = 'Connecting to the game server…';
  } else if (connection === 'reconnecting') {
    playDisabledReason = 'Connection lost. Reconnecting…';
  } else if (connection === 'offline') {
    playDisabledReason = 'Server offline. Check VITE_SERVER_URL and CORS_ORIGIN.';
  }

  if (!hasEnteredName) {
    return (
      <main className="name-gate" aria-labelledby="name-gate-title">
        <section className="name-gate-card">
          <div className="name-gate-mark" aria-hidden="true">
            <Palette size={22} />
            <span />
          </div>
          <p className="eyebrow eyebrow--muted">WELCOME TO DOODLE CLUB</p>
          <h1 id="name-gate-title">First, what should we call you?</h1>
          <p className="name-gate-copy">
            Pick a name for your seat at the table. Your masterpiece can wait.
          </p>
          <div className="avatar-picker" role="group" aria-label="Choose your doodle avatar">
            <div className="avatar-preview" key={selectedAvatar.id}>
              <img src={selectedAvatar.image} alt="" />
              <span>YOUR DOODLE</span>
            </div>
            <div className="avatar-picker-controls">
              <p className="avatar-picker-label">PICK YOUR DOODLE</p>
              <strong>{selectedAvatar.name}</strong>
              <p>Choose a little character for your seat.</p>
              <div className="avatar-options">
                {avatarOptions.map((avatar) => (
                  <button
                    className={`avatar-option${avatar.id === selectedAvatarId ? ' avatar-option--selected' : ''}`}
                    type="button"
                    key={avatar.id}
                    aria-label={`Choose ${avatar.name}`}
                    aria-pressed={avatar.id === selectedAvatarId}
                    onClick={() => setSelectedAvatarId(avatar.id)}
                  >
                    <img src={avatar.image} alt="" />
                  </button>
                ))}
              </div>
            </div>
          </div>
          <form className="name-gate-form" onSubmit={continueToPlay}>
            <label htmlFor="player-name">YOUR NAME</label>
            <input
              id="player-name"
              maxLength={24}
              autoComplete="nickname"
              value={playerName}
              onChange={(event) => onPlayerNameChange(event.target.value)}
              placeholder="e.g. Doodlebug"
              required
            />
            <button
              className="button button--primary button--wide"
              disabled={!playerName.trim()}
              type="submit"
            >
              Let&apos;s play
              <ArrowRight size={17} />
            </button>
          </form>
          <p className="name-gate-footnote">
            Press Enter or tap the button to continue.
          </p>
        </section>
      </main>
    );
  }

  return (
    <main className="home-page home-page--revealed">
      <section className="hero-panel" aria-labelledby="hero-title">
        <div className="hero-copy">
          <div className="eyebrow"><Sparkles size={15} /> THE PARTY GAME FOR YOUR GROUP CHAT</div>
          <h1 id="hero-title">
            A little art.
            <br />
            <span>A lot of</span> <em>guessing.</em>
          </h1>
          <p>
            Pick a word, make a masterpiece-ish, and see who gets it before the
            timer does.
          </p>
          <div className="hero-proof">
            <span><span className="proof-dot proof-dot--coral" /> No downloads</span>
            <span><span className="proof-dot proof-dot--lime" /> Just your people</span>
            <span><span className="proof-dot proof-dot--blue" /> All skill levels</span>
          </div>
        </div>
        <div className="hero-art" aria-hidden="true">
          <div className="art-tape" />
          <div className="art-note art-note--one"><span>hmm...</span><ArrowDownRight size={20} /></div>
          <div className="art-note art-note--two"><ArrowUpRight size={22} /><span>it&apos;s a dog?</span></div>
          <div className="art-canvas">
            <svg viewBox="0 0 400 270" role="presentation">
              <path className="art-line art-line--purple" d="M92 174c20-54 57-68 100-53 28 10 43 33 51 58l54 5c20 2 28 18 18 33l-20 23H120c-28 0-40-26-28-66Z" />
              <path className="art-line art-line--purple" d="M162 119c-5-27 4-49 25-64m-4 2c18 9 29 24 31 44" />
              <path className="art-line art-line--coral" d="M253 151c15-24 34-32 58-26m-3 3c-7 11-11 24-11 39" />
              <circle cx="130" cy="174" r="5" className="art-dot" />
              <circle cx="307" cy="74" r="5" className="art-dot art-dot--coral" />
              <path className="art-line art-line--blue" d="m76 80 10-18 10 18m-10-18v38m220 132 9-16 9 16m-9-16v33" />
              <path className="art-line art-line--lime" d="m332 132 6 11 13 2-9 9 2 13-12-6-12 6 2-13-9-9 13-2 6-11Z" />
              <path className="art-line art-line--coral" d="M66 223c12-10 24-10 36 0s24 10 36 0" />
            </svg>
            <span className="canvas-caption">museum of almost-famous art</span>
          </div>
          <div className="art-sticker"><Palette size={18} /><span>draw<br />your way</span></div>
        </div>
        <div className="hero-index">01 / PLAY TOGETHER</div>
      </section>

      <section className="entry-section" aria-labelledby="entry-heading">
        <div className="section-heading">
          <div>
            <p className="eyebrow eyebrow--muted">THE TABLE IS YOURS</p>
            <h2 id="entry-heading" ref={entryHeadingRef} tabIndex={-1}>
              How do you want to play?
            </h2>
          </div>
          <div className="player-identity">
            <img src={selectedAvatar.image} alt="" />
            <span>PLAYING AS</span>
            <strong>{playerName.trim()}</strong>
            <button className="text-button" type="button" onClick={editName}>
              Change
            </button>
          </div>
        </div>

        <div className="entry-grid">
          <form className="entry-card create-card" onSubmit={createRoom}>
            <div className="card-kicker"><span className="step-number">01</span> HOST A ROOM</div>
            <div className="entry-card-title">
              <div>
                <h3>Bring your crew.</h3>
                <p>Make the rules. Send the invite.</p>
              </div>
              <span className="entry-icon entry-icon--sun"><UsersRound size={21} /></span>
            </div>

            <details className="settings-details">
              <summary>Make it your kind of game <span>+ room settings</span></summary>
              <div className="settings-grid">
                <label>
                  Players <strong>{settings.maxPlayers}</strong>
                  <input
                    type="range"
                    min="2"
                    max="20"
                    value={settings.maxPlayers}
                    onChange={(event) => setSetting('maxPlayers', Number(event.target.value))}
                  />
                </label>
                <label>
                  Rounds <strong>{settings.rounds}</strong>
                  <input
                    type="range"
                    min="2"
                    max="10"
                    value={settings.rounds}
                    onChange={(event) => setSetting('rounds', Number(event.target.value))}
                  />
                </label>
                <label>
                  Draw time
                  <select
                    value={settings.drawTime}
                    onChange={(event) => setSetting('drawTime', Number(event.target.value))}
                  >
                    <option value="30">30 seconds</option>
                    <option value="60">60 seconds</option>
                    <option value="80">80 seconds</option>
                    <option value="120">120 seconds</option>
                    <option value="180">180 seconds</option>
                    <option value="240">240 seconds</option>
                  </select>
                </label>
                <label>
                  Word choices
                  <select
                    value={settings.wordCount}
                    onChange={(event) => setSetting('wordCount', Number(event.target.value))}
                  >
                    {[1, 2, 3, 4, 5].map((count) => (
                      <option key={count} value={count}>{count} choices</option>
                    ))}
                  </select>
                </label>
                <label>
                  Hints
                  <select
                    value={settings.hints}
                    onChange={(event) => setSetting('hints', Number(event.target.value))}
                  >
                    {[0, 1, 2, 3, 4, 5].map((count) => (
                      <option key={count} value={count}>
                        {count === 0 ? 'Off' : `${count} hints`}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Word mode
                  <select
                    value={settings.wordMode}
                    onChange={(event) =>
                      setSetting(
                        'wordMode',
                        event.target.value as RoomSettings['wordMode'],
                      )
                    }
                  >
                    <option value="normal">Normal</option>
                    <option value="hidden">Hidden</option>
                    <option value="combination">Combination</option>
                  </select>
                </label>
                <label className="privacy-toggle">
                  <input
                    type="checkbox"
                    checked={settings.isPrivate}
                    onChange={(event) => {
                      const isPrivate = event.target.checked;
                      setSettings((current) => ({
                        ...current,
                        isPrivate,
                        allowSpectators: isPrivate
                          ? false
                          : current.allowSpectators,
                      }));
                    }}
                  />
                  <LockKeyhole size={15} />
                  Private invite room
                </label>
                <label
                  className={`spectator-toggle${settings.isPrivate ? ' spectator-toggle--disabled' : ''}`}
                >
                  <input
                    type="checkbox"
                    checked={settings.allowSpectators}
                    disabled={settings.isPrivate}
                    onChange={(event) =>
                      setSetting('allowSpectators', event.target.checked)
                    }
                  />
                  <Eye size={15} />
                  Allow public spectators
                  <span>
                    {settings.isPrivate
                      ? 'Unavailable for private rooms'
                      : 'Anyone can watch once the game starts'}
                  </span>
                </label>
              </div>
            </details>

            <button className="button button--primary button--wide" disabled={!canPlay} type="submit">
              {pendingAction === 'create' ? 'Setting up your room…' : 'Create a room'}
              <ArrowRight size={17} />
            </button>
            {playDisabledReason && (
              <p
                className="button-hint"
                role={connection === 'offline' ? 'alert' : 'status'}
              >
                {playDisabledReason}
              </p>
            )}
          </form>

          <div className="entry-card join-card">
            <div className="card-kicker"><span className="step-number step-number--blue">02</span> JOIN THE FUN</div>
            <div className="entry-card-title">
              <div>
                <h3>Got a room code?</h3>
                <p>Your friends are saving you a seat.</p>
              </div>
              <span className="entry-icon entry-icon--blue"><DoorOpen size={21} /></span>
            </div>
            <form
              className="join-form"
              onSubmit={(event) => {
                event.preventDefault();
                void joinRoom();
              }}
            >
              <label htmlFor="room-code">ROOM CODE</label>
              <div className="code-input-wrap">
                <input
                  id="room-code"
                  autoCapitalize="characters"
                  maxLength={6}
                  value={joinCode}
                  onChange={(event) => setJoinCode(event.target.value.toUpperCase())}
                  placeholder="E.G. A7K2LM"
                />
                <button
                  className="icon-button"
                  type="submit"
                  aria-label="Join room"
                  disabled={!canPlay || joinCode.trim().length !== 6}
                >
                  <ArrowRight size={19} />
                </button>
              </div>
              <button
                className="text-button"
                type="button"
                onClick={() => document.getElementById('open-rooms')?.scrollIntoView({ behavior: 'smooth' })}
              >
                Or find an open room <ArrowDownRight size={14} />
              </button>
            </form>
          </div>
        </div>
        {actionError && <p className="inline-error" role="alert">{actionError}</p>}
      </section>

      <section className="rooms-section" id="open-rooms" aria-labelledby="rooms-heading">
        <div className="rooms-heading">
          <div>
            <p className="eyebrow eyebrow--muted">OPEN TABLES</p>
            <h2 id="rooms-heading">Hop into a room</h2>
          </div>
          <button className="refresh-button" type="button" onClick={onRefreshRooms} disabled={roomsLoading}>
            <RefreshCw size={15} className={roomsLoading ? 'spin' : ''} />
            Refresh
          </button>
        </div>
        {roomsError ? (
          <div className="rooms-empty rooms-empty--error">
            <p>{roomsError}</p>
            <button className="text-button" type="button" onClick={onRefreshRooms}>Try again <ArrowRight size={14} /></button>
          </div>
        ) : roomsLoading && rooms.length === 0 ? (
          <div className="rooms-empty"><span className="loading-dot" /> Looking for open rooms…</div>
        ) : rooms.length === 0 ? (
          <div className="rooms-empty">
            <span className="empty-spark"><Sparkles size={18} /></span>
            <div><strong>All quiet for now.</strong><p>Start a room and be the first to play.</p></div>
          </div>
        ) : (
          <div className="room-list">
            {rooms.slice(0, 6).map((room) => (
              <article className="room-row" key={room.id}>
                <div className="room-code-badge">{room.id.slice(0, 2)}</div>
                <div className="room-row-main">
                  <strong>Room {room.id}</strong>
                  <span><UsersRound size={13} /> {room.playerCount}/{room.maxPlayers} players</span>
                </div>
                <div className="room-meta">
                  {room.canSpectate && <span className="room-live-badge">LIVE GAME</span>}
                  <span><Clock3 size={13} /> {room.settings.drawTime}s</span>
                  <span>{room.settings.rounds} rounds</span>
                </div>
                <button
                  className="room-join-button"
                  type="button"
                  disabled={!canPlay}
                  onClick={() =>
                    void (room.canSpectate
                      ? spectateRoom(room.id)
                      : joinRoom(room.id))
                  }
                >
                  {room.canSpectate ? 'Watch game' : 'Join'}
                  {room.canSpectate ? <Eye size={14} /> : <ArrowUpRight size={14} />}
                </button>
              </article>
            ))}
          </div>
        )}
      </section>
      <footer className="home-footer">
        <span><Palette size={15} /> doodle club</span>
        <span>Good drawings not required.</span>
      </footer>
    </main>
  );
}
