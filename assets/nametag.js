/* ─────────────────────────────────────────────────────────
   Name tags — ONE helper for every overhead name, plus the DOM version.
   Loaded by index.html and zombies.html right after assets/auth.js.

   drawNameTag(ctx, x, y, name, verified, guest)
     x, y      centre of the tag (the point the old fillText used)
     verified  true ONLY when the caller has proved it (profiles row matches the name)
     guest     the page's existing guest style, drawn unchanged:
               { color, w (fixed box width) | minW (box grows with the name, at least minW) }
   Guests:   the old look — dark rounded box, 8px Press Start 2P in guest.color.
   Verified: same box, gold #FFD23F name with a 1px #1a1000 outline on all sides, and a
             7×7 teal #4ecca3 badge with a white 3-step check (fillRect only) left of the name.

   TanaName.el(name) → <span class="name-verified"> for DOM lists (leaderboard, fan wall, panels).
   ───────────────────────────────────────────────────────── */
(function () {
  'use strict';

  const GOLD = '#FFD23F', OUTLINE = '#1a1000', TEAL = '#4ecca3', WHITE = '#ffffff';
  const BADGE = 7, GAP = 4;
  // White check inside the 7×7 badge: short stroke down, then three steps up.
  const CHECK = [[1, 3], [2, 4], [3, 3], [4, 2], [5, 1]];

  // Same rounded box as the pages' roundRect().
  function boxPath(cx, x, y, w, h, r) {
    cx.beginPath();
    cx.moveTo(x + r, y); cx.lineTo(x + w - r, y); cx.arcTo(x + w, y, x + w, y + r, r);
    cx.lineTo(x + w, y + h - r); cx.arcTo(x + w, y + h, x + w - r, y + h, r);
    cx.lineTo(x + r, y + h); cx.arcTo(x, y + h, x, y + h - r, r);
    cx.lineTo(x, y + r); cx.arcTo(x, y, x + r, y, r);
    cx.closePath();
  }

  function drawNameTag(ctx, x, y, name, verified, guest) {
    guest = guest || {};
    const label = String(name == null ? '' : name);
    ctx.font = '8px "Press Start 2P"';
    const tw = ctx.measureText(label).width;

    if (!verified) {
      // ── guest: exactly the old tag ──
      const w = guest.w != null ? guest.w : Math.max(tw + 12, guest.minW != null ? guest.minW : 32);
      ctx.fillStyle = 'rgba(0,0,0,0.6)';
      boxPath(ctx, x - w / 2, y - 8, w, 16, 2);
      ctx.fill();
      ctx.fillStyle = guest.color || TEAL;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, x, y);
      return;
    }

    // ── verified: badge + gold outlined name ──
    const content = BADGE + GAP + tw;
    const w = Math.max(content + 12, guest.w != null ? guest.w : (guest.minW != null ? guest.minW : 32));
    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    boxPath(ctx, x - w / 2, y - 8, w, 16, 2);
    ctx.fill();

    const bx = Math.round(x - content / 2), by = Math.round(y - BADGE / 2);
    ctx.fillStyle = TEAL;
    ctx.fillRect(bx, by, BADGE, BADGE);
    ctx.fillStyle = WHITE;
    for (const [cx, cy] of CHECK) ctx.fillRect(bx + cx, by + cy, 1, 1);

    const tx = bx + BADGE + GAP + tw / 2;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = OUTLINE;
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) if (dx || dy) ctx.fillText(label, tx + dx, y + dy);
    }
    ctx.fillStyle = GOLD;
    ctx.fillText(label, tx, y);
  }

  // ── DOM ──
  const BADGE_SVG =
    '<svg class="nv-badge" viewBox="0 0 7 7" width="9" height="9" aria-hidden="true" shape-rendering="crispEdges">' +
    `<rect width="7" height="7" fill="${TEAL}"/>` +
    `<path fill="${WHITE}" d="${CHECK.map(([cx, cy]) => `M${cx} ${cy}h1v1h-1z`).join('')}"/></svg>`;

  function injectStyle() {
    if (document.getElementById('tana-nametag-css')) return;
    const s = document.createElement('style');
    s.id = 'tana-nametag-css';
    s.textContent = `
.name-verified {
  display: inline-flex; align-items: center; gap: 0.5em; max-width: 100%; vertical-align: middle;
  color: ${GOLD};
  text-shadow: 1px 0 0 ${OUTLINE}, -1px 0 0 ${OUTLINE}, 0 1px 0 ${OUTLINE}, 0 -1px 0 ${OUTLINE},
               1px 1px 0 ${OUTLINE}, -1px -1px 0 ${OUTLINE}, 1px -1px 0 ${OUTLINE}, -1px 1px 0 ${OUTLINE};
}
.name-verified .nv-text { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.name-verified .nv-badge {
  flex: none; display: inline-block; width: 1.1em; height: 1.1em; min-width: 7px; min-height: 7px;
  image-rendering: pixelated; filter: drop-shadow(0 0 1px ${OUTLINE});
}`;
    (document.head || document.documentElement).appendChild(s);
  }
  injectStyle();

  function el(name) {
    injectStyle();
    const w = document.createElement('span');
    w.className = 'name-verified';
    w.title = 'VERIFIED ACCOUNT';
    w.innerHTML = BADGE_SVG;
    const t = document.createElement('span');
    t.className = 'nv-text';
    t.textContent = String(name == null ? '' : name);
    w.appendChild(t);
    return w;
  }

  window.drawNameTag = drawNameTag;
  window.TanaName = { el, drawNameTag };
})();
