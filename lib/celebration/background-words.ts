import type { CSSProperties } from 'react';
import { createSeededRandom } from './random';

export type BackgroundWord = {
  id: number;
  text: string;
  style: CSSProperties;
};

const WORDS = [
  '100',
  'congrats',
  '100',
  'well done',
  'thank you',
  'yay',
  '100 followers',
  'you did it',
  'cheers',
  '#100',
  'hooray',
  'milestone',
  'congratulations',
  '100!',
];
const FONT_FAMILIES = [
  'var(--font-pacifico), cursive',
  'var(--font-space-grotesk), sans-serif',
  'var(--font-neonderthaw), cursive',
];
const SCRIPT_FONT_INDEX = 2;
const COLORS = [
  'rgba(255,255,255,.18)',
  'rgba(255,216,77,.22)',
  'rgba(255,59,78,.22)',
  'rgba(25,240,176,.18)',
];
const COLUMNS = 11;
const ROWS = 9;

function buildBackgroundWords(): BackgroundWord[] {
  const random = createSeededRandom(4242);
  const words: BackgroundWord[] = [];

  for (let row = 0; row < ROWS; row++) {
    for (let column = 0; column < COLUMNS; column++) {
      const text = WORDS[Math.floor(random() * WORDS.length)];
      const fontIndex = Math.floor(random() * FONT_FAMILIES.length);
      const size = fontIndex === SCRIPT_FONT_INDEX ? 26 + random() * 22 : 13 + random() * 17;
      const left = ((column + 0.2 + random() * 0.6) / COLUMNS) * 100;
      const top = ((row + 0.2 + random() * 0.6) / ROWS) * 100;
      const color = COLORS[Math.floor(random() * COLORS.length)];
      const rotation = random() * 70 - 35;

      words.push({
        id: words.length,
        text,
        style: {
          position: 'absolute',
          whiteSpace: 'nowrap',
          left: `${left.toFixed(1)}%`,
          top: `${top.toFixed(1)}%`,
          fontFamily: FONT_FAMILIES[fontIndex],
          fontSize: `${size.toFixed(0)}px`,
          color,
          transform: `translate(-50%,-50%) rotate(${rotation.toFixed(0)}deg)`,
        },
      });
    }
  }

  return words;
}

export const BACKGROUND_WORDS = buildBackgroundWords();
