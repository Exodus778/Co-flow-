/**
 * themes.js — the curated palette registry.
 *
 * Colours live in CSS (see index.css); this file only carries the metadata the
 * UI needs: labels, swatches for the switcher and the browser chrome colour.
 */

export const THEMES = [
  {
    id: 'midnight',
    name: 'Midnight',
    description: 'Obsidian calm',
    swatches: ['#09090B', '#121215', '#6366F1', '#F59E0B'],
    themeColor: '#09090B',
  },
  {
    id: 'matcha',
    name: 'Matcha',
    description: 'Organic moss',
    swatches: ['#141A17', '#1C2420', '#84CC16', '#FCD34D'],
    themeColor: '#141A17',
  },
  {
    id: 'paper',
    name: 'Paper',
    description: 'Editorial ink',
    swatches: ['#F8F6F1', '#FFFFFF', '#EA580C', '#18181B'],
    themeColor: '#F8F6F1',
  },
];

export const THEME_IDS = THEMES.map((theme) => theme.id);
export const DEFAULT_THEME = 'midnight';

export const getTheme = (id) => THEMES.find((theme) => theme.id === id) ?? THEMES[0];
