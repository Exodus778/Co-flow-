/**
 * TimerRing — the hero SVG progress ring.
 *
 * The ring is driven by GSAP's `quickTo`, which is purpose-built for exactly this
 * pattern: a value that updates a few times per second but must animate smoothly
 * in between. The dash offset is animated on the compositor-friendly stroke
 * property, and the whole tween is killed on unmount.
 */

import { useEffect, useId, useRef } from 'react';
import gsap from 'gsap';

const SIZE = 240;
const STROKE = 9;
const RADIUS = (SIZE - STROKE) / 2 - 8;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

export default function TimerRing({ remainingRatio = 1, isRunning = false, children }) {
  const circleRef = useRef(null);
  const glowRef = useRef(null);
  const quickToRef = useRef(null);
  const glowTweenRef = useRef(null);
  const gradientId = useId().replace(/:/g, '');

  /* Animate the arc whenever the ratio changes. */
  useEffect(() => {
    const element = circleRef.current;
    if (!element) return undefined;

    const targetOffset = CIRCUMFERENCE * (1 - Math.min(1, Math.max(0, remainingRatio)));

    if (!quickToRef.current) {
      gsap.set(element, {
        strokeDasharray: CIRCUMFERENCE,
        strokeDashoffset: targetOffset,
      });
      quickToRef.current = gsap.quickTo(element, 'strokeDashoffset', {
        duration: 0.5,
        ease: 'none', // linear keeps retargeting seamless (progress itself is linear)
      });
    }

    quickToRef.current(targetOffset);
    return undefined;
  }, [remainingRatio]);

  /* Slow breathing glow only while a sprint is live. */
  useEffect(() => {
    const glow = glowRef.current;
    if (!glow) return undefined;

    glowTweenRef.current?.kill();

    if (!isRunning) {
      gsap.to(glow, { opacity: 0.18, duration: 0.6, ease: 'power2.out' });
      return undefined;
    }

    glowTweenRef.current = gsap.to(glow, {
      opacity: 0.55,
      scale: 1.035,
      transformOrigin: '50% 50%',
      duration: 3.2,
      ease: 'sine.inOut',
      repeat: -1,
      yoyo: true,
    });

    return () => {
      glowTweenRef.current?.kill();
      glowTweenRef.current = null;
    };
  }, [isRunning]);

  /* Full cleanup. */
  useEffect(
    () => () => {
      quickToRef.current = null;
      glowTweenRef.current?.kill();
    },
    [],
  );

  return (
    <div className="relative mx-auto aspect-square w-full max-w-[19rem] sm:max-w-[22rem] 2xl:max-w-[25rem]">
      <svg
        viewBox={`0 0 ${SIZE} ${SIZE}`}
        className="h-full w-full -rotate-90"
        aria-hidden="true"
        focusable="false"
      >
        <defs>
          <linearGradient id={`ring-${gradientId}`} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="rgb(var(--c-accent))" />
            <stop offset="62%" stopColor="rgb(var(--c-accent))" />
            <stop offset="100%" stopColor="rgb(var(--c-accent2))" />
          </linearGradient>
          <filter id={`soft-${gradientId}`} x="-30%" y="-30%" width="160%" height="160%">
            <feGaussianBlur stdDeviation="6" />
          </filter>
        </defs>

        {/* Ambient halo behind the arc */}
        <circle
          ref={glowRef}
          cx={SIZE / 2}
          cy={SIZE / 2}
          r={RADIUS}
          fill="none"
          stroke={`rgb(var(--c-accent) / 0.5)`}
          strokeWidth={STROKE + 4}
          filter={`url(#soft-${gradientId})`}
          opacity="0.18"
        />

        {/* Track */}
        <circle
          cx={SIZE / 2}
          cy={SIZE / 2}
          r={RADIUS}
          fill="none"
          stroke="rgb(var(--c-line))"
          strokeWidth={STROKE}
        />

        {/* Progress arc */}
        <circle
          ref={circleRef}
          cx={SIZE / 2}
          cy={SIZE / 2}
          r={RADIUS}
          fill="none"
          stroke={`url(#ring-${gradientId})`}
          strokeWidth={STROKE}
          strokeLinecap="round"
        />

        {/* Inner hairline for depth */}
        <circle
          cx={SIZE / 2}
          cy={SIZE / 2}
          r={RADIUS - 16}
          fill="none"
          stroke="rgb(var(--c-line) / 0.6)"
          strokeWidth="1"
          strokeDasharray="2 7"
        />
      </svg>

      <div className="absolute inset-0 flex flex-col items-center justify-center px-6 text-center">
        {children}
      </div>
    </div>
  );
}
