import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { CONFIG, FAMILIES, THEMES } from '../js/config.js';
import { buildShow, buildExtras, fairPair, utcDate, msToNextShow } from '../js/show.js';
import { assertClean } from '../js/guard.js';
import { questionScore, speedOf, tally } from '../js/score.js';
import { finishDay, finishDuel, addMarks, streakOn, weekOf } from '../js/storage.js';
import { searcher } from '../js/search.js';
import { shareText } from '../js/share.js';
import { challengeLink, readChallenge, marksByRound, isSame, dateOfShow } from '../js/challenge.js';
import { T } from '../js/text.js';

const root = new URL('..', import.meta.url);
const read = (p) => readFileSync(new URL(p, root), 'utf8');
const { countries } = JSON.parse(read('data/countries.json'));
const excluded = JSON.parse(read('data/excluded.json'));
const football = JSON.parse(read('data/players.json'));
const player = Object.fromEntries(football.players.map((p) => [p.id, p]));
const by = Object.fromEntries(countries.map((c) => [c.code, c]));
const DAYS = 3653; // ten years of shows
const dates = [...Array(DAYS).keys()].map((i) => utcDate(Date.parse(CONFIG.firstShow) + i * 86400000));
const shows = dates.map((d) => buildShow(d, countries, excluded, football));
const all = (family) => shows.flatMap((s) => s.rounds.filter((r) => r.family === family).flatMap((r) => r.questions));

test('no excluded country in ten years of shows, in the data, the flags or the texts', () => {
  assert.equal(excluded.codes.length, 18);
  shows.forEach((s) => {
    const codes = s.rounds.flatMap((r) => r.questions.flatMap((q) => q.codes ?? [q.code]));
    codes.forEach((c) => assert.ok(!excluded.codes.includes(c)));
  });
  assertClean(countries, excluded, 'countries.json');
  const files = readdirSync(new URL('assets/flags', root)).filter((f) => f.endsWith('.svg')).map((f) => f.replace('.svg', ''));
  assert.deepEqual(files.sort(), [...countries.map((c) => c.code), ...Object.keys(football.nations)].sort());
  assertClean({ players: football.players, nations: football.nations }, excluded, 'players.json');
  for (const f of ['index.html', 'js/text.js', 'js/share.js', 'js/challenge.js', 'js/rounds.js', 'js/main.js']) assertClean(read(f), excluded, f);
});

test('the guard refuses an excluded country by code or by name', () => {
  for (const bad of [{ code: 'ru' }, { a: ['fr', 'IL'] }, 'Turkey', 'TÜRKIYE', 'the border with China', { neighbours: ['fr', 'pk'] }]) {
    assert.throws(() => assertClean(bad, excluded), /Excluded/);
  }
  assertClean(['Indochinax', 'fr', 'Niger'], excluded);
  // A bad entry slipped into the data stops the show from being built.
  const poisoned = countries.map((c) => (c.level === 1 ? { ...c, name: 'Cuba' } : c));
  assert.throws(() => buildShow('2026-12-23', poisoned, excluded, football), /Excluded/);
});

test('same date, same show; other date, other show', () => {
  assert.deepEqual(buildShow('2027-03-01', countries, excluded, football), buildShow('2027-03-01', [...countries].reverse(), excluded, { ...football, players: [...football.players].reverse() }));
  assert.notDeepEqual(shows[0].rounds, shows[1].rounds);
  assert.equal(shows[0].number, 1);
  assert.equal(msToNextShow(Date.parse('2026-12-23T23:59:59Z')), 1000);
});

test('three different families a day, all five come up evenly', () => {
  const seen = {};
  shows.forEach((s) => {
    const f = s.rounds.map((r) => r.family);
    assert.equal(new Set(f).size, 3);
    f.forEach((x) => { seen[x] = (seen[x] ?? 0) + 1; });
    s.rounds.forEach((r) => assert.equal(r.questions.length, CONFIG[r.family].questions));
  });
  FAMILIES.forEach((f) => assert.ok(Math.abs(seen[f] / DAYS - CONFIG.roundsPerShow / FAMILIES.length) < 0.05, `${f}: ${seen[f]}`));
});

