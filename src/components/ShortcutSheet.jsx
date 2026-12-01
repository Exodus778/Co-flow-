/**
 * ShortcutSheet, the keyboard vocabulary in one place, on `?`.
 *
 * The app has always had Space and `,`. Once there were more than two, they
 * needed somewhere to be read, or only the person who wrote them would know.
 */

import BottomSheet from './BottomSheet.jsx';
import { ROOMS } from '../data/rooms.js';
import { THEMES } from '../themes/themes.js';

const SHORTCUTS = [
  { keys: ['Space'], label: 'Start or pause the sprint' },
  { keys: ['1', '2', '3', '4'], label: `Switch room (${ROOMS.map((room) => room.name).join(', ')})` },
  { keys: ['T'], label: `Next theme (${THEMES.map((theme) => theme.name).join(', ')})` },
  { keys: ['G'], label: 'Jump to the goal field' },
  { keys: [','], label: 'Open settings' },
  { keys: ['Esc'], label: 'Close whatever is open' },
  { keys: ['?'], label: 'This list' },
];

export default function ShortcutSheet({ open, onClose }) {
  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title="Keyboard"
      subtitle="Everything works with a mouse. These make it quicker."
      panelClassName="sm:max-w-md"
    >
      <dl className="space-y-2.5">
        {SHORTCUTS.map((shortcut) => (
          <div key={shortcut.label} className="flex items-baseline justify-between gap-4">
            <dt className="text-[0.82rem] text-ink">{shortcut.label}</dt>
            <dd className="flex shrink-0 items-center gap-1">
              {shortcut.keys.map((key) => (
                <kbd
                  key={key}
                  className="rounded border border-line/80 bg-elevated/70 px-1.5 py-0.5 font-mono text-[0.66rem] text-ink"
                >
                  {key}
                </kbd>
              ))}
            </dd>
          </div>
        ))}
      </dl>

      <p className="mt-2 text-[0.68rem] leading-relaxed text-muted">
        Shortcuts stand down while you are typing in a field, and while a sheet or the account page
        is open.
      </p>
    </BottomSheet>
  );
}
