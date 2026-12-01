/**
 * IdentityChip — your display name, editable inline.
 *
 * The name is cosmetic (no accounts), so it lives in localStorage and is
 * re-broadcast through presence whenever it changes. Input is sanitised and
 * capped at 18 characters before it is ever stored or sent.
 */

import { useState } from 'react';
import { Check, Pencil, X } from 'lucide-react';
import { NAME_MAX_LENGTH, sanitizeDisplayName } from '../lib/sanitize.js';

export default function IdentityChip({ name, onRename }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(name);

  const commit = () => {
    const clean = sanitizeDisplayName(draft);
    if (clean) onRename(clean);
    setEditing(false);
  };

  const cancel = () => {
    setDraft(name);
    setEditing(false);
  };

  if (editing) {
    return (
      <form
        onSubmit={(event) => {
          event.preventDefault();
          commit();
        }}
        className="flex items-center gap-1"
      >
        <input
          autoFocus
          value={draft}
          onChange={(event) => setDraft(event.target.value.slice(0, NAME_MAX_LENGTH))}
          onBlur={commit}
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              event.preventDefault();
              cancel();
            }
          }}
          maxLength={NAME_MAX_LENGTH}
          aria-label="Your display name"
          placeholder="Your name"
          className="h-11 w-36 rounded-full sm:h-9 border border-accent/50 bg-elevated/70 px-3 text-xs text-ink placeholder:text-muted/60 focus:outline-none"
        />
        <button
          type="submit"
          className="grid h-9 w-9 place-items-center rounded-full text-accent transition-colors hover:bg-accent/10"
          aria-label="Save name"
        >
          <Check className="h-3.5 w-3.5" strokeWidth={3} aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={cancel}
          className="grid h-9 w-9 place-items-center rounded-full text-muted transition-colors hover:text-ink"
          aria-label="Cancel"
        >
          <X className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </form>
    );
  }

  return (
    <button
      type="button"
      onClick={() => {
        setDraft(name);
        setEditing(true);
      }}
      className="pill h-11 gap-1.5 pr-2.5 transition-colors duration-200 hover:border-accent/40 hover:text-ink sm:h-9"
      aria-label={`You: ${name} — change your display name`}
      title="Change how you appear in the room"
    >
      <Pencil className="h-3 w-3" aria-hidden="true" />
      <span className="text-muted">You:</span>
      <span className="max-w-[7.5rem] truncate text-ink">{name}</span>
    </button>
  );
}
