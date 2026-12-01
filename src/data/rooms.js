/**
 * rooms.js — the simulated focus rooms and their inhabitants.
 *
 * Peers are fictional and entirely client-side; nothing leaves the browser.
 * Each room carries a task pool used to generate believable status changes.
 */

export const ROOMS = [
  {
    id: 'late-night-code',
    name: 'Late Night Code',
    tagline: 'Dim screens, deep loops, nobody talking.',
    clock: '23:40 local',
    capacity: 8,
    taskPool: [
      'Refactoring the API layer',
      'Chasing a memory leak',
      'Writing integration tests',
      'Reading a stack trace',
      'Shipping a hotfix',
      'Pair-debugging a race condition',
      'Sketching a schema change',
    ],
    peers: [
      { id: 'p-alex', name: 'Alex', initials: 'AL', task: 'Refactoring API', state: 'focusing' },
      { id: 'p-maya', name: 'Maya', initials: 'MY', task: 'Studying Algorithms', state: 'focusing' },
      { id: 'p-theo', name: 'Theo', initials: 'TH', task: 'Reviewing PR #482', state: 'focusing' },
      { id: 'p-june', name: 'June', initials: 'JU', task: 'Optimising SQL', state: 'focusing' },
      { id: 'p-sam', name: 'Sam', initials: 'SA', task: 'Coffee + a breather', state: 'break' },
      { id: 'p-remy', name: 'Remy', initials: 'RE', task: 'Writing docs', state: 'focusing' },
      { id: 'p-ade', name: 'Ade', initials: 'AD', task: 'Checked off: auth flow', state: 'checked' },
    ],
  },
  {
    id: 'rainy-library',
    name: 'Rainy Library',
    tagline: 'Hushed aisles and page-turn quiet.',
    clock: '16:20 local',
    capacity: 12,
    taskPool: [
      'Reading Distributed Systems',
      'Annotating a paper',
      'Problem set 4',
      'Summarising chapter 7',
      'Flashcards for tomorrow',
      'Proof-reading an essay',
      'Outlining a thesis',
    ],
    peers: [
      { id: 'p-noor', name: 'Noor', initials: 'NO', task: 'Reading Chapter 12', state: 'focusing' },
      { id: 'p-ines', name: 'Ines', initials: 'IN', task: 'Problem set 4', state: 'focusing' },
      { id: 'p-kofi', name: 'Kofi', initials: 'KO', task: 'Annotating a paper', state: 'focusing' },
      { id: 'p-lena', name: 'Lena', initials: 'LE', task: 'Flashcards', state: 'focusing' },
      { id: 'p-yuki', name: 'Yuki', initials: 'YU', task: 'Quiet tea break', state: 'break' },
      { id: 'p-omar', name: 'Omar', initials: 'OM', task: 'Checked off: chapter 11', state: 'checked' },
    ],
  },
  {
    id: 'quiet-cafe',
    name: 'Quiet Café',
    tagline: 'Warm cups, low murmur, steady hands.',
    clock: '10:05 local',
    capacity: 10,
    taskPool: [
      'Drafting a proposal',
      'Answering inbox zero',
      'Designing a landing page',
      'Editing a client deck',
      'Writing a newsletter',
      'Outlining a roadmap',
      'Ignoring the pastry case',
    ],
    peers: [
      { id: 'p-rosa', name: 'Rosa', initials: 'RO', task: 'Drafting a proposal', state: 'focusing' },
      { id: 'p-dan', name: 'Dan', initials: 'DA', task: 'Editing a deck', state: 'focusing' },
      { id: 'p-isha', name: 'Isha', initials: 'IS', task: 'Designing a landing page', state: 'focusing' },
      { id: 'p-bruno', name: 'Bruno', initials: 'BR', task: 'Espresso refill', state: 'break' },
      { id: 'p-tara', name: 'Tara', initials: 'TA', task: 'Writing a newsletter', state: 'focusing' },
      { id: 'p-elias', name: 'Elias', initials: 'EL', task: 'Checked off: invoice run', state: 'checked' },
      { id: 'p-mina', name: 'Mina', initials: 'MI', task: 'Roadmap outline', state: 'focusing' },
    ],
  },
  {
    id: 'design-sprint',
    name: 'Design Sprint',
    tagline: 'Moodboards open, opinions kind, timers short.',
    clock: '14:00 local',
    capacity: 6,
    taskPool: [
      'Wireframing onboarding',
      'Auditing colour contrast',
      'Prototyping in Figma',
      'Naming a component',
      'Writing microcopy',
      'Redrawing an icon set',
      'Critiquing a flow',
    ],
    peers: [
      { id: 'p-zara', name: 'Zara', initials: 'ZA', task: 'Wireframing onboarding', state: 'focusing' },
      { id: 'p-neil', name: 'Neil', initials: 'NE', task: 'Auditing contrast', state: 'focusing' },
      { id: 'p-pia', name: 'Pia', initials: 'PI', task: 'Prototyping in Figma', state: 'focusing' },
      { id: 'p-hugo', name: 'Hugo', initials: 'HU', task: 'Stretching legs', state: 'break' },
      { id: 'p-femi', name: 'Femi', initials: 'FE', task: 'Writing microcopy', state: 'focusing' },
      { id: 'p-iris', name: 'Iris', initials: 'IR', task: 'Checked off: icon set', state: 'checked' },
    ],
  },
];

export const DEFAULT_ROOM_ID = ROOMS[0].id;

export function getRoom(roomId) {
  return ROOMS.find((room) => room.id === roomId) ?? ROOMS[0];
}

export const PEER_STATE_META = Object.freeze({
  focusing: { label: 'Focusing', tone: 'accent' },
  break: { label: 'On a break', tone: 'accent2' },
  checked: { label: 'Checked off', tone: 'muted' },
});
