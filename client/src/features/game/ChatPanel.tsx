import { useEffect, useRef, useState, type FormEvent } from 'react';
import { MessageCircle, Send, Sparkles } from 'lucide-react';
import type { ChatMessage } from '../../types/game';

interface ChatPanelProps {
  messages: ChatMessage[];
  canGuess: boolean;
  canChat: boolean;
  onGuess: (text: string) => Promise<void>;
  onChat: (text: string) => Promise<void>;
}

export function ChatPanel({
  messages,
  canGuess,
  canChat,
  onGuess,
  onChat,
}: ChatPanelProps) {
  const [mode, setMode] = useState<'guess' | 'chat'>(canGuess ? 'guess' : 'chat');
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const activeMode = !canGuess && mode === 'guess' ? 'chat' : mode;

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [messages]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const message = text.trim();
    if (!message || sending) return;
    setSending(true);
    setError(null);
    try {
      await (activeMode === 'guess' ? onGuess(message) : onChat(message));
      setText('');
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : 'Message could not be sent.',
      );
    } finally {
      setSending(false);
    }
  }

  const inputEnabled = activeMode === 'guess' ? canGuess : canChat;

  return (
    <section className="chat-panel" aria-label="Room chat and guesses">
      <div className="chat-heading">
        <div>
          <span className="chat-heading-icon"><MessageCircle size={16} /></span>
          <h2>Chatterbox</h2>
        </div>
        <span className="chat-live"><i /> LIVE</span>
      </div>
      <div className="chat-tabs" role="tablist" aria-label="Message type">
        <button
          type="button"
          role="tab"
          aria-selected={activeMode === 'guess'}
          className={activeMode === 'guess' ? 'chat-tab chat-tab--active' : 'chat-tab'}
          disabled={!canGuess}
          onClick={() => setMode('guess')}
        >
          Guess
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeMode === 'chat'}
          className={activeMode === 'chat' ? 'chat-tab chat-tab--active' : 'chat-tab'}
          onClick={() => setMode('chat')}
        >
          Chat
        </button>
      </div>
      <div className="chat-messages" aria-live="polite" aria-relevant="additions">
        {messages.length === 0 ? (
          <div className="chat-empty">
            <span><Sparkles size={17} /></span>
            <p>It&apos;s quiet in here.<br /><strong>Break the ice.</strong></p>
          </div>
        ) : (
          messages.map((message) => (
            <article
              className={`chat-message chat-message--${message.kind}`}
              key={message.id}
            >
              {message.kind === 'correct' ? (
                <div className="chat-correct">
                  <span><Sparkles size={15} /></span>
                  <div><strong>{message.text}</strong><small>+{message.points ?? 0} points</small></div>
                </div>
              ) : message.kind === 'system' ? (
                <p className="chat-system">{message.text}</p>
              ) : (
                <>
                  <span className="chat-author">{message.playerName}</span>
                  <p>{message.text}</p>
                </>
              )}
            </article>
          ))
        )}
        <div ref={endRef} />
      </div>
      <form className="chat-compose" onSubmit={(event) => void submit(event)}>
        {error && <p className="chat-error" role="alert">{error}</p>}
        <label className="sr-only" htmlFor="chat-input">
          {activeMode === 'guess' ? 'Type your guess' : 'Write a chat message'}
        </label>
        <div className="chat-input-row">
          <input
            id="chat-input"
            maxLength={160}
            value={text}
            onChange={(event) => setText(event.target.value)}
            placeholder={
              !inputEnabled
                ? 'You’re drawing this round'
                : activeMode === 'guess'
                  ? 'Type your guess…'
                  : 'Say something nice…'
            }
            disabled={!inputEnabled || sending}
          />
          <button
            className="chat-send"
            type="submit"
            aria-label={activeMode === 'guess' ? 'Send guess' : 'Send message'}
            disabled={!inputEnabled || !text.trim() || sending}
          >
            <Send size={16} />
          </button>
        </div>
        <div className="chat-compose-footer">
          <span>{activeMode === 'guess' ? 'Fastest guess gets the most points' : 'Keep it kind, keep it fun'}</span>
          <span>{text.length}/160</span>
        </div>
      </form>
    </section>
  );
}
