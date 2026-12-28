// Draws the poster of a quiz. The same text always gives the same colours and shapes, so a
// quiz is easy to recognise on every page. Small and large covers are cut from the same poster.

const TILE = 40;
const ROWS = 4; // drawn for every cover, so a low one is the top of a high one

// The first colour is the main one.
const PALETTES = [
  ['#ffc845', '#e4572e', '#fff3d1', '#2b2350'],
  ['#ff8b6a', '#ffd9a0', '#7a1f3d', '#fff0e6'],
  ['#7fd8b4', '#12694f', '#fff1b8', '#ff9b73'],
  ['#8cc7f7', '#1f4fa8', '#ffe08a', '#f5fbff'],
  ['#8a2c5e', '#ff9db0', '#ffc845', '#ffe9ef'],
  ['#2a48c2', '#ffb43d', '#8fd6f2', '#eef2ff'],
  ['#175c4a', '#f7c548', '#f58a6b', '#d9f5e8'],
  ['#c9b6f7', '#5b3bb0', '#ffd9a8', '#fbf8ff'],
];

// Each shape fills one 40 x 40 tile.
const SHAPES = [
  'M0 0h40a40 40 0 0 1-40 40z', // quarter circle
  'M0 0h40a20 20 0 0 1-40 0z', // half circle
  'M0 0h40L0 40z', // triangle
  'M0 0h20a20 20 0 0 1 20 20v20H20A20 20 0 0 1 0 20z', // leaf
  'M20 4a16 16 0 1 1 0 32a16 16 0 1 1 0-32z', // circle
  'M0 0h40v8H0zM0 16h40v8H0zM0 32h40v8H0z', // stripes
  'M0 0h13v13H0zM27 0h13v13H27zM13 13h14v14H13zM0 27h13v13H0zM27 27h13v13H27z', // checkers
];

// Turns a text into a number, and that number into a fixed row of "random" choices.
function choicesFor(text) {
  let seed = 1;
  for (const letter of text.trim().toLowerCase()) seed = (seed * 31 + letter.codePointAt(0)) % 2147483647;
  return (max) => {
    seed = (seed * 48271) % 2147483647;
    return seed % max;
  };
}

export function svg(tag, attributes) {
  const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
  return node;
}

export function cover(text, columns, rows) {
  const choose = choicesFor(text);
  const palette = PALETTES[choose(PALETTES.length)];
  const first = choose(SHAPES.length);
  const shapes = [first, first + 1 + choose(3), first + 4 + choose(2)].map((i) => SHAPES[i % SHAPES.length]);

  const poster = svg('svg', {
    class: 'cover',
    viewBox: `0 0 ${columns * TILE} ${rows * TILE}`,
    preserveAspectRatio: 'xMidYMid slice',
    'aria-hidden': 'true',
  });
  // Every shape is a little larger than its tile. Without that, a thin line shows between two tiles.
  const bleed = 'translate(-0.4 -0.4) scale(1.02)';
  for (let x = 0; x < columns; x += 1) {
    for (let y = 0; y < Math.max(rows, ROWS); y += 1) {
      const back = choose(3) === 0 ? 1 + choose(3) : 0; // mostly the main colour
      const front = (back + 1 + choose(3)) % 4;
      const turn = choose(4) * 90;
      const shape = shapes[choose(shapes.length)];
      if (y >= rows) continue;
      const tile = svg('g', { transform: `translate(${x * TILE} ${y * TILE})` });
      tile.append(
        svg('rect', { width: TILE + 0.5, height: TILE + 0.5, fill: palette[back] }),
        svg('path', { d: shape, fill: palette[front], transform: `rotate(${turn} 20 20) ${bleed}` })
      );
      poster.append(tile);
    }
  }
  return poster;
}