test('a flag to recognise is never shown with its name in the same show', () => {
  shows.forEach((s) => {
    const of = (f) => s.rounds.filter((r) => r.family === f).flatMap((r) => r.questions.flatMap((q) => q.codes ?? [q.code]));
    const named = [...of('reveal'), ...of('letters'), ...of('bigger')];
    assert.equal(new Set(named).size, named.length, s.date);
  });
});

test('hidden flag: no twin flags, 24 tiles, answers rarely come back within 5 days', () => {
  all('reveal').forEach((q) => { assert.ok(!by[q.code].twin); assert.equal(new Set(q.tiles).size, 24); });
  let close = 0;
  shows.forEach((s, i) => {
    const mine = s.rounds.find((r) => r.family === 'reveal')?.questions.map((q) => q.code) ?? [];
    const old = shows.slice(Math.max(0, i - 5), i).flatMap((o) => o.rounds.find((r) => r.family === 'reveal')?.questions.map((q) => q.code) ?? []);
    if (mine.some((c) => old.includes(c))) close++;
  });
  assert.ok(close / DAYS < 0.15, `repeats within 5 days: ${close}`);
});

test('flag math: right answer, 4 different positive choices, answer not always at the same place', () => {
  const place = [0, 0, 0, 0];
  all('equation').forEach((q) => {
    const v = q.codes.map((c) => by[c].colors);
    v.forEach((x) => assert.ok(x >= 2));
    const js = v.map((x, i) => x + ({ '×': '*', '−': '-', '+': '+' }[q.ops[i]] ?? '')).join('');
    assert.equal(Function(`return ${js}`)(), q.answer);
    assert.equal(new Set(q.choices).size, 4);
    assert.ok(q.choices.every((c) => c > 0));
    assert.equal(new Set(q.codes).size, q.codes.length);
    place[q.choices.indexOf(q.answer)]++;
  });
  const n = place.reduce((a, b) => a + b);
  place.forEach((p) => assert.ok(p / n > 0.15 && p / n < 0.4, String(place)));
});

test('missing letters: the bank can always complete the name', () => {
  all('letters').forEach((q) => {
    const word = by[q.code].name.toUpperCase();
    const bank = [...q.bank];
    assert.equal(bank.length, 8);
    q.missing.forEach((k) => { const i = bank.indexOf(word[k]); assert.ok(i >= 0); bank.splice(i, 1); });
    assert.ok(q.missing.length >= 2 && q.missing.length <= 5);
  });
});

test('guess the player: complete data, both levels, and no player twice within 10 days', () => {
  football.players.forEach((p) => {
    assert.ok(by[p.nation] || football.nations[p.nation], p.name);
    assert.ok(p.clubs.length >= 1 && p.clubs.length <= 5 && new Set(p.clubs).size === p.clubs.length, p.name);
    assert.ok(['Goalkeeper', 'Defender', 'Midfielder', 'Forward'].includes(p.position), p.name);
    assert.match(p.wikidata, /^Q\d+$/);
  });
  // the same clues never lead to two players
  const clues = football.players.map((p) => [p.nation, p.position, p.clubs, p.name.split(/[ -]/).map((w) => w[0])].join());
  assert.equal(new Set(clues).size, clues.length);
  let close = 0;
  shows.forEach((s, i) => {
    const mine = s.rounds.find((r) => r.family === 'player')?.questions.map((q) => q.id) ?? [];
    assert.equal(new Set(mine).size, mine.length);
    const old = shows.slice(Math.max(0, i - 10), i).flatMap((o) => o.rounds.find((r) => r.family === 'player')?.questions.map((q) => q.id) ?? []);
    if (mine.some((c) => old.includes(c))) close++;
  });
  assert.ok(close / DAYS < 0.15, `repeats within 10 days: ${close}`);
});

test('an excluded country cannot come in through a player', () => {
  const day = shows.find((s) => s.rounds.some((r) => r.family === 'player'));
  const bad = (change) => ({ ...football, players: football.players.map((p) => ({ ...p, ...change })) });
  assert.throws(() => buildShow(day.date, countries, excluded, bad({ nation: 'tr' })), /Unknown country|Excluded/);
  assert.throws(() => buildShow(day.date, countries, excluded, bad({ clubs: ['Dynamo Cuba'] })), /Excluded/);
});

