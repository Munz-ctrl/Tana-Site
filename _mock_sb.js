// Test-only fake of supabase-js (enough for auth.js, leaderboard, multiplayer, fan wall).
(function () {
  const KEY = 'sb-bqhltjtktpaoctymmjrc-auth-token';
  const log = (window.__mockLog = []);
  const chain = () => new Proxy(function () {}, {
    get: (t, p) => (p === 'then' ? undefined : () => chain()),
    apply: () => chain(),
  });
  const UID = '11111111-1111-4111-8111-111111111111';
  const OTHER = { '22222222-2222-4222-8222-222222222222': 'RIVAL', '33333333-3333-4333-8333-333333333333': 'TANA', '44444444-4444-4444-8444-444444444444': 'CHRIS SKYLARK' };
  const ROLES = { '33333333-3333-4333-8333-333333333333': 'artist', '44444444-4444-4444-8444-444444444444': 'staff' };
  window.__skinOwners = [{ skin_index: 3, user_id: '33333333-3333-4333-8333-333333333333' }];
  window.__sent = [];
  const PROFILE = window.__mockProfile = { id: UID, display_name: 'TESTER', skin: 1, created_at: '2026-11-03T10:00:00Z', role: 'player' };
  function mkSession(email) {
    return { access_token: 'tok-abc', expires_at: Math.floor(Date.now()/1000)+3600, user: { id: UID, email, created_at: PROFILE.created_at, user_metadata: { display_name: 'TESTER', skin: 1 } } };
  }
  function query(table) {
    const st = { table, filters: [], op: 'select' };
    const result = () => {
      log.push(['db', table, st.op, JSON.stringify(st.filters)]);
      if (window.__mockOffline) return { data: null, error: { message: 'Failed to fetch' } };
      if (table === 'profiles' && st.op === 'select') {
        const inF = st.filters.find(f => f[0] === 'in');
        if (inF) { const all = Object.assign({ [UID]: PROFILE.display_name }, OTHER); const rl = Object.assign({ [UID]: PROFILE.role }, ROLES); return { data: inF[1].filter(id => all[id]).map(id => ({ id, display_name: all[id], role: rl[id] || 'player' })), error: null }; }
        const byName = st.filters.find(f => f[0] === 'display_name');
        if (byName) return { data: ['TAKEN', 'TESTER', 'RIVAL'].includes(byName[1]) ? [{ id: 'x' }] : [], error: null };
        return { data: st.single ? Object.assign({}, PROFILE) : [PROFILE], error: null };
      }
      if (table === 'skin_owners') { const u = st.filters.find(f => f[0] === 'user_id'); return { data: window.__skinOwners.filter(r => !u || r.user_id === u[1]).map(r => u ? { skin_index: r.skin_index } : r), error: null }; }
      if (table === 'profiles' && st.op === 'update') { PROFILE.skin = st.payload.skin; return { data: null, error: null }; }
      if (table === 'zombie_scores' && st.op === 'select' && !st.single) return { data: [{ id: 1, name: 'TESTER', score: 4200, wave: 7, user_id: UID }, { id: 2, name: 'RIVAL', score: 3100, wave: 6, user_id: null }], error: null };
      if (table === 'zombie_scores' && st.op === 'insert') { if (window.__mockRefuseUser && st.payload.user_id) return { data: null, error: { code: '42501', message: 'new row violates row-level security policy' } }; return { data: { id: 99 }, error: null }; }
      if (table === 'fan_messages' && st.op === 'select') return { data: [{ id: 1, name: 'TESTER', message: 'HI TANA', user_id: UID }, { id: 2, name: 'TESTER', message: 'FAKE ME', user_id: null }], count: 2, error: null };
      return { data: [], count: 0, error: null };
    };
    const q = {
      select() { return q; }, eq(k, v) { st.filters.push([k, v]); return q; }, order() { return q; },
      limit() { return q; }, gte() { return q; }, gt() { return q; }, in(k, v) { st.filters.push(['in', v]); return q; },
      maybeSingle() { st.single = true; return q; }, single() { st.single = true; return q; },
      update(p) { st.op = 'update'; st.payload = p; return q; }, insert(p) { st.op = 'insert'; st.payload = p; log.push(['insert', table, JSON.stringify(p)]); return q; },
      then(res, rej) { return new Promise(r => setTimeout(r, 30)).then(result).then(res, rej); },
    };
    return q;
  }
  const realFetch = window.fetch.bind(window);
  window.fetch = (url, o) => { if (String(url).includes('script.google.com')) { log.push(['script', o && o.body]); if (window.__mockScriptFail) return Promise.reject(new TypeError('Failed to fetch')); return new Promise(r => setTimeout(() => r(new Response(null, { status: 200 })), 40)); } return realFetch(url, o); };
  window.supabase = {
    createClient() {
      log.push(['createClient']);
      const subs = [];
      const fire = (ev, s) => subs.forEach(cb => cb(ev, s));
      const stored = () => { try { return JSON.parse(localStorage.getItem(KEY)); } catch (_) { return null; } };
      const auth = {
        onAuthStateChange(cb) { subs.push(cb); setTimeout(() => cb('INITIAL_SESSION', stored()), 0); return { data: { subscription: { unsubscribe() {} } } }; },
        async getSession() { await new Promise(r => setTimeout(r, 50)); return { data: { session: stored() }, error: null }; },
        async signUp(o) { log.push(['signUp', JSON.stringify(o)]); await new Promise(r => setTimeout(r, 80));
          if (window.__mockOffline) return { data: {}, error: { name: 'AuthRetryableFetchError', message: 'Failed to fetch', status: 0 } };
          if (window.__mockReservedServer) return { data: {}, error: { message: 'Database error saving new user: reserved name', status: 500 } };
          return { data: { user: {}, session: null }, error: null }; },
        async signInWithPassword({ email, password }) { await new Promise(r => setTimeout(r, 80));
          if (email.startsWith('unconfirmed')) return { data: {}, error: { message: 'Email not confirmed', code: 'email_not_confirmed', status: 400 } };
          if (password !== 'goodpass1') return { data: {}, error: { message: 'Invalid login credentials', code: 'invalid_credentials', status: 400 } };
          const s = mkSession(email); localStorage.setItem(KEY, JSON.stringify(s)); setTimeout(() => fire('SIGNED_IN', s), 0);
          return { data: { session: s, user: s.user }, error: null }; },
        async signOut(o) { log.push(['signOut', JSON.stringify(o || {})]); if (window.__mockOffline && o && o.scope === 'global') return { error: { name: 'AuthRetryableFetchError', message: 'Failed to fetch', status: 0 } }; localStorage.removeItem(KEY); setTimeout(() => fire('SIGNED_OUT', null), 0); return { error: null }; },
        async resend(o) { log.push(['resend', JSON.stringify(o)]); return { error: null }; },
        async resetPasswordForEmail(e, o) { log.push(['reset', e, JSON.stringify(o)]); return { error: null }; },
        async updateUser(o, opts) { log.push(['updateUser', o.password ? 'password' : 'email:' + o.email, JSON.stringify(opts || {})]); await new Promise(r => setTimeout(r, 60));
          if (window.__mockOffline) return { data: {}, error: { name: 'AuthRetryableFetchError', message: 'Failed to fetch', status: 0 } };
          if (window.__mockHang) return new Promise(() => {});
          if (o.password === 'samepass1') return { data: {}, error: { message: 'New password should be different from the old password.', code: 'same_password', status: 422 } };
          if (o.email === 'taken@x.co') return { data: {}, error: { message: 'A user with this email address has already been registered', code: 'email_exists', status: 422 } };
          return { data: {}, error: null }; },
      };
      // test hooks
      window.__mockFire = (ev, email) => { const s = ev === 'SIGNED_OUT' ? null : mkSession(email || 'a@b.co'); if (s) localStorage.setItem(KEY, JSON.stringify(s)); else localStorage.removeItem(KEY); fire(ev, s); };
      return { auth, from: query, rpc: (fn) => { log.push(['rpc', fn]); const q = { then(res, rej) { return new Promise(r => setTimeout(r, 60)).then(() => window.__mockOffline ? { data: null, error: { message: 'Failed to fetch' } } : { data: null, error: null }).then(res, rej); } }; return q; }, channel: (n) => { const ch = { on() { return ch; }, send(m) { window.__sent.push([n, m.event, m.payload]); return Promise.resolve('ok'); }, subscribe(cb) { setTimeout(() => cb && cb('SUBSCRIBED'), 20); return ch; }, track() { return Promise.resolve(); }, unsubscribe() {} }; return ch; }, removeChannel() {}, realtime: { connectionState: () => 'open' }, getChannels: () => [] };
    },
  };
})();
