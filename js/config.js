// Every number you may want to tune is here.
export const CONFIG = {
  firstShow: '2026-12-23', // show #1 (UTC)
  roundsPerShow: 3,
  maxScore: 1000,
  challengeDays: 7, // a challenge link can be played for this many days after its show
  // Share of a question's points given for being right; the rest is for speed.
  basePart: 0.6,
  // Each wrong try multiplies the points of the question by this.
  wrongTryFactor: 0.75,
  // Accounts need the server of server/ next to the game. Off = nothing about them is shown, nothing is sent.
  accounts: false,
  // Who players write to about their data (Quebec's Law 25): { title, email }. Needed before accounts are switched on.
  privacy: null,
  youtube: 'https://www.youtube.com/@kikvsgrip?sub_confirmation=1',
  longVideos: 'https://www.youtube.com/@kikvsgrip/videos',
  // limit = seconds to answer, grace = seconds during which speed stays at 100 %.
  reveal: { questions: 3, cols: 6, rows: 4, secondsPerTile: 1, afterLastTile: 10, graceTiles: 5, wrongGuessTiles: 3, tries: 3 },
  equation: { questions: 3, limit: 30, grace: 5 },
  letters: { questions: 3, limit: 30, grace: 5, bank: 8, tries: 3 },
  // clues open one by one, the last one after `allClues` seconds; a wrong guess opens the next clue
  player: { questions: 3, limit: 45, grace: 6, allClues: 30, tries: 3 },
  bigger: { questions: 5, limit: 12, grace: 2.5, minRatio: 1.3 },
};
// The looks a player can choose; the color is the one of the phone's status bar. First = the default (also in theme.js).
export const THEMES = { day: '#2f97ee', night: '#1a2668', street: '#f7794f' };
export const FAMILIES = ['reveal', 'equation', 'letters', 'bigger', 'player'];
