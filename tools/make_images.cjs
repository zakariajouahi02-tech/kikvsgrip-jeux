// Draws the tab icon, the phone icon and the picture shown when the link is shared.  node tools/make_images.cjs
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
(async () => {
  const { kik, grip } = await import(path.join(root, 'js/characters.js'));
  const font = fs.readFileSync(path.join(root, 'assets/fonts/luckiest-guy.woff2')).toString('base64');
  const svg = (s) => s.replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" ');
  fs.writeFileSync(path.join(root, 'assets/icon.svg'), svg(kik('happy')));
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1200, height: 630 } });
  const css = `@font-face{font-family:L;src:url(data:font/woff2;base64,${font})}*{margin:0;box-sizing:border-box}
    body{height:100vh;font-family:L;display:grid;place-items:center;overflow:hidden;background:repeating-linear-gradient(180deg,#1b7439 0 90px,#176632 90px 180px)}svg{display:block}`;
  await p.setContent(`<style>${css}
    .r{display:flex;align-items:center;justify-content:center;gap:28px}.r>*{flex:none}.t{text-align:center;color:#ffd23f;font-size:140px;line-height:.95;white-space:nowrap}.t *{-webkit-text-stroke:20px #161616;paint-order:stroke fill}
    .t small{font-size:56px;color:#fff;-webkit-text-stroke-width:14px}.t i{font-style:normal;color:#a0e230}.t p{font-size:46px;color:#fff;margin-top:26px;-webkit-text-stroke-width:12px}.kik{height:210px}.grip{height:330px}</style>
    <div class="r">${kik('determined', [0.6, 0])}<div class="t"><span>Kik</span> <small>vs</small> <i>Grip</i><p>The daily flag show</p></div>${grip('smug', [-0.8, 0.3])}</div>`);
  await p.evaluate(() => document.fonts.ready);
  await p.screenshot({ path: path.join(root, 'assets/share.png') });
  await p.setViewportSize({ width: 180, height: 180 });
  await p.setContent(`<style>${css}.kik{height:150px}</style>${kik('happy')}`);
  await p.screenshot({ path: path.join(root, 'assets/icon-180.png') });
  await b.close();
})();
