// Page content stays readable without JavaScript.
// Retire the former Chirpy blog's root worker after a hard refresh.
// Leave workers belonging to other GitHub Pages projects untouched.
if (location.hostname === 'sunghak222.github.io' && 'serviceWorker' in navigator) {
  const legacyWorker = new URL('/sw.min.js', location.origin).href;
  navigator.serviceWorker.getRegistration('/').then(async registration => {
    if (registration?.scope !== `${location.origin}/`) return;
    const worker = registration.active || registration.waiting || registration.installing;
    if (worker?.scriptURL !== legacyWorker) return;
    const controlled = navigator.serviceWorker.controller?.scriptURL === legacyWorker;
    if (await registration.unregister() && controlled) location.reload();
  }).catch(() => { /* The portfolio also works when worker access is blocked. */ });
}

const navigation = [...document.querySelectorAll('nav a[href^="#"]')].map(anchor => ({
  anchor, target: document.getElementById(decodeURIComponent(anchor.hash.slice(1)))
})).filter(entry => entry.target);
let scheduled = false;
const initialNavigation = navigation.find(({ anchor }) => anchor.hash === location.hash);
let requestedNavigation = initialNavigation ? { entry: initialNavigation, arrivedAt: null } : null;
let scrollTimer;
function updateNavigation() {
  scheduled = false;
  if (!navigation.length) return;
  const y = window.scrollY;
  const height = window.innerHeight;
  const maxScroll = Math.max(0, document.documentElement.scrollHeight - height);
  const tops = navigation.map(entry => entry.target.getBoundingClientRect().top);
  // Keep an explicitly selected anchor active when its native scroll is clamped
  // at the page end. Resume viewport tracking as soon as the visitor moves away.
  if (requestedNavigation?.arrivedAt != null && Math.abs(y - requestedNavigation.arrivedAt) > 2) requestedNavigation = null;
  if (requestedNavigation && requestedNavigation.arrivedAt == null) {
    const target = requestedNavigation.entry.target;
    const inset = (parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0)
      + (parseFloat(getComputedStyle(target).scrollMarginTop) || 0);
    const destination = Math.max(0, Math.min(maxScroll, target.getBoundingClientRect().top + y - inset));
    if (Math.abs(y - destination) <= 2) requestedNavigation.arrivedAt = y;
  }
  let current = navigation[0];
  if (requestedNavigation) current = requestedNavigation.entry;
  else if (y > 2 && y >= maxScroll - 2) current = navigation.at(-1);
  else if (y > 2) {
    // Use each anchor's content interval, including headings whose own box is
    // only one line tall, instead of requiring a heading to pass a fixed line.
    let mostVisible = 0;
    navigation.forEach((entry, index) => {
      const end = tops[index + 1] ?? document.documentElement.scrollHeight - y;
      const visible = Math.max(0, Math.min(height, end) - Math.max(0, tops[index]));
      if (visible > mostVisible) { mostVisible = visible; current = entry; }
    });
  }
  for (const { anchor } of navigation) {
    if (anchor === current.anchor) anchor.setAttribute('aria-current', 'location');
    else anchor.removeAttribute('aria-current');
  }
}
function scheduleNavigation() {
  if (!scheduled) { scheduled = true; requestAnimationFrame(updateNavigation); }
}
function requestNavigation(entry) {
  requestedNavigation = { entry, arrivedAt: null };
  scheduleNavigation();
}
for (const entry of navigation) entry.anchor.addEventListener('click', event => {
  if (!event.defaultPrevented && event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) requestNavigation(entry);
});
window.addEventListener('scroll', () => {
  scheduleNavigation();
  clearTimeout(scrollTimer);
  scrollTimer = setTimeout(() => {
    // An interrupted native smooth scroll should not leave an offscreen
    // destination highlighted indefinitely.
    if (requestedNavigation?.arrivedAt == null) requestedNavigation = null;
    scheduleNavigation();
  }, 150);
}, { passive: true });
window.addEventListener('hashchange', () => {
  const entry = navigation.find(({ anchor }) => anchor.hash === location.hash);
  if (entry) requestNavigation(entry);
  else { requestedNavigation = null; scheduleNavigation(); }
});
window.addEventListener('resize', scheduleNavigation);
window.addEventListener('load', scheduleNavigation);
document.fonts?.ready.then(scheduleNavigation);
if (typeof ResizeObserver !== 'undefined') new ResizeObserver(scheduleNavigation).observe(document.body);
updateNavigation();

// Copy the address with visible feedback; keep it selectable if access is denied.
for (const button of document.querySelectorAll('.email-copy')) {
  const status = button.parentElement.querySelector('.copy-status');
  let reset;
  button.addEventListener('click', async () => {
    clearTimeout(reset);
    let copied = false;
    try {
      await navigator.clipboard.writeText(button.dataset.email);
      copied = true;
    } catch {
      const input = document.createElement('textarea');
      input.value = button.dataset.email;
      input.setAttribute('readonly', '');
      input.style.cssText = 'position:fixed;left:-9999px;top:0';
      document.body.append(input);
      input.select();
      try { copied = document.execCommand('copy'); } catch { /* Offer manual selection below. */ }
      input.remove();
      button.focus({ preventScroll: true });
    }
    status.textContent = copied ? button.dataset.copied : button.dataset.copyFallback;
    if (!copied) {
      const range = document.createRange();
      range.selectNodeContents(button.querySelector('.email-address'));
      const selection = window.getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
    }
    reset = setTimeout(() => { status.textContent = ''; }, 3500);
  });
}
