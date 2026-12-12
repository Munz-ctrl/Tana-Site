/* ─────────────────────────────────────────────────────────
   TanaAuth — accounts + the ONE shared Supabase client (global `TanaAuth`).
   Loaded by index.html and zombies.html right AFTER the supabase-js UMD script
   and BEFORE assets/leaderboard.js. Everything else that talks to Supabase
   (multiplayer, leaderboard, fan wall, ticket clicks) uses TanaAuth.client.

   Guest play must never depend on this file:
     • every call is wrapped in try/catch + a timeout and NEVER throws;
       methods resolve to { ok: true, ... } or { ok: false, error: CODE };
     • `ready` resolves within 4 s no matter what (as a guest if need be);
     • if supabase-js itself failed to load, client is null and every method
       answers { ok: false, error: 'NETWORK' }.

   Error codes: NETWORK, NAME_TAKEN, NAME_RESERVED, BAD_LOGIN, NOT_CONFIRMED, WEAK_PASSWORD,
                RATE_LIMIT, BAD_EMAIL, EMAIL_TAKEN, SAME_PASSWORD, REAUTH, NOT_SIGNED_IN, UNKNOWN.

   No passwords or tokens are stored by this file. supabase-js keeps its own
   session in localStorage (sb-<project>-auth-token) and syncs it across tabs,
   so confirming an email in a new tab flips this tab to signed in too.
   ───────────────────────────────────────────────────────── */