test('player search: names, nicknames, letters without accents', () => {
  const find = searcher(football.players.map((p) => ({ ...p, code: p.id })));
  const first = { messi: 'Lionel Messi', cr7: 'Cristiano Ronaldo', mbappe: 'Kylian Mbappé', odegaard: 'Martin Ødegaard', bono: 'Yassine Bounou', chicharito: 'Javier Hernández', kaka: 'Kaká', son: 'Son Heung-min', modric: 'Luka Modrić', suarez: 'Luis Suárez' };
  for (const [q, name] of Object.entries(first)) assert.equal(find(q)[0]?.name, name, q);
  football.players.forEach((p) => assert.equal(find(p.name)[0].code, p.id));
});

test('bigger country: both sources agree on the winner by at least 30 %', () => {
  all('bigger').forEach((q) => {
    const [a, b] = q.codes.map((c) => by[c]);
    assert.ok(a.area.ok && b.area.ok && fairPair(a, b, 1.3));
    const win = by[q.answer], lose = win === a ? b : a;
    assert.ok(win.area.cia > lose.area.cia && win.area.wikipedia > lose.area.wikipedia);
  });
});

test('score: perfect is 1000, nothing is 0, rounds add up', () => {
  assert.equal(speedOf(2, 5, 30), 1);
  assert.equal(speedOf(30, 5, 30), 0);
  assert.equal(questionScore({ correct: false, speed: 1 }), 0);
  assert.ok(questionScore({ correct: true, speed: 0 }) > 0.5);
  assert.ok(questionScore({ correct: true, speed: 1, wrong: 1 }) < 1);
  assert.deepEqual(tally([[1, 1, 1], [1, 1, 1], [1, 1, 1, 1, 1]], [3, 3, 5]), { rounds: [333, 334, 333], total: 1000 });
  assert.equal(tally([[0, 0, 0]], [3, 3, 5]).total, 0);
  for (let i = 0; i < 500; i++) {
    const r = [3, 3, 5].map((n) => Array.from({ length: n }, () => Math.random()));
    const t = tally(r, [3, 3, 5]);
    assert.equal(t.rounds.reduce((a, b) => a + b), t.total);
  }
});

test('week and streak', () => {
  let s = { days: {}, streak: { count: 0, last: null } };
  s = finishDay(s, '2026-12-26', { score: 500 }); // Saturday
  s = finishDay(s, '2026-12-27', { score: 600 });
  s = finishDay(s, '2026-12-28', { score: 700 }); // Monday: new week
  assert.equal(streakOn(s, '2026-12-28'), 3);
  assert.equal(streakOn(s, '2026-12-29'), 3);
  assert.equal(streakOn(s, '2026-12-30'), 0);
  assert.equal(weekOf(s, '2026-12-28').total, 700);
  assert.equal(weekOf(s, '2026-12-27').total, 1100);
  assert.equal(finishDay(s, '2026-12-28', { score: 999 }).days['2026-12-28'].score, 700); // no second try
  assert.equal(finishDay(s, '2027-01-02', { score: 1 }).streak.count, 1);
});

test('search: other names, accents, and nothing for excluded countries', () => {
  const find = searcher(countries);
  const first = { usa: 'us', holland: 'nl', 'cote d ivoire': 'ci', 'Côte': 'ci', uk: 'gb', bra: 'br', 'south k': 'kr', niger: 'ne', MEX: 'mx' };
  for (const [q, code] of Object.entries(first)) assert.equal(find(q)[0]?.code, code, q);
  excluded.names.forEach((n) => assert.deepEqual(find(n), [], n));
  assert.deepEqual(find('   '), []);
  countries.forEach((c) => assert.equal(find(c.name)[0].code, c.code));
});

test('shared text gives no answer away', () => {
  const day = { score: 742, rounds: shows[0].rounds.map((r) => ({ family: r.family, marks: r.questions.map((_, i) => i % 2) })) };
  const text = shareText(day, 1, T.shareLine, challengeLink('https://example.com/', 1, day));
  countries.forEach((c) => assert.ok(!text.toLowerCase().includes(c.name.toLowerCase()), c.name));
  football.players.forEach((p) => assert.ok(!text.includes(p.name), p.name));
  assert.match(text, /742\/1000/);
});

