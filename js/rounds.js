// One function per game. Each gets (ctx, question) and calls ctx.finish() once.
// ctx: goal (the picture area), controls (the answer area), byCode, search, playerById, searchPlayer, elapsed(), wrong, miss(text), finish({...}).
import { CONFIG } from './config.js';
import { T } from './text.js';
import { h, flag } from './dom.js';
import { speedOf } from './score.js';

// The answer box with its list of matches. find(text, {skip}) -> [{code, name}]. Calls onGuess(code).
function guessBox(ctx, { find, label, placeholder, none, onGuess }) {
  const guessed = new Set();
  let active = 0, found = [];
  const pick = (code) => { guessed.add(code); input.value = ''; show([]); onGuess(code); };
  const input = h('input.guess', {
    type: 'text', role: 'combobox', 'aria-label': label, 'aria-expanded': 'false', 'aria-controls': 'matches', 'aria-autocomplete': 'list',
    placeholder, autocomplete: 'off', autocapitalize: 'words', autocorrect: 'off', spellcheck: 'false', enterkeyhint: 'go',
    oninput: () => { ctx.say(''); active = 0; show(find(input.value, { skip: guessed })); },
    onkeydown: (e) => {
      const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
      if (step && found.length) { e.preventDefault(); active = (active + step + found.length) % found.length; mark(); }
      if (e.key === 'Enter' && found.length && !e.isComposing) { e.preventDefault(); e.stopPropagation(); pick(found[active].code); }
    },
  });
  const list = h('ul.matches', { id: 'matches', role: 'listbox', 'aria-label': label });
  const mark = () => {
    [...list.children].forEach((li, i) => li.setAttribute('aria-selected', String(i === active)));
    if (found.length) input.setAttribute('aria-activedescendant', `match${active}`); else input.removeAttribute('aria-activedescendant');
  };
  const show = (matches) => {
    found = matches;
    list.replaceChildren(...matches.map((c, i) => h('li', {
      id: `match${i}`, role: 'option',
      onpointerdown: (e) => e.preventDefault(), // keeps the keyboard open
      onclick: () => pick(c.code),
    }, c.name)));
    if (input.value.trim() && !matches.length) list.append(h('li.none', { 'aria-disabled': 'true' }, none));
    input.setAttribute('aria-expanded', String(matches.length > 0));
    mark();
  };
  ctx.controls.append(input, list);
  return input;
}