(function () {
  'use strict';

  const SUPABASE_URL = 'https://bqhltjtktpaoctymmjrc.supabase.co';
  const SUPABASE_KEY = 'sb_publishable_75Z_fkmYckjBRFmI2jol6A_Czi0estn';
  const STORAGE_KEY  = 'sb-bqhltjtktpaoctymmjrc-auth-token';   // supabase-js default for this project
  const READY_MAX_MS = 4000;
  const CALL_MS      = 9000;

  // ── What the URL says before supabase-js consumes it (email links land on /#…) ──
  // Expired / already-used links come back as #error=…&error_code=otp_expired.
  let linkError = null, linkType = null;
  try {
    const h = new URLSearchParams(String(location.hash || '').replace(/^#/, ''));
    linkType = h.get('type');                       // 'signup' | 'recovery' | 'magiclink' | …
    if (h.get('error') || h.get('error_code')) {
      linkError = h.get('error_code') === 'otp_expired' ? 'LINK_EXPIRED' : 'LINK_FAILED';
    }
  } catch (_) {}

  let client = null;
  try {
    if (window.supabase && typeof window.supabase.createClient === 'function') {
      client = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, {
        auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
      });
    }
  } catch (e) {
    console.warn('[TanaAuth] client failed:', e);
    client = null;
  }

  // ── State ──
  let user = null;          // supabase user, or null (guest)
  let profile = null;       // { id, display_name, skin, created_at, role } or null
  let ownedSkins = [];      // skin_index rows from skin_owners for this user (exclusive skins)
  let recovery = linkType === 'recovery';   // came back from a reset link → wants a new password
  let announced = null;     // user id we last emitted 'signed_in' for
  const listeners = new Set();

  // ── Reserved names — the SAME rule as the database's public.is_reserved_name(): uppercase, drop
  //    everything that isn't A-Z / 0-9, then compare with this list. So "T A N A", "_TANA_",
  //    "CHRIS_SKYLARK" are reserved; "TANA07", "TANAFAN", "CHRIS", "XTANA" are not.
  //    Only applies to CHOOSING a name (sign-up, guest names). Official accounts the database
  //    already gave one of these (role artist / staff) keep it.
  const RESERVED_NAMES = ['TANA', 'CHRISSKYLARK', 'SKYLARK'];
  function isReservedName(name) {
    const key = String(name == null ? '' : name).toUpperCase().replace(/[^A-Z0-9]/g, '');
    return RESERVED_NAMES.includes(key);
  }

  const sleep = ms => new Promise(r => setTimeout(r, ms));
  function withTimeout(p, ms) {
    return Promise.race([
      Promise.resolve(p),
      sleep(ms || CALL_MS).then(() => { throw Object.assign(new Error('timeout'), { _timeout: true }); }),
    ]);
  }
  function redirectTo() {
    try { return location.origin + '/'; } catch (_) { return undefined; }
  }
  function cleanName(n) {
    return String(n == null ? '' : n).replace(/[^a-zA-Z0-9_ ]/g, '').trim().slice(0, 12).toUpperCase();
  }

  // supabase-js error → our short code.
  function codeFor(err) {
    if (!err) return 'UNKNOWN';
    if (err._timeout) return 'NETWORK';
    const msg  = String(err.message || err.error_description || err).toLowerCase();
    const code = String(err.code || '').toLowerCase();
    const status = Number(err.status) || 0;
    if (err.name === 'AuthRetryableFetchError' || err.name === 'TypeError' || /fetch|network|load failed/.test(msg)) return 'NETWORK';
    if (code === 'email_not_confirmed' || msg.includes('not confirmed')) return 'NOT_CONFIRMED';
    if (code === 'invalid_credentials' || msg.includes('invalid login')) return 'BAD_LOGIN';
    if (msg.includes('reserved name')) return 'NAME_RESERVED';
    if (code === 'same_password' || msg.includes('different from the old')) return 'SAME_PASSWORD';
    if (code === 'reauthentication_needed' || msg.includes('reauthenticat')) return 'REAUTH';
    if (code === 'email_exists' || msg.includes('already been registered')) return 'EMAIL_TAKEN';
    if (code === 'weak_password' || msg.includes('password should')) return 'WEAK_PASSWORD';
    if (code === 'email_address_invalid' || code === 'validation_failed' || msg.includes('invalid format') || msg.includes('email address') && msg.includes('invalid')) return 'BAD_EMAIL';
    if (status === 429 || code.includes('rate_limit') || msg.includes('rate limit') || msg.includes('security purposes')) return 'RATE_LIMIT';
    // The profile trigger raises when the display name is taken (unique index) → whole sign-up fails.
    if (msg.includes('database error saving new user') || code === 'unexpected_failure') return 'NAME_TAKEN';
    if (status >= 500 || status === 0) return 'NETWORK';
    return 'UNKNOWN';
  }
  function fail(err, where) {
    const c = codeFor(err);
    if (c === 'UNKNOWN' || c === 'NETWORK') console.warn('[TanaAuth] ' + where + ':', err);
    return { ok: false, error: c };
  }

  function emit(event) {
    listeners.forEach(cb => {
      try { cb(event, api); } catch (e) { console.warn('[TanaAuth] listener failed:', e); }
    });
  }

  // Profile row for the signed-in user. If the row can't be read (offline), fall back to the
  // sign-up metadata so the UI still has a name + skin; _fallback marks it.
  async function loadProfile(u) {
    if (!u) return null;
    try {
      const { data, error } = await withTimeout(
        client.from('profiles').select('id,display_name,skin,created_at,role').eq('id', u.id).maybeSingle(),
        CALL_MS);
      if (error) throw error;
      if (data) return data;
    } catch (e) {
      console.warn('[TanaAuth] profile load failed:', e);
    }
    const md = u.user_metadata || {};
    const skin = parseInt(md.skin, 10);
    return {
      id: u.id,
      // from the account, so never cut to the 12 a player can type (official names run to 14)
      display_name: String(md.display_name || '').replace(/[^a-zA-Z0-9_ ]/g, '').trim().slice(0, 14).toUpperCase() || 'PLAYER',
      role: 'player',
      skin: skin >= 0 && skin <= 31 ? skin : 0,
      created_at: u.created_at || null,
      _fallback: true,
    };
  }

  // Exclusive skins this user owns (public.skin_owners). [] on any error: nobody gets one by failing.
  async function loadOwnedSkins(u) {
    if (!u) return [];
    try {
      const { data, error } = await withTimeout(
        client.from('skin_owners').select('skin_index').eq('user_id', u.id), CALL_MS);
      if (error) throw error;
      return (data || []).map(r => Number(r.skin_index)).filter(n => n >= 0 && n <= 31);
    } catch (e) {
      console.warn('[TanaAuth] owned skins load failed:', e);
      return [];
    }
  }

  // Adopt a session (or none). Loads the profile when the user changes. Emits the event given.
  let adoptToken = 0;
  async function adopt(session, event) {
    const my = ++adoptToken;
    const u = session && session.user ? session.user : null;
    if (!u) {
      const was = !!user;
      user = null; profile = null; ownedSkins = []; recovery = false; announced = null;
      if (was || event === 'signed_out') emit('signed_out');
      return;
    }
    const sameUser = user && user.id === u.id;
    user = u;
    if (event === 'recovery') recovery = true;
    if (!sameUser || !profile || profile._fallback) {
      const [p, owned] = await Promise.all([loadProfile(u), loadOwnedSkins(u)]);
      if (my !== adoptToken) return;          // a newer auth change superseded this one
      profile = p;
      ownedSkins = owned;
      if (announced !== u.id) { announced = u.id; emit('signed_in'); }
      emit('profile');
    }
    if (event === 'recovery') emit('recovery');
  }

  // ── Wire up auth events ──
  // Callbacks are deferred with setTimeout: calling supabase from inside onAuthStateChange
  // can deadlock its auth lock.
  let readyResolve;
  const ready = new Promise(r => { readyResolve = r; });
  setTimeout(() => readyResolve(api), READY_MAX_MS);   // never wait longer than this → guest

  if (client) {
    try {
      client.auth.onAuthStateChange((event, session) => {
        setTimeout(() => {
          if (event === 'SIGNED_OUT')            adopt(null, 'signed_out');
          else if (event === 'PASSWORD_RECOVERY') adopt(session, 'recovery');
          else if (event === 'SIGNED_IN' || event === 'INITIAL_SESSION') adopt(session, 'signed_in');
          else if (session && session.user && user && session.user.id === user.id) user = session.user;   // TOKEN_REFRESHED / USER_UPDATED
        }, 0);
      });
    } catch (e) { console.warn('[TanaAuth] listener setup failed:', e); }

    // Initial session check (also consumes an email-link hash). Capped by READY_MAX_MS above.
    (async () => {
      try {
        const { data } = await withTimeout(client.auth.getSession(), READY_MAX_MS);
        await adopt(data && data.session, recovery ? 'recovery' : 'signed_in');
      } catch (e) {
        console.warn('[TanaAuth] initial session check failed (playing as guest):', e);
      }
      readyResolve(api);
      // supabase-js normally strips the tokens from the URL; make sure no #access_token / #error lingers.
      try {
        if (/(^|[#&])(access_token|error|error_code)=/.test(location.hash || '')) {
          history.replaceState(null, '', location.pathname + location.search);
        }
      } catch (_) {}
    })();

    // Belt and braces for cross-tab sign-in (browsers without BroadcastChannel): another tab
    // writing the session key, or this tab coming back into view, re-reads the local session.
    const recheck = () => {
      if (user) return;
      client.auth.getSession().then(({ data }) => { if (data && data.session) adopt(data.session, 'signed_in'); }).catch(() => {});
    };
    try {
      // …and another tab signing OUT (the key removed) signs this tab out too, so nothing here keeps
      // claiming an account whose session is gone.
      window.addEventListener('storage', e => {
        if (e.key !== STORAGE_KEY) return;
        if (e.newValue) recheck();
        else if (user) adopt(null, 'storage');
      });
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') recheck(); });
    } catch (_) {}
  } else {
    setTimeout(() => readyResolve(api), 0);   // no client → resolve straight away, as a guest
  }

  const noClient = () => ({ ok: false, error: 'NETWORK' });

  // ── Public API ──
  const api = {
    client,
    ready,
    get user()    { return user; },
    get profile() { return profile; },
    get inRecovery() { return recovery; },     // a reset link brought us here: ask for a new password
    linkError,                                  // 'LINK_EXPIRED' | 'LINK_FAILED' | null (from the URL on load)
    // Synchronous hint, before `ready`: does this browser hold a saved session at all?
    hasStoredSession() {
      try { return !!localStorage.getItem(STORAGE_KEY); } catch (_) { return false; }
    },
    isSignedIn() { return !!user; },
    isReservedName,
    RESERVED_NAMES: RESERVED_NAMES.slice(),
    // Exclusive skins this account owns (cached after sign-in; [] for guests).
    async ownedExclusiveSkins() {
      if (!client || !user) return [];
      await ready;
      return ownedSkins.slice();
    },
    ownsSkin(i) { return !!user && ownedSkins.includes(Number(i)); },   // sync, from the cache

    async signUp({ name, email, password, skin }) {
      if (!client) return noClient();
      try {
        const NAME = cleanName(name);
        if (isReservedName(NAME)) return { ok: false, error: 'NAME_RESERVED' };
        const s = parseInt(skin, 10);
        const { data, error } = await withTimeout(client.auth.signUp({
          email: String(email || '').trim(),
          password: String(password || ''),
          options: {
            data: { display_name: NAME, skin: s >= 0 && s <= 31 ? s : 0 },
            emailRedirectTo: redirectTo(),
          },
        }));
        if (error) return fail(error, 'signUp');
        // Supabase answers success for an existing email too (on purpose) — the UI always
        // shows CHECK YOUR EMAIL. If confirmation were ever switched off, a session comes
        // back here and onAuthStateChange signs us in.
        return { ok: true, session: !!(data && data.session) };
      } catch (e) { return fail(e, 'signUp'); }
    },

    async signIn({ email, password }) {
      if (!client) return noClient();
      try {
        const { data, error } = await withTimeout(client.auth.signInWithPassword({
          email: String(email || '').trim(),
          password: String(password || ''),
        }));
        if (error) return fail(error, 'signIn');
        await adopt(data && data.session, 'signed_in');
        return { ok: true };
      } catch (e) { return fail(e, 'signIn'); }
    },

    // Always ends signed out locally, even offline (the server call is best effort).
    async signOut() {
      let res = { ok: true };
      if (client) {
        try {
          const { error } = await withTimeout(client.auth.signOut({ scope: 'local' }), 4000);
          if (error) throw error;
        } catch (e) {
          console.warn('[TanaAuth] signOut fell back to local clear:', e);
          try { localStorage.removeItem(STORAGE_KEY); } catch (_) {}
          res = { ok: true, offline: true };
        }
      }
      await adopt(null, 'signed_out');
      return res;
    },

    async resendConfirm(email) {
      if (!client) return noClient();
      try {
        const { error } = await withTimeout(client.auth.resend({
          type: 'signup', email: String(email || '').trim(),
          options: { emailRedirectTo: redirectTo() },
        }));
        if (error) return fail(error, 'resend');
        return { ok: true };
      } catch (e) { return fail(e, 'resend'); }
    },

    async sendReset(email) {
      if (!client) return noClient();
      try {
        const { error } = await withTimeout(client.auth.resetPasswordForEmail(
          String(email || '').trim(), { redirectTo: redirectTo() }));
        if (error) return fail(error, 'sendReset');
        return { ok: true };
      } catch (e) { return fail(e, 'sendReset'); }
    },

    async setNewPassword(password) {
      if (!client) return noClient();
      if (!user) return { ok: false, error: 'NOT_SIGNED_IN' };
      try {
        const { error } = await withTimeout(client.auth.updateUser({ password: String(password || '') }));
        if (error) return fail(error, 'setNewPassword');
        recovery = false;
        emit('profile');
        return { ok: true };
      } catch (e) { return fail(e, 'setNewPassword'); }
    },

    // ── ACCOUNT SETTINGS (studio PC → PROFILE → gear) ──
    // New email: Supabase mails a confirm link to BOTH the old and the new address.
    async updateEmail(email) {
      if (!client) return noClient();
      if (!user) return { ok: false, error: 'NOT_SIGNED_IN' };
      try {
        const { error } = await withTimeout(client.auth.updateUser(
          { email: String(email || '').trim() }, { emailRedirectTo: redirectTo() }));
        if (error) return fail(error, 'updateEmail');
        return { ok: true };
      } catch (e) { return fail(e, 'updateEmail'); }
    },
    async updatePassword(password) {
      if (!client) return noClient();
      if (!user) return { ok: false, error: 'NOT_SIGNED_IN' };
      try {
        const { error } = await withTimeout(client.auth.updateUser({ password: String(password || '') }));
        if (error) return fail(error, 'updatePassword');
        return { ok: true };
      } catch (e) { return fail(e, 'updatePassword'); }
    },
    // Ends every session of this account (all devices). If the server can't be reached nothing
    // changes (still signed in here) so the player can try again and the other devices really end.
    async signOutEverywhere() {
      if (!client) return noClient();
      if (!user) return { ok: false, error: 'NOT_SIGNED_IN' };
      try {
        const { error } = await withTimeout(client.auth.signOut({ scope: 'global' }));
        if (error) return fail(error, 'signOutEverywhere');
      } catch (e) { return fail(e, 'signOutEverywhere'); }
      try { localStorage.removeItem(STORAGE_KEY); } catch (_) {}
      await adopt(null, 'signed_out');
      return { ok: true };
    },
    // public.delete_my_account(): deletes this auth user (profile + skins go with it; scores keep
    // their rows with user_id cleared). Then signs out locally. On failure nothing is signed out.
    async deleteAccount() {
      if (!client) return noClient();
      if (!user) return { ok: false, error: 'NOT_SIGNED_IN' };
      try {
        const { error } = await withTimeout(client.rpc('delete_my_account'));
        if (error) return fail(error, 'deleteAccount');
      } catch (e) { return fail(e, 'deleteAccount'); }
      try { await withTimeout(client.auth.signOut({ scope: 'local' }), 3000); } catch (_) {}
      try { localStorage.removeItem(STORAGE_KEY); } catch (_) {}
      await adopt(null, 'signed_out');
      return { ok: true };
    },

    // profiles.skin for the signed-in user (RLS: own row, skin column only).
    async saveSkin(skin) {
      if (!client) return noClient();
      if (!user) return { ok: false, error: 'NOT_SIGNED_IN' };
      const s = parseInt(skin, 10);
      if (!(s >= 0 && s <= 31)) return { ok: false, error: 'UNKNOWN' };
      if (profile) profile = Object.assign({}, profile, { skin: s });   // optimistic
      try {
        const { error } = await withTimeout(client.from('profiles').update({ skin: s }).eq('id', user.id));
        if (error) return fail(error, 'saveSkin');
        return { ok: true };
      } catch (e) { return fail(e, 'saveSkin'); }
    },

    // The live session's access token, for the Apps Script (it verifies the token itself and reads
    // the email / user id from it). null when signed out, expired and not refreshable, or offline.
    async accessToken() {
      if (!client || !user) return null;
      try {
        const { data } = await withTimeout(client.auth.getSession(), 5000);   // refreshes an expired token
        const ses = data && data.session;
        if (!ses || !ses.access_token || !ses.user || ses.user.id !== user.id) return null;
        if (ses.expires_at && ses.expires_at * 1000 <= Date.now()) return null;
        return ses.access_token;
      } catch (e) {
        console.warn('[TanaAuth] no access token:', e);
        return null;
      }
    },

    // true only when the server says so; any error → false (sign-up then fails safely on the unique index).
    async isNameTaken(name) {
      const NAME = cleanName(name);
      if (!client || !NAME) return false;
      try {
        const { data, error } = await withTimeout(
          client.from('profiles').select('id').eq('display_name', NAME).limit(1), 5000);
        if (error) throw error;
        return !!(data && data.length);
      } catch (e) {
        console.warn('[TanaAuth] name check failed (treated as free):', e);
        return false;
      }
    },

    // cb(event, TanaAuth): 'signed_in' | 'signed_out' | 'profile' | 'recovery'. Returns an unsubscribe fn.
    onChange(cb) {
      if (typeof cb !== 'function') return () => {};
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
  };

  window.TanaAuth = api;
})();