test('challenge link: the friend gets the same show, score and marks', () => {
  shows.slice(0, 400).forEach((s, i) => {
    const rounds = s.rounds.map((r, k) => ({ family: r.family, marks: r.questions.map((_, q) => +((i * 7 + k * 3 + q * 5) % 4 > 0)) }));
    const day = { score: (i * 37) % 1000 + 1, rounds };
    if (!rounds.some((r) => r.marks.includes(1))) day.score = 0;
    const link = challengeLink('https://example.com/', s.number, day);
    const c = readChallenge(new URL(link).hash, s.date);
    assert.deepEqual([c.number, c.date, c.score], [s.number, s.date, day.score]);
    assert.deepEqual(marksByRound(c.marks, s.rounds), rounds.map((r) => r.marks));
    assert.ok(isSame(day, c) && !isSame({ ...day, score: day.score - 1 }, c));
    assert.equal(marksByRound(c.marks.slice(1), s.rounds), null);
    assert.ok(link.length < 60, link);
  });
  const none = { score: 0, rounds: [{ marks: [0, 0, 0] }] };
  assert.deepEqual(readChallenge(new URL(challengeLink('https://example.com/', 4, none)).hash, '2026-12-26').marks, [0, 0, 0]);
});

test('challenge link: old, future and damaged ones are refused', () => {
  const day = { score: 812, rounds: [{ marks: [1, 1, 0] }, { marks: [1, 0, 1] }, { marks: [1, 1, 1, 0, 1] }] };
  const { hash } = new URL(challengeLink('https://example.com/', 10, day)), at = (n) => dateOfShow(n);
  assert.equal(at(1), CONFIG.firstShow);
  assert.equal(readChallenge('', at(10)), null);
  assert.equal(readChallenge('#other', at(10)), null);
  for (const n of [10, 11, 10 + CONFIG.challengeDays]) assert.equal(readChallenge(hash, at(n)).score, 812, `day ${n}`);
  for (const n of [9, 11 + CONFIG.challengeDays, 400]) assert.deepEqual(readChallenge(hash, at(n)), { gone: true }, `day ${n}`);
  for (const bad of ['#vs=', '#vs=10', hash.slice(0, -1), hash + '0', hash.replace('812', '912'), hash.replace('#vs=10', '#vs=11'), '#vs=<img src=x>', '#vs=' + '9'.repeat(5000)])
    assert.deepEqual(readChallenge(bad, at(10)), { gone: true }, bad.slice(0, 40));
  const cheat = { ...day, score: 1001 };
  assert.deepEqual(readChallenge(new URL(challengeLink('https://example.com/', 10, cheat)).hash, at(10)), { gone: true });
});

test('a friend’s older show counts for the games, not for the week or the streak', () => {
  const day = { score: 700, rounds: [{ family: 'reveal', points: 700, marks: [1, 1, 0] }] };
  let state = finishDay({ days: {}, streak: { count: 0, last: null }, progress: null }, '2027-01-10', day);
  state = finishDuel({ ...state, duel: { date: '2027-01-08', results: [] }, duels: { '2026-12-30': day } }, '2027-01-08', day, '2027-01-10', 7);
  assert.deepEqual(Object.keys(state.duels), ['2027-01-08']);
  assert.equal(state.duel, null);
  assert.deepEqual(state.total, { shows: 1, points: 700, best: 700, streak: 1, games: { reveal: [4, 6] } });
  assert.equal(weekOf(state, '2027-01-10').total, 700);
});

test('every local file named in the page exists', () => {
  for (const [, f] of read('index.html').matchAll(/(?:href|src)="([^":]+)"/g)) assert.ok(existsSync(new URL(f, root)), f);
});

