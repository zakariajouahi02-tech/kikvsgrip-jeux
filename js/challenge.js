// A challenge is only a link: the show, the score and which questions went in. No name, no server, nothing about the player.
// Example: #vs=4-812-hf-3k (show 4, 812 points, hits and misses in base 36, check letters).
import { CONFIG } from './config.js';
import { dayIndex, utcDate } from './show.js';

const DAY = 86400000;
export const dateOfShow = (number) => utcDate(Date.parse(CONFIG.firstShow + 'T00:00:00Z') + (number - 1) * DAY);
const check = (text) => [...text].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 1296, 7).toString(36).padStart(2, '0');

export function challengeLink(url, number, day) {
  // a 1 in front keeps the misses at the start
  const body = `${number}-${day.score}-${parseInt('1' + day.rounds.flatMap((r) => r.marks).join(''), 2).toString(36)}`;
  return `${url}#vs=${body}-${check(body)}`;
}

// null: no challenge in the address. { gone: true }: too old, from the future, or damaged on the way.
export function readChallenge(hash, today) {
  if (!hash.startsWith('#vs=')) return null;
  const m = /^#vs=(([1-9]\d{0,5})-(\d{1,4})-([0-9a-z]{1,6}))-([0-9a-z]{2})$/.exec(hash);
  if (!m || check(m[1]) !== m[5]) return { gone: true };
  const number = +m[2], score = +m[3], age = dayIndex(today) + 1 - number;
  const marks = [...parseInt(m[4], 36).toString(2).slice(1)].map(Number);
  if (age < 0 || age > CONFIG.challengeDays || score > CONFIG.maxScore || marks.includes(1) !== score > 0) return { gone: true };
  return { number, date: dateOfShow(number), score, marks };
}

// The friend's hits and misses, round by round. null when they do not fit the show.
export function marksByRound(marks, rounds) {
  let at = 0;
  const split = rounds.map((r) => marks.slice(at, (at += r.questions.length)));
  return at === marks.length ? split : null;
}

export const isSame = (day, challenge) => day.score === challenge.score && day.rounds.flatMap((r) => r.marks).join('') === challenge.marks.join('');
