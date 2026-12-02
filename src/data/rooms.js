/**
 * Rooms are shared topics, not sets of people. Everyone who opens the same room
 * lands on the same Supabase channel and sees whoever is actually there, so a
 * room with nobody in it looks empty. Capacity is the advertised size, used for
 * the count in the header.
 */

export const ROOMS = [
  {
    id: 'late-night-code',
    name: 'Late Night Code',
    tagline: 'Dim screens, deep loops, nobody talking.',
    clock: '23:40 local',
    capacity: 8,
  },
  {
    id: 'rainy-library',
    name: 'Rainy Library',
    tagline: 'Hushed aisles and page-turn quiet.',
    clock: '16:20 local',
    capacity: 12,
  },
  {
    id: 'quiet-cafe',
    name: 'Quiet Café',
    tagline: 'Warm cups, low murmur, steady hands.',
    clock: '10:05 local',
    capacity: 10,
  },
  {
    id: 'design-sprint',
    name: 'Design Sprint',
    tagline: 'Moodboards open, opinions kind, timers short.',
    clock: '14:00 local',
    capacity: 6,
  },
];

export const DEFAULT_ROOM_ID = ROOMS[0].id;

export function getRoom(roomId) {
  return ROOMS.find((room) => room.id === roomId) ?? ROOMS[0];
}

/** Labels for the three states a peer can broadcast. */
export const PEER_STATE_META = Object.freeze({
  focusing: { label: 'Focusing', tone: 'accent' },
  break: { label: 'On a break', tone: 'accent2' },
  checked: { label: 'Checked off', tone: 'muted' },
});
