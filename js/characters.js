// Kik and Grip as SVG: the characters of the videos (kikgrip.py in zakariajouahi02-tech/kikvsgrip-robots),
// redrawn with volume, glossy eyes, a modern ball and a padded keeper glove.
// Only attributes, no style="": the page's security policy refuses inline styles.
const INK = '#0c0c16', WHITE = '#fff', MOUTH = '#7a1024', TONGUE = '#ff7a8a';
const rad = (a) => (a * Math.PI) / 180;
const n = (v) => +v.toFixed(1);
let uid = 0;

const oval = (cx, cy, rx, ry, fill, extra = '') => `<ellipse cx="${n(cx)}" cy="${n(cy)}" rx="${n(rx)}" ry="${n(ry)}" fill="${fill}" ${extra}/>`;
const shape = (d, fill, extra = '') => `<path d="${d}" fill="${fill}" ${extra}/>`;
const stroke = (d, color, width, extra = '') => `<path d="${d}" fill="none" stroke="${color}" stroke-width="${n(width)}" stroke-linecap="round" stroke-linejoin="round" ${extra}/>`;
const box = (x0, y0, x1, y1, r, fill, extra = '') => `<rect x="${x0}" y="${y0}" width="${x1 - x0}" height="${y1 - y0}" rx="${r}" fill="${fill}" ${extra}/>`;
const stops = (list) => list.map(([at, color, op = 1]) => `<stop offset="${at}" stop-color="${color}" stop-opacity="${op}"/>`).join('');
const radial = (id, at, list) => `<radialGradient id="${id}" ${at}>${stops(list)}</radialGradient>`;
const linear = (id, at, list) => `<linearGradient id="${id}" ${at}>${stops(list)}</linearGradient>`;
const mirror = (cx, s) => `<g transform="matrix(-1 0 0 1 ${2 * cx} 0)">${s}</g>`;

// A glossy eye. lid: how far the eyelid comes down on the outer and inner side, 0 open to 1 shut.
function eye(id, x, y, rx, ry, { iris, r, look, lid, skin, inner = 1 }) {
  const px = x + look[0] * (rx - r) * 0.85, py = y + look[1] * (ry - r) * 0.85;
  let s = `<clipPath id="${id}"><ellipse cx="${n(x)}" cy="${n(y)}" rx="${n(rx)}" ry="${n(ry)}"/></clipPath>` + oval(x, y, rx + 10, ry + 10, INK);
  s += `<g clip-path="url(#${id})">${oval(x, y, rx, ry, WHITE)}${oval(x, y - ry * 1.12, rx * 1.3, ry * 0.62, '#b9c6e6', 'opacity=".55"')}`;
  s += oval(px, py, r, r, INK) + oval(px, py, r - 5, r - 5, iris) + oval(px, py, r * 0.55, r * 0.55, INK);
  s += oval(px - r * 0.34, py - r * 0.4, r * 0.32, r * 0.32, WHITE) + oval(px + r * 0.4, py + r * 0.4, r * 0.15, r * 0.15, WHITE);
  if (lid) {
    const [o, i] = lid.map((v) => y - ry + v * 2 * ry), xo = x - inner * (rx + 6), xi = x + inner * (rx + 6);
    const edge = `M${n(xo)} ${n(o)}Q${n(x)} ${n((o + i) / 2 + 10)} ${n(xi)} ${n(i)}`;
    s += shape(`${edge}V${n(y - ry - 8)}H${n(xo)}Z`, skin) + stroke(edge, INK, 11);
  }
  return s + '</g>';
}
// A brow that gets thicker towards the nose.
function brow([x0, y0], [x1, y1], w, bend = 0) {
  w -= 7; // the rounded outline adds the rest
  const mx = (x0 + x1) / 2, my = (y0 + y1) / 2 - bend;
  return shape(`M${n(x0)} ${n(y0)}Q${n(mx)} ${n(my - w * 0.4)} ${n(x1)} ${n(y1 - w * 0.5)}V${n(y1 + w * 0.5)}Q${n(mx)} ${n(my + w * 0.45)} ${n(x0)} ${n(y0)}Z`, INK, `stroke="${INK}" stroke-width="18" stroke-linejoin="round"`);
}
const grin = (cx, y, w, h) => {
  const d = `M${cx - w} ${y}Q${cx} ${y + h * 0.22} ${cx + w} ${y}C${cx + w} ${y + h * 0.75} ${cx + w * 0.55} ${y + h} ${cx} ${y + h}S${cx - w} ${y + h * 0.75} ${cx - w} ${y}Z`;
  const id = `grin${++uid}`;
  return `<clipPath id="${id}"><path d="${d}"/></clipPath>${shape(d, MOUTH)}<g clip-path="url(#${id})">${oval(cx, y + h * 1.02, w * 0.62, h * 0.38, TONGUE)}${box(cx - w, y - 6, cx + w, y + h * 0.3, 8, WHITE)}</g>${stroke(d, INK, 11)}`;
};

