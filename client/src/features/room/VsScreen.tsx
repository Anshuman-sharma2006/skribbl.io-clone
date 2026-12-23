import { useEffect, useState, type CSSProperties, type FormEvent } from 'react';
import {
  ArrowLeft,
  Ban,
  Flag,
  ShieldAlert,
  Sparkles,
  Swords,
  UserRoundX,
  Vote,
  X,
} from 'lucide-react';
import type {
  PlayerReport,
  PublicPlayer,
  ReportReason,
  RoomData,
  VoteKickState,
} from '../../types/game';
import chillFrogAvatar from '../../assets/chill_frog_avatar.jpeg';
import neonGhostAvatar from '../../assets/neon_ghost_avatar.jpeg';
import painterCatAvatar from '../../assets/painter_cat_avatar.jpeg';
import pixelRobotAvatar from '../../assets/pixel_robot_avatar.jpeg';
import sketchFoxAvatar from '../../assets/sketch_fox_avatar.jpeg';

interface VsScreenProps {
  room: RoomData;
  playerId: string;
  voteKickStates: VoteKickState[];
  reports: PlayerReport[];
  onGetRoomReports: () => Promise<PlayerReport[]>;
  onClose: () => Promise<void>;
  onStartGame: () => Promise<void>;
  onKickPlayer: (targetPlayerId: string) => Promise<void>;
  onBanPlayer: (targetPlayerId: string) => Promise<void>;
  onReportPlayer: (
    targetPlayerId: string,
    reason: ReportReason,
  ) => Promise<void>;
  onVoteKickPlayer: (targetPlayerId: string) => Promise<unknown>;
}

const reportReasons: Array<{ value: ReportReason; label: string }> = [
  { value: 'harassment', label: 'Harassment or bullying' },
  { value: 'offensive-name', label: 'Offensive player name' },
  { value: 'spam', label: 'Spam or disruptive behavior' },
  { value: 'cheating', label: 'Cheating' },
  { value: 'other', label: 'Something else' },
];

const avatarImages = {
  frog: chillFrogAvatar,
  cat: painterCatAvatar,
  fox: sketchFoxAvatar,
  robot: pixelRobotAvatar,
  ghost: neonGhostAvatar,
};

type ConfirmAction = {
  kind: 'kick' | 'ban';
  player: PublicPlayer;
};

function getErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'That action could not be completed.';
}

