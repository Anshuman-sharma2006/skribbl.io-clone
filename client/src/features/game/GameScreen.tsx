import { useMemo, useState, type CSSProperties } from 'react';
import {
  Check,
  Clock3,
  Crown,
  Eraser,
  Flame,
  Lightbulb,
  RotateCcw,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { ChatPanel } from './ChatPanel';
import { DrawingCanvas } from './DrawingCanvas';
import type {
  ChatMessage,
  DrawingAction,
  PublicGameState,
  RoomData,
  RoundEndData,
  GameOverData,
} from '../../types/game';

interface GameScreenProps {
  room: RoomData;
  playerId: string;
  gameState: PublicGameState | null;
  wordOptions: string[];
  secretWord: string | null;
  roundEnd: RoundEndData | null;
  gameOver: GameOverData | null;
  messages: ChatMessage[];
  drawingActions: DrawingAction[];
  remainingSeconds: number | null;
  onChooseWord: (word: string) => Promise<void>;
  onGuess: (text: string) => Promise<void>;
  onChat: (text: string) => Promise<void>;
  onDrawStart: (
    payload: {
      x: number;
      y: number;
      color: string;
      size: number;
      strokeId: string;
    },
  ) => void;
  onDrawMove: (payload: { x: number; y: number; strokeId: string }) => void;
  onDrawEnd: (strokeId: string) => void;
  onClearCanvas: () => void;
  onUndoStroke: () => void;
}

const colors = [
  { value: '#1e1b2e', label: 'Ink' },
  { value: '#f05b54', label: 'Tomato' },
  { value: '#ffac3d', label: 'Mango' },
  { value: '#f0d44a', label: 'Sunshine' },
  { value: '#68ad83', label: 'Mint' },
  { value: '#4e86d9', label: 'Blue' },
  { value: '#9a6bd6', label: 'Violet' },
  { value: '#ef8cb2', label: 'Pink' },
];

const playerColors = ['lavender', 'coral', 'mint', 'sunshine', 'blue'];

export function GameScreen({
  room,
  playerId,
  gameState,
  wordOptions,
  secretWord,
  roundEnd,
  gameOver,
  messages,
  drawingActions,
  remainingSeconds,
  onChooseWord,
  onGuess,
  onChat,
  onDrawStart,
  onDrawMove,
  onDrawEnd,
  onClearCanvas,
  onUndoStroke,
}: GameScreenProps) {
  const [color, setColor] = useState(colors[0]?.value ?? '#1e1b2e');
  const [brushSize, setBrushSize] = useState(6);
  const [eraser, setEraser] = useState(false);
  const [wordError, setWordError] = useState<string | null>(null);

  const player = room.players.find((entry) => entry.id === playerId);
  const drawer = room.players.find((entry) => entry.id === gameState?.drawerId);
  const isDrawer = gameState?.drawerId === playerId;
  const canDraw =
    gameState?.phase === 'drawing' && isDrawer;
  const canGuess =
    gameState?.phase === 'drawing' && !canDraw && !player?.hasGuessed;
  const remainingTime =
    remainingSeconds ?? gameState?.remainingSeconds ?? 0;
  const sortedPlayers = useMemo(
    () => [...room.players].sort((left, right) => right.score - left.score),
    [room.players],
  );
  const hint = gameState?.hint
    ? gameState.hint
    : gameState?.wordLength
      ? ' _ '.repeat(gameState.wordLength).trim()
      : 'Waiting for the word…';

  async function pickWord(word: string) {
    setWordError(null);
    try {
      await onChooseWord(word);
    } catch (error) {
      setWordError(error instanceof Error ? error.message : 'Could not select that word.');
    }
  }

  return (
    <main className="game-page">
      <section className="game-topline">
        <div className="round-chip">
          <span className="round-chip-mark"><Sparkles size={14} /></span>
          ROUND <strong>{gameState?.round ?? 1}</strong>
          <span className="round-divider">/</span>
          {gameState?.totalRounds ?? room.settings.rounds}
        </div>
        <div className="word-display" aria-live="polite">
          {canDraw && secretWord ? (
            <><span className="word-label">YOUR WORD</span><strong>{secretWord}</strong></>
          ) : gameState?.phase === 'drawing' ? (
            <><span className="word-label">GUESS THE WORD</span><strong className="word-hint">{hint}</strong></>
          ) : (
            <><span className="word-label">NEXT UP</span><strong>{isDrawer ? 'Pick a word' : `${drawer?.name ?? 'The drawer'} is choosing…`}</strong></>
          )}
        </div>
        <div className={`timer-pill${remainingTime <= 10 && remainingTime > 0 ? ' timer-pill--urgent' : ''}`}>
          <Clock3 size={16} />
          <span>{gameState?.phase === 'drawing' ? `${remainingTime}s` : 'Ready?'}</span>
        </div>
      </section>

      <div className="game-layout">
        <section className="board-column" aria-label="Drawing area">
          <div className="board-toolbar">
            <div className="tool-colors" role="group" aria-label="Brush color">
              {colors.map((swatch) => (
                <button
                  type="button"
                  key={swatch.value}
                  className={`color-swatch${color === swatch.value && !eraser ? ' color-swatch--selected' : ''}`}
                  style={{ '--swatch': swatch.value } as CSSProperties}
                  aria-label={`${swatch.label} brush`}
                  aria-pressed={color === swatch.value && !eraser}
                  disabled={!canDraw}
                  onClick={() => {
                    setColor(swatch.value);
                    setEraser(false);
                  }}
                />
              ))}
            </div>
            <div className="toolbar-divider" />
            <label className="brush-size">
              <span>SIZE</span>
              <input
                type="range"
                min="2"
                max="18"
                value={brushSize}
                aria-label="Brush size"
                disabled={!canDraw}
                onChange={(event) => setBrushSize(Number(event.target.value))}
              />
              <i style={{ width: `${Math.min(18, brushSize)}px`, height: `${Math.min(18, brushSize)}px` }} />
            </label>
            <div className="toolbar-divider" />
            <button
              className={`tool-button${eraser ? ' tool-button--active' : ''}`}
              type="button"
              aria-label="Eraser"
              aria-pressed={eraser}
              title="Eraser"
              disabled={!canDraw}
              onClick={() => setEraser((current) => !current)}
            >
              <Eraser size={17} />
            </button>
            <button
              className="tool-button"
              type="button"
              aria-label="Undo last stroke"
              title="Undo last stroke"
              disabled={!canDraw || drawingActions.length === 0}
              onClick={onUndoStroke}
            >
              <RotateCcw size={16} />
            </button>
            <button
              className="tool-button tool-button--danger"
              type="button"
              aria-label="Clear canvas"
              title="Clear canvas"
              disabled={!canDraw}
              onClick={onClearCanvas}
            >
              <Trash2 size={16} />
            </button>
          </div>

          <div className="canvas-frame">
            <DrawingCanvas
              actions={drawingActions}
              canDraw={Boolean(canDraw)}
              color={color}
              size={brushSize}
              eraser={eraser}
              onDrawStart={onDrawStart}
              onDrawMove={onDrawMove}
              onDrawEnd={({ strokeId }) => onDrawEnd(strokeId)}
            />
            {gameState?.phase === 'word_selection' && (
              <div className="canvas-overlay">
                {isDrawer && wordOptions.length > 0 ? (
                  <div className="word-picker">
                    <span className="word-picker-kicker"><Lightbulb size={15} /> CHOOSE YOUR WORD</span>
                    <h2>What are you drawing?</h2>
                    <p>Pick one. The room only sees the blanks.</p>
                    <div className="word-options">
                      {wordOptions.map((word, index) => (
                        <button
                          type="button"
                          className="word-option"
                          key={word}
                          onClick={() => void pickWord(word)}
                        >
                          <span>{String.fromCharCode(65 + index)}</span>{word}
                        </button>
                      ))}
                    </div>
                    {wordError && <p className="inline-error" role="alert">{wordError}</p>}
                  </div>
                ) : (
                  <div className="waiting-card">
                    <span className="waiting-spinner" />
                    <strong>
                      {isDrawer
                        ? 'Getting your word choices…'
                        : `${drawer?.name ?? 'The drawer'} is picking a word`}
                    </strong>
                    <span>Get your guessing brain warmed up.</span>
                  </div>
                )}
              </div>
            )}
            {gameState?.phase === 'drawing' && (
              <div className="canvas-stamp" aria-hidden="true">
                {canDraw ? <><span className="live-dot" /> YOUR TURN</> : <><span className="stamp-dot" /> LIVE DRAWING</>}
              </div>
            )}
          </div>
          <div className="canvas-caption-row">
            <span>{canDraw ? 'Make it bold. Make it weird.' : `${drawer?.name ?? 'The drawer'} is on the easel`}</span>
            <span>{gameState?.phase === 'drawing' ? `${room.settings.hints} hints this round` : 'The room is watching'}</span>
          </div>
        </section>

        <aside className="game-sidebar">
          <section className="score-panel" aria-labelledby="score-heading">
            <div className="sidebar-heading">
              <div>
                <p className="eyebrow eyebrow--muted">THE LEADERBOARD</p>
                <h2 id="score-heading">Scoreboard <Flame size={17} /></h2>
              </div>
              <span className="score-count">{room.players.length} players</span>
            </div>
            <ol className="score-list">
              {sortedPlayers.map((scorePlayer, index) => (
                <li className="score-row" key={scorePlayer.id}>
                  <span className={`rank rank--${index + 1}`}>{index + 1}</span>
                  <span className={`score-avatar score-avatar--${playerColors[index % playerColors.length]}`}>
                    {scorePlayer.name.trim().slice(0, 1).toUpperCase()}
                    {scorePlayer.isHost && <i><Crown size={9} fill="currentColor" /></i>}
                  </span>
                  <span className="score-name">
                    <strong>{scorePlayer.name}{scorePlayer.id === playerId ? ' (you)' : ''}</strong>
                    {scorePlayer.id === gameState?.drawerId && <small>drawing now</small>}
                    {!scorePlayer.hasGuessed && gameState?.phase === 'drawing' && scorePlayer.id !== gameState.drawerId && <small>still guessing</small>}
                    {scorePlayer.hasGuessed && <small className="guessed-label"><Check size={10} /> got it</small>}
                  </span>
                  <strong className="score-value">{scorePlayer.score}</strong>
                </li>
              ))}
            </ol>
          </section>
          <ChatPanel
            key={`${gameState?.round ?? 0}-${Boolean(canGuess)}`}
            messages={messages}
            canGuess={Boolean(canGuess)}
            canChat={Boolean(gameState && gameState.phase !== 'game_over')}
            onGuess={onGuess}
            onChat={onChat}
          />
        </aside>
      </div>

      {roundEnd && !gameOver && (
        <div className="modal-backdrop" role="presentation">
          <section className="result-modal" role="dialog" aria-modal="true" aria-labelledby="round-result-title">
            <span className="result-icon"><Check size={22} /></span>
            <p className="eyebrow eyebrow--muted">ROUND WRAPPED</p>
            <h2 id="round-result-title">The word was <em>{roundEnd.word}</em></h2>
            <p>{roundEnd.reason === 'everyone-guessed' ? 'The whole room got it!' : 'Time’s up — nice try, artists.'}</p>
            <div className="result-leaderboard">
              {roundEnd.scores.slice(0, 3).map((entry, index) => (
                <div key={entry.playerId}><span>{index + 1}</span><strong>{entry.playerName}</strong><b>{entry.score} pts</b></div>
              ))}
            </div>
            <span className="result-next">Next round is getting ready…</span>
          </section>
        </div>
      )}

      {gameOver && (
        <div className="modal-backdrop" role="presentation">
          <section className="result-modal result-modal--winner" role="dialog" aria-modal="true" aria-labelledby="game-over-title">
            <span className="result-icon result-icon--gold"><Crown size={22} fill="currentColor" /></span>
            <p className="eyebrow eyebrow--muted">THAT’S A WRAP</p>
            <h2 id="game-over-title">{gameOver.winner?.playerName ?? 'Everyone'} <em>takes the crown!</em></h2>
            <p>Thanks for making questionable art with us.</p>
            <div className="result-leaderboard">
              {gameOver.leaderboard.map((entry, index) => (
                <div key={entry.playerId}><span>{index + 1}</span><strong>{entry.playerName}</strong><b>{entry.score} pts</b></div>
              ))}
            </div>
          </section>
        </div>
      )}
    </main>
  );
}
