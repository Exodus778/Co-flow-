/**
 * SettingsSheet, the one place that decides how CoFlow *starts*.
 *
 * Deliberately not a second home for everything: the theme switcher stays in the
 * header and the volume sliders stay in the room mixer, because a control you
 * reach for mid-sprint shouldn't cost two clicks. Settings owns preferences , 
 * your name, your theme default, how long a block is and what a break does,
 * which cues make a sound, and less motion.
 *
 * Every change writes immediately; there is no Save button to forget. Each
 * section carries its own Reset. The Data section is the one place that can
 * destroy anything, so it also offers the way out first: export what this
 * browser holds as a file, and only then a delete that asks twice.
 */

import { useEffect, useId, useRef, useState } from 'react';
import {
  AlarmClock,
  Database,
  Download,
  Info,
  Palette,
  RotateCcw,
  Trash2,
  Upload,
  UserRound,
  Volume2,
} from 'lucide-react';
import Avatar from './Avatar.jsx';
import BottomSheet from './BottomSheet.jsx';
import ThemeSwitcher from './ThemeSwitcher.jsx';
import { DURATION_PRESETS, MAX_MINUTES, MIN_MINUTES } from '../hooks/usePomodoro.js';
import { derivedBreakMinutes } from '../lib/prefs.js';
import { NAME_MAX_LENGTH, sanitizeDisplayName } from '../lib/sanitize.js';
import {
  applyImport,
  clearAllData,
  downloadExport,
  parseImport,
} from '../lib/dataTransfer.js';

/* ------------------------------- primitives ------------------------------- */

function Section({ icon: Icon, title, description, onReset, resetLabel, children }) {
  return (
    <section className="border-b border-line/50 pb-4 last:border-b-0 last:pb-1">
      <div className="mb-3 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="flex items-center gap-2 text-[0.8rem] font-semibold uppercase tracking-[0.12em] text-ink">
            <Icon className="h-3.5 w-3.5 text-accent" strokeWidth={2.2} aria-hidden="true" />
            {title}
          </h3>
          {description ? (
            <p className="mt-1 text-[0.72rem] leading-relaxed text-muted">{description}</p>
          ) : null}
        </div>
        {onReset ? (
          <button
            type="button"
            onClick={onReset}
            aria-label={resetLabel}
            className="flex shrink-0 items-center gap-1 rounded-full border border-line/80 px-2.5 py-1 text-[0.66rem] font-medium text-muted transition-colors hover:text-ink"
          >
            <RotateCcw className="h-3 w-3" aria-hidden="true" />
            Reset
          </button>
        ) : null}
      </div>
      <div className="space-y-3">{children}</div>
    </section>
  );
}

