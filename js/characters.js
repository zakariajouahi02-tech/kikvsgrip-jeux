// Kik and Grip as SVG. Same coordinates, colours and stroke widths as kik_sprite / grip_sprite
// in zakariajouahi02-tech/kikvsgrip-robots (kikgrip.py), so they match the videos.
const OUT = '#161616', WHITE = '#fff', DARK = '#1a1a1a', LIME = '#a0e230', LIME_D = '#76b81e', MOUTH = '#6e141e', TONGUE = '#f06e7d';
const rad = (a) => (a * Math.PI) / 180;
const n = (v) => +v.toFixed(2);
let uid = 0;

const oval = (x0, y0, x1, y1, fill, extra = '') =>
  `<ellipse cx="${n((x0 + x1) / 2)}" cy="${n((y0 + y1) / 2)}" rx="${n((x1 - x0) / 2)}" ry="${n((y1 - y0) / 2)}" fill="${fill}"${extra}/>`;
const line = (points, color, width) =>
  `<polyline points="${points.map((p) => p.map(n).join(',')).join(' ')}" fill="none" stroke="${color}" stroke-width="${n(width)}" stroke-linecap="round" stroke-linejoin="round"/>`;
const poly = (points, fill) => `<polygon points="${points.map((p) => p.map(n).join(',')).join(' ')}" fill="${fill}"/>`;
const box = (x0, y0, x1, y1, r, fill) => `<rect x="${x0}" y="${y0}" width="${x1 - x0}" height="${y1 - y0}" rx="${r}" fill="${fill}"/>`;
// Pillow draws the stroke of an arc inside its box, angles clockwise from 3 o'clock.
function arc(x0, y0, x1, y1, a0, a1, color, width) {
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, rx = (x1 - x0 - width) / 2, ry = (y1 - y0 - width) / 2;
  const p = (a) => `${n(cx + rx * Math.cos(rad(a)))} ${n(cy + ry * Math.sin(rad(a)))}`;
  return `<path d="M${p(a0)}A${n(rx)} ${n(ry)} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${p(a1)}" fill="none" stroke="${color}" stroke-width="${n(width)}" stroke-linecap="round"/>`;
}

const PENTS = [[0, 0.86, 0.3, 0], [-0.88, 0.32, 0.28, 10], [0.88, 0.32, 0.28, -10], [-0.64, -0.8, 0.26, 20], [0.64, -0.8, 0.26, -20]];
const KIK_BROWS = {
  happy: [[-0.5, -0.46], [-0.14, -0.52]],
  determined: [[-0.5, -0.57], [-0.12, -0.41]],
  shocked: [[-0.48, -0.64], [-0.14, -0.7]],
  cheer: [[-0.5, -0.52], [-0.14, -0.6]],
};

export function kik(expr = 'happy', look = [0, 0]) {
  const cx = 390, cy = 410, R = 270, id = `kik${++uid}`;
  let s = `<circle cx="${cx}" cy="${cy}" r="${R + 13}" fill="${OUT}"/><clipPath id="${id}"><circle cx="${cx}" cy="${cy}" r="${R}"/></clipPath>`;
  s += `<g clip-path="url(#${id})"><circle cx="${cx}" cy="${cy}" r="${R}" fill="#d6dce8"/>${oval(cx - R - 55, cy - R - 60, cx + R - 55, cy + R - 60, '#fafafa')}`;
  for (const [dx, dy, size, rot] of PENTS) {
    s += poly([0, 1, 2, 3, 4].map((k) => [cx + dx * R + size * R * Math.cos(rad(-90 + 72 * k + rot)), cy + dy * R + size * R * Math.sin(rad(-90 + 72 * k + rot))]), '#202024');
  }
  s += '</g>';
  const ew = 0.21 * R, eh = 0.27 * R, ey = cy - 0.08 * R;
  for (const side of [-1, 1]) {
    const x = cx + side * 0.3 * R;
    if (expr === 'cheer') { s += arc(x - ew, ey - eh * 0.5, x + ew, ey + eh * 1.1, 200, 340, OUT, 0.08 * R); continue; }
    s += oval(x - ew - 9, ey - eh - 9, x + ew + 9, ey + eh + 9, OUT) + oval(x - ew, ey - eh, x + ew, ey + eh, WHITE);
    const pr = (expr === 'shocked' ? 0.08 : 0.12) * R, px = x + look[0] * 0.08 * R, py = ey + look[1] * 0.12 * R, hr = 0.045 * R;
    s += oval(px - pr, py - pr, px + pr, py + pr, OUT);
    s += oval(px - 0.04 * R - hr, py - 0.05 * R - hr, px - 0.04 * R + hr, py - 0.05 * R + hr, WHITE);
  }
  const [[x1, y1], [x2, y2]] = KIK_BROWS[expr];
  for (const m of [1, -1]) s += line([[cx + m * x1 * R, cy + y1 * R], [cx + m * x2 * R, cy + y2 * R]], OUT, 0.085 * R);
  if (expr === 'happy') s += arc(cx - 0.16 * R, cy + 0.14 * R, cx + 0.16 * R, cy + 0.4 * R, 20, 160, OUT, 0.06 * R);
  if (expr === 'determined') s += arc(cx - 0.04 * R, cy + 0.16 * R, cx + 0.24 * R, cy + 0.38 * R, 15, 150, OUT, 0.06 * R);
  if (expr === 'cheer') {
    const rx = 0.193 * R, ry = 0.203 * R, y = cy + 0.27 * R;
    s += `<path d="M${n(cx - rx)} ${n(y)}A${n(rx)} ${n(ry)} 0 0 0 ${n(cx + rx)} ${n(y)}Z" fill="${MOUTH}" stroke="${OUT}" stroke-width="${n(0.035 * R)}" stroke-linejoin="round"/>`;
    s += oval(cx - 0.09 * R, cy + 0.33 * R, cx + 0.09 * R, cy + 0.44 * R, TONGUE);
  }
  if (expr === 'shocked') s += oval(cx - 0.06 * R, cy + 0.205 * R, cx + 0.06 * R, cy + 0.395 * R, MOUTH, ` stroke="${OUT}" stroke-width="${n(0.03 * R)}"`);
  return `<svg class="kik" viewBox="100 120 580 580" aria-hidden="true" focusable="false">${s}</svg>`;
}