export const ROUNDS = {
  reveal: {
    limit: CONFIG.reveal.cols * CONFIG.reveal.rows * CONFIG.reveal.secondsPerTile + CONFIG.reveal.afterLastTile,
    mount(ctx, q) {
      const C = CONFIG.reveal, all = q.tiles.length, name = (c) => ctx.byCode[c].name;
      const covers = q.tiles.map(() => h('i.cover'));
      const mystery = flag(q.code, T.mysteryFlag);
      const big = h('b.mystery', { 'aria-hidden': 'true' }, '?');
      ctx.goal.append(h('div.hidden-flag', mystery, h('div.covers', covers), big));
      const open = () => Math.min(all, Math.floor(ctx.elapsed() / C.secondsPerTile) + ctx.wrong * C.wrongGuessTiles);
      const paint = () => { const k = open(); big.classList.toggle('gone', k > 0); q.tiles.forEach((t, i) => covers[t].classList.toggle('open', i < k)); };

      const done = (result) => {
        covers.forEach((c) => c.classList.add('open'));
        big.classList.add('gone');
        mystery.alt = T.flagOf(name(q.code));
        input.blur();
        ctx.finish({ ...result, note: T.itsCountry(name(q.code)) });
      };
      const input = guessBox(ctx, {
        find: ctx.search, label: T.guessLabel, placeholder: T.guessPlaceholder, none: T.noMatch,
        onGuess: (code) => {
          if (code === q.code) return done({ correct: true, speed: speedOf(open(), C.graceTiles, all) });
          const left = ctx.miss();
          if (left <= 0) return done({ correct: false });
          ctx.say(T.wrongGuess(name(code), left));
          paint();
          input.focus();
        },
      });
      paint();
      return { tick: paint, timeout: () => done({ correct: false, late: true }), focus: input };
    },
  },

  player: {
    limit: CONFIG.player.limit,
    mount(ctx, q) {
      const C = CONFIG.player, p = ctx.playerById[q.id];
      const initials = p.name.split(/[ -]/).map((w) => `${w[0]}.`).join(' ');
      const title = h('b.player-name', '? ? ?');
      const picture = flag(p.nation, T.mysteryFlag);
      const nation = h('div.nation', picture, h('i.cover'));
      const clubs = p.clubs.map(() => h('li', '?'));
      ctx.goal.append(h('div.player-card',
        h('div.player-head', title, h('span.position', p.position)),
        nation,
        h('div.clubs', h('h2', T.playedFor), h('ol', { 'aria-live': 'polite' }, clubs))));
      const clues = [
        ...clubs.map((li, i) => () => { li.textContent = p.clubs[i]; li.classList.add('open'); }),
        () => { nation.classList.add('open'); picture.alt = T.flagOf(ctx.byCode[p.nation].name); },
        () => { title.textContent = initials; },
      ];
      const step = C.allClues / (clues.length - 1);
      const time = () => ctx.elapsed() + ctx.wrong * step;
      let shown = 0;
      const open = (n) => { while (shown < Math.min(n, clues.length)) clues[shown++](); };
      const paint = () => open(1 + Math.floor(time() / step));

      const done = (result) => {
        open(clues.length);
        title.textContent = p.name;
        input.blur();
        ctx.finish({ ...result, note: T.itsCountry(p.name) });
      };
      const input = guessBox(ctx, {
        find: ctx.searchPlayer, label: T.playerLabel, placeholder: T.playerPlaceholder, none: T.noPlayer,
        onGuess: (id) => {
          if (id === q.id) return done({ correct: true, speed: speedOf(time(), C.grace, C.limit) });
          const left = ctx.miss();
          if (left <= 0) return done({ correct: false });
          ctx.say(T.wrongGuess(ctx.playerById[id].name, left));
          paint();
          input.focus();
        },
      });
      paint();
      return { tick: paint, timeout: () => done({ correct: false, late: true }), focus: input };
    },
  },

  equation: {
    limit: CONFIG.equation.limit,
    mount(ctx, q) {
      const cards = q.codes.map((c, i) => h('figure.term', flag(c, T.flagNumber(i + 1)), h('figcaption')));
      ctx.goal.append(h(`div.sum${cards.length > 2 ? '.long' : ''}`,
        h('div.terms', cards.flatMap((card, i) => [i ? h('b.op', q.ops[i - 1]) : null, card])),
        h('div.equals', h('b.op', '='), h('b.op.unknown', '?'))));
      const done = (result, picked) => {
        cards.forEach((card, i) => { card.classList.add('counted'); card.lastChild.textContent = T.colors(ctx.byCode[q.codes[i]].colors); });
        ctx.goal.querySelector('.unknown').textContent = q.answer;
        buttons.forEach((b, i) => {
          b.disabled = true;
          if (q.choices[i] === q.answer) b.classList.add('right');
          else if (b === picked) b.classList.add('wrong');
        });
        ctx.finish({ ...result, note: T.itsNumber(q.answer) });
      };
      const buttons = q.choices.map((v) => h('button.choice', {
        type: 'button',
        onclick: (e) => done(v === q.answer ? { correct: true, speed: speedOf(ctx.elapsed(), CONFIG.equation.grace, CONFIG.equation.limit) } : { correct: false }, e.currentTarget),
      }, String(v)));
      ctx.controls.append(h('div.choices', buttons));
      return { timeout: () => done({ correct: false, late: true }) };
    },
  },

  letters: {
    limit: CONFIG.letters.limit,
    mount(ctx, q) {
      const name = ctx.byCode[q.code].name, word = name.toUpperCase();
      const placed = q.missing.map(() => null); // index of the bank tile sitting in each gap
      let locked = false;
      const picture = flag(q.code, T.mysteryFlag);
      const gaps = q.missing.map((k, i) => h('button.slot.gap', { type: 'button', onclick: () => { if (!locked) { placed[i] = null; paint(); } } }));
      const words = [];
      let k = 0;
      for (const w of word.split(' ')) {
        words.push(h('span.word', [...w].map((ch, j) => {
          const at = q.missing.indexOf(k + j);
          return at >= 0 ? gaps[at] : h('span.slot', ch);
        })));
        k += w.length + 1;
      }
      const tiles = q.bank.map((l, i) => h('button.tile', { type: 'button', 'aria-label': T.letter(l), onclick: () => put(i) }, l));
      const paint = () => {
        gaps.forEach((g, i) => {
          const l = placed[i] === null ? '' : q.bank[placed[i]];
          g.textContent = l;
          g.setAttribute('aria-label', l ? T.removeLetter(l) : T.blank(i + 1));
        });
        tiles.forEach((t, i) => { t.disabled = locked || placed.includes(i); });
      };
      const done = (result) => {
        locked = true;
        paint();
        gaps.forEach((g, i) => { g.textContent = word[q.missing[i]]; g.classList.add(result.correct ? 'right' : 'shown'); g.disabled = true; });
        picture.alt = T.flagOf(name);
        document.removeEventListener('keydown', onKey);
        ctx.finish({ ...result, note: T.itsCountry(name) });
      };
      const put = (i) => {
        const free = placed.indexOf(null);
        if (locked || free < 0 || placed.includes(i)) return;
        placed[free] = i;
        ctx.say('');
        paint();
        if (placed.includes(null)) return;
        const good = placed.map((b, j) => q.bank[b] === word[q.missing[j]]);
        if (good.every(Boolean)) return done({ correct: true, speed: speedOf(ctx.elapsed(), CONFIG.letters.grace, CONFIG.letters.limit) });
        const left = ctx.miss();
        if (left <= 0) return done({ correct: false });
        ctx.say(T.wrongLetters(left));
        locked = true;
        gaps.forEach((g, j) => { if (!good[j]) g.classList.add('wrong'); });
        paint();
        setTimeout(() => {
          if (ctx.over) return;
          gaps.forEach((g) => g.classList.remove('wrong'));
          good.forEach((ok, j) => { if (!ok) placed[j] = null; });
          locked = false;
          paint();
        }, 600);
      };
      const onKey = (e) => {
        if (ctx.over) return document.removeEventListener('keydown', onKey);
        if (e.ctrlKey || e.metaKey || e.altKey || locked) return;
        if (e.key === 'Backspace') {
          const last = placed.findLastIndex((p) => p !== null);
          if (last >= 0) { placed[last] = null; paint(); }
        } else if (/^[a-z]$/i.test(e.key)) {
          const i = q.bank.findIndex((l, j) => l === e.key.toUpperCase() && !placed.includes(j));
          if (i >= 0) put(i);
        }
      };
      document.addEventListener('keydown', onKey);
      ctx.goal.append(h('div.spell', picture, h('div.name', words)));
      ctx.controls.append(h('div.bank', tiles));
      paint();
      return { timeout: () => done({ correct: false, late: true }) };
    },
  },

  bigger: {
    limit: CONFIG.bigger.limit,
    mount(ctx, q) {
      const countries = q.codes.map((c) => ctx.byCode[c]);
      const area = (c) => c.area.cia, max = Math.max(...countries.map(area));
      const done = (result, picked) => {
        cards.forEach((b, i) => {
          b.disabled = true;
          b.querySelector('.area').textContent = T.area(area(countries[i]));
          b.querySelector('.size i').style.width = `${Math.max(2, (100 * area(countries[i])) / max)}%`;
          b.classList.add('told', q.codes[i] === q.answer ? 'right' : b === picked ? 'wrong' : 'other');
        });
        const big = ctx.byCode[q.answer], small = countries.find((c) => c !== big);
        ctx.finish({ ...result, note: T.isBigger(big.name, small.name, (area(big) / area(small)).toFixed(1)) });
      };
      const cards = countries.map((c) => h('button.duel', {
        type: 'button',
        onclick: (e) => done(c.code === q.answer ? { correct: true, speed: speedOf(ctx.elapsed(), CONFIG.bigger.grace, CONFIG.bigger.limit) } : { correct: false }, e.currentTarget),
      }, flag(c.code, ''), h('span.country', c.name), h('span.size', h('i')), h('span.area')));
      ctx.goal.append(h('div.duels', cards));
      return { timeout: () => done({ correct: false, late: true }) };
    },
  },
};
