// h('div.card', { onclick }, child, 'text') -> element
export function h(tag, props, ...children) {
  if (props && (props instanceof Node || typeof props !== 'object' || Array.isArray(props))) { children.unshift(props); props = null; }
  const [name, ...classes] = tag.split('.');
  const el = document.createElement(name || 'div');
  if (classes.length) el.className = classes.join(' ');
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'html') el.innerHTML = v; // only used with our own SVG strings
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...children.flat().filter((c) => c !== null && c !== undefined && c !== false));
  return el;
}
export const flag = (code, alt) => h('img.flag', { src: `assets/flags/${code}.svg`, alt, width: 640, height: 480, draggable: 'false' });

// Waits for pictures so the clock never runs on an empty screen. Gives up waiting after 5 seconds.
export const picturesReady = (root) => Promise.race([
  Promise.all([...root.querySelectorAll('img')].map((i) => i.decode().catch(() => {}))),
  new Promise((ok) => setTimeout(ok, 5000)),
]);