/* ---------- Kik ---------- */
const C = [390, 410], R = 270;
// Panels are laid on a sphere, so they bend and narrow near the edge. [x, y, size in degrees, turn]
const PANELS = [[0, 0.87, 23, 36], [-0.93, 0.25, 24, 36], [0.93, 0.25, 24, 36], [-0.6, -0.72, 22, 36], [0.6, -0.72, 22, 36]];
function onBall([dx, dy], a, t) {
  const l = Math.hypot(dx, dy), z = Math.sqrt(1 - l * l), radialDir = [(dx / l) * z, (dy / l) * z, -l], side = [-dy / l, dx / l, 0];
  const c = Math.cos(rad(a)), s = Math.sin(rad(a)), u = Math.cos(t), v = Math.sin(t);
  return [0, 1].map((k) => C[k] + R * (c * [dx, dy][k] + s * (u * radialDir[k] + v * side[k])));
}
const corner = ([dx, dy, size, turn], k, grow = 1) => onBall([dx, dy], size * grow, rad(turn + 72 * k));
const panel = (p) => 'M' + [...Array(50).keys()].map((i) => {
  const t = 7.2 * i, edge = Math.cos(rad(36)) / Math.cos(rad((t % 72) - 36)); // straight sides, bent by the ball
  return onBall([p[0], p[1]], p[2] * (0.88 * edge + 0.09), rad(p[3] + t)).map(n).join(' ');
}).join('L') + 'Z';
// a seam joins the two closest corners of neighbouring panels
const SEAMS = [[0, 1], [0, 2], [1, 3], [2, 4], [3, 4]].map(([i, j]) => {
  let best;
  for (let a = 0; a < 5; a++) for (let b = 0; b < 5; b++) {
    const p = corner(PANELS[i], a), q = corner(PANELS[j], b), d = Math.hypot(p[0] - q[0], p[1] - q[1]);
    if (!best || d < best.d) best = { d, p, q };
  }
  const { p, q } = best, m = [0, 1].map((k) => C[k] + ((p[k] + q[k]) / 2 - C[k]) * 1.04);
  return `M${p.map(n).join(' ')}Q${m.map(n).join(' ')} ${q.map(n).join(' ')}`;
}).join('');
const PANEL_PATHS = PANELS.map(panel).join('');
const KIK_BROWS = {
  happy: [[222, 282], [330, 268], 20, 14],
  determined: [[226, 252], [348, 296], 26, 4],
  shocked: [[226, 246], [322, 216], 18, 14],
  cheer: [[222, 262], [326, 244], 20, 18],
};

