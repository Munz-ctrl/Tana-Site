/* ─────────────────────────────────────────────────────────
   TanaPanel — what every overlay panel shares (global `TanaPanel`).
   Loaded by index.html and zombies.html in <head>, before anything that opens a panel.

   1. SIZES — CSS variables every panel uses:
        --tp-w       every panel's compact width: one column, stacked
        --tp-w-wide  the wide width, used ONLY with .tp-wide (see 4)
        --tp-h       max panel height: the screen minus a 12px margin and the safe areas.
                     The vh value is written first and the dvh one after it (only where
                     the browser knows dvh), so the modern unit wins.
      Touch landscape (or any landscape screen 500px tall or less): --tp-w-wide is min(92vw, 900px).
      Touch portrait: both min(94vw, 420px).

   2. ONE SCROLLER PER PANEL — TanaPanel.scroller(box, body): `body` is the only thing that
      scrolls (header + ✕ stay put). Adds a soft fade at the bottom edge while there's more
      below, and on touch a thin always-visible scrollbar.

   3. CLOSING — TanaPanel.overlay({...}) registers an overlay. ESC closes the TOP open one
      (closeTopOverlay), and a tap on its dark backdrop closes it, except while a text field in
      the card is focused with text in it: then the first tap only blurs the field (drops the
      keyboard) and a second tap closes.

   4. SMALL BY DEFAULT — TanaPanel.autoFit(box): every panel starts compact. After it renders, on
      resize / rotate and whenever its content changes, autoFit checks whether its scroll body would
      scroll at the compact width. Only then does it add .tp-wide (width var(--tp-w-wide), plus any
      two-column layout that panel defines under .tp-wide), and only if wide actually scrolls less.
      Never wide just because the screen is landscape.
   ───────────────────────────────────────────────────────── */
