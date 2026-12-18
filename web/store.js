import { SUPABASE_URL, SUPABASE_KEY } from './config.js';
// store.js: where sessions are saved. Local mode keeps everything in this browser (IndexedDB).
// A team database adapter with the same methods replaces this once the database is connected.
const DB = 'adjust-support', STORE = 'kv';
function open() { return new Promise((res, rej) => { const r = indexedDB.open(DB, 1); r.onupgradeneeded = () => r.result.createObjectStore(STORE); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); }
async function tx(mode, fn) { const db = await open(); return new Promise((res, rej) => { const t = db.transaction(STORE, mode), rq = fn(t.objectStore(STORE)); t.oncomplete = () => res(rq && rq.result); t.onerror = () => rej(t.error); }); }
const mem = new Map(); let useMem = false; // if the browser refuses storage, keep working in memory for this visit
async function safe(fn, fallback) { if (!useMem) { try { return await fn(); } catch (e) { useMem = true; } } return fallback(); }
const get = k => safe(() => tx('readonly', s => s.get(k)), () => mem.get(k)), put = (k, v) => safe(() => tx('readwrite', s => s.put(v, k)), () => { mem.set(k, v); }), del = k => safe(() => tx('readwrite', s => s.delete(k)), () => { mem.delete(k); }), keys = () => safe(() => tx('readonly', s => s.getAllKeys()), () => [...mem.keys()]);

const local = {
  mode: 'local',
  async listSessions() { const ks = (await keys()).filter(k => String(k).startsWith('session:')); const out = []; for (const k of ks) out.push(await get(k)); return out.sort((a, b) => (b.updated || '').localeCompare(a.updated || '')); },
  getSession: id => get('session:' + id),
  async saveSession(s) { s.updated = new Date().toISOString(); await put('session:' + s.id, s); return s; },
  async deleteSession(id) { for (const k of await keys()) if (k === 'session:' + id || String(k).startsWith('raw:' + id + ':')) await del(k); },
  getRaw: (id, tier) => get(`raw:${id}:${tier}`),
  saveRaw: (id, tier, text) => put(`raw:${id}:${tier}`, text),
  deleteRaw: (id, tier) => del(`raw:${id}:${tier}`),
  getProfile: fp => get('profile:' + fp),
  saveProfile: (fp, p) => put('profile:' + fp, p),
  async getCosts() { return (await get('costs')) || null; },
  saveCosts: rows => put('costs', rows),
};

// ---------- team mode: sessions live in the team database, behind a sign-in ----------
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function makeTeam(sb) {
  let user = null, team = null;
  const ok = ({ data, error }) => { if (error) throw new Error(error.message); return data; };
  async function loadTeam() { const rows = ok(await sb.from('team_members').select('team_id, role, teams(name, join_code)').eq('user_id', user.id).limit(1)); team = rows && rows[0] ? { id: rows[0].team_id, role: rows[0].role, name: rows[0].teams.name, code: rows[0].teams.join_code } : null; }
  const t = {
    mode: 'team', label: '',
    // Shows sign-in, then team setup, and resolves once the person is in a team.
    async gate(main) {
      for (;;) {
        const { data } = await sb.auth.getSession(); user = data.session ? data.session.user : null;
        if (!user) { await authScreen(main); continue; }
        await loadTeam(); if (!team) { await teamScreen(main); continue; }
        t.label = `${team.name} · join code ${team.code} · ${user.email}`;
        const hdr = document.querySelector('header'); if (hdr && !hdr.querySelector('#signout')) { const b = document.createElement('button'); b.id = 'signout'; b.className = 'ghost small'; b.textContent = 'Sign out'; b.onclick = async () => { await sb.auth.signOut(); location.reload(); }; hdr.appendChild(b); }
        return;
      }
    },
    async listSessions() { return ok(await sb.from('sessions').select('doc, updated_at').eq('team_id', team.id).order('updated_at', { ascending: false })).map(r => ({ ...r.doc, updated: r.updated_at })); },
    async getSession(id) { const r = ok(await sb.from('sessions').select('doc, updated_at').eq('id', id).maybeSingle()); return r ? { ...r.doc, updated: r.updated_at } : null; },
    async saveSession(s) { s.updated = new Date().toISOString(); ok(await sb.from('sessions').upsert({ id: s.id, team_id: team.id, name: s.name, doc: s, updated_at: s.updated, updated_by: user.id })); return s; },
    async deleteSession(id) { ok(await sb.from('sessions').delete().eq('id', id)); },
    async getRaw(id, tier) { const r = ok(await sb.from('raw_files').select('content').eq('session_id', id).eq('tier', tier).maybeSingle()); return r ? r.content : null; },
    async saveRaw(id, tier, text) { ok(await sb.from('raw_files').upsert({ session_id: id, tier, content: text }, { onConflict: 'session_id,tier' })); },
    async deleteRaw(id, tier) { ok(await sb.from('raw_files').delete().eq('session_id', id).eq('tier', tier)); },
    async getProfile(fp) { return ok(await sb.from('mapping_profiles').select('mls, mapping').eq('team_id', team.id).eq('fp', fp).maybeSingle()); },
    async saveProfile(fp, p) { ok(await sb.from('mapping_profiles').upsert({ team_id: team.id, fp, mls: p.mls || '', mapping: p.mapping, updated_at: new Date().toISOString() }, { onConflict: 'team_id,fp' })); },
    async getCosts() { const r = ok(await sb.from('cost_tables').select('rows').eq('team_id', team.id).maybeSingle()); return r ? r.rows : null; },
    async saveCosts(rows) { ok(await sb.from('cost_tables').upsert({ team_id: team.id, rows, updated_at: new Date().toISOString() })); },
  };
  function authScreen(main) {
    return new Promise(resolve => {
      main.innerHTML = `<div class="card authbox"><h1>Sign in</h1><p class="muted">Use your work email. New here? Enter an email and a password of at least 8 characters and choose Create account.</p>
      <form id="authform"><label><span>Email</span><input id="au-email" type="email" autocomplete="username" required></label><label><span>Password</span><input id="au-pass" type="password" autocomplete="current-password" minlength="8" required></label>
      <div class="row"><button type="submit" data-mode="in">Sign in</button><button type="submit" class="ghost" data-mode="up">Create account</button></div><p id="au-msg" class="muted"></p></form></div>`;
      const form = main.querySelector('#authform'), msg = main.querySelector('#au-msg');
      form.addEventListener('submit', async e => { e.preventDefault(); const mode = e.submitter && e.submitter.dataset.mode === 'up' ? 'up' : 'in', email = main.querySelector('#au-email').value.trim(), password = main.querySelector('#au-pass').value; msg.textContent = 'Working...';
        try { if (mode === 'up') { const { data, error } = await sb.auth.signUp({ email, password, options: { emailRedirectTo: location.origin } }); if (error) throw error; if (!data.session) { msg.textContent = 'Account created. Check your email for a confirmation link, then come back and sign in.'; return; } } else { const { error } = await sb.auth.signInWithPassword({ email, password }); if (error) throw error; } resolve(); }
        catch (err) { msg.textContent = err.message || 'That did not work. Check the email and password.'; } });
    });
  }
  function teamScreen(main) {
    return new Promise(resolve => {
      main.innerHTML = `<div class="card authbox"><h1>Your team</h1><p class="muted">Signed in as ${esc(user.email)}. Sessions, column mappings and the cost table are shared with everyone on your team.</p>
      <form id="tf-join"><label><span>Join a team with its code</span><input id="tf-code" placeholder="10-character code from your team owner"></label><button type="submit">Join team</button></form>
      <form id="tf-new"><label><span>Or start a new team</span><input id="tf-name" placeholder="Team name"></label><button type="submit" class="ghost">Create team</button></form><p id="tf-msg" class="muted"></p></div>`;
      const msg = main.querySelector('#tf-msg'), run = async (fn, arg) => { msg.textContent = 'Working...'; const { error } = await sb.rpc(fn, arg); if (error) { msg.textContent = error.message; return; } resolve(); };
      main.querySelector('#tf-join').addEventListener('submit', e => { e.preventDefault(); const c = main.querySelector('#tf-code').value.trim(); if (c) run('join_team', { p_code: c }); });
      main.querySelector('#tf-new').addEventListener('submit', e => { e.preventDefault(); const n = main.querySelector('#tf-name').value.trim(); if (n) run('create_team', { p_name: n }); });
    });
  }
  return t;
}
// Team mode on the deployed site; local mode in previews, on localhost, or with ?local in the address.
const host = location.hostname, forceLocal = /[?&]local\b/.test(location.search) || host === 'localhost' || host === '127.0.0.1' || /claude|anthropic/.test(host) || !!window.claude;
export const store = (!forceLocal && SUPABASE_URL && window.supabase) ? makeTeam(window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY)) : local;
