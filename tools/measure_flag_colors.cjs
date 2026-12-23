// Counts the pixels of each flat colour in every flag SVG (needs Playwright + Chromium).
// node tools/measure_flag_colors.cjs <flag-icons package dir> <out.json>
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const [dir, outFile] = process.argv.slice(2);
const excluded = new Set(JSON.parse(fs.readFileSync(path.join(__dirname, '../data/excluded.json'))).codes);
// ISO entries that are not UN members (territories); the Vatican is kept.
const territories = new Set('ai as aw ax bl bm bq bv cc ck cw cx eh fk fo gf gg gi gl gp gs gu hk hm im io je ky mf mo mp mq ms nc nf nu pf pm pn pr re sh sj sx tc tf tk um vg vi wf yt aq'.split(' '));
(async () => {
  const codes = JSON.parse(fs.readFileSync(path.join(dir, 'country.json')))
    .filter((c) => c.iso && !excluded.has(c.code) && !territories.has(c.code)).map((c) => c.code).sort();
  const browser = await chromium.launch();
  const page = await browser.newPage();
  const out = {};
  for (const code of codes) {
    const svg = fs.readFileSync(path.join(dir, 'flags/4x3', code + '.svg')).toString('base64');
    out[code] = await page.evaluate(async (b64) => {
      const img = new Image();
      img.src = 'data:image/svg+xml;base64,' + b64;
      await img.decode();
      const W = 1280, H = 960, c = Object.assign(document.createElement('canvas'), { width: W, height: H });
      const ctx = c.getContext('2d');
      ctx.drawImage(img, 0, 0, W, H);
      const d = ctx.getImageData(0, 0, W, H).data, n = {};
      for (let i = 0; i < d.length; i += 4) {
        const h = ((d[i] << 16) | (d[i + 1] << 8) | d[i + 2]).toString(16).padStart(6, '0');
        n[h] = (n[h] || 0) + 1;
      }
      return Object.entries(n).map(([h, k]) => [h, +((100 * k) / W / H).toFixed(3)])
        .filter((e) => e[1] >= 0.02).sort((a, b) => b[1] - a[1]).slice(0, 14);
    }, svg);
  }
  fs.writeFileSync(outFile, JSON.stringify(out));
  console.log(codes.length, 'flags measured');
  await browser.close();
})();