test('games of the menu: five a day, clean, never the answers of the show, ten years', () => {
  const recent = [];
  let back = 0;
  shows.forEach((s) => {
    const rounds = buildExtras(s, countries, excluded, football);
    assert.deepEqual(rounds.map((r) => r.family), FAMILIES);
    rounds.forEach((r) => assert.equal(r.questions.length, CONFIG[r.family].questions));
    const of = (list, f) => list.filter((r) => r.family === f).flatMap((r) => r.questions);
    const named = [...s.rounds, ...rounds].filter((r) => ['reveal', 'letters', 'bigger'].includes(r.family)).flatMap((r) => r.questions.flatMap((q) => q.codes ?? [q.code]));
    assert.equal(new Set(named).size, named.length, s.date);
    named.forEach((c) => assert.ok(!excluded.codes.includes(c)));
    const ids = [...of(s.rounds, 'player'), ...of(rounds, 'player')].map((q) => q.id);
    assert.equal(new Set(ids).size, ids.length, s.date);
    const today = of(rounds, 'reveal').map((q) => q.code);
    if (today.some((c) => recent.slice(-3).flat().includes(c))) back += 1;
    recent.push(today);
  });
  assert.ok(back / DAYS < 0.15, `hidden flags back within 3 days: ${back}`);
  assert.deepEqual(buildExtras(shows[5], countries, excluded, football), buildExtras(shows[5], [...countries].reverse(), excluded, football));
});

test('every look is readable and has its scenery', () => {
  const css = read('css/style.css');
  const light = (hex) => {
    const [r, g, b] = (hex.length === 4 ? [...hex.slice(1)].map((c) => c + c) : hex.slice(1).match(/../g)).map((c) => parseInt(c, 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const contrast = (a, b) => { const [x, y] = [light(a), light(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
  for (const look of Object.keys(THEMES)) {
    const block = css.match(new RegExp(`\\[data-theme='${look}'\\] \\{([^}]*)\\}`))[1];
    const v = Object.fromEntries([...block.matchAll(/--([\w-]+): (#[0-9a-f]{3,6});/g)].map((m) => [m[1], m[2]]));
    for (const [a, b] of [['card-ink', 'card'], ['card-soft', 'card'], ['card-soft', 'over'], ['card-ink', 'card-hover'], ['second-ink', 'second'], ['navy-ink', 'navy'], ['soft', look === 'street' ? 'card' : 'base']])
      assert.ok(contrast(v[a], v[b]) >= 4.5, `${look}: ${a} on ${b} is ${contrast(v[a], v[b]).toFixed(1)}`);
    assert.ok(contrast('#ffffff', v.navy) >= 4.5, `${look}: white on navy`);
    assert.ok(T.looks[look], `${look} has a name`);
  }
  for (const [, file] of css.matchAll(/url\('\.\.\/([^']+)'\)/g)) assert.ok(existsSync(new URL(file, root)), file);
  assert.ok(read('js/theme.js').includes(`['${Object.keys(THEMES).join("', '")}']`), 'theme.js knows the same looks');
});

test('all-time numbers: added up day after day, also for players who started before them', () => {
  const day = (score, marks) => ({ score, rounds: [{ family: 'reveal', points: 1, marks }] });
  let state = { days: {}, streak: { count: 0, last: null }, progress: null };
  for (let i = 0; i < 40; i++) state = finishDay(state, utcDate(Date.UTC(2027, 0, 1 + i)), day(500 + i, [1, 0, 1]));
  assert.deepEqual(state.total, { shows: 40, points: 500 * 40 + 780, best: 539, streak: 40, games: { reveal: [80, 120] } });
  assert.equal(Object.keys(state.days).length, 31);
  state = finishDay(state, '2027-03-01', day(100, [0, 0, 0])); // the streak is lost, the longest one stays
  assert.deepEqual([state.streak.count, state.total.streak, state.total.best], [1, 40, 539]);
  // a save made before the numbers existed
  const old = { days: { '2027-01-01': day(800, [1, 1, 1]), '2027-01-02': day(600, [1, 0, 0]), '2027-01-05': day(300, [0, 0, 0]) }, streak: { count: 1, last: '2027-01-05' }, extra: { done: { letters: { points: 9, marks: [1, 1, 0] } } } };
  const after = finishDay(old, '2027-01-06', day(1000, [1, 1, 1]));
  assert.deepEqual(after.total, { shows: 4, points: 2700, best: 1000, streak: 2, games: { reveal: [7, 12], letters: [2, 3] } });
  assert.deepEqual(addMarks({}, 'bigger', [1, 0]), { bigger: [1, 2] });
});

test('finishing the show keeps the games of the menu', () => {
  const state = { days: {}, streak: { count: 0, last: null }, progress: {}, extra: { date: '2026-12-26', done: { reveal: { points: 5 } } } };
  assert.equal(finishDay(state, '2026-12-26', { score: 1 }).extra.done.reveal.points, 5);
});