export function kik(expr = 'happy', look = [0, 0]) {
  const k = `kik${++uid}`, [cx, cy] = C;
  let s = '<defs>' + radial(`${k}b`, 'cx=".36" cy=".26" r=".82"', [[0, '#fff'], [0.45, '#f6f9ff'], [0.74, '#cfdcf5'], [1, '#8fa6d8']])
    + linear(`${k}p`, 'x1=".2" y1="0" x2=".8" y2="1"', [[0, '#3a4470'], [0.5, '#1b2038'], [1, '#0b0d1c']])
    + radial(`${k}i`, 'cx=".5" cy=".75" r=".75"', [[0, '#5fe0ff'], [0.55, '#1f86ff'], [1, '#0d3fb8']])
    + `<clipPath id="${k}c"><circle cx="${cx}" cy="${cy}" r="${R}"/></clipPath></defs>`;
  s += oval(cx, cy, R + 13, R + 13, INK) + oval(cx, cy, R, R, `url(#${k}b)`);
  s += `<g clip-path="url(#${k}c)">`;
  // light bounced from below, under the panels
  s += stroke(`M${cx + 238} ${cy + 60}A246 246 0 0 1 ${cx + 60} ${cy + 238}`, '#8fdcff', 11, 'opacity=".7"');
  s += `${stroke(SEAMS, '#9fb1da', 7)}${shape(PANEL_PATHS, `url(#${k}p)`, `stroke="url(#${k}p)" stroke-width="16" stroke-linejoin="round"`)}`;
  s += `<g transform="rotate(-42 236 236)">${oval(258, 206, 54, 17, WHITE, 'opacity=".9"')}</g>${oval(182, 282, 10, 14, WHITE, 'opacity=".9"')}</g>`;
  if (expr !== 'determined') s += oval(cx - 158, cy + 82, 34, 20, '#ff8fa3', 'opacity=".5"') + oval(cx + 158, cy + 82, 34, 20, '#ff8fa3', 'opacity=".5"');
  if (expr === 'cheer') {
    const shut = stroke('M246 398Q306 306 366 398', INK, 24); // squeezed shut with joy
    s += shut + mirror(cx, shut);
  } else {
    const o = { iris: `url(#${k}i)`, r: expr === 'shocked' ? 26 : 44, look };
    s += eye(`${k}l`, cx - 82, cy - 26, 62, 78, o) + eye(`${k}r`, cx + 82, cy - 26, 62, 78, o);
  }
  const b = brow(...KIK_BROWS[expr]);
  s += b + mirror(cx, b);
  if (expr === 'happy') s += stroke(`M${cx - 56} ${cy + 88}Q${cx} ${cy + 142} ${cx + 56} ${cy + 88}`, INK, 17);
  if (expr === 'determined') s += stroke(`M${cx - 38} ${cy + 108}Q${cx + 24} ${cy + 134} ${cx + 66} ${cy + 82}`, INK, 17) + stroke(`M${cx + 54} ${cy + 74}L${cx + 80} ${cy + 88}`, INK, 13);
  if (expr === 'cheer') s += grin(cx, cy + 30, 88, 108);
  if (expr === 'shocked') s += oval(cx, cy + 114, 27, 38, MOUTH, `stroke="${INK}" stroke-width="11"`) + oval(cx, cy + 132, 15, 11, TONGUE);
  return `<svg class="kik" viewBox="100 120 580 580" aria-hidden="true" focusable="false">${s}</svg>`;
}

/* ---------- Grip ---------- */
// from the base to the tip, then the width
const FINGERS = [[[240, 500], [222, 250], 84], [[318, 490], [312, 200], 90], [[398, 490], [406, 212], 88], [[466, 510], [488, 280], 78]];
const THUMB = [[214, 632], [110, 506], 92];
const along = ([p0, p1], t) => [0, 1].map((k) => p0[k] + (p1[k] - p0[k]) * t);
const limb = (p, from = 0, to = 1) => `M${along(p, from).map(n).join(' ')}L${along(p, to).map(n).join(' ')}`;
const BOOT = 'M226 868V842Q226 816 254 814L300 812Q316 812 316 832V868Z';

export function grip(expr = 'smug', look = [0, 0.3]) {
  const g = `grip${++uid}`, limbs = [THUMB, ...FINGERS];
  const at = (x0, y0, x1, y1) => `gradientUnits="userSpaceOnUse" x1="${x0}" y1="${y0}" x2="${x1}" y2="${y1}"`;
  let s = '<defs>' + linear(`${g}f`, at(150, 180, 520, 720), [[0, '#d4ff66'], [0.45, '#a0e230'], [1, '#6fbb14']])
    + linear(`${g}d`, at(200, 200, 480, 480), [[0, '#edffb0'], [1, '#b9f04a']])
    + linear(`${g}c`, at(0, 690, 0, 792), [[0, '#3a4470'], [1, '#12152a']])
    + radial(`${g}i`, 'cx=".5" cy=".75" r=".75"', [[0, '#ffe04a'], [0.6, '#ff9a1f'], [1, '#c2510a']]) + '</defs>';
  // boots
  const leg = stroke('M290 780V830', INK, 40) + shape(BOOT, '#2b8bff', `stroke="${INK}" stroke-width="11" stroke-linejoin="round"`) + box(222, 854, 320, 872, 8, WHITE, `stroke="${INK}" stroke-width="8"`) + stroke('M262 828L286 826M258 841L284 839', WHITE, 6);
  s += leg + mirror(350, leg);
  // glove: one dark silhouette, then the latex on top
  for (const p of limbs) s += stroke(limb(p), INK, p[2] + 26);
  s += box(177, 410, 523, 738, 112, INK);
  for (const p of limbs) s += stroke(limb(p), `url(#${g}f)`, p[2]);
  s += box(190, 423, 510, 725, 100, `url(#${g}f)`);
  for (let i = 0; i < 3; i++) { // gaps between the fingers
    const a = along(FINGERS[i], 0.12), b = along(FINGERS[i + 1], 0.12), c = along(FINGERS[i], 0.8), d = along(FINGERS[i + 1], 0.8);
    s += stroke(`M${n((a[0] + b[0]) / 2)} ${n((a[1] + b[1]) / 2 - 16)}L${n((c[0] + d[0]) / 2)} ${n((c[1] + d[1]) / 2)}`, INK, 10);
  }
  for (const p of FINGERS) s += stroke(limb(p, 0.71, 1), `url(#${g}d)`, p[2] * 0.52) + stroke(limb(p, 0.4, 0.47), `url(#${g}d)`, p[2] * 0.52); // foam pads
  s += stroke(limb(THUMB, 0.62, 1), `url(#${g}d)`, 46);
  s += stroke('M494 520V622Q492 690 432 704', '#5aa00c', 14, 'opacity=".55"');
  // strap
  s += box(186, 694, 514, 796, 38, INK) + box(198, 704, 502, 786, 28, `url(#${g}c)`) + box(210, 712, 490, 720, 4, '#7f8fc4', 'opacity=".6"');
  s += box(376, 708, 478, 782, 16, '#ffde00', `stroke="${INK}" stroke-width="9"`) + stroke('M404 730L420 745L404 760M432 730L448 745L432 760', INK, 9);

  const wide = expr === 'panicked';
  const lid = { smug: [0.36, 0.42], grumpy: [0.2, 0.5] }[expr];
  const o = { iris: `url(#${g}i)`, r: wide ? 20 : 34, look: wide ? [look[0], 0] : [look[0], Math.max(look[1], 0.35)], lid, skin: '#7fca1c' };
  s += eye(`${g}l`, 282, 542, 56, 62, { ...o, inner: 1 }) + eye(`${g}r`, 418, 542, 56, 62, { ...o, inner: -1 });
  const brows = {
    smug: [[[222, 478], [322, 486], 22, 4], [[476, 440], [376, 466], 22, 16]],
    grumpy: [[[222, 456], [330, 502], 26, 2], [[478, 456], [370, 502], 26, 2]],
    panicked: [[[222, 470], [318, 440], 18, 12], [[478, 470], [382, 440], 18, 12]],
  }[expr];
  for (const b of brows) s += brow(...b);
  if (expr === 'smug') s += stroke('M316 648Q366 672 408 632', INK, 14) + stroke('M398 624L420 640', INK, 11);
  if (expr === 'grumpy') s += stroke('M314 664Q350 632 386 664', INK, 14);
  if (expr === 'panicked') s += oval(350, 648, 24, 30, MOUTH, `stroke="${INK}" stroke-width="10"`) + oval(350, 662, 13, 9, TONGUE)
    + shape('M516 440C536 470 540 486 528 500A20 20 0 0 1 498 484C498 470 508 458 516 440Z', '#7fe9ff', `stroke="${INK}" stroke-width="8" stroke-linejoin="round"`);
  return `<svg class="grip" viewBox="50 138 500 740" aria-hidden="true" focusable="false">${s}</svg>`;
}
