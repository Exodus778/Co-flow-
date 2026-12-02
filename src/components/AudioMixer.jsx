/**
 * AudioMixer, master toggle plus six independent procedural channels.
 *
 * Every sound is synthesised in the browser (see lib/audioEngine.js). The mixer
 * is collapsed into an accordion on phones and always open on tablet+.
 */

import { useRef, useState } from 'react';
import gsap from 'gsap';
import { useGSAP } from '@gsap/react';
import { ChevronDown, Headphones, Volume2, VolumeX } from 'lucide-react';
import { AudioGlyph } from './icons/index.jsx';

gsap.registerPlugin(useGSAP);

export default function AudioMixer({
  mixer,
  keepPlaying = false,
  onKeepPlaying,
  className = '',
}) {
  const { channels, volumes, muted, isReady, isSupported, activeCount, setVolume, toggleMute } =
    mixer;

  const [expanded, setExpanded] = useState(
    () => typeof window === 'undefined' || window.innerWidth >= 768,
  );
  const bodyRef = useRef(null);

  useGSAP(
    () => {
      const node = bodyRef.current;
      if (!node) return;

      if (window.innerWidth >= 768) {
        gsap.set(node, { height: 'auto', autoAlpha: 1, clearProps: 'transform' });
        return;
      }

      gsap.to(node, {
        height: expanded ? 'auto' : 0,
        autoAlpha: expanded ? 1 : 0,
        duration: 0.45,
        ease: 'power3.inOut',
      });
    },
    { dependencies: [expanded], scope: bodyRef },
  );

  return (
    <section
      className={`card overflow-hidden p-5 theme-tween sm:p-7 ${className}`}
      aria-label="Ambient audio mixer"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Headphones className="h-4 w-4 text-accent" strokeWidth={2.2} aria-hidden="true" />
            <h2 className="text-[0.95rem] font-semibold tracking-tight text-ink">Ambient mixer</h2>
          </div>
          <p className="mt-1 text-[0.72rem] text-muted">
            {isSupported
              ? activeCount > 0 && !muted
                ? `${activeCount} channel${activeCount === 1 ? '' : 's'} live · synthesised in-browser`
                : 'Synthesised in-browser · tap any slider'
              : 'Web Audio is unavailable in this browser'}
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={toggleMute}
            aria-pressed={!muted}
            aria-label={muted ? 'Unmute ambience' : 'Mute ambience'}
            title={muted ? 'Unmute' : 'Mute'}
            className={`grid h-11 w-11 place-items-center rounded-full border transition-all duration-200 ${
              muted
                ? 'border-line/80 bg-elevated/50 text-muted hover:text-ink'
                : 'border-accent/50 bg-accent/12 text-accent shadow-[0_10px_30px_-18px_rgb(var(--c-accent))]'
            }`}
          >
            {muted ? (
              <VolumeX className="h-[1.1rem] w-[1.1rem]" aria-hidden="true" />
            ) : (
              <Volume2 className="h-[1.1rem] w-[1.1rem]" aria-hidden="true" />
            )}
          </button>

          <button
            type="button"
            onClick={() => setExpanded((value) => !value)}
            className="icon-btn md:hidden"
            aria-expanded={expanded}
            aria-controls="audio-channels"
            aria-label={expanded ? 'Collapse mixer' : 'Expand mixer'}
          >
            <ChevronDown
              className={`h-4 w-4 transition-transform duration-300 ${expanded ? '' : '-rotate-90'}`}
              aria-hidden="true"
            />
          </button>
        </div>
      </div>

      <div ref={bodyRef} id="audio-channels" className="overflow-hidden">
        {!keepPlaying && onKeepPlaying ? (
          <div className="mt-4 flex flex-wrap items-center gap-x-2 gap-y-1 text-[0.7rem] leading-relaxed text-muted">
            <span>Stops when you leave this tab.</span>
            <button
              type="button"
              onClick={onKeepPlaying}
              className="font-semibold text-accent underline decoration-accent/40 underline-offset-4 transition-colors hover:decoration-accent"
            >
              Keep it playing in the background
            </button>
          </div>
        ) : null}

        <div className="mt-5 flex flex-wrap gap-1.5" role="group" aria-label="Saved mixes">
          {(mixer.presets ?? []).map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => mixer.applyPreset?.(preset.id)}
              title={preset.hint}
              className="rounded-full border border-line/80 px-3 py-1.5 text-[0.72rem] font-medium text-muted transition-colors duration-200 hover:border-accent/45 hover:text-ink"
            >
              {preset.name}
            </button>
          ))}
        </div>

        <ul className="mt-5 space-y-5">
          {channels.map((channel) => {
            const value = volumes[channel.id] ?? 0;
            const isOn = value > 0 && !muted;

            return (
              <li key={channel.id} className="group">
                <div className="flex items-center gap-3">
                  <span
                    className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl border transition-colors duration-300 ${
                      isOn
                        ? 'border-accent/40 bg-accent/12 text-accent'
                        : 'border-line/80 bg-elevated/60 text-muted'
                    }`}
                    aria-hidden="true"
                  >
                    <AudioGlyph channelId={channel.id} className="h-[1.05rem] w-[1.05rem]" />
                  </span>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline justify-between gap-2">
                      <label
                        htmlFor={`channel-${channel.id}`}
                        className="truncate text-[0.82rem] font-medium text-ink"
                      >
                        {channel.name}
                      </label>
                      <span
                        className={`shrink-0 text-[0.72rem] tabular-nums ${
                          isOn ? 'text-accent' : 'text-muted'
                        }`}
                      >
                        {value}%
                      </span>
                    </div>
                    <p className="mt-0.5 truncate text-[0.68rem] text-muted">
                      {channel.description}
                    </p>
                  </div>
                </div>

                <input
                  id={`channel-${channel.id}`}
                  type="range"
                  min="0"
                  max="100"
                  step="1"
                  value={value}
                  onChange={(event) => setVolume(channel.id, Number(event.target.value))}
                  style={{ '--fill': `${value}%` }}
                  className="mt-2 h-6 w-full"
                  aria-label={`${channel.name} volume`}
                  aria-valuetext={`${value} percent`}
                  disabled={!isSupported}
                />
              </li>
            );
          })}
        </ul>

        <p className="mt-4 flex items-start gap-2 rounded-xl border border-line/70 bg-elevated/40 px-3 py-2.5 text-[0.68rem] leading-relaxed text-muted">
          <Volume2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted/80" aria-hidden="true" />
          <span>
            Audio unlocks on your first interaction. That is a browser policy, not a bug.
            {!isReady && isSupported ? ' Binaural tones are best with headphones.' : ''}
          </span>
        </p>
      </div>
    </section>
  );
}
