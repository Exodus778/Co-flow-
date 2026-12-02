/**
 * What you see at the door once you are already through it.
 *
 * The same printed page as the sign-in screen, with facts instead of fields:
 * who you are signed in as, whether the address is confirmed, when the account
 * started, and the two things you can do about it. No invented statistics, and
 * no Settings controls duplicated here.
 */

import { useEffect, useState } from 'react';
import { KeyGlyph } from './icons/index.jsx';
import Avatar from './Avatar.jsx';
import { NAME_MAX_LENGTH, sanitizeDisplayName } from '../lib/sanitize.js';

const dateOf = (value) => {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'long', year: 'numeric' }).format(
    date,
  );
};

export default function ProfilePanel({ auth, onClose }) {
  const user = auth.user ?? {};
  const savedName = user.displayName || '';
  const [name, setName] = useState(savedName);
  const [nameNote, setNameNote] = useState('');
  const [linkNote, setLinkNote] = useState('');
  const [sending, setSending] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  useEffect(() => {
    setName(savedName);
  }, [savedName]);

  const clean = sanitizeDisplayName(name);
  const dirty = Boolean(clean) && clean !== savedName;

  const saveName = async (event) => {
    event.preventDefault();
    if (!dirty) return;
    setNameNote('Saving');
    await auth.updateDisplayName?.(clean);
    setName(clean);
    setNameNote('Saved. It follows you to another browser.');
  };

  const sendLink = async () => {
    if (!user.email) return;
    setSending(true);
    setLinkNote('');
    try {
      await auth.requestPasswordReset({ email: user.email });
      setLinkNote(`Link sent to ${user.email}. Open it in this browser.`);
    } catch (error) {
      /* The project's mailer refuses most addresses. Say what happened. */
      setLinkNote(error?.message || 'That did not send. Try again in a minute.');
    } finally {
      setSending(false);
    }
  };

  const signOut = async () => {
    setSigningOut(true);
    try {
      await auth.signOut?.();
    } finally {
      setSigningOut(false);
      onClose();
    }
  };

  return (
    <div className="w-full max-w-[27rem] text-center">
      <p className="text-[0.6rem] font-bold uppercase tracking-[0.2em] text-muted">Signed in</p>

      <div className="mt-5 flex justify-center">
        <Avatar
          id={user.id || user.email || 'account'}
          name={savedName || user.email || 'you'}
          size="xl"
          isSelf
        />
      </div>

      <h1 className="mt-4 font-display text-[1.9rem] leading-[1.1] tracking-[-0.02em] text-ink sm:text-[2.3rem]">
        {savedName || 'You'}
      </h1>

      <p className="mt-2 text-[0.86rem] leading-relaxed text-muted">
        {user.email}
        {user.emailConfirmed ? (
          <span className="text-accent"> · confirmed</span>
        ) : (
          <span title="Confirming needs a mail sender, which this project does not have yet">
            {' '}
            · unconfirmed
          </span>
        )}
      </p>

      <p className="mx-auto mt-4 max-w-[30ch] text-[0.8rem] leading-relaxed text-muted">
        Your name and colour follow you to another browser. Everything else stays on this device, and
        there is no table of users anywhere.
      </p>

      <form onSubmit={saveName} className="mt-7 text-left">
        <label
          htmlFor="profile-name"
          className="block text-[0.62rem] font-bold uppercase tracking-[0.16em] text-muted"
        >
          Display name
        </label>
        <div className="mt-2 flex items-center gap-2">
          <input
            id="profile-name"
            value={name}
            onChange={(event) => {
              setName(event.target.value);
              setNameNote('');
            }}
            maxLength={NAME_MAX_LENGTH}
            autoComplete="off"
            className="h-11 min-w-0 flex-1 rounded-xl border border-line/80 bg-elevated/50 px-3.5 text-[0.9rem] text-ink outline-none transition-colors focus:border-accent/60"
          />
          <button
            type="submit"
            disabled={!dirty}
            className="h-11 shrink-0 rounded-xl bg-accent px-4 text-[0.8rem] font-semibold text-canvas transition-opacity disabled:opacity-35"
          >
            Save
          </button>
        </div>
        <p role="status" className="mt-1.5 min-h-[1.1rem] text-[0.68rem] text-muted">
          {nameNote}
        </p>
      </form>

      <dl className="mt-5 space-y-2 border-t border-line/60 pt-4 text-left text-[0.72rem]">
        <div className="flex items-baseline justify-between gap-4">
          <dt className="text-muted">Member since</dt>
          <dd className="tabular-nums text-ink">{dateOf(user.createdAt) || 'unknown'}</dd>
        </div>
        <div className="flex items-baseline justify-between gap-4">
          <dt className="text-muted">Stored on a server</dt>
          <dd className="text-ink">this address, and your name</dd>
        </div>
        <div className="flex items-baseline justify-between gap-4">
          <dt className="text-muted">Rooms, goals, streak</dt>
          <dd className="text-ink">this browser only</dd>
        </div>
      </dl>

      <div className="mt-7 space-y-2.5">
        <button
          type="button"
          onClick={signOut}
          disabled={signingOut}
          className="flex h-11 w-full items-center justify-center rounded-xl border border-line/80 text-[0.82rem] font-semibold text-ink transition-colors hover:border-accent/50 disabled:opacity-50"
        >
          {signingOut ? 'Signing out' : 'Sign out'}
        </button>
        <button
          type="button"
          onClick={sendLink}
          disabled={sending || !user.email}
          className="flex h-11 w-full items-center justify-center gap-2 rounded-xl text-[0.78rem] font-medium text-muted transition-colors hover:text-ink disabled:opacity-50"
        >
          <KeyGlyph className="h-3.5 w-3.5" aria-hidden="true" />
          {sending ? 'Sending' : 'Send a password link'}
        </button>
        {linkNote ? (
          <p role="status" className="text-[0.68rem] leading-relaxed text-muted">
            {linkNote}
          </p>
        ) : null}
      </div>

      <p className="mt-6 text-[0.7rem] text-muted">
        <button
          type="button"
          onClick={onClose}
          className="underline decoration-line underline-offset-4 transition-colors hover:text-ink"
        >
          Back to the room
        </button>
      </p>
    </div>
  );
}
