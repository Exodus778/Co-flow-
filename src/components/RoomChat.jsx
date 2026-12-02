/**
 * Room chat, for invite-only rooms only.
 *
 * The conversation lives as long as the tabs do. Messages ride the room's own
 * broadcast channel and are never stored, so there is no history to rejoin and
 * nothing on a server afterwards. That is also why it hides behind the door: on a
 * public topic anyone could join, and a stranger's line would outlive them.
 *
 * Open, it is a card in the page rather than an overlay, because covering the
 * clock to read a message is the wrong trade in a focus app. Closed, it is a
 * small pill. It never takes focus when a message arrives.
 */

import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { MessageCircle, Send, X } from 'lucide-react';
import { CHAT_MAX_LENGTH } from '../lib/sanitize.js';

const timeOf = (at) =>
  new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' }).format(new Date(at));

export default function RoomChat({ open, onToggle, onClose, messages, onSend, disabled }) {
  const [draft, setDraft] = useState('');
  const [notice, setNotice] = useState('');
  const [seen, setSeen] = useState(0);
  const listRef = useRef(null);
  const inputRef = useRef(null);
  const panelId = useId();

  const unread = Math.max(0, messages.length - seen);

  useEffect(() => {
    if (!open) return;
    setSeen(messages.length);
    setNotice('');
  }, [open, messages.length]);

  useEffect(() => {
    if (!open) return;
    const list = listRef.current;
    if (list) list.scrollTop = list.scrollHeight;
  }, [open, messages.length]);

  useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = (event) => {
      if (event.key !== 'Escape') return;
      event.stopPropagation();
      if (draft) {
        setDraft('');
        return;
      }
      onClose();
    };
    const node = listRef.current?.closest('[data-chat-panel]');
    node?.addEventListener('keydown', onKeyDown);
    return () => node?.removeEventListener('keydown', onKeyDown);
  }, [open, draft, onClose]);

  const submit = (event) => {
    event.preventDefault();
    const result = onSend(draft);
    if (!result?.ok) {
      setNotice(
        result?.reason === 'rate'
          ? 'Easy. A few seconds between messages.'
          : result?.reason === 'offline'
            ? 'Not connected any more. Nothing was sent.'
            : '',
      );
      return;
    }
    setDraft('');
    setNotice('');
  };

  const placeholder = useMemo(() => (disabled ? 'Reconnecting' : 'Say a line'), [disabled]);

  if (!open) {
    return (
      <button
        type="button"
        onClick={onToggle}
        aria-expanded="false"
        aria-controls={panelId}
        className="fixed bottom-[calc(5.4rem+env(safe-area-inset-bottom,0px))] left-4 z-40 flex h-11 items-center gap-2 rounded-full border border-line/80 bg-surface/95 px-4 text-[0.78rem] font-semibold text-ink shadow-lift backdrop-blur transition-colors hover:border-accent/50 sm:bottom-6 sm:left-6"
      >
        <MessageCircle className="h-4 w-4 text-accent" aria-hidden="true" />
        Room chat
        {unread > 0 ? (
          <span className="ml-0.5 rounded-full bg-accent px-1.5 text-[0.62rem] font-bold leading-5 text-canvas tabular-nums">
            {unread}
          </span>
        ) : null}
      </button>
    );
  }

  return (
    <section
      id={panelId}
      data-chat-panel=""
      aria-label="Room chat"
      className="card flex max-h-[22rem] flex-col overflow-hidden"
    >
      <header className="flex items-start justify-between gap-3 border-b border-line/60 px-3.5 py-2.5">
        <div className="min-w-0">
          <p className="text-[0.78rem] font-semibold text-ink">Room chat</p>
          <p className="mt-0.5 text-[0.64rem] leading-snug text-muted">
            Only the people in this room see it. It goes when the last tab closes.
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close room chat"
          className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-muted transition-colors hover:text-ink"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </header>

      <div
        ref={listRef}
        data-chat-list=""
        className="flex-1 space-y-2.5 overflow-y-auto px-3.5 py-3"
        aria-live="polite"
        aria-relevant="additions"
      >
        {messages.length === 0 ? (
          <p className="py-6 text-center text-[0.7rem] leading-relaxed text-muted">
            Nothing said yet. A line here does not interrupt anybody.
          </p>
        ) : (
          messages.map((message) => (
            <div key={message.id} data-chat-message="" className="text-[0.78rem] leading-snug">
              <p className="flex items-baseline gap-1.5 text-[0.62rem] uppercase tracking-[0.08em] text-muted">
                <span className={message.isSelf ? 'text-accent' : 'text-ink'}>{message.name}</span>
                <span className="tabular-nums">{timeOf(message.at)}</span>
              </p>
              <p className="mt-0.5 break-words text-ink">{message.text}</p>
            </div>
          ))
        )}
      </div>

      <form onSubmit={submit} className="border-t border-line/60 p-2.5">
        <div className="flex items-end gap-2">
          <label className="sr-only" htmlFor={`${panelId}-input`}>
            Message the room
          </label>
          <input
            id={`${panelId}-input`}
            ref={inputRef}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            maxLength={CHAT_MAX_LENGTH}
            placeholder={placeholder}
            autoComplete="off"
            className="h-10 flex-1 rounded-xl border border-line/80 bg-elevated/60 px-3 text-[0.8rem] text-ink outline-none transition-colors placeholder:text-muted focus:border-accent/60"
          />
          <button
            type="submit"
            aria-label="Send"
            disabled={!draft.trim()}
            className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-accent text-canvas transition-opacity disabled:opacity-40"
          >
            <Send className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
        {notice ? (
          <p role="status" className="mt-1.5 px-1 text-[0.66rem] text-muted">
            {notice}
          </p>
        ) : null}
      </form>
    </section>
  );
}
