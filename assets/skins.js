/* ─────────────────────────────────────────────────────────
   TANA_SKINS — the ONE list of player skins (global `TANA_SKINS`).
   Loaded by index.html and zombies.html before the game script.

   TO ADD A SKIN:
     1. Put the sprite sheet in assets/ (same layout as spritetestf2.png).
     2. Put its preview thumb next to it (the …PRV.png the entry screen shows).
     3. Add ONE line at the end of the list below, with the next index.
   That's it: the entry screen, the wardrobe, room 1 and Zombie Street all read this list.

   RULES:
     • index never changes once a skin has shipped: multiplayer sends it, and
       localStorage / profiles.skin store it. Never reorder, never reuse a number.
       (profiles.skin allows 0–31.)
     • access: 'free'      anyone can wear it
               'account'   signed-in players only (guests see it with a lock + SIGN IN)
               'locked'    coming soon: shown locked to everyone, nobody can wear it
               'exclusive' only its owners. The art and this catalog line live here like any
                           other skin; WHO owns it lives in Supabase public.skin_owners
                           (skin_index, user_id), added by us in the dashboard. Everyone else
                           never sees it (no locked tile), and a remote player wearing it is
                           drawn with it only if their verified account owns it (else skin 0).
                           The database refuses profiles.skin = an exclusive skin you don't own.
     • Any unknown or out-of-range index (old localStorage, a remote player on a
       newer version) draws as skin 0. Use TanaSkins.safe(i) for that.
   ───────────────────────────────────────────────────────── */
(function () {
  'use strict';

  const TANA_SKINS = [
    { index: 0, id: 'skin_0', name: 'OG',     sheet: 'assets/spritetestf2.png', thumb: 'assets/spritetestf2PRV.png', access: 'free' },
    { index: 1, id: 'skin_1', name: 'SKIN 2', sheet: 'assets/girlsprite.png',   thumb: 'assets/girlspritePRV.png',   access: 'free' },
    { index: 2, id: 'skin_2', name: 'MASCOT', sheet: 'assets/mascotsprite.png', thumb: 'assets/mascotspritePRV.png', access: 'free' },
    // Example of an exclusive skin (none exist yet). Then: insert into public.skin_owners (skin_index, user_id) values (3, '<their uid>');
    // { index: 3, id: 'skin_3', name: 'TANA',   sheet: 'assets/tanaskin.png',     thumb: 'assets/tanaskinPRV.png',     access: 'exclusive' },
  ];

  const byIndex = new Map(TANA_SKINS.map(s => [s.index, s]));

  window.TANA_SKINS = TANA_SKINS;
  window.TanaSkins = {
    list: TANA_SKINS,
    // The skin for an index, or undefined.
    get(i) { return byIndex.get(Number(i)); },
    // A skin index that is safe to draw: a known one, else 0.
    safe(i) {
      const n = typeof i === 'number' ? i : parseInt(i, 10);
      return byIndex.has(n) ? n : 0;
    },
    // Can this player put it on right now? (locked → never; account → signed in only;
    // exclusive → signed in AND owns it: `owns(i)` e.g. TanaAuth.ownsSkin)
    wearable(i, signedIn, owns) {
      const s = byIndex.get(Number(i));
      if (!s || s.access === 'locked') return false;
      if (s.access === 'exclusive') return !!signedIn && typeof owns === 'function' && !!owns(s.index);
      return s.access === 'free' || (s.access === 'account' && !!signedIn);
    },
  };
})();
