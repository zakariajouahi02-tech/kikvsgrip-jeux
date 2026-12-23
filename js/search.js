// Autocomplete: accents and case are ignored, other common names work too (USA, Holland...).
const plain = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();

export function searcher(countries) {
  const list = countries.map((c) => ({ code: c.code, name: c.name, keys: [c.name, ...(c.aliases ?? [])].map(plain) }));
  return (text, { limit = 4, skip = new Set() } = {}) => {
    const q = plain(text);
    if (!q) return [];
    const rank = (c) => {
      if (c.keys.includes(q)) return 0;
      if (c.keys[0].startsWith(q)) return 1;
      if (c.keys.some((k) => k.startsWith(q))) return 2;
      if (c.keys.some((k) => k.split(' ').some((w) => w.startsWith(q)))) return 3;
      return q.length > 2 && c.keys.some((k) => k.includes(q)) ? 4 : 9;
    };
    return list.filter((c) => !skip.has(c.code)).map((c) => [rank(c), c]).filter(([r]) => r < 9)
      .sort((a, b) => a[0] - b[0] || a[1].name.localeCompare(b[1].name)).slice(0, limit).map(([, c]) => c);
  };
}
