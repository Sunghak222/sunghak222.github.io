import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const source = await readFile(new URL('../public/site.js', import.meta.url), 'utf8');

function page({ tops = [60, 420, 1900, 2250], height = 900, pageHeight = 2700, y = 0, hash = '', ids = ['about', 'work', 'experience', 'education'] } = {}) {
  const events = new Map(); const frames = []; const timers = new Map();
  let nextTimer = 0; let resizeBody; let resolveFonts;
  const window = { scrollY: y, innerHeight: height, addEventListener: (name, callback) => events.set(name, callback) };
  const root = { scrollHeight: pageHeight, scrollPaddingTop: '40px' };
  const targets = ids.map((id, i) => ({ id, scrollMarginTop: '32px', getBoundingClientRect: () => ({ top: tops[i] - window.scrollY, height: 36 }) }));
  const anchors = ids.map(id => {
    const attributes = new Map(); const listeners = new Map();
    return { hash: `#${id}`, attributes, listeners, setAttribute: (key, value) => attributes.set(key, value), removeAttribute: key => attributes.delete(key), addEventListener: (name, callback) => listeners.set(name, callback) };
  });
  const location = { hostname: 'test.local', hash };
  const document = {
    documentElement: root, body: {}, fonts: { ready: new Promise(resolve => { resolveFonts = resolve; }) },
    querySelectorAll: selector => selector.startsWith('nav ') ? anchors : [],
    getElementById: id => targets.find(target => target.id === id)
  };
  vm.runInNewContext(source, {
    window, document, location, navigator: {}, getComputedStyle: element => element,
    requestAnimationFrame: callback => frames.push(callback),
    setTimeout: callback => { timers.set(++nextTimer, callback); return nextTimer; }, clearTimeout: id => timers.delete(id),
    ResizeObserver: class { constructor(callback) { resizeBody = callback; } observe() {} }
  });
  const flush = () => { while (frames.length) frames.shift()(); };
  return {
    window, root, tops, location,
    active: () => anchors.filter(anchor => anchor.attributes.has('aria-current')).map(anchor => anchor.hash.slice(1)),
    emit: name => { events.get(name)?.(); flush(); },
    scroll: value => { window.scrollY = value; events.get('scroll')(); flush(); },
    click: (id, extras = {}) => { anchors.find(anchor => anchor.hash === `#${id}`).listeners.get('click')({ button: 0, ...extras }); flush(); },
    settle: () => { const pending = [...timers.values()]; timers.clear(); pending.forEach(callback => callback()); flush(); },
    resizeBody: () => { resizeBody(); flush(); },
    loadFonts: async () => { resolveFonts(); await Promise.resolve(); flush(); }
  };
}

test('starts with About, then follows the section occupying most of the viewport', () => {
  const view = page();
  assert.deepEqual(view.active(), ['about']);
  // Work is still at the top, but Experience now occupies more of the screen.
  view.scroll(1700);
  assert.deepEqual(view.active(), ['experience']);
});

test('the page bottom activates Education even when its heading cannot reach the top', () => {
  const view = page();
  view.scroll(1800);
  assert.deepEqual(view.active(), ['education']);
  const shortPage = page({ tops: [20, 100, 200, 300], pageHeight: 500 });
  assert.deepEqual(shortPage.active(), ['about']);
});

test('a native anchor click clamped at the bottom remains selected until the user scrolls away', () => {
  const view = page();
  view.click('experience');
  view.scroll(1800); // Experience wants y=1828, beyond the maximum y=1800.
  view.settle();
  assert.deepEqual(view.active(), ['experience']);
  view.scroll(1600);
  view.scroll(1800);
  assert.deepEqual(view.active(), ['education']);
  view.click('experience', { ctrlKey: true });
  assert.deepEqual(view.active(), ['education']);
});

test('direct hash entry preserves its destination when the initial native scroll is clamped', () => {
  // Cover both browser orders: the hash scroll before and after script execution.
  for (const y of [0, 1800]) {
    const view = page({ hash: '#experience', y });
    view.scroll(1800);
    view.settle();
    view.emit('load');
    assert.deepEqual(view.active(), ['experience']);
    view.scroll(1600);
    view.scroll(1800);
    assert.deepEqual(view.active(), ['education']);
  }
  assert.deepEqual(page({ hash: '#education', y: 1800 }).active(), ['education']);
  assert.deepEqual(page({ hash: '#missing' }).active(), ['about']);
});

test('an interrupted native anchor scroll returns to the visible section', () => {
  const view = page();
  view.click('education');
  view.scroll(500);
  view.settle();
  assert.deepEqual(view.active(), ['work']);
  view.location.hash = '#experience';
  view.emit('hashchange');
  view.scroll(1800);
  assert.deepEqual(view.active(), ['experience']);
});

test('heading anchors represent their content through the next heading', () => {
  const view = page({ ids: ['intro', 'method', 'results'], tops: [300, 1200, 2400], pageHeight: 3600, y: 1400 });
  // The method heading itself is above the screen; its content is still in view.
  assert.deepEqual(view.active(), ['method']);
  view.scroll(2200);
  assert.deepEqual(view.active(), ['results']);
});

test('resize, page load, font loading and content resize re-evaluate section geometry', async () => {
  const view = page({ y: 1700 });
  assert.deepEqual(view.active(), ['experience']);
  view.window.innerHeight = 1100;
  view.emit('resize');
  assert.deepEqual(view.active(), ['education']);
  view.root.scrollHeight = 3500;
  view.tops[2] = 2600; view.tops[3] = 3000;
  view.emit('load');
  assert.deepEqual(view.active(), ['work']);
  view.tops[2] = 1900; view.tops[3] = 2500;
  await view.loadFonts();
  assert.deepEqual(view.active(), ['experience']);
  view.tops[2] = 2600; view.tops[3] = 3000;
  view.resizeBody();
  assert.deepEqual(view.active(), ['work']);
});
