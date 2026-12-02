/**
 * Input hygiene. React already escapes what it renders, so this is depth: it
 * normalises, strips markup and control characters, and caps length before
 * anything is stored or shown. The output is always a string bound through JSX,
 * never HTML.
 */

export const GOAL_MAX_LENGTH = 80;
export const NAME_MAX_LENGTH = 18;
export const CHAT_MAX_LENGTH = 240;

const DANGEROUS_ELEMENTS = /<(script|style|iframe|object|embed|svg|math|template)\b[\s\S]*?(<\/\1\s*>|$)/gi;
const TAG_LIKE = /<[^>]*>?/g; // strips tags (incl. truncated "<script")
const ANGLE_BRACKETS = /[<>]/g;
// eslint-disable-next-line no-control-regex -- stripping control chars is the point
const CONTROL_CHARS = /[\u0000-\u001F\u007F-\u009F\u200B-\u200F\u2028\u2029]/g;
const ZERO_WIDTH = /[\uFEFF]/g;

/**
 * Normalise arbitrary text into a safe, single-line, length-capped string.
 * @param {unknown} input
 * @param {number} maxLength
 * @returns {string}
 */
export function sanitizeText(input, maxLength = GOAL_MAX_LENGTH) {
  if (typeof input !== 'string') return '';

  let value = input.normalize('NFKC');
  // Drop executable/style elements *with their bodies* before stripping tags,
  // so "<script>alert(1)</script> Ship it" becomes "Ship it".
  value = value.replace(DANGEROUS_ELEMENTS, ' ');
  value = value.replace(TAG_LIKE, ' ');
  value = value.replace(ANGLE_BRACKETS, '');
  value = value.replace(CONTROL_CHARS, ' ');
  value = value.replace(ZERO_WIDTH, '');
  value = value.replace(/\s+/g, ' ').trim();

  if (value.length > maxLength) {
    value = value.slice(0, maxLength).trim();
  }
  return value;
}

/** Micro-goals: 1 to 80 visible characters after sanitation. */
export function sanitizeGoal(input) {
  return sanitizeText(input, GOAL_MAX_LENGTH);
}

/** Display names: 1 to 18 characters, letters/digits/space/underscore/dash/period. */
export function sanitizeDisplayName(input) {
  const cleaned = sanitizeText(input, NAME_MAX_LENGTH).replace(/[^\p{L}\p{N} ._-]/gu, '');
  return cleaned.trim();
}

/** Room chat: one line, 240 characters, no markup. Links are not linkified. */
export function sanitizeChat(input) {
  return sanitizeText(input, CHAT_MAX_LENGTH);
}

/** True when the sanitized goal is displayable. */
export function isValidGoal(input) {
  const value = typeof input === 'string' ? sanitizeGoal(input) : '';
  return value.length > 0 && value.length <= GOAL_MAX_LENGTH;
}

/** Clamp any numeric input into an integer range (used by the audio sliders). */
export function clampNumber(value, min, max, fallback = min) {
  const numeric = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(numeric)) return fallback;
  return Math.min(max, Math.max(min, Math.round(numeric)));
}
