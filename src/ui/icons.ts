import { PICO } from '../world/palette';

// Tiny pixel-art icons as crisp SVGs: one <rect> per pixel run.
function pixelSvg(rows: string[], palette: Record<string, string>): string {
  const rects: string[] = [];
  rows.forEach((row, y) => {
    let x = 0;
    while (x < row.length) {
      const c = row[x];
      let run = 1;
      while (row[x + run] === c) run++;
      if (palette[c]) rects.push(`<rect x="${x}" y="${y}" width="${run}" height="1" fill="${palette[c]}"/>`);
      x += run;
    }
  });
  return `<svg viewBox="0 0 ${rows[0].length} ${rows.length}" aria-hidden="true" focusable="false">${rects.join('')}</svg>`;
}

const TROPHY = [
  '..YYYYYYYY..',
  'OOYYYYYYWYOO',
  'O.YYYYYYWY.O',
  'O.YYYYYYYY.O',
  '.OYYYYYYYYO.',
  '..YYYYYYYY..',
  '...YYYYYY...',
  '....YYYY....',
  '.....YY.....',
  '.....YY.....',
  '...OOOOOO...',
  '...OOOOOO...',
];

const SPEAKER_ON = ['...W....', '..WW..B.', 'WWWW.B.B', 'WWWW.B.B', 'WWWW.B.B', 'WWWW.B.B', '..WW..B.', '...W....'];
const SPEAKER_OFF = ['...W....', '..WW....', 'WWWW.R.R', 'WWWW..R.', 'WWWW..R.', 'WWWW.R.R', '..WW....', '...W....'];

export const TROPHY_ICON = pixelSvg(TROPHY, { Y: PICO.yellow, O: PICO.orange, W: PICO.white });
export const LOCKED_TROPHY_ICON = pixelSvg(TROPHY, { Y: PICO.darkGrey, O: PICO.darkGrey, W: PICO.indigo });
export const SPEAKER_ON_ICON = pixelSvg(SPEAKER_ON, { W: PICO.white, B: PICO.blue });
export const SPEAKER_OFF_ICON = pixelSvg(SPEAKER_OFF, { W: PICO.white, R: PICO.red });