(function () {
  'use strict';

  const CSS = `
:root {
  --tp-margin: 12px;
  --tp-safe-y: calc(env(safe-area-inset-top, 0px) + env(safe-area-inset-bottom, 0px));
  --tp-w: min(92vw, 400px);
  --tp-w-wide: min(94vw, 580px);
  --tp-h: calc(100vh - 2 * var(--tp-margin) - var(--tp-safe-y));
  --tp-head: 10px;              /* header text size (touch: 8px) */
}
@supports (height: 100dvh) {
  :root { --tp-h: calc(100dvh - 2 * var(--tp-margin) - var(--tp-safe-y)); }
}
@media (hover: none) and (pointer: coarse) {
  :root { --tp-head: 8px; }
}
@media (hover: none) and (pointer: coarse) and (orientation: landscape), (max-height: 500px) and (orientation: landscape) {
  :root { --tp-margin: 8px; --tp-w-wide: min(92vw, 900px); }
}
@media (hover: none) and (pointer: coarse) and (orientation: portrait) {
  :root { --tp-w: min(94vw, 420px); --tp-w-wide: min(94vw, 420px); }
}

/* The one scrolling element of a panel. */
.tp-scroll {
  overflow-y: auto; overflow-x: hidden;
  overscroll-behavior: contain;
  touch-action: pan-y;
  -webkit-overflow-scrolling: touch;
  min-height: 0;
  scrollbar-width: thin; scrollbar-color: #2f5a4a transparent;
}
.tp-scroll::-webkit-scrollbar { width: 6px; }
.tp-scroll::-webkit-scrollbar-thumb { background: #2f5a4a; }
.tp-scroll::-webkit-scrollbar-track { background: transparent; }

/* "There's more below": a soft fade over the bottom edge of the scroller. */
.tp-fade {
  position: absolute; height: 28px; pointer-events: none; z-index: 3;
  background: linear-gradient(to bottom, rgba(9,9,26,0), var(--tp-bg, #09091a));
  opacity: 0; transition: opacity 0.15s;
}
.tp-more > .tp-fade { opacity: 1; }

/* Touch: native overlay scrollbars hide themselves, so draw a thin one that stays visible. */
.tp-bar { position: absolute; width: 3px; pointer-events: none; z-index: 3; display: none; background: rgba(78,204,163,0.12); }
.tp-bar > i { position: absolute; left: 0; right: 0; top: 0; background: var(--tp-bar, #4ecca3); opacity: 0.7; }
@media (hover: none) and (pointer: coarse) {
  .tp-scroll { scrollbar-width: none; }
  .tp-scroll::-webkit-scrollbar { display: none; }
  .tp-over > .tp-bar { display: block; }
}

/* The shared ✕: top-right corner, 44×44 touch target, never scrolls. The glyph lines up with the
   header text: set --tp-head-h on the panel to its header height. */
.tp-x {
  position: absolute; top: 0; right: 0; z-index: 4;
  width: 44px; height: 44px; padding: calc(var(--tp-head-h, 44px) / 2 - 5px) 0 0;
  display: flex; align-items: flex-start; justify-content: center;
  background: none; border: none; cursor: pointer;
  color: var(--tp-x, #4ecca3);
  font-family: 'Press Start 2P', monospace; font-size: 10px; line-height: 1;
  -webkit-tap-highlight-color: transparent;
}
.tp-x:hover, .tp-x:focus-visible { color: #fff; outline: none; }
`;
  try {
    const s = document.createElement('style');
    s.id = 'tana-panel-css';
    s.textContent = CSS;
    (document.head || document.documentElement).appendChild(s);
  } catch (_) {}

  // ── 2. scroller ──
  function scroller(box, body) {
    if (!box || !body || body._tpScroll) return;
    body._tpScroll = true;
    box._tpBody = body;
    body.classList.add('tp-scroll');
    const fade = document.createElement('div');
    fade.className = 'tp-fade';
    const bar = document.createElement('div');
    bar.className = 'tp-bar';
    const thumb = document.createElement('i');
    bar.appendChild(thumb);
    box.append(fade, bar);

    let queued = false;
    function update() {
      queued = false;
      const ch = body.clientHeight, sh = body.scrollHeight, st = body.scrollTop;
      if (!ch) { box.classList.remove('tp-more', 'tp-over'); return; }
      const over = sh - ch > 2;
      box.classList.toggle('tp-over', over);
      box.classList.toggle('tp-more', over && st + ch < sh - 2);
      // Place the fade and the bar over the scroller (box is their positioned parent).
      const top = body.offsetTop, left = body.offsetLeft, w = body.clientWidth;
      fade.style.left = left + 'px';
      fade.style.width = w + 'px';
      fade.style.top = (top + ch - 28) + 'px';
      if (over) {
        bar.style.top = (top + 4) + 'px';
        bar.style.height = Math.max(0, ch - 8) + 'px';
        bar.style.left = (left + body.offsetWidth - 5) + 'px';
        const track = Math.max(0, ch - 8);
        const th = Math.max(18, Math.round(track * ch / sh));
        thumb.style.height = th + 'px';
        thumb.style.transform = 'translateY(' + Math.round((track - th) * (st / (sh - ch))) + 'px)';
      }
    }
    const later = () => { if (!queued) { queued = true; requestAnimationFrame(update); } };
    body.addEventListener('scroll', later, { passive: true });
    body.addEventListener('load', later, true);   // images inside finishing late
    window.addEventListener('resize', later);
    try {
      new MutationObserver(later).observe(body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['class', 'style', 'hidden'] });
      new MutationObserver(later).observe(box, { attributes: true, attributeFilter: ['class', 'style'] });
    } catch (_) {}
    try { if (window.ResizeObserver) new ResizeObserver(later).observe(body); } catch (_) {}
    later();
    return { update: later };
  }

  // ── 4. autoFit ──
  function autoFit(box) {
    if (!box) return null;
    if (box._tpFit) { box._tpFit.update(); return box._tpFit; }
    const body = box._tpBody || box.querySelector('.tp-scroll') || box;
    let queued = false, mo = null;
    const over = () => body.scrollHeight - body.clientHeight;
    function fit() {
      queued = false;
      if (!box.isConnected || !body.clientHeight) return;   // not on screen: nothing to measure
      box.classList.remove('tp-wide');
      const compact = over();
      if (compact > 2) {
        box.classList.add('tp-wide');
        if (over() >= compact) box.classList.remove('tp-wide');   // wide doesn't help: stay compact
      }
      if (mo) mo.takeRecords();   // our own class changes aren't "content changes"
    }
    const later = () => { if (!queued) { queued = true; requestAnimationFrame(fit); } };
    try {
      mo = new MutationObserver(later);
      mo.observe(body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['class', 'style', 'hidden'] });
      mo.observe(box, { attributes: true, attributeFilter: ['class', 'style'] });   // mode / open changes
    } catch (_) {}
    body.addEventListener('load', later, true);   // images finishing late
    window.addEventListener('resize', later);
    window.addEventListener('orientationchange', () => setTimeout(later, 250));
    box._tpFit = { update: later, now: fit };
    later();
    return box._tpFit;
  }

  // ── 3. overlays ──
  // opts: { name, z, isOpen(), close(), backdrop: el, card: el, backdropOk?() }
  const overlays = [];
  function overlay(opts) {
    overlays.push(opts);
    if (opts.backdrop) {
      // pointerdown on the backdrop itself marks a candidate; the click completes it (so a drag that
      // starts inside the card and ends outside never closes it).
      let downOnBackdrop = false;
      opts.backdrop.addEventListener('pointerdown', e => { downOnBackdrop = e.target === opts.backdrop; });
      opts.backdrop.addEventListener('click', e => {
        if (e.target !== opts.backdrop || !downOnBackdrop) return;
        downOnBackdrop = false;
        if (!opts.isOpen()) return;
        if (opts.backdropOk && !opts.backdropOk()) return;
        const card = opts.card || opts.backdrop;
        if (typingIn(card)) {   // don't throw away typing: the first tap only drops the keyboard
          document.activeElement.blur();
          return;
        }
        opts.close('backdrop');
      });
    }
    return opts;
  }
  // A text field inside the card has focus and holds text.
  function typingIn(card) {
    const a = document.activeElement;
    if (!a || !card.contains(a) || !a.blur) return false;
    const typed = a.tagName === 'TEXTAREA' || (a.tagName === 'INPUT' && !/^(button|submit|checkbox|radio|hidden|range|color|file|image|reset)$/i.test(a.type));
    return typed && String(a.value || '').trim() !== '';
  }
  function openOnes() {
    return overlays.filter(o => { try { return o.isOpen(); } catch (_) { return false; } })
                   .sort((a, b) => (b.z || 0) - (a.z || 0));
  }
  // Close whichever registered overlay is on top. true if one closed.
  function closeTopOverlay() {
    const top = openOnes()[0];
    if (!top) return false;
    top.close('esc');
    return true;
  }
  window.addEventListener('keydown', e => {
    if (e.key !== 'Escape' || e.repeat) return;
    if (closeTopOverlay()) { e.preventDefault(); e.stopImmediatePropagation(); }
  }, true);

  window.TanaPanel = { scroller, overlay, autoFit, closeTopOverlay, anyOpen: () => openOnes().length > 0 };
  window.closeTopOverlay = closeTopOverlay;
})();