export function VsScreen({
  room,
  playerId,
  voteKickStates,
  reports,
  onGetRoomReports,
  onClose,
  onStartGame,
  onKickPlayer,
  onBanPlayer,
  onReportPlayer,
  onVoteKickPlayer,
}: VsScreenProps) {
  const [confirmAction, setConfirmAction] = useState<ConfirmAction | null>(null);
  const [reportTarget, setReportTarget] = useState<string | null>(null);
  const [reportReason, setReportReason] = useState<ReportReason | ''>('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const isHost = room.hostId === playerId;
  const currentPlayer = room.players.find((player) => player.id === playerId);

  useEffect(() => {
    if (!isHost) return;
    void onGetRoomReports().catch((loadError: unknown) => {
      setError(getErrorMessage(loadError));
    });
  }, [isHost, onGetRoomReports]);

  async function runAction(action: () => Promise<void>, successMessage: string) {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await action();
      setConfirmAction(null);
      setReportTarget(null);
      setReportReason('');
      setNotice(successMessage);
    } catch (actionError) {
      setError(getErrorMessage(actionError));
    } finally {
      setBusy(false);
    }
  }

  async function submitReport(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!reportTarget || !reportReason) return;
    await runAction(
      () => onReportPlayer(reportTarget, reportReason),
      'Thanks. Your report was sent privately to the host.',
    );
  }

  async function startGame() {
    setStarting(true);
    setError(null);
    try {
      await onStartGame();
    } catch (startError) {
      setError(getErrorMessage(startError));
      setStarting(false);
    }
  }

  async function closeScreen() {
    setBusy(true);
    setError(null);
    try {
      await onClose();
    } catch (closeError) {
      setError(getErrorMessage(closeError));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="vs-screen-backdrop">
      <main className="vs-screen" aria-labelledby="vs-screen-title">
        <header className="vs-screen-header">
          <div>
            <p className="eyebrow"><Sparkles size={14} /> THE LINEUP IS SET</p>
            <h1 id="vs-screen-title">It&apos;s doodle <em>versus</em> doodle.</h1>
            <p>Meet the artists before the first masterpiece begins.</p>
          </div>
          <div className="vs-screen-mark" aria-hidden="true">
            <Swords size={23} />
            <span>VS</span>
          </div>
        </header>

        <div className="vs-screen-roomline">
          <span>ROOM {room.id}</span>
          <span>{room.players.length} / {room.settings.maxPlayers} PLAYERS</span>
          {currentPlayer && <span>YOU&apos;RE {currentPlayer.name}</span>}
        </div>

        <section className="vs-player-list" aria-label="Player lineup">
          {room.players.map((player, index) => {
            const voteState = voteKickStates.find(
              (entry) => entry.targetPlayerId === player.id,
            );
            const canModerate = isHost && player.id !== playerId && !player.isHost;
            const canVote =
              player.id !== playerId &&
              !player.isHost &&
              voteState !== undefined;
            const isSelf = player.id === playerId;

            return (
              <article
                className={`vs-player-card${isSelf ? ' vs-player-card--self' : ''}`}
                key={player.id}
                style={{ animationDelay: `${Math.min(index, 7) * 120}ms` } as CSSProperties}
              >
                <div className="vs-player-avatar">
                  <img src={avatarImages[player.avatarId]} alt="" />
                  {player.isHost && <span className="vs-host-badge"><Sparkles size={11} /> HOST</span>}
                </div>
                <div className="vs-player-details">
                  <strong>{player.name}{isSelf ? ' (you)' : ''}</strong>
                  <span>{player.isHost ? 'Room host' : 'Ready to doodle'}</span>
                </div>
                <div className="vs-player-actions">
                  {canModerate && (
                    <>
                      <button
                        type="button"
                        className="vs-action vs-action--kick"
                        onClick={() => setConfirmAction({ kind: 'kick', player })}
                        disabled={busy}
                        aria-label={`Kick ${player.name}`}
                      >
                        <UserRoundX size={14} /> Kick
                      </button>
                      <button
                        type="button"
                        className="vs-action vs-action--ban"
                        onClick={() => setConfirmAction({ kind: 'ban', player })}
                        disabled={busy}
                        aria-label={`Ban ${player.name}`}
                      >
                        <Ban size={14} /> Ban
                      </button>
                    </>
                  )}
                  {!isSelf && (
                    <button
                      type="button"
                      className="vs-action vs-action--report"
                      onClick={() => {
                        setReportTarget((target) =>
                          target === player.id ? null : player.id,
                        );
                        setReportReason('');
                        setError(null);
                        setNotice(null);
                      }}
                      disabled={busy}
                      aria-expanded={reportTarget === player.id}
                      aria-label={`Report ${player.name}`}
                    >
                      <Flag size={14} /> Report
                    </button>
                  )}
                  {canVote && (
                    <button
                      type="button"
                      className="vs-action vs-action--vote"
                      onClick={() =>
                        void runAction(
                          () => onVoteKickPlayer(player.id).then(() => undefined),
                          `Your vote for ${player.name} was counted.`,
                        )
                      }
                      disabled={busy}
                      aria-label={`Vote to kick ${player.name}`}
                    >
                      <Vote size={14} /> Vote {voteState.votes}/{voteState.votesNeeded}
                    </button>
                  )}
                  {isHost && !player.isHost && voteState && (
                    <span className="vs-vote-count">
                      {voteState.votes}/{voteState.votesNeeded} votes
                    </span>
                  )}
                </div>
                {reportTarget === player.id && (
                  <form className="vs-report-form" onSubmit={(event) => void submitReport(event)}>
                    <label htmlFor={`report-reason-${player.id}`}>Why are you reporting {player.name}?</label>
                    <div>
                      <select
                        id={`report-reason-${player.id}`}
                        value={reportReason}
                        onChange={(event) =>
                          setReportReason(event.target.value as ReportReason | '')
                        }
                        required
                      >
                        <option value="" disabled>Choose a reason</option>
                        {reportReasons.map((reason) => (
                          <option key={reason.value} value={reason.value}>{reason.label}</option>
                        ))}
                      </select>
                      <button className="vs-action vs-action--submit" type="submit" disabled={busy || !reportReason}>
                        Send report
                      </button>
                    </div>
                  </form>
                )}
              </article>
            );
          })}
        </section>

        {isHost && (
          <section className="vs-report-inbox" aria-labelledby="vs-reports-title">
            <div className="vs-report-inbox-heading">
              <span><ShieldAlert size={16} /> HOST INBOX</span>
              <strong id="vs-reports-title">{reports.length} private {reports.length === 1 ? 'report' : 'reports'}</strong>
            </div>
            {reports.length > 0 ? (
              <ul>
                {reports.map((report) => (
                  <li key={report.id}>
                    <span><strong>{report.targetPlayerName}</strong> — {reportReasons.find((reason) => reason.value === report.reason)?.label}</span>
                    <small>Reported by {report.reporterName}</small>
                  </li>
                ))}
              </ul>
            ) : (
              <p>Reports sent by players appear here, visible only to you.</p>
            )}
          </section>
        )}

        {notice && <p className="vs-notice" role="status">{notice}</p>}
        {error && <p className="vs-error" role="alert">{error}</p>}

        <footer className="vs-screen-footer">
          {isHost ? (
            <>
              <button type="button" className="vs-back-button" onClick={() => void closeScreen()} disabled={busy || starting}>
                <ArrowLeft size={16} /> Back to lobby
              </button>
              <button
                type="button"
                className="button button--primary vs-start-button"
                onClick={() => void startGame()}
                disabled={room.players.length < 2 || busy || starting}
              >
                {starting ? 'Setting up the easels…' : 'Begin the game'}
                <Swords size={17} />
              </button>
            </>
          ) : (
            <p className="vs-waiting"><span className="live-dot" /> The host is reviewing the lineup.</p>
          )}
        </footer>

        {confirmAction && (
          <div className="vs-confirm-backdrop" role="presentation">
            <section className="vs-confirm-dialog" role="alertdialog" aria-modal="true" aria-labelledby="vs-confirm-title">
              <button
                type="button"
                className="vs-confirm-close"
                aria-label="Cancel"
                onClick={() => setConfirmAction(null)}
              >
                <X size={17} />
              </button>
              <span className={confirmAction.kind === 'ban' ? 'vs-confirm-icon vs-confirm-icon--ban' : 'vs-confirm-icon'}>
                {confirmAction.kind === 'ban' ? <Ban size={20} /> : <UserRoundX size={20} />}
              </span>
              <h2 id="vs-confirm-title">
                {confirmAction.kind === 'ban' ? 'Ban' : 'Kick'} {confirmAction.player.name}?
              </h2>
              <p>
                {confirmAction.kind === 'ban'
                  ? 'They will be removed, and this name will be blocked from rejoining while the room exists.'
                  : 'They will be removed from this room, but can rejoin later.'}
              </p>
              <div>
                <button type="button" className="vs-back-button" onClick={() => setConfirmAction(null)} disabled={busy}>Cancel</button>
                <button
                  type="button"
                  className={confirmAction.kind === 'ban' ? 'vs-confirm-submit vs-confirm-submit--ban' : 'vs-confirm-submit'}
                  onClick={() => void runAction(
                    () => confirmAction.kind === 'ban'
                      ? onBanPlayer(confirmAction.player.id)
                      : onKickPlayer(confirmAction.player.id),
                    `${confirmAction.player.name} was ${confirmAction.kind === 'ban' ? 'banned' : 'removed'} from the room.`,
                  )}
                  disabled={busy}
                >
                  {confirmAction.kind === 'ban' ? 'Ban player' : 'Kick player'}
                </button>
              </div>
            </section>
          </div>
        )}
      </main>
    </div>
  );
}
