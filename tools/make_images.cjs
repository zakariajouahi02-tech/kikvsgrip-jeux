// Draws the tab icon, the phone icon and the picture shown when the link is shared.  node tools/make_images.cjs
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
(async () => {
  const { kik, grip } = await import(path.join(root, 'js/characters.js'));
  const font = fs.readFileSync(path.join(root, 'assets/fonts/nunito-latin.woff2')).toString('base64');
  const svg = (s) => s.replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" ');
  fs.writeFileSync(path.join(root, 'assets/icon.svg'), svg(kik('happy')));
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1200, height: 630 } });
  const scene = fs.readFileSync(path.join(root, 'assets/themes/day.svg')).toString('base64');
  const css = `@font-face{font-family:N;font-weight:200 1000;src:url(data:font/woff2;base64,${font})}*{margin:0;box-sizing:border-box}
    body{height:100vh;font:1000 16px N;display:grid;place-items:center;padding-bottom:var(--up,0);overflow:hidden;background:url(data:image/svg+xml;base64,${scene}) center bottom/auto 38% repeat-x,linear-gradient(#2f97ee,#8fd3ff 78%)}svg{display:block}`;
  await p.setContent(`<style>${css}
    body{--up:90px}.r{display:flex;align-items:center;justify-content:center;gap:28px}.r>*{flex:none}.t{text-align:center;color:#ffde00;font-size:150px;letter-spacing:-.03em;line-height:.95;white-space:nowrap}.t *{-webkit-text-stroke:20px #06070f;paint-order:stroke fill}
    .t small{font-size:56px;color:#fff;-webkit-text-stroke-width:14px}.t i{font-style:normal;color:#a0e230}.t p{font-size:46px;letter-spacing:0;color:#fff;margin-top:26px;-webkit-text-stroke-width:12px}.kik{height:210px}.grip{height:330px}</style>
    <div class="r">${kik('determined', [0.6, 0])}<div class="t"><span>Kik</span> <small>vs</small> <i>Grip</i><p>The daily flag show</p></div>${grip('smug', [-0.8, 0.3])}</div>`);
  await p.evaluate(() => document.fonts.ready);
  await p.screenshot({ path: path.join(root, 'assets/share.png') });
  await p.setViewportSize({ width: 180, height: 180 });
  await p.setContent(`<style>${css}.kik{height:150px}</style>${kik('happy')}`);
  await p.screenshot({ path: path.join(root, 'assets/icon-180.png') });
  await b.close();
})();
