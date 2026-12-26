// Spoiler-free result: a ball for each goal, a glove for each save.
const ICON = { reveal: '🏁', equation: '🔢', letters: '🔤', bigger: '🗺️', player: '👤' };

export function shareText(day, number, line, link) {
  return [
    `Kik vs Grip, show #${number}`,
    `${day.score}/1000`,
    '',
    ...day.rounds.map((r) => `${ICON[r.family]} ${r.marks.map((m) => (m ? '⚽' : '🧤')).join('')}`),
    '',
    line,
    link,
  ].join('\n');
}

// Phones get their share sheet, computers get the clipboard.
export async function share(text, title) {
  const phone = matchMedia('(pointer: coarse)').matches;
  if (phone && navigator.share) {
    try { await navigator.share({ title, text }); return 'shared'; } catch (e) { if (e.name === 'AbortError') return 'cancelled'; }
  }
  try { await navigator.clipboard.writeText(text); return 'copied'; } catch { return 'failed'; }
}
