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
import Avatar from './Avatar.jsx';
import { CHAT_MAX_LENGTH } from '../lib/sanitize.js';

const timeOf = (at) =>
  new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' }).format(new Date(at));

export default function RoomChat({ open, onToggle, onClose, messages, onSend, disabled }) {
  const [draft, setDraft] = useState('');
  const [notice, setNotice] = useState('');
  const [seen, setSeen] = useState(0);
  const [scrolled, setScrolled] = useState(false);
  const listRef = useRef(null);
  const panelId = useId();

  const unread = Math.max(0, messages.length - seen);
  const remaining = CHAT_MAX_LENGTH - draft.length;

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
      className="card flex max-h-[calc(100dvh-13rem)] flex-col overflow-hidden sm:max-h-[32rem]"
    >
      <header className="flex items-start justify-between gap-4 border-b border-line/50 px-5 py-4 sm:px-6">
        <div className="min-w-0">
          <p className="flex items-center gap-2 text-[0.82rem] font-semibold text-ink">
            Room chat
            <span className="inline-flex items-center gap-1.5 rounded-full bg-elevated/70 px-2 py-0.5 text-[0.58rem] font-semibold uppercase tracking-[0.1em] text-muted">
              <span className="h-1.5 w-1.5 rounded-full bg-accent" aria-hidden="true" />
              ephemeral
            </span>
          </p>
          <p className="mt-1.5 max-w-[26rem] text-[0.7rem] leading-relaxed text-muted">
            Only the people in this room see it, and it goes when the last tab closes.
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close room chat"
          className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-muted transition-colors hover:bg-elevated/70 hover:text-ink"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </header>

      <div
        ref={listRef}
        data-chat-list=""
        onScroll={(event) => setScrolled(event.currentTarget.scrollTop > 8)}
        className="flex flex-1 flex-col gap-5 overflow-y-auto px-5 py-5 sm:px-6 sm:py-6"
        style={
          scrolled
            ? { maskImage: 'linear-gradient(to bottom, transparent 0, #000 1.75rem)', WebkitMaskImage: 'linear-gradient(to bottom, transparent 0, #000 1.75rem)' }
            : undefined
        }
        aria-live="polite"
        aria-relevant="additions"
      >
        {messages.length === 0 ? (
          <div className="my-auto px-2 py-10 text-center">
            <p className="text-[0.78rem] font-medium text-ink">Quiet in here</p>
            <p className="mx-auto mt-1.5 max-w-[19rem] text-[0.72rem] leading-relaxed text-muted">
              A line here does not interrupt anybody. Say what you are working on, or what you are
              stuck on.
            </p>
          </div>
        ) : (
          messages.map((message) => (
            <div key={message.id} data-chat-message="" className="flex gap-3">
              <Avatar id={message.name} name={message.name} size="sm" isSelf={message.isSelf} />
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                  <span
                    className={`text-[0.74rem] font-semibold ${message.isSelf ? 'text-accent' : 'text-ink'}`}
                  >
                    {message.isSelf ? 'You' : message.name}
                  </span>
                  <span className="text-[0.62rem] uppercase tracking-[0.08em] text-muted tabular-nums">
                    {timeOf(message.at)}
                  </span>
                </p>
                <p className="mt-1.5 whitespace-pre-wrap break-words text-[0.84rem] leading-relaxed text-ink/90">
                  {message.text}
                </p>
              </div>
            </div>
          ))
        )}
      </div>

      <form onSubmit={submit} className="border-t border-line/50 bg-elevated/25 px-5 py-4 sm:px-6">
        <div className="flex items-end gap-2.5">
          <label className="sr-only" htmlFor={`${panelId}-input`}>
            Message the room
          </label>
          <input
            id={`${panelId}-input`}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            maxLength={CHAT_MAX_LENGTH}
            placeholder={placeholder}
            autoComplete="off"
            className="h-11 flex-1 rounded-xl border border-line/70 bg-surface/80 px-3.5 text-[0.84rem] text-ink outline-none transition-colors placeholder:text-muted/80 focus:border-accent/60"
          />
          <button
            type="submit"
            aria-label="Send"
            disabled={!draft.trim()}
            className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-accent text-canvas transition-opacity hover:opacity-90 disabled:opacity-35"
          >
            <Send className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
        <p className="mt-2 flex items-center justify-between gap-3 px-0.5 text-[0.64rem] text-muted">
          <span>Enter sends. Nothing is saved anywhere.</span>
          <span className={`tabular-nums ${remaining < 40 ? 'text-accent2' : ''}`}>{remaining}</span>
        </p>
        {notice ? (
          <p role="status" className="mt-1 px-0.5 text-[0.66rem] text-accent2">
            {notice}
          </p>
        ) : null}
      </form>
    </section>
  );
}
