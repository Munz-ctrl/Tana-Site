/* ─────────────────────────────────────────────────────────
   Name tags — ONE helper for every overhead name, plus the DOM version.
   Loaded by index.html and zombies.html right after assets/auth.js.

   drawNameTag(ctx, x, y, name, verified, guest, role)
     x, y      centre of the tag (the point the old fillText used)
     verified  true ONLY when the caller has proved it (profiles row matches the name)
     guest     the page's existing guest style, drawn unchanged:
               { color, w (fixed box width) | minW (box grows with the name, at least minW) }
     role      profiles.role of that verified account: 'player' (default) | 'artist' | 'staff'
   Guests:   the old look — dark rounded box, 8px Press Start 2P in guest.color.
   Verified: same box, gold #FFD23F name with a 1px #1a1000 outline on all sides, and a
             7×7 teal #4ecca3 badge with a white 3-step check (fillRect only) left of the name.
   Artist:   pink #ff5fa2 name, same dark outline, a 7×7 pixel star instead of the check.
   Staff:    the gold verified look (in DOM places also a small STAFF chip after the name).
   Names are never cut here: official names run to 14 characters.

   TanaName.el(name, role, uid) → <span class="name-verified"> for DOM lists (leaderboard, fan wall,
   panels). Role unknown but uid given → TanaName.fillRoles(root) looks the roles up (batched,
   cached for the session) and restyles those names.
   ───────────────────────────────────────────────────────── */