function Row({ label, description, htmlFor, children, stack = false }) {
  const Label = htmlFor ? 'label' : 'span';
  return (
    <div
      className={
        // A wide control (the theme picker) gets its own line on narrow screens
        // instead of squeezing the label into a word-wrap staircase.
        stack
          ? 'flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between sm:gap-4'
          : 'flex flex-wrap items-center justify-between gap-x-4 gap-y-2'
      }
    >
      <div className="min-w-0 flex-1">
        <Label
          htmlFor={htmlFor}
          className="block text-[0.8rem] font-medium leading-snug text-ink"
        >
          {label}
        </Label>
        {description ? (
          <p className="mt-0.5 text-[0.7rem] leading-relaxed text-muted">{description}</p>
        ) : null}
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}

/** A switch that reports itself honestly to assistive tech. */
function Switch({ id, checked, onChange, label }) {
  return (
    <button
      type="button"
      id={id}
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={onChange}
      className={`relative h-6 w-11 rounded-full border transition-colors duration-200 ${
        checked ? 'border-accent/60 bg-accent/80' : 'border-line bg-line/50'
      }`}
    >
      <span
        aria-hidden="true"
        className={`absolute left-0 top-0.5 rounded-full shadow-sm transition-transform duration-200 ${
          checked ? 'translate-x-[1.4rem] bg-surface' : 'translate-x-0.5 bg-muted'
        }`}
        style={{ height: '1.125rem', width: '1.125rem' }}
      />
    </button>
  );
}

function Segmented({ value, options, onChange, label }) {
  return (
    <div
      role="group"
      aria-label={label}
      className="flex items-center gap-1 rounded-full border border-line/80 bg-elevated/60 p-1"
    >
      {options.map((option) => {
        const active = option.id === value;
        return (
          <button
            key={option.id}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(option.id)}
            className={`rounded-full px-2.5 py-1.5 text-[0.7rem] font-medium transition-colors ${
              active ? 'bg-surface text-ink shadow-sm' : 'text-muted hover:text-ink'
            }`}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

/* --------------------------------- the sheet ------------------------------- */

export default function SettingsSheet({
  open,
  onClose,
  name,
  onRename,
  avatarId,
  theme,
  onThemeChange,
  timer,
  prefs,
  setPref,
  resetSection,
  systemReducedMotion,
  mixer,
  buildId,
  auth,
  onOpenAuth,
}) {
  const idPrefix = useId();
  const [draftName, setDraftName] = useState(name);
  const [breakDraft, setBreakDraft] = useState(String(timer.durations.short ?? 5));
  const [lengthDraft, setLengthDraft] = useState(String(timer.mode.minutes));
  const nameRef = useRef(null);
  const fileRef = useRef(null);
  const [dataNote, setDataNote] = useState('');
  const [deleteArmed, setDeleteArmed] = useState(false);

  /* Re-sync the drafts whenever the sheet is opened, so a change made elsewhere
     (onboarding, the session sheet) is never shown stale here. */
  useEffect(() => {
    if (!open) return;
    setDraftName(name);
    setBreakDraft(String(timer.durations.short ?? 5));
    setLengthDraft(String(timer.mode.minutes));
  }, [open, name, timer.durations.short, timer.mode.minutes]);

  const commitName = () => {
    const clean = sanitizeDisplayName(draftName);
    if (!clean) {
      setDraftName(name);
      return;
    }
    if (clean !== name) onRename(clean);
    setDraftName(clean);
  };

  const commitFocusLength = (raw) => {
    const numeric = Number(raw);
    if (String(raw).trim() === '' || !Number.isFinite(numeric)) {
      setLengthDraft(String(timer.mode.minutes));
      return;
    }
    const next = Math.min(MAX_MINUTES, Math.max(MIN_MINUTES, Math.round(numeric)));
    timer.setMinutes(next, 'focus');
    setLengthDraft(String(next));
  };

  const commitBreakLength = (raw) => {
    const numeric = Number(raw);
    if (!Number.isFinite(numeric)) {
      setBreakDraft(String(timer.durations.short ?? 5));
      return;
    }
    const next = Math.min(15, Math.max(3, Math.round(numeric)));
    timer.setMinutes(next, 'short');
    setBreakDraft(String(next));
  };

  const autoBreak = derivedBreakMinutes(timer.durations.focus ?? 25);

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title="Settings"
      subtitle="How CoFlow starts. Nothing here is sent anywhere."
      id={`${idPrefix}-settings`}
      panelClassName="sm:max-w-xl"
    >
      <div className="space-y-4">
        {/* ------------------------------- You -------------------------------- */}
        <Section icon={UserRound} title="You">
          <div className="flex items-center gap-3">
            <Avatar id={avatarId} name={draftName || name} size="xl" isSelf />
            <div className="min-w-0 flex-1">
              <label
                htmlFor={`${idPrefix}-name`}
                className="text-[0.7rem] font-medium uppercase tracking-[0.1em] text-muted"
              >
                Display name
              </label>
              <input
                ref={nameRef}
                id={`${idPrefix}-name`}
                value={draftName}
                maxLength={NAME_MAX_LENGTH}
                autoComplete="off"
                spellCheck={false}
                onChange={(event) => setDraftName(event.target.value)}
                onBlur={commitName}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault();
                    commitName();
                    nameRef.current?.blur();
                  }
                  if (event.key === 'Escape') {
                    setDraftName(name);
                    nameRef.current?.blur();
                  }
                }}
                className="mt-1 w-full rounded-xl border border-line/80 bg-elevated/60 px-3 py-2 text-[0.88rem] text-ink outline-none transition-colors focus:border-accent/70"
              />
              <p className="mt-1 text-[0.68rem] leading-relaxed text-muted">
                Others see this the moment you save. Your colour is derived from the name, so
                it moves with you when you change it.
              </p>
            </div>
          </div>

          <div className="rounded-xl border border-line/70 bg-elevated/40 p-3">
            {!auth?.isConfigured ? (
              <p className="text-[0.72rem] leading-relaxed text-muted">
                Accounts aren’t configured on this deployment, so identity stays on this device.
              </p>
            ) : auth.isSignedIn ? (
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="truncate text-[0.78rem] font-medium text-ink">
                    {auth.user?.email}
                  </p>
                  <p className="text-[0.68rem] text-muted">
                    {auth.user?.emailConfirmed ? 'Signed in · your name follows you' : 'Confirm your email to finish setting up'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => auth.signOut()}
                  className="shrink-0 rounded-full border border-line/80 px-3 py-1.5 text-[0.7rem] font-semibold text-muted transition-colors hover:text-ink"
                >
                  Sign out
                </button>
              </div>
            ) : (
              <div className="flex items-center justify-between gap-3">
                <p className="text-[0.72rem] leading-relaxed text-muted">
                  Optional: sign in so your name and colour follow you to another browser.
                </p>
                <button
                  type="button"
                  onClick={() => onOpenAuth?.('signup')}
                  className="shrink-0 rounded-full bg-accent px-3 py-1.5 text-[0.7rem] font-semibold text-onaccent transition-[filter] hover:brightness-110"
                >
                  Sign in
                </button>
              </div>
            )}
          </div>
        </Section>

        {/* ---------------------------- Appearance ---------------------------- */}
        <Section
          icon={Palette}
          title="Appearance"
          onReset={() => {
            resetSection('appearance');
            onThemeChange('midnight');
          }}
          resetLabel="Reset appearance preferences"
        >
          <Row label="Theme" description="Also switchable from the header." stack>
            <div className="w-full sm:w-auto">
              <ThemeSwitcher theme={theme} onChange={onThemeChange} label="Theme" />
            </div>
          </Row>
          <Row
            label="Less motion"
            description={
              systemReducedMotion
                ? 'Your system already asks for reduced motion, so the app is calm regardless.'
                : 'Removes transitions and entrance animations.'
            }
            htmlFor={`${idPrefix}-motion`}
          >
            <Switch
              id={`${idPrefix}-motion`}
              label="Less motion"
              checked={prefs.reduceMotion}
              onChange={() => setPref('reduceMotion', !prefs.reduceMotion)}
            />
          </Row>
        </Section>

        {/* ------------------------------ Sprint ------------------------------ */}
        <Section
          icon={AlarmClock}
          title="Sprint"
          description="The clock keeps its design. These are the lengths it starts with."
          onReset={() => {
            resetSection('sprint');
            timer.setMinutes(25, 'focus');
            timer.setMinutes(5, 'short');
            setLengthDraft('25');
            setBreakDraft('5');
          }}
          resetLabel="Reset sprint preferences"
        >
          <div>
            <p className="text-[0.8rem] font-medium text-ink">Default focus length</p>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              {DURATION_PRESETS.map((preset) => {
                const active = timer.mode.minutes === preset;
                return (
                  <button
                    key={preset}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      timer.setMinutes(preset, 'focus');
                      setLengthDraft(String(preset));
                    }}
                    className={`rounded-full border px-3 py-1.5 text-[0.74rem] font-medium tabular-nums transition-colors ${
                      active
                        ? 'border-accent/60 bg-accent/15 text-ink'
                        : 'border-line/80 bg-elevated/50 text-muted hover:text-ink'
                    }`}
                  >
                    {preset} min
                  </button>
                );
              })}
              <span className="flex items-center gap-0.5 rounded-full border border-line/80 bg-elevated/50 py-1 pl-1.5 pr-3 text-[0.72rem] text-muted">
                <label htmlFor={`${idPrefix}-length`} className="sr-only">
                  Custom focus length in minutes
                </label>
                <input
                  id={`${idPrefix}-length`}
                  type="number"
                  inputMode="numeric"
                  min={MIN_MINUTES}
                  max={MAX_MINUTES}
                  value={DURATION_PRESETS.includes(Number(lengthDraft)) ? '' : lengthDraft}
                  placeholder="Custom"
                  onChange={(event) => setLengthDraft(event.target.value)}
                  onBlur={(event) => commitFocusLength(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') event.currentTarget.blur();
                  }}
                  className="w-14 appearance-none bg-transparent text-right text-[0.76rem] tabular-nums text-ink outline-none placeholder:text-muted [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                />
                <span aria-hidden="true">min</span>
              </span>
            </div>
          </div>

          <Row label="Break length" description={`A focus block of ${timer.durations.focus ?? 25} min implies ${autoBreak} min.`}>
            <Segmented
              label="How break length is chosen"
              value={prefs.breakRule}
              options={[
                { id: 'auto', label: 'Auto ⅕' },
                { id: 'fixed', label: 'Fixed' },
              ]}
              onChange={(next) => {
                setPref('breakRule', next);
                if (next === 'fixed') setBreakDraft(String(timer.durations.short ?? 5));
              }}
            />
          </Row>

          {prefs.breakRule === 'fixed' ? (
            <Row
              label="Break minutes"
              description="Stays put when you change the focus length."
              htmlFor={`${idPrefix}-break`}
            >
              <input
                id={`${idPrefix}-break`}
                type="number"
                inputMode="numeric"
                min={3}
                max={15}
                value={breakDraft}
                onChange={(event) => setBreakDraft(event.target.value)}
                onBlur={(event) => commitBreakLength(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') event.currentTarget.blur();
                }}
                className="w-16 rounded-xl border border-line/80 bg-elevated/60 px-2 py-1.5 text-center text-[0.8rem] tabular-nums text-ink outline-none focus:border-accent/70"
              />
            </Row>
          ) : null}

          <Row
            label="Start breaks automatically"
            description="Roll into the break when a focus block ends."
            htmlFor={`${idPrefix}-autobreak`}
          >
            <Switch
              id={`${idPrefix}-autobreak`}
              label="Start breaks automatically"
              checked={prefs.autoStartBreaks}
              onChange={() => setPref('autoStartBreaks', !prefs.autoStartBreaks)}
            />
          </Row>
        </Section>

        {/* ------------------------------- Sound ------------------------------ */}
        <Section
          icon={Volume2}
          title="Sound"
          description="Volumes live in the room mixer. These are the cues CoFlow makes on its own."
          onReset={() => resetSection('sound')}
          resetLabel="Reset sound preferences"
        >
          <Row
            label="Sprint-end chime"
            description="A warm triad when the clock hits zero."
            htmlFor={`${idPrefix}-chime-session`}
          >
            <Switch
              id={`${idPrefix}-chime-session`}
              label="Sprint-end chime"
              checked={prefs.chimeSession}
              onChange={() => setPref('chimeSession', !prefs.chimeSession)}
            />
          </Row>
          <Row
            label="Goal chime"
            description="A short blip when you check off a micro goal."
            htmlFor={`${idPrefix}-chime-goal`}
          >
            <Switch
              id={`${idPrefix}-chime-goal`}
              label="Goal chime"
              checked={prefs.chimeGoal}
              onChange={() => setPref('chimeGoal', !prefs.chimeGoal)}
            />
          </Row>
          <Row
            label="Quiet cues"
            description="Starting, pausing, a knock at the door, someone joining."
            htmlFor={`${idPrefix}-chime-interface`}
          >
            <Switch
              id={`${idPrefix}-chime-interface`}
              label="Quiet cues"
              checked={prefs.chimeInterface}
              onChange={() => setPref('chimeInterface', !prefs.chimeInterface)}
            />
          </Row>
          <Row
            label="Ambience muted"
            description={
              mixer?.isSupported === false
                ? 'This browser has no Web Audio, so ambience is unavailable.'
                : 'Same switch as the mute button in the mixer.'
            }
            htmlFor={`${idPrefix}-mute`}
          >
            <Switch
              id={`${idPrefix}-mute`}
              label="Ambience muted"
              checked={Boolean(mixer?.muted)}
              onChange={() => mixer?.toggleMute?.()}
            />
          </Row>
          <Row
            label="Background ambience"
            description="Keeps playing while CoFlow sits in another tab or window, until you mute it. Phones stop it when you leave the app, and closing the tab ends it."
            htmlFor={`${idPrefix}-keep-playing`}
          >
            <Switch
              id={`${idPrefix}-keep-playing`}
              label="Background ambience"
              checked={Boolean(prefs.keepPlaying)}
              onChange={() => setPref('keepPlaying', !prefs.keepPlaying)}
            />
          </Row>
        </Section>

        {/* -------------------------------- Data ------------------------------- */}
        <Section
          icon={Database}
          title="Your data"
          description="Everything this browser holds, out as a file, and the way back in."
        >
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                setDataNote(
                  downloadExport()
                    ? 'Exported. The file is in your downloads.'
                    : 'This browser blocked the download.',
                );
              }}
              className="flex h-10 items-center gap-2 rounded-full border border-line/80 px-3.5 text-[0.76rem] font-semibold text-ink transition-colors hover:border-accent/50"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              Export
            </button>

            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="flex h-10 items-center gap-2 rounded-full border border-line/80 px-3.5 text-[0.76rem] font-semibold text-ink transition-colors hover:border-accent/50"
            >
              <Upload className="h-3.5 w-3.5" aria-hidden="true" />
              Import
            </button>
            <input
              ref={fileRef}
              type="file"
              accept="application/json,.json"
              className="sr-only"
              aria-label="Choose a CoFlow export file"
              onChange={async (event) => {
                const file = event.target.files?.[0];
                event.target.value = '';
                if (!file) return;
                const text = await file.text().catch(() => '');
                const result = parseImport(text);
                if (!result.ok) {
                  setDataNote(result.reason);
                  return;
                }
                const written = applyImport(result.data);
                setDataNote(
                  written > 0
                    ? `Imported ${written} key${written === 1 ? '' : 's'}. Reloading.`
                    : 'Nothing in that file matched this app.',
                );
                if (written > 0) window.setTimeout(() => window.location.reload(), 700);
              }}
            />
          </div>

          <p className="text-[0.68rem] leading-relaxed text-muted">
            The file carries your name, theme, sprint lengths, goals, streak, ambience levels and
            preferences. It never contains a password or an account session.
          </p>

          {dataNote ? (
            <p role="status" className="text-[0.72rem] font-medium text-ink">
              {dataNote}
            </p>
          ) : null}

          <div className="flex flex-wrap items-center gap-2 border-t border-line/60 pt-3">
            <button
              type="button"
              onClick={() => {
                if (!deleteArmed) {
                  setDeleteArmed(true);
                  setDataNote('Press delete again to wipe this browser. Export first if unsure.');
                  return;
                }
                clearAllData();
                window.location.reload();
              }}
              className={`flex h-10 items-center gap-2 rounded-full border px-3.5 text-[0.76rem] font-semibold transition-colors ${
                deleteArmed
                  ? 'border-accent2/60 bg-accent2/10 text-accent2'
                  : 'border-line/80 text-muted hover:text-ink'
              }`}
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              {deleteArmed ? 'Delete everything, now' : 'Delete everything'}
            </button>
            {deleteArmed ? (
              <button
                type="button"
                onClick={() => {
                  setDeleteArmed(false);
                  setDataNote('');
                }}
                className="text-[0.72rem] font-medium text-muted underline decoration-line underline-offset-4 hover:text-ink"
              >
                Keep it
              </button>
            ) : null}
          </div>
        </Section>

        {/* ------------------------------- About ------------------------------ */}
        <Section icon={Info} title="About">
          <dl className="space-y-1.5 text-[0.72rem] leading-relaxed text-muted">
            <div className="flex items-baseline justify-between gap-3">
              <dt>Version</dt>
              <dd className="font-mono text-[0.68rem] tabular-nums text-ink">beta · build {buildId}</dd>
            </div>
            <div>
              <dt className="text-ink">What is stored</dt>
              <dd>
                Your name, theme, sprint lengths, goals, ambience levels and these preferences,
                in this browser only. Nothing is written to a database unless you make an account.
              </dd>
            </div>
            <div>
              <dt className="text-ink">If you make an account</dt>
              <dd>
                Supabase stores your email, a hash of your password and the display name you chose.
                Goals, streak, themes and these preferences still live only in this browser, and
                joining a room never requires an account.
              </dd>
            </div>
            <div>
              <dt className="text-ink">What is shared</dt>
              <dd>
                While you are in a room, your name, focus state and clock position travel over a
                live channel so others can see you concentrating. That presence exists in memory
                for as long as the tab is open and is never persisted.
              </dd>
            </div>
          </dl>
        </Section>
      </div>
    </BottomSheet>
  );
}
