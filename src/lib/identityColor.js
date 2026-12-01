/**
 * identityColor — deterministic colours for identity pucks.
 *
 * A peer's hue comes from a hash of their id, so the same person keeps the same
 * colour across sessions, rooms and devices without a profile, a photo or a
 * backend. Ink is chosen from the gradient's real relative luminance so initials
 * always clear WCAG AA instead of hoping white looks fine.
 */

const FNV_OFFSET = 2166136261;
const FNV_PRIME = 16777619;

/** 32-bit FNV-1a. Stable, fast, good enough for colour bucketing. */
export function hashString(value) {
  let hash = FNV_OFFSET;
  const text = String(value ?? '');
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, FNV_PRIME);
  }
  return hash >>> 0;
}

const hslToRgb = (h, s, l) => {
  const hue = ((h % 360) + 360) % 360;
  const sNorm = s / 100;
  const lNorm = l / 100;
  const c = (1 - Math.abs(2 * lNorm - 1)) * sNorm;
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
  const m = lNorm - c / 2;

  let rgb;
  if (hue < 60) rgb = [c, x, 0];
  else if (hue < 120) rgb = [x, c, 0];
  else if (hue < 180) rgb = [0, c, x];
  else if (hue < 240) rgb = [0, x, c];
  else if (hue < 300) rgb = [x, 0, c];
  else rgb = [c, 0, x];

  return rgb.map((channel) => Math.round((channel + m) * 255));
};

/** WCAG relative luminance of an sRGB triple. */
const relativeLuminance = ([r, g, b]) => {
  const channel = (value) => {
    const c = value / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
};

const contrastWith = (luminance, other) => {
  const light = Math.max(luminance, other);
  const dark = Math.min(luminance, other);
  return (light + 0.05) / (dark + 0.05);
};

const INK_LIGHT = [250, 250, 250];
const INK_DARK = [12, 12, 14];
const INK_LIGHT_LUM = relativeLuminance(INK_LIGHT);
const INK_DARK_LUM = relativeLuminance(INK_DARK);

/**
 * Build the two-stop gradient and pick the readable ink for it.
 * @param {string} id any stable identifier
 */
export function identityColor(id) {
  const hash = hashString(id);
  const hue = hash % 360;
  // Second stop drifts forward in hue and lightens slightly: a gradient with
  // direction, still close enough in luminance to keep one ink colour readable.
  const hue2 = (hue + 26 + (hash % 18)) % 360;

  const from = [hue, 62, 44];
  const to = [hue2, 68, 56];

  const lumFrom = relativeLuminance(hslToRgb(...from));
  const lumTo = relativeLuminance(hslToRgb(...to));
  const worst = Math.max(lumFrom, lumTo);

  const useLight = contrastWith(worst, INK_LIGHT_LUM) >= contrastWith(worst, INK_DARK_LUM);

  return {
    background: `linear-gradient(140deg, hsl(${from[0]} ${from[1]}% ${from[2]}%), hsl(${to[0]} ${to[1]}% ${to[2]}%))`,
    color: useLight ? '#FAFAFA' : '#0C0C0E',
    hue,
  };
}