(function () {
  'use strict';

  const GOLD = '#FFD23F', OUTLINE = '#1a1000', TEAL = '#4ecca3', WHITE = '#ffffff';
  const PINK = '#ff5fa2', STAR_FILL = '#fff1a1';
  const BADGE = 7, GAP = 4;
  // White check inside the 7×7 badge: short stroke down, then three steps up.
  const CHECK = [[1, 3], [2, 4], [3, 3], [4, 2], [5, 1]];
  // Artist badge: a 7×7 pixel star.
  const STAR = ['...#...', '..###..', '#######', '.#####.', '..###..', '.##.##.', '.#...#.'];
  const STAR_PX = [];
  STAR.forEach((row, y) => { for (let x = 0; x < 7; x++) if (row[x] === '#') STAR_PX.push([x, y]); });
  const isArtist = role => role === 'artist';

  // Same rounded box as the pages' roundRect().
  function boxPath(cx, x, y, w, h, r) {
    cx.beginPath();
    cx.moveTo(x + r, y); cx.lineTo(x + w - r, y); cx.arcTo(x + w, y, x + w, y + r, r);
    cx.lineTo(x + w, y + h - r); cx.arcTo(x + w, y + h, x + w - r, y + h, r);
    cx.lineTo(x + r, y + h); cx.arcTo(x, y + h, x, y + h - r, r);
    cx.lineTo(x, y + r); cx.arcTo(x, y, x + r, y, r);
    cx.closePath();
  }

  function drawNameTag(ctx, x, y, name, verified, guest, role) {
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
    if (isArtist(role)) {   // pixel star with a dark 1px rim
      ctx.fillStyle = OUTLINE;
      for (const [cx, cy] of STAR_PX) ctx.fillRect(bx + cx - 1, by + cy - 1, 3, 3);
      ctx.fillStyle = STAR_FILL;
      for (const [cx, cy] of STAR_PX) ctx.fillRect(bx + cx, by + cy, 1, 1);
    } else {
      ctx.fillStyle = TEAL;
      ctx.fillRect(bx, by, BADGE, BADGE);
      ctx.fillStyle = WHITE;
      for (const [cx, cy] of CHECK) ctx.fillRect(bx + cx, by + cy, 1, 1);
    }

    const tx = bx + BADGE + GAP + tw / 2;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = OUTLINE;
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) if (dx || dy) ctx.fillText(label, tx + dx, y + dy);
    }
    ctx.fillStyle = isArtist(role) ? PINK : GOLD;
    ctx.fillText(label, tx, y);
  }

  // ── DOM ──
  const BADGE_SVG =
    '<svg class="nv-badge" viewBox="0 0 7 7" width="9" height="9" aria-hidden="true" shape-rendering="crispEdges">' +
    `<rect width="7" height="7" fill="${TEAL}"/>` +
    `<path fill="${WHITE}" d="${CHECK.map(([cx, cy]) => `M${cx} ${cy}h1v1h-1z`).join('')}"/></svg>`;
  const STAR_SVG =
    '<svg class="nv-badge nv-star" viewBox="-1 -1 9 9" width="9" height="9" aria-hidden="true" shape-rendering="crispEdges">' +
    `<path fill="${OUTLINE}" d="${STAR_PX.map(([cx, cy]) => `M${cx - 1} ${cy - 1}h3v3h-3z`).join('')}"/>` +
    `<path fill="${STAR_FILL}" d="${STAR_PX.map(([cx, cy]) => `M${cx} ${cy}h1v1h-1z`).join('')}"/></svg>`;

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
}
.name-verified .nv-star { filter: none; width: 1.3em; height: 1.3em; }
.name-verified.nv-artist { color: ${PINK}; }
.name-verified .nv-chip {
  flex: none; font-size: 0.6em; line-height: 1; letter-spacing: 1px; padding: 0.3em 0.4em 0.25em;
  background: ${GOLD}; color: ${OUTLINE}; text-shadow: none;
}`;
    (document.head || document.documentElement).appendChild(s);
  }
  injectStyle();

  // Style a .name-verified span for a role ('player' | 'artist' | 'staff').
  function setRole(w, role) {
    role = role === 'artist' || role === 'staff' ? role : 'player';
    w.dataset.role = role;
    w.classList.toggle('nv-artist', role === 'artist');
    w.classList.toggle('nv-staff', role === 'staff');
    w.title = role === 'artist' ? 'OFFICIAL ARTIST' : role === 'staff' ? 'TANA STAFF' : 'VERIFIED ACCOUNT';
    const old = w.querySelector('.nv-badge');
    const tmp = document.createElement('span');
    tmp.innerHTML = role === 'artist' ? STAR_SVG : BADGE_SVG;
    if (old) old.replaceWith(tmp.firstChild); else w.insertBefore(tmp.firstChild, w.firstChild);
    const chip = w.querySelector('.nv-chip');
    if (role === 'staff' && !chip) {
      const c = document.createElement('span');
      c.className = 'nv-chip';
      c.textContent = 'STAFF';
      w.appendChild(c);
    } else if (role !== 'staff' && chip) chip.remove();
  }

  function el(name, role, uid) {
    injectStyle();
    const w = document.createElement('span');
    w.className = 'name-verified';
    const t = document.createElement('span');
    t.className = 'nv-text';
    t.textContent = String(name == null ? '' : name);
    w.appendChild(t);
    if (role) setRole(w, role);
    else {
      setRole(w, 'player');
      delete w.dataset.role;   // not known yet
      if (uid) w.dataset.uid = String(uid);
    }
    return w;
  }

  // ── Roles for DOM lists (leaderboard, fan wall): batched profiles lookups, cached per session.
  //    Any failure just leaves the plain verified look. ──
  const roleCache = new Map();   // uid → role
  const waiting = new Set();     // .name-verified spans waiting for their uid's role
  let roleTimer = null;
  function fillRoles(root) {
    try {
      (root || document).querySelectorAll('.name-verified[data-uid]:not([data-role])').forEach(w => {
        const r = roleCache.get(w.dataset.uid);
        if (r) setRole(w, r); else waiting.add(w);
      });
      if (waiting.size && !roleTimer) roleTimer = setTimeout(runRoles, 50);
    } catch (_) {}
  }
  async function runRoles() {
    roleTimer = null;
    const spans = Array.from(waiting);
    waiting.clear();
    const ids = Array.from(new Set(spans.map(w => w.dataset.uid))).filter(id => !roleCache.has(id)).slice(0, 100);
    try {
      const A = window.TanaAuth;
      if (ids.length && A && A.client) {
        const { data, error } = await Promise.race([
          A.client.from('profiles').select('id, role').in('id', ids),
          new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 8000)),
        ]);
        if (error) throw error;
        const got = new Map((data || []).map(r => [r.id, r.role || 'player']));
        ids.forEach(id => roleCache.set(id, got.get(id) || 'player'));
      }
    } catch (e) { console.warn('[TanaName] role lookup failed (plain verified names):', e); }
    spans.forEach(w => { const r = roleCache.get(w.dataset.uid); if (r && w.isConnected) setRole(w, r); });
  }

  window.drawNameTag = drawNameTag;
  window.TanaName = { el, setRole, fillRoles, drawNameTag };
})();
