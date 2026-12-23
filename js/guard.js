// Refuses any show (or country list) that contains an excluded country, by code or by name.
const plain = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

export function assertClean(value, excluded, where = 'show') {
  const codes = new Set(excluded.codes);
  const names = excluded.names.map((n) => new RegExp(`(^|[^a-z])${plain(n)}($|[^a-z])`));
  const visit = (v, path) => {
    if (typeof v === 'string') {
      if (codes.has(v.toLowerCase())) throw new Error(`Excluded country code "${v}" in ${path}`);
      const p = plain(v);
      if (names.some((re) => re.test(p))) throw new Error(`Excluded country name "${v}" in ${path}`);
    } else if (Array.isArray(v)) v.forEach((x, i) => visit(x, `${path}[${i}]`));
    else if (v && typeof v === 'object') Object.entries(v).forEach(([k, x]) => visit(x, `${path}.${k}`));
  };
  visit(value, where);
  return value;
}
