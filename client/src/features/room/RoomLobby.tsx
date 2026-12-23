import { useState } from 'react';
import {
  ArrowLeft,
  Check,
  Clipboard,
  Crown,
  LockKeyhole,
  Play,
  Settings2,
  Sparkles,
  UsersRound,
} from 'lucide-react';
import type {
  PlayerReport,
  ReportReason,
  RoomData,
  VoteKickState,
} from '../../types/game';
import { VsScreen } from './VsScreen';

interface RoomLobbyProps {
  room: RoomData;
  playerId: string;
  onStartGame: () => Promise<void>;
  onOpenVsScreen: () => Promise<void>;
  onCloseVsScreen: () => Promise<void>;
  onKickPlayer: (targetPlayerId: string) => Promise<void>;
  onBanPlayer: (targetPlayerId: string) => Promise<void>;
  onReportPlayer: (
    targetPlayerId: string,
    reason: ReportReason,
  ) => Promise<void>;
  onGetRoomReports: () => Promise<PlayerReport[]>;
  onVoteKickPlayer: (targetPlayerId: string) => Promise<unknown>;
  reports: PlayerReport[];
  voteKickStates: VoteKickState[];
  onLeaveRoom: () => void;
}

const avatarColors = ['lavender', 'coral', 'mint', 'sunshine', 'blue'];

export function RoomLobby({
  room,
  playerId,
  onStartGame,
  onOpenVsScreen,
  onCloseVsScreen,
  onKickPlayer,
  onBanPlayer,
  onReportPlayer,
  onGetRoomReports,
  onVoteKickPlayer,
  reports,
  voteKickStates,
  onLeaveRoom,
}: RoomLobbyProps) {
  const [copied, setCopied] = useState(false);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isHost = room.hostId === playerId;
  const canStart = isHost && room.players.length >= 2 && !starting;

  async function copyInvite() {
    const inviteUrl = new URL(window.location.href);
    inviteUrl.searchParams.set('room', room.id);
    try {
      await navigator.clipboard.writeText(inviteUrl.toString());
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2_000);
    } catch {
      setError('Could not copy the invite link. You can share the room code instead.');
    }
  }

  async function reviewLineup() {
    setStarting(true);
    setError(null);
    try {
      await onOpenVsScreen();
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : 'Could not open the player lineup.',
      );
    } finally {
      setStarting(false);
    }
  }

  return (
    <main className="lobby-page">
      <button className="back-link" type="button" onClick={onLeaveRoom}>
        <ArrowLeft size={16} /> Leave this room
      </button>
      <section className="lobby-hero">
        <div>
          <p className="eyebrow"><span className="live-dot" /> THE LOBBY IS OPEN</p>
          <h1>Get your people<br /><em>in the room.</em></h1>
          <p className="lobby-intro">
            {isHost
              ? 'You’re hosting. Bring in a friend, then kick things off.'
              : 'You made it. Invite a friend while the host gets things ready.'}
          </p>
        </div>
        <div className="room-ticket">
          <span className="ticket-label">ROOM CODE</span>
          <strong>{room.id}</strong>
          <button type="button" onClick={() => void copyInvite()}>
            {copied ? <Check size={15} /> : <Clipboard size={15} />}
            {copied ? 'Copied!' : 'Copy invite'}
          </button>
          <div className="ticket-confetti" aria-hidden="true"><i /><i /><i /></div>
        </div>
      </section>

      <div className="lobby-grid">
        <section className="lobby-card players-card" aria-labelledby="players-title">
          <div className="lobby-card-heading">
            <div>
              <p className="eyebrow eyebrow--muted">THE GUEST LIST</p>
              <h2 id="players-title">Players <span className="player-count">{room.players.length}/{room.settings.maxPlayers}</span></h2>
            </div>
            <span className="online-count"><span className="live-dot" /> {room.players.length} here now</span>
          </div>
          <div className="players-grid">
            {room.players.map((player, index) => (
              <article className={`player-tile player-tile--${avatarColors[index % avatarColors.length]}`} key={player.id}>
                <div className="player-avatar">
                  {player.name.trim().slice(0, 1).toUpperCase()}
                  {player.isHost && <span className="host-crown"><Crown size={13} fill="currentColor" /></span>}
                </div>
                <div className="player-tile-copy">
                  <strong>{player.name}{player.id === playerId ? ' (you)' : ''}</strong>
                  <span>{player.isHost ? 'Room host' : 'Ready to doodle'}</span>
                </div>
                <span className="ready-mark" aria-label="Connected"><Check size={13} /></span>
              </article>
            ))}
            {Array.from(
              { length: Math.max(0, Math.min(4, room.settings.maxPlayers - room.players.length)) },
              (_, index) => (
                <div className="player-tile player-tile--empty" key={`empty-${index}`}>
                  <div className="player-avatar"><UsersRound size={18} /></div>
                  <div className="player-tile-copy"><strong>Open seat</strong><span>Invite a friend</span></div>
                </div>
              ),
            )}
          </div>
          <div className="lobby-player-footer">
            <Sparkles size={16} />
            <span>{room.players.length < 2 ? 'You need one more player to start.' : 'The more, the messier. Perfect.'}</span>
          </div>
        </section>

        <aside className="lobby-card settings-card">
          <div className="lobby-card-heading">
            <div>
              <p className="eyebrow eyebrow--muted">TODAY’S HOUSE RULES</p>
              <h2><Settings2 size={20} /> Game setup</h2>
            </div>
            {room.settings.isPrivate && <span className="private-badge"><LockKeyhole size={13} /> Private</span>}
          </div>
          <dl className="settings-summary">
            <div><dt>Rounds</dt><dd>{room.settings.rounds}</dd></div>
            <div><dt>Draw time</dt><dd>{room.settings.drawTime}s</dd></div>
            <div><dt>Word choices</dt><dd>{room.settings.wordCount}</dd></div>
            <div><dt>Hints</dt><dd>{room.settings.hints === 0 ? 'Off' : room.settings.hints}</dd></div>
            <div><dt>Word mode</dt><dd className="capitalize">{room.settings.wordMode}</dd></div>
            <div><dt>Room size</dt><dd>{room.settings.maxPlayers} players</dd></div>
            <div><dt>Spectators</dt><dd>{room.settings.allowSpectators ? 'Allowed' : 'Off'}</dd></div>
          </dl>
          <div className="lobby-tip">
            <span className="tip-mark">!</span>
            <p>Good art is optional. <strong>Confidence is not.</strong></p>
          </div>
          {error && <p className="inline-error" role="alert">{error}</p>}
          <button className="button button--primary button--wide lobby-start" type="button" onClick={() => void reviewLineup()} disabled={!canStart}>
            {starting ? 'Getting the lineup ready…' : isHost ? 'Start game' : 'Waiting for the host'}
            <Play size={16} fill="currentColor" />
          </button>
          {!isHost && <p className="button-hint">Only the host can start the game.</p>}
        </aside>
      </div>
      {room.vsScreenOpen && (
        <VsScreen
          room={room}
          playerId={playerId}
          voteKickStates={voteKickStates}
          reports={reports}
          onGetRoomReports={onGetRoomReports}
          onClose={onCloseVsScreen}
          onStartGame={onStartGame}
          onKickPlayer={onKickPlayer}
          onBanPlayer={onBanPlayer}
          onReportPlayer={onReportPlayer}
          onVoteKickPlayer={onVoteKickPlayer}
        />
      )}
    </main>
  );
}