const FINGERS = [[[250, 480], [226, 185], 76], [[322, 470], [316, 135], 82], [[392, 470], [402, 152], 80], [[456, 490], [484, 226], 70]];
const THUMB = [[210, 620], [112, 480], 86];
const fingerX = ([[x0, y0], [x1, y1]], y) => x0 + ((y0 - y) / (y0 - y1)) * (x1 - x0);

export function grip(expr = 'smug', look = [0, 0.3]) {
  let s = line([[292, 770], [286, 850]], DARK, 32) + line([[408, 770], [414, 850]], DARK, 32) + oval(236, 830, 306, 872, DARK) + oval(394, 830, 464, 872, DARK);
  const o = 13;
  for (const [p0, p1, w] of [THUMB, ...FINGERS]) s += line([p0, p1], OUT, w + 2 * o);
  s += box(190 - o, 395 - o, 510 + o, 725 + o, 100 + o, OUT) + box(196 - o, 690 - o, 504 + o, 792 + o, 40, OUT);
  for (const [p0, p1, w] of [THUMB, ...FINGERS]) s += line([p0, p1], LIME, w);
  s += box(190, 395, 510, 725, 100, LIME) + box(470, 500, 505, 640, 17, LIME_D);
  for (let i = 0; i < 3; i++) {
    const a = FINGERS[i], b = FINGERS[i + 1], top = Math.max(a[1][1], b[1][1]) + 34;
    s += line([398, top].map((y) => [(fingerX(a, y) + fingerX(b, y)) / 2, y]), OUT, 8);
  }
  for (const f of FINGERS) { const x = fingerX(f, 374), w = f[2] * 0.28; s += arc(x - w, 364, x + w, 384, 200, 340, LIME_D, 5); }
  s += box(196, 690, 504, 792, 34, DARK) + box(204, 730, 496, 750, 0, '#484848');

  const gew = 50, geh = 56;
  [[285, 525], [415, 525]].forEach(([x, y], i) => {
    const inner = i === 0 ? 1 : -1;
    s += oval(x - gew - 10, y - geh - 10, x + gew + 10, y + geh + 10, OUT) + oval(x - gew, y - geh, x + gew, y + geh, WHITE);
    const pr = expr === 'panicked' ? 13 : 20, px = x + look[0] * 16, py = y + (expr === 'panicked' ? 0 : 20) + look[1] * 10;
    s += oval(px - pr, py - pr, px + pr, py + pr, OUT) + oval(px - 9, py - 11, px - 1, py - 3, WHITE);
    const lid = { grumpy: [-0.05, 0.25], smug: [-0.08, -0.08] }[expr];
    if (lid) {
      const yo = y + lid[0] * geh, yi = y + lid[1] * geh, xo = x - inner * (gew + 12), xi = x + inner * (gew + 12);
      s += poly([[xo, y - geh - 16], [xi, y - geh - 16], [xi, yi], [xo, yo]], LIME) + line([[x - inner * gew, yo], [x + inner * gew, yi]], OUT, 11);
    }
  });
  const brows = {
    smug: [[[234, 462], [322, 466]], [[466, 438], [378, 454]]],
    grumpy: [[[232, 452], [322, 480]], [[468, 452], [378, 480]]],
    panicked: [[[234, 462], [322, 438]], [[466, 462], [378, 438]]],
  }[expr];
  for (const b of brows) s += line(b, OUT, 24);
  if (expr === 'grumpy') s += arc(318, 622, 382, 662, 200, 340, OUT, 10);
  if (expr === 'smug') s += arc(330, 596, 402, 634, 20, 160, OUT, 10);
  if (expr === 'panicked') s += oval(336.5, 607.5, 363.5, 648.5, MOUTH, ` stroke="${OUT}" stroke-width="7"`);
  return `<svg class="grip" viewBox="50 75 480 802" aria-hidden="true" focusable="false">${s}</svg>`;
}
