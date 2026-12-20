// Cartoon arms for rock / paper / scissors: flat fill, thick dark outline. Pure SVG.
// The arm enters from the LEFT and points RIGHT; mirror it with CSS (scaleX(-1)) for the right player.
const INK = '#3d4250';
const SW = 6;

const r = (x, y, w, h, rx, fill, extra = '') =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${fill}" stroke="${INK}" stroke-width="${SW}" stroke-linejoin="round" ${extra}/>`;

function handBody(move, c) {
  const arm = r(-20, 50, 125, 34, 10, c);
  if (move === 'rock') {
    return arm + r(92, 28, 66, 78, 22, c) +
      r(136, 30, 34, 20, 10, c) + r(140, 48, 34, 20, 10, c) + r(140, 66, 34, 20, 10, c) + r(134, 84, 32, 20, 10, c) +
      r(100, 20, 46, 22, 11, c);
  }
  if (move === 'paper') {
    return arm + r(92, 34, 58, 66, 20, c) +
      r(132, 30, 78, 18, 9, c) + r(136, 49, 84, 18, 9, c) + r(136, 68, 80, 18, 9, c) + r(130, 87, 66, 17, 8.5, c) +
      r(104, 8, 22, 48, 11, c, 'transform="rotate(32 115 32)"');
  }
  // scissors: two long fingers in a V, the rest curled
  return arm + r(92, 30, 62, 74, 20, c) +
    r(132, 26, 86, 18, 9, c, 'transform="rotate(-14 136 35)"') +
    r(134, 46, 86, 18, 9, c, 'transform="rotate(10 138 55)"') +
    r(138, 64, 32, 19, 9.5, c) + r(132, 82, 30, 19, 9.5, c) +
    r(104, 72, 44, 21, 10.5, c);
}

// Full arm, for the arena. color: fill colour.
export const arm = (move, color = '#ff8a2a', cls = '') =>
  `<svg class="arm-svg ${cls}" viewBox="-20 0 250 120" aria-hidden="true">${handBody(move, color)}</svg>`;

// Square icon (hand only, no long arm) for buttons and the verifier.
export const moveIcon = (move, size = 64, color = '#ffffff') =>
  `<svg class="ico" width="${size}" height="${size}" viewBox="78 0 150 120" aria-hidden="true">${handBody(move, color)}</svg>`;

export const MOVE_NAMES = { rock: 'Rock', paper: 'Paper', scissors: 'Scissors' };
