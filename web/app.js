import * as E from './engine.js';
import { store } from './store.js';
import * as A from './analysis.js';
import * as X from './export.js';

const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = v => v === null || v === undefined || v === '' ? '' : '$' + Math.round(v).toLocaleString();
const TIERS = [['comps', 'Comps', 'The handful you expect to use in the grid'], ['competing', 'Competing', 'Dozens of close substitutes'], ['neighborhood', 'Neighborhood', 'All sales in the market area']];
const TABS = [['subject', 'Subject'], ['data', 'Data'], ['cleanup', 'Cleanup'], ['health', 'Health report'], ['props', 'Properties']];
const TCOL = { comps: '#257de0', competing: '#f47230', neighborhood: '#00b894', none: '#666666' };
const SUBJECT_FIELDS = [
  ['address', 'Property Address', 'text', 2], ['city', 'City', 'text'], ['zip', 'Zip', 'text'], ['mls_id', 'MLS #', 'text'],
  ['attach', 'Attached/Detached', ['Detached', 'Attached']], ['gla', 'Finished Area Above Grade (sq ft)', 'num'], ['lot_sf', 'Site Size (sq ft)', 'num'], ['year_built', 'Year Built', 'num'],
  ['beds', 'Bedrooms', 'num'], ['baths_full', 'Baths - Full', 'num'], ['baths_half', 'Baths - Half', 'num'], ['stories', 'Levels', 'num'],
  ['garage', 'Garage spaces', 'num'], ['carport', 'Carport spaces', 'num'], ['pool', 'Inground Pool', 'bool'], ['fireplaces', 'Indoor Fireplaces', 'num'],
  ['basement', 'Basement', 'bool'], ['solar', 'Solar', 'bool'], ['hoa_monthly', 'Monthly Fee ($)', 'num'], ['subdivision', 'Subdivision', 'text'],
  ['builder', 'Builder', 'text'], ['model', 'Model', 'text'],
  ['quality', 'Overall Quality', ['', 'Q1', 'Q2', 'Q3', 'Q4', 'Q5', 'Q6']], ['condition', 'Overall Condition', ['', 'C1', 'C2', 'C3', 'C4', 'C5', 'C6']],
  ['effective_age', 'Effective Age (years)', 'num'], ['economic_life', 'Economic Life (years)', 'num'],
];
const COST_DEFAULTS = ['Finished Area Above Grade, Q3 (per sq ft)', 'Finished Area Above Grade, Q4 (per sq ft)', 'Finished Area Above Grade, Q5 (per sq ft)', 'Inground Pool (each)', 'Inground Spa (each)', 'Garage space (each)', 'Carport space (each)', 'Bath - Full (each)', 'Bath - Half (each)', 'Indoor Fireplace (each)', 'Outdoor Kitchen (each)', 'Solar (per kW)'];

const S = { view: 'sessions', sessions: [], cur: null, tab: 'subject', data: {}, propTier: 'comps', propFilter: 'all', openMap: null, costs: null, msg: '', step: 1, analysis: null, openDet: {} };

// ---------- data pipeline ----------
function parse(text) { const p = Papa.parse(text.replace(/^\uFEFF/, ''), { header: true, skipEmptyLines: 'greedy' }); return { headers: p.meta.fields || [], rows: p.data }; }
function compute(tier) {
  const d = S.data[tier]; if (!d) return;
  const n = E.normalize(d.headers, d.rows, S.cur.datasets[tier].mapping);
  for (const c of (S.cur.features && S.cur.features.custom) || []) { const has = d.headers.includes(c.header); n.records.forEach(r => { const v = has ? (d.rows[r._row] || {})[c.header] : null, t = String(v ?? '').trim(); r[c.id] = !has ? null : c.mode === 'num' ? E.num(v) : c.mode === 'yes' ? /^(y|yes|true|x|1)$/i.test(t) : t.toLowerCase() === String(c.value || '').toLowerCase(); }); }
  d.records = E.applyEdits(n.records, (S.cur.edits || {})[tier]); d.builderMerge = n.builderMerge;
  d.cleaned = E.cleanup(d.records, S.cur.settings, S.cur.effective_date);
  d.health = E.health(tier, d.records, S.cur.datasets[tier].mapping, d.cleaned, S.cur.subject, S.cur.effective_date);
  d.summary = E.summarize(d.records); S.analysis = null;
}
const computeAll = () => { S.analysis = null; Object.keys(S.data).forEach(compute); };
async function save() { await store.saveSession(S.cur); }

async function openSession(id) {
  S.cur = await store.getSession(id); S.data = {}; S.tab = 'subject'; S.step = 1; S.analysis = null; S.openDet = {};
  S.cur.chosen ||= {}; S.cur.excludedResults ||= {}; S.cur.clip ||= {}; S.cur.collapsed ||= {}; S.cur.features ||= { hidden: [], extras: [], custom: [] }; S.featPanel = false; S.sessions = await store.listSessions(); S.costs = (await store.getCosts()) || COST_DEFAULTS.map(item => ({ item, amount: null, source: '', as_of: '' }));
  for (const [t] of TIERS) if (S.cur.datasets[t]) { const raw = await store.getRaw(id, t); if (raw) { S.data[t] = parse(raw); compute(t); } }
  S.view = 'session'; render();
}
async function newSession() {
  const s = { id: crypto.randomUUID(), name: 'New session', effective_date: new Date().toISOString().slice(0, 10), subject: { attach: 'Detached' }, settings: { ...E.DEFAULT_SETTINGS }, datasets: {}, edits: {} };
  await store.saveSession(s); await openSession(s.id);
}
async function loadDataset(tier, file) {
  let text = await file.text(); const d = parse(text);
  if (!d.headers.length || !d.rows.length) { S.msg = `${file.name} has no rows to read.`; return render(); }
  // owner and occupant contact details, private remarks, lockbox and showing details are never stored
  const priv = d.headers.filter(h => /private remarks|agent(-| )?(only )?remarks|(owner|ownr|seller|occupant|tenant)[^:]*(name|phone|phn|email)|^occupant|lockbox|showing (instructions|notification)|phone # to show|- dnd/i.test(h));
  if (priv.length) { d.headers = d.headers.filter(h => !priv.includes(h)); d.rows.forEach(r => priv.forEach(h => delete r[h])); text = Papa.unparse({ fields: d.headers, data: d.rows }); }
  const sug = E.suggestMapping(d.headers, d.rows), prof = await store.getProfile(sug.fingerprint);
  S.cur.datasets[tier] = { stripped: priv.length, filename: file.name, fp: sug.fingerprint, mapping: prof ? prof.mapping : sug.mapping, mls: prof ? prof.mls : '', recognized: !!prof };
  if (!prof) await store.saveProfile(sug.fingerprint, { mls: '', mapping: sug.mapping });
  S.data[tier] = d; await store.saveRaw(S.cur.id, tier, text); compute(tier); await save();
  S.msg = ''; render();
}
async function loadSubjectFile(file) {
  const d = parse(await file.text()); if (!d.rows.length) { S.msg = 'That file has no rows.'; return render(); }
  const sug = E.suggestMapping(d.headers, d.rows), prof = await store.getProfile(sug.fingerprint);
  const recs = E.normalize(d.headers, d.rows, prof ? prof.mapping : sug.mapping).records;
  const pick = recs.find(r => r.status === 'Active' || r.status === 'Pending') || recs[0];
  const keep = Object.fromEntries(['quality', 'condition', 'effective_age', 'economic_life'].map(k => [k, S.cur.subject[k]]));
  S.cur.subject = { ...E.subjectFromListing(pick, S.cur.effective_date), ...keep };
  if (S.cur.name === 'New session' && pick.address) S.cur.name = pick.address;
  computeAll(); await save(); render();
}

// ---------- views ----------
function render() {
  $('#crumb').innerHTML = S.view === 'session' ? `<a href="#" data-act="home">Sessions</a> / ${esc(S.cur.name)}` : S.view === 'costs' ? `<a href="#" data-act="home">Sessions</a> / Cost table` : 'Sessions';
  $('#main').innerHTML = (S.msg ? `<div class="flag error">${esc(S.msg)}</div>` : '') + (S.view === 'sessions' ? vSessions() : S.view === 'costs' ? vCosts() : vSession());
}
function vSessions() {
  return `<div class="row between"><h1>Sessions</h1><div><button data-act="costs" class="ghost">Cost table</button> <button data-act="new">New session</button></div></div>
  ${S.sessions.length ? `<table class="list"><thead><tr><th>Subject</th><th>Effective date</th><th>Data loaded</th><th>Last saved</th><th></th></tr></thead><tbody>${S.sessions.map(s => `<tr><td><a href="#" data-act="open" data-id="${s.id}">${esc(s.name)}</a></td><td>${esc(s.effective_date || '')}</td><td>${TIERS.filter(([t]) => s.datasets[t]).map(([, l]) => l).join(', ') || 'none'}</td><td>${esc((s.updated || '').slice(0, 16).replace('T', ' '))}</td><td class="r"><button class="ghost small" data-act="del" data-id="${s.id}">Delete</button></td></tr>`).join('')}</tbody></table>` : `<div class="empty">No sessions yet. A session is one subject property with its three sets of sales.</div>`}`;
}
function vSession() {
  const steps = `<div class="steps"><button class="step ${S.step === 1 ? 'on' : ''}" data-act="step" data-step="1"><b>Step 1</b>Set up the data</button><button class="step ${S.step === 2 ? 'on' : ''}" data-act="step" data-step="2"><b>Step 2</b>Adjustments</button><button class="step ${S.step === 3 ? 'on' : ''}" data-act="step" data-step="3"><b>Step 3</b>Export for the report</button></div>`;
  if (S.step === 2) return steps + vAdjust() + `<div class="row between next"><span></span><button data-act="step" data-step="3">Continue to Step 3: Export</button></div>`;
  if (S.step === 3) return steps + vExport();
  const body = { subject: vSubject, data: vData, cleanup: vCleanup, health: vHealth, props: vProps }[S.tab]();
  return `${steps}<div class="tabs">${TABS.map(([k, l]) => `<button class="tab ${S.tab === k ? 'on' : ''}" data-act="tab" data-tab="${k}">${l}</button>`).join('')}</div>${body}<div class="row between next"><span class="muted">${TIERS.filter(([t]) => S.data[t]).length} of 3 datasets loaded</span><button data-act="step" data-step="2">Continue to Step 2: Adjustments</button></div>`;
}
function vSubject() {
  const s = S.cur.subject, inp = ([k, label, type, span]) => {
    const v = s[k]; let c;
    if (Array.isArray(type)) c = `<select data-subj="${k}">${type.map(o => `<option ${String(v ?? '') === o ? 'selected' : ''}>${o}</option>`).join('')}</select>`;
    else if (type === 'bool') c = `<select data-subj="${k}" data-type="bool"><option value=""></option><option value="true" ${v === true ? 'selected' : ''}>Yes</option><option value="false" ${v === false ? 'selected' : ''}>No</option></select>`;
    else c = `<input data-subj="${k}" data-type="${type}" value="${esc(v ?? '')}" ${type === 'num' ? 'inputmode="decimal"' : ''}>`;
    return `<label class="${span ? 'span2' : ''}"><span>${label}</span>${c}</label>`;
  };
  return `<div class="card"><div class="grid4"><label class="span2"><span>Session name</span><input data-sess="name" value="${esc(S.cur.name)}"></label><label><span>Effective Date of Appraisal</span><input type="date" data-sess="effective_date" value="${esc(S.cur.effective_date || '')}"></label></div></div>
  <div class="card"><h2>Subject property</h2>
  <div class="drop" data-drop="subject"><b>Drop the subject's MLS export here</b><span class="muted">or</span><label class="filebtn">Fill from an MLS export<input type="file" accept=".csv,.txt" data-file="subject"></label><span class="muted">Current or past listing. Never listed? Type it in below.</span></div>
  <p class="muted">Every field stays editable. MLS does not carry quality, condition, or effective age, so enter those here.</p>
  ${s.source_note ? `<div class="flag ${s.source === 'Past listing' ? 'warn' : 'info'}">Filled from: ${esc(s.source_note)}${s.source === 'Past listing' ? '. Past listing data may be dated.' : ''}</div>` : ''}
  <div class="grid4">${SUBJECT_FIELDS.map(inp).join('')}</div></div>`;
}
function vData() {
  return TIERS.map(([t, label, hint]) => {
    const ds = S.cur.datasets[t], d = S.data[t];
    if (!ds || !d) return `<div class="card"><h2>${label}</h2><p class="muted">${hint}</p><div class="drop" data-drop="${t}"><b>Drop the ${label} CSV here</b><span class="muted">or</span><label class="filebtn">Upload CSV<input type="file" accept=".csv,.txt" data-file="${t}"></label></div></div>`;
    const m = d.summary, missing = E.FIELDS.filter(f => { const x = ds.mapping[f.key]; return !x || (Array.isArray(x) && !x.length); });
    return `<div class="card" data-drop="${t}"><div class="row between"><div><h2>${label}</h2><p class="muted">${esc(ds.filename)} · ${d.headers.length} columns${ds.stripped ? ` · ${ds.stripped} private columns not stored` : ''}${ds.recognized ? ' · saved mapping applied' + (ds.mls ? ' (' + esc(ds.mls) + ')' : '') : ''}</p></div><div><label class="filebtn ghost">Replace<input type="file" accept=".csv,.txt" data-file="${t}"></label> <button class="ghost" data-act="rmds" data-tier="${t}">Remove</button></div></div>
    <div class="stats"><div><b>${m.rows}</b><span>rows</span></div><div><b>${m.settled}</b><span>settled sales</span></div><div><b>${d.cleaned.kept.length}</b><span>used after cleanup</span></div><div><b>${esc(m.oldest || 'n/a')}</b><span>oldest sale</span></div><div><b>${esc(m.newest || 'n/a')}</b><span>newest sale</span></div><div><b>${money(m.low)}</b><span>low</span></div><div><b>${money(m.avg)}</b><span>average</span></div><div><b>${money(m.high)}</b><span>high</span></div></div>
    <button class="ghost" data-act="map" data-tier="${t}">${S.openMap === t ? 'Hide' : 'Review'} column mapping${missing.length ? ` (${missing.length} not found)` : ''}</button>
    ${S.openMap === t ? vMapping(t, ds, d) : ''}</div>`;
  }).join('');
}
function vMapping(t, ds, d) {
  const opts = (sel) => `<option value="">not in this file</option>` + d.headers.map(h => `<option ${h === sel ? 'selected' : ''}>${esc(h)}</option>`).join('');
  const sample = h => { if (!h) return ''; const r = d.rows.find(r => String(r[h] ?? '').trim()); return r ? String(r[h]).slice(0, 40) : '(empty)'; };
  return `<div class="mapbox"><p class="muted">Each field on the left reads from the column on the right. Change any that look wrong; the mapping is saved and reused for every export with the same layout. Pool, spa, stories, new construction, distressed sales, solar and views are also read from checkbox columns automatically.</p>
  <label class="inline"><span>MLS name for this layout</span><input data-mls="${t}" value="${esc(ds.mls || '')}" placeholder="e.g. ARMLS"></label>
  <table class="list"><thead><tr><th>Field</th><th>Column in your file</th><th>Example value</th></tr></thead><tbody>${E.FIELDS.map(f => { const cur = ds.mapping[f.key], first = Array.isArray(cur) ? cur[0] : cur; return `<tr class="${first ? '' : 'miss'}"><td>${esc(f.label)}${f.urar ? ` <span class="muted">${f.urar}</span>` : ''}</td><td><select data-map="${f.key}" data-tier="${t}">${opts(first)}</select>${Array.isArray(cur) && cur.length > 1 ? `<div class="muted">also: ${cur.slice(1).map(esc).join(', ')} (earliest date used)</div>` : ''}</td><td class="muted">${esc(sample(first))}</td></tr>`; }).join('')}</tbody></table></div>`;
}
function vCleanup() {
  const s = S.cur.settings, tiers = TIERS.filter(([t]) => S.data[t]);
  const fins = [...new Set(tiers.flatMap(([t]) => S.data[t].records.map(r => r.financing)).filter(Boolean))].sort();
  return `<div class="card"><h2>Rules, applied in this order before any feature analysis</h2><div class="grid4">
  <label><span>Property Rights Appraised</span><select data-set="dropLeasehold" data-type="bool"><option value="true" ${s.dropLeasehold ? 'selected' : ''}>Remove Leasehold sales</option><option value="false" ${!s.dropLeasehold ? 'selected' : ''}>Keep all</option></select></label>
  <label><span>Transfer Terms</span><select data-set="dropDistressed" data-type="bool"><option value="true" ${s.dropDistressed ? 'selected' : ''}>Remove REO and Short Sales</option><option value="false" ${!s.dropDistressed ? 'selected' : ''}>Keep all</option></select></label>
  <label><span>Sales Concessions: share deducted (%)</span><input data-set="concessionPct" data-type="num" value="${s.concessionPct}"></label>
  <label><span>Market Conditions</span><select data-set="timeAdjust" data-type="bool"><option value="true" ${s.timeAdjust ? 'selected' : ''}>Adjust to the effective date</option><option value="false" ${!s.timeAdjust ? 'selected' : ''}>Do not adjust</option></select></label>
  <label><span>Time adjust from</span><select data-set="dateBasis"><option value="contract" ${s.dateBasis === 'contract' ? 'selected' : ''}>Contract Date</option><option value="close" ${s.dateBasis === 'close' ? 'selected' : ''}>Sale Date</option></select></label>
  <label><span>Trend shape</span><select data-set="timeOrder" data-type="num">${[1, 2, 3, 4].map(o => `<option value="${o}" ${+s.timeOrder === o ? 'selected' : ''}>${o === 1 ? 'Linear' : 'Polynomial, order ' + o}</option>`).join('')}</select></label>
  <label><span>No time adjustment within (days)</span><input data-set="noAdjustDays" data-type="num" value="${s.noAdjustDays}"></label></div>
  ${fins.length ? `<div class="checks"><span class="muted">Financing Type to remove:</span> ${fins.map(f => `<label class="chk"><input type="checkbox" data-fin="${esc(f)}" ${s.dropFinancing.includes(f) ? 'checked' : ''}> ${esc(f)}</label>`).join('')}</div>` : ''}</div>
  ${tiers.length ? tiers.map(([t, label]) => { const c = S.data[t].cleaned; return `<div class="card"><h2>${label}</h2><div class="two"><table class="list"><thead><tr><th>Step</th><th class="r">Removed</th><th class="r">Left</th></tr></thead><tbody>${c.steps.map(x => `<tr><td>${esc(x.name)}${x.note ? `<div class="muted">${esc(x.note)}</div>` : ''}</td><td class="r">${x.removed || ''}</td><td class="r">${x.left}</td></tr>`).join('')}</tbody></table><div>${chart(c.time, t)}</div></div></div>`; }).join('') : `<div class="empty">Upload data on the Data tab to see what each rule removes.</div>`}`;
}
// Scatter of sales over time with the fitted trend. One series plus one line; hover a dot for the sale.
function chart(time, tier) {
  const pts = time.points || []; if (pts.length < 2) return `<div class="empty small">${esc(time.note || 'Not enough sales to chart')}</div>`;
  const W = 520, H = 250, L = 56, R = 12, T = 14, B = 30, val = p => time.useSf ? p.y / p.sf : p.y;
  const xs = pts.map(p => p.d), ys = pts.map(val), x0 = Math.min(...xs), x1 = Math.max(...xs, time.eff || 0), y0 = Math.min(...ys) * 0.97, y1 = Math.max(...ys) * 1.03;
  const X = d => L + (d - x0) / Math.max(1, x1 - x0) * (W - L - R), Y = v => H - B - (v - y0) / Math.max(1e-9, y1 - y0) * (H - T - B);
  const fmt = v => time.useSf ? '$' + v.toFixed(0) : '$' + Math.round(v / 1000) + 'k', dstr = d => new Date(d * 864e5).toISOString().slice(0, 10);
  const ticks = [0, 1, 2, 3].map(i => y0 + (y1 - y0) * i / 3), xt = [0, 1, 2, 3].map(i => x0 + (x1 - x0) * i / 3);
  return `<svg viewBox="0 0 ${W} ${H}" class="chart" role="img" aria-label="${time.useSf ? 'Price per square foot' : 'Price'} of settled sales over time, ${tier}">
  ${ticks.map(v => `<line x1="${L}" x2="${W - R}" y1="${Y(v)}" y2="${Y(v)}" class="grid"/><text x="${L - 6}" y="${Y(v) + 4}" text-anchor="end" class="ax">${fmt(v)}</text>`).join('')}
  ${xt.map((d, i) => `<text x="${X(d)}" y="${H - 10}" text-anchor="${i === 3 ? 'end' : i === 0 ? 'start' : 'middle'}" class="ax">${dstr(d).slice(0, 7)}</text>`).join('')}
  ${time.eff ? `<line x1="${X(time.eff)}" x2="${X(time.eff)}" y1="${T}" y2="${H - B}" class="eff"/><text x="${X(time.eff) - 4}" y="${T + 9}" text-anchor="end" class="ax">effective date</text>` : ''}
  ${pts.map(p => `<circle cx="${X(p.d).toFixed(1)}" cy="${Y(val(p)).toFixed(1)}" r="4" class="pt"><title>${dstr(p.d)}: ${money(p.y)}${time.useSf ? ' (' + fmt(val(p)) + '/sq ft)' : ''}</title></circle>`).join('')}
  ${time.fitted ? `<polyline class="trend" points="${time.line.map(p => X(p.d).toFixed(1) + ',' + Y(p.y).toFixed(1)).join(' ')}"/>` : ''}</svg>
  <div class="legend"><span><i class="dot"></i>Settled sale, net of concessions (${time.useSf ? '$ per sq ft' : 'price'})</span>${time.fitted ? `<span><i class="ln"></i>Trend</span>` : ''}</div><p class="muted">${esc(time.note)}</p>`;
}
function vHealth() {
  const tiers = TIERS.filter(([t]) => S.data[t]); if (!tiers.length) return `<div class="empty">Upload data on the Data tab first.</div>`;
  const order = { error: 0, warn: 1, info: 2 }, name = { error: 'Fix', warn: 'Check', info: 'Note' };
  const feats = E.TEST_FEATURES;
  return `<div class="card"><h2>What each set can test</h2><p class="muted">A feature can only be analyzed where the sales differ on it. Counts are settled sales left after cleanup.</p><table class="list"><thead><tr><th>Feature</th>${tiers.map(([t, l]) => `<th>${l} (${S.data[t].cleaned.kept.length})</th>`).join('')}</tr></thead><tbody>${feats.map(([k, label], i) => `<tr><td>${label}</td>${tiers.map(([t]) => { const v = S.data[t].health.variance[i]; return `<td><span class="pill ${v.testable ? 'ok' : 'no'}">${v.testable ? 'Testable' : 'Not testable'}</span> <span class="muted">${esc(v.note)}</span></td>`; }).join('')}</tr>`).join('')}</tbody></table></div>
  ${tiers.map(([t, label]) => { const d = S.data[t], fl = [...d.health.flags]; if (d.builderMerge) fl.push({ level: 'info', title: 'Builder names merged', detail: `${d.builderMerge.rawNames} spellings were grouped into ${d.builderMerge.mergedNames} builders.` }); fl.sort((a, b) => order[a.level] - order[b.level]);
    return `<div class="card"><h2>${label}</h2>${fl.length ? fl.map(f => `<div class="flag ${f.level}"><b>${name[f.level]}: ${esc(f.title)}</b><div>${esc(f.detail)}</div></div>`).join('') : '<p class="muted">Nothing to report.</p>'}</div>`; }).join('')}`;
}
function vProps() {
  const tiers = TIERS.filter(([t]) => S.data[t]); if (!tiers.length) return `<div class="empty">Upload data on the Data tab first.</div>`;
  if (!S.data[S.propTier]) S.propTier = tiers[0][0];
  const d = S.data[S.propTier], reason = new Map(d.cleaned.dropped.map(x => [x.rec, x.reason])), keptBy = new Map(d.cleaned.kept.map(r => [r.mls_id || r._row, r]));
  let rows = d.records.map(r => ({ r, k: keptBy.get(r.mls_id || r._row), why: reason.get(r) }));
  if (S.propFilter === 'kept') rows = rows.filter(x => x.k); if (S.propFilter === 'removed') rows = rows.filter(x => !x.k);
  const cell = (r, c) => { const v = r[c]; return c === 'sold_price' || c === 'concession' ? money(v) : c === 'pool' ? (v === true ? 'Yes' : v === false ? 'No' : '') : esc(v ?? ''); };
  return `<div class="row between"><div class="seg">${tiers.map(([t, l]) => `<button class="${S.propTier === t ? 'on' : ''}" data-act="ptier" data-tier="${t}">${l}</button>`).join('')}</div><div class="seg">${[['all', 'All'], ['kept', 'Used'], ['removed', 'Removed']].map(([k, l]) => `<button class="${S.propFilter === k ? 'on' : ''}" data-act="pfilter" data-f="${k}">${l}</button>`).join('')}</div></div>
  <p class="muted">Click any cell to correct it. Edited cells are marked and saved with the session; the original file is not changed. ${rows.length} rows shown.</p>
  <div class="scroll"><table class="list props"><thead><tr><th></th><th>Use</th>${E.TABLE_COLS.map(c => `<th>${esc(E.COL_LABEL[c])}</th>`).join('')}<th>Net of concessions</th><th>Time factor</th><th>Adjusted price</th></tr></thead><tbody>
  ${rows.slice(0, 700).map(({ r, k, why }) => { const id = esc(r.mls_id || r._row); return `<tr class="${k ? '' : 'off'}"><td><button class="ghost small" data-act="${r._excluded ? 'restore' : 'exclude'}" data-id="${id}">${r._excluded ? 'Restore' : 'Remove'}</button></td><td>${k ? '<span class="pill ok">Used</span>' : `<span class="pill no" title="${esc(why)}">${esc(why || '')}</span>`}</td>${E.TABLE_COLS.map(c => `<td data-edit="${c}" data-id="${id}" class="${(r._edited || []).includes(c) ? 'edited' : ''}">${cell(r, c)}</td>`).join('')}<td class="r">${k ? money(k.price_net) : ''}</td><td class="r">${k ? k.time_factor.toFixed(3) : ''}</td><td class="r">${k ? money(k.price_adj) : ''}</td></tr>`; }).join('')}</tbody></table></div>`;
}
function vCosts() {
  const rows = S.costs;
  return `<h1>Cost table</h1><p class="muted">Replacement-cost figures you maintain, used later by the depreciated cost method. Enter amounts from the cost service you already use and note the source and date so the report can cite them.</p>
  <div class="card"><table class="list"><thead><tr><th>Item</th><th>Amount ($)</th><th>Source</th><th>As of</th><th></th></tr></thead><tbody>${rows.map((r, i) => `<tr><td><input data-cost="item" data-i="${i}" value="${esc(r.item)}"></td><td><input data-cost="amount" data-i="${i}" value="${esc(r.amount ?? '')}" inputmode="decimal"></td><td><input data-cost="source" data-i="${i}" value="${esc(r.source || '')}"></td><td><input type="date" data-cost="as_of" data-i="${i}" value="${esc(r.as_of || '')}"></td><td><button class="ghost small" data-act="rmcost" data-i="${i}">Remove</button></td></tr>`).join('')}</tbody></table><button class="ghost" data-act="addcost">Add item</button></div>`;
}

// ---------- events ----------
const cast = (el) => { const t = el.dataset.type, v = el.value; return t === 'num' ? E.num(v) : t === 'bool' ? (v === '' ? null : v === 'true') : v; };
document.addEventListener('click', async e => {
  const b = e.target.closest('[data-act]'); const td = e.target.closest('td[data-edit]');
  if (td && !td.querySelector('input')) return startEdit(td);
  if (!b) return; if (b.tagName === 'A') e.preventDefault();
  const a = b.dataset.act, t = b.dataset.tier;
  if (a === 'home') { S.sessions = await store.listSessions(); S.view = 'sessions'; S.msg = ''; }
  else if (a === 'new') return newSession();
  else if (a === 'open') return openSession(b.dataset.id);
  else if (a === 'del') { if (b.dataset.sure) { await store.deleteSession(b.dataset.id); S.sessions = await store.listSessions(); } else { b.dataset.sure = 1; b.textContent = 'Click again to delete'; return; } }
  else if (a === 'costs') { S.costs = (await store.getCosts()) || COST_DEFAULTS.map(item => ({ item, amount: null, source: '', as_of: '' })); S.view = 'costs'; }
  else if (a === 'tab') S.tab = b.dataset.tab;
  else if (a === 'step') { S.step = +b.dataset.step; S.exportMsg = ''; window.scrollTo(0, 0); }
  else if (a === 'dlkept') { const b64 = await store.getRaw(S.cur.id, 'workfile'); if (!b64) { S.exportMsg = 'No saved copy was found.'; } else { try { await X.saveFile({ filename: S.cur.workfile_name || 'Adjustment_Workfile.xlsx', blob: new Blob([Uint8Array.from(atob(b64), c => c.charCodeAt(0))]) }); S.exportMsg = 'Saved the team copy.'; } catch (err) { S.exportMsg = 'Save was cancelled or is not available here.'; } } }
  else if (a === 'copytext') { const ta = $('#commentary'); try { await navigator.clipboard.writeText(ta.value); S.exportMsg = 'Commentary copied.'; } catch (err) { ta.focus(); ta.select(); S.exportMsg = 'Copy was blocked by the browser. The text is selected: press Ctrl+C or Cmd+C.'; $('#exportmsg').textContent = S.exportMsg; return; } }
  else if (a === 'dlsum' || a === 'dlpdf' || a === 'dlzip' || a === 'dlxlsx') { const items = X.included(S.cur, runAnalysis(), featList()), helpers = { dotplot, fmtAdj, TCOL }; b.disabled = true; $('#exportmsg').textContent = 'Building the file...';
    try { const file = a === 'dlxlsx' ? X.buildWorkbook(S.cur, S.data, runAnalysis(), featList(), helpers) : a === 'dlsum' ? await X.buildSummaryPdf(S.cur, S.data, items, $('#commentary').value, helpers) : a === 'dlpdf' ? await X.buildPdf(S.cur, S.data, items, $('#commentary').value, helpers) : await X.buildZip(S.cur, items, helpers); let kept = '';
      if (a === 'dlxlsx' && store.mode === 'team') { const buf = new Uint8Array(await file.blob.arrayBuffer()); let bin = ''; for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000)); await store.saveRaw(S.cur.id, 'workfile', btoa(bin)); S.cur.workfile_saved = new Date().toISOString(); S.cur.workfile_name = file.filename; await save(); kept = ' A copy was saved to the team record.'; }
      await X.saveFile(file); S.exportMsg = `Saved ${file.filename}.` + kept; }
    catch (err) { S.exportMsg = err && err.code === 'declined' ? 'Save was cancelled.' : err && err.code ? 'Saving files is not available in this view. Open the tool in a desktop browser and try again.' : 'The file could not be built: ' + (err && err.message || err); } }
  else if (a === 'usemid' || a === 'zero') { const k = b.dataset.k, c = (S.cur.chosen[k] ||= {}); c.value = a === 'zero' ? 0 : +b.dataset.v; await save(); }
  else if (a === 'toggle') { const k = b.dataset.k, r = runAnalysis()[k]; S.cur.collapsed[k] = !(S.cur.collapsed[k] ?? !r.tested); await save(); }
  else if (a === 'collapseunused' || a === 'expandall' || a === 'collapseall') { for (const f of featList()) { const c = S.cur.chosen[f.key]; S.cur.collapsed[f.key] = a === 'collapseall' ? true : a === 'expandall' ? false : !(c && c.value !== null && c.value !== undefined); } await save(); }
  else if (a === 'featpanel') S.featPanel = !S.featPanel;
  else if (a === 'clipreset') { delete S.cur.clip[b.dataset.k]; await save(); }
  else if (a === 'addcustom') { const h = $('#cust-h').value, val = $('#cust-v').value.trim(); if (!h) return; const vals = TIERS.flatMap(([t]) => S.data[t] ? S.data[t].rows.map(r => String(r[h] ?? '').trim()).filter(Boolean) : []), numeric = vals.filter(v => E.num(v) !== null).length;
    const mode = val ? 'eq' : vals.length && numeric / vals.length > 0.8 ? 'num' : 'yes'; S.cur.features.custom.push({ id: 'c_' + Date.now().toString(36), header: h, mode, value: val, label: $('#cust-l').value.trim() || (val ? `${h} = ${val}` : h) }); computeAll(); await save(); }
  else if (a === 'rmcustom') { S.cur.features.custom = S.cur.features.custom.filter(c => c.id !== b.dataset.id); S.analysis = null; await save(); }
  else if (a === 'rx') { const id = b.dataset.id; if (S.cur.excludedResults[id]) delete S.cur.excludedResults[id]; else S.cur.excludedResults[id] = true; await save(); }
  else if (a === 'map') S.openMap = S.openMap === t ? null : t;
  else if (a === 'rmds') { delete S.cur.datasets[t]; delete S.data[t]; if (S.cur.edits) delete S.cur.edits[t]; await store.deleteRaw(S.cur.id, t); await save(); }
  else if (a === 'ptier') S.propTier = t; else if (a === 'pfilter') S.propFilter = b.dataset.f;
  else if (a === 'exclude' || a === 'restore') { const ed = editFor(b.dataset.id); ed.excluded = a === 'exclude'; compute(S.propTier); await save(); }
  else if (a === 'addcost') { S.costs.push({ item: '', amount: null, source: '', as_of: '' }); await store.saveCosts(S.costs); }
  else if (a === 'rmcost') { S.costs.splice(+b.dataset.i, 1); await store.saveCosts(S.costs); }
  render();
});
document.addEventListener('change', async e => {
  const el = e.target, d = el.dataset;
  if (d.file) { const f = el.files[0]; if (!f) return; return d.file === 'subject' ? loadSubjectFile(f) : loadDataset(d.file, f); }
  if (d.subj) { S.cur.subject[d.subj] = cast(el); computeAll(); await save(); return; }
  if (d.sess === 'extra_comments') { S.cur.extra_comments = el.value; await save(); return render(); }
  if (d.sess) { S.cur[d.sess] = el.value; computeAll(); await save(); if (d.sess === 'name') $('#crumb').innerHTML = `<a href="#" data-act="home">Sessions</a> / ${esc(S.cur.name)}`; return; }
  if (d.set) { S.cur.settings[d.set] = cast(el); computeAll(); await save(); return render(); }
  if (d.fin) { const s = new Set(S.cur.settings.dropFinancing); el.checked ? s.add(d.fin) : s.delete(d.fin); S.cur.settings.dropFinancing = [...s]; computeAll(); await save(); return render(); }
  if (d.map) { const ds = S.cur.datasets[d.tier], f = E.FIELD[d.map]; ds.mapping[d.map] = f.multi ? (el.value ? [el.value] : []) : (el.value || null); await store.saveProfile(ds.fp, { mls: ds.mls || '', mapping: ds.mapping }); compute(d.tier); await save(); return render(); }
  if (d.mls) { const ds = S.cur.datasets[d.mls]; ds.mls = el.value; await store.saveProfile(ds.fp, { mls: ds.mls, mapping: ds.mapping }); await save(); return; }
  if (d.clip) { const k = d.k, r = runAnalysis()[k], sm = A.summary(r.results, S.cur.excludedResults), c = (S.cur.clip[k] ||= { lo: sm.fullLow, hi: sm.fullHigh }); c[d.clip] = +el.value; if (c.lo > c.hi) { if (d.clip === 'lo') c.hi = c.lo; else c.lo = c.hi; } await save(); return render(); }
  if (d.feat) { const fc = S.cur.features, k = d.feat, core = A.FEATURES.some(f => f.key === k), list = core ? 'hidden' : 'extras', want = core ? !el.checked : el.checked; fc[list] = fc[list].filter(x => x !== k); if (want) fc[list].push(k); S.analysis = null; await save(); return render(); }
  if (d.chosen) { const c = (S.cur.chosen[d.chosen] ||= {}); if (el.type === 'checkbox') c.done = el.checked; else c.value = E.num(el.value); await save(); return render(); }
  if (d.cost) { S.analysis = null; S.costs[+d.i][d.cost] = d.cost === 'amount' ? E.num(el.value) : el.value; await store.saveCosts(S.costs); return; }
});
function editFor(id) { const e = (S.cur.edits ||= {}), t = (e[S.propTier] ||= {}); return (t[id] ||= { values: {} }); }
function startEdit(td) {
  const c = td.dataset.edit, id = td.dataset.id, rec = S.data[S.propTier].records.find(r => String(r.mls_id || r._row) === id), old = rec[c];
  td.innerHTML = `<input class="celledit" value="${esc(old === true ? 'Yes' : old === false ? 'No' : old ?? '')}">`; const inp = td.firstChild; inp.focus(); inp.select();
  let done = false; const finish = async ok => { if (done) return; done = true;
    if (ok) { const raw = inp.value.trim(), numeric = ['sold_price', 'concession', 'gla', 'lot_sf', 'beds', 'baths_full', 'baths_half', 'stories', 'year_built', 'garage'].includes(c);
      const v = c === 'pool' ? (raw === '' ? null : /^y/i.test(raw)) : numeric ? E.num(raw) : c.endsWith('_date') ? (E.parseDate(raw) || null) : raw;
      if (v !== old && !(v === null && (old === null || old === ''))) { editFor(id).values[c] = v; compute(S.propTier); await save(); } }
    render(); };
  inp.addEventListener('keydown', e => { if (e.key === 'Enter') finish(true); if (e.key === 'Escape') finish(false); });
  inp.addEventListener('blur', () => finish(true));
}

// drag and drop onto any upload area
const dropEl = e => e.target.closest && e.target.closest('[data-drop]');
document.addEventListener('dragover', e => { const z = dropEl(e); if (z) { e.preventDefault(); z.classList.add('over'); } });
document.addEventListener('dragleave', e => { const z = dropEl(e); if (z && !z.contains(e.relatedTarget)) z.classList.remove('over'); });
document.addEventListener('drop', e => { const z = dropEl(e); if (!z) return; e.preventDefault(); z.classList.remove('over'); const f = e.dataTransfer.files[0]; if (!f) return; z.dataset.drop === 'subject' ? loadSubjectFile(f) : loadDataset(z.dataset.drop, f); });
document.addEventListener('toggle', e => { if (e.target.dataset && e.target.dataset.det) S.openDet[e.target.dataset.det] = e.target.open; }, true);

// ---------- Step 2: adjustments dashboard ----------
const fmtAdj = (f, v) => v === null || v === undefined ? 'n/a' : (v < 0 ? '-' : '') + '$' + (f.unit === 'per sq ft' && Math.abs(v) < 20 ? Math.abs(v).toFixed(2) : Math.round(Math.abs(v)).toLocaleString());
const roundAdj = (f, v) => f.unit === 'per sq ft' ? (Math.abs(v) < 20 ? Math.round(v * 4) / 4 : Math.round(v)) : Math.abs(v) < 2000 ? Math.round(v / 50) * 50 : Math.round(v / 500) * 500;
function featList() {
  const fc = S.cur.features;
  return [...A.FEATURES.filter(f => !fc.hidden.includes(f.key)), ...A.EXTRAS.filter(f => fc.extras.includes(f.key)), ...fc.custom.map(c => ({ key: c.id, label: c.label, urar: '', unit: c.mode === 'num' ? 'per unit' : 'with vs. without', base: c.mode === 'num' ? 'span' : 'price', lo: c.mode === 'num' ? -0.3 : -0.1, hi: c.mode === 'num' ? 0.3 : 0.15, minDiff: 1, binary: c.mode !== 'num', custom: true }))];
}
const sumOf = (f, r) => A.summary(r.results, S.cur.excludedResults, S.cur.clip[f.key]);
function runAnalysis() {
  if (S.analysis) return S.analysis;
  const tiers = TIERS.filter(([t]) => S.data[t]).map(([key, label]) => ({ key, label, sales: S.data[key].cleaned.kept }));
  const prior = S.sessions.filter(s => s.id !== S.cur.id && s.chosen).map(s => Object.fromEntries(Object.entries(s.chosen).filter(([, c]) => c && c.done && c.value !== null && c.value !== undefined).map(([k, c]) => [k, c.value])));
  return (S.analysis = A.analyze(tiers, S.cur.subject, S.costs, prior, featList()));
}
function vAdjust() {
  const tiers = TIERS.filter(([t]) => S.data[t]); if (!tiers.length) return `<div class="empty">Nothing to analyze yet. Go back to Step 1 and load at least one dataset.</div>`;
  const res = runAnalysis(), feats = featList(), done = feats.filter(f => S.cur.chosen[f.key] && S.cur.chosen[f.key].done).length;
  return `<div class="card"><div class="row between"><div><h2>Adjustments for ${esc(S.cur.name)}</h2><p class="muted">Each dot is one method run on one dataset. The green band shows where results cluster. ${done} of ${feats.length} marked done.</p></div>
  <div class="legend">${tiers.map(([t, l]) => `<span><i class="dot" style="background:${TCOL[t]}"></i>${l} (${S.data[t].cleaned.kept.length} sales)</span>`).join('')}<span><i class="dia"></i>Cost or prior choices</span></div></div>
  <div class="row wrap"><button class="ghost" data-act="featpanel">${S.featPanel ? 'Close features' : 'Add or remove features'}</button><button class="ghost" data-act="collapseunused">Collapse the ones I have not adjusted</button><button class="ghost" data-act="expandall">Expand all</button><button class="ghost" data-act="collapseall">Collapse all</button></div>
  ${S.featPanel ? vFeatPanel() : ''}
  <div class="flag info">Your datasets overlap: the comps are inside the competing set, which is inside the neighborhood set. When they agree, that is the same sales counted again, not separate confirmation. Bigger dots rest on more sales or pairs.</div></div>
  <div class="cards">${feats.map(f => card(f, res[f.key])).join('')}</div>`;
}
function vFeatPanel() {
  const fc = S.cur.features, heads = [...new Set(TIERS.flatMap(([t]) => S.data[t] ? S.data[t].headers : []))].sort();
  const box = (f, on) => `<label class="chk"><input type="checkbox" data-feat="${f.key}" ${on ? 'checked' : ''}> ${esc(f.label)}</label>`;
  return `<div class="featpanel"><b>Standard features</b><div class="checks">${A.FEATURES.map(f => box(f, !fc.hidden.includes(f.key))).join('')}</div>
  <b>More features</b><div class="checks">${A.EXTRAS.map(f => box(f, fc.extras.includes(f.key))).join('')}</div>
  <b>Custom feature from any column in your files</b><div class="pick"><label><span>Column</span><select id="cust-h"><option value="">choose a column</option>${heads.map(h => `<option>${esc(h)}</option>`).join('')}</select></label><label><span>Name on the card (optional)</span><input id="cust-l"></label><label><span>For a text column: the value that counts as Yes</span><input id="cust-v" placeholder="leave blank for numbers or Yes/No"></label><button data-act="addcustom">Add feature</button></div>
  ${fc.custom.length ? `<div class="checks">${fc.custom.map(c => `<span class="pill ok">${esc(c.label)} <a href="#" data-act="rmcustom" data-id="${c.id}">remove</a></span>`).join('')}</div>` : ''}</div>`;
}
function card(f, r) {
  const ex = S.cur.excludedResults, clip = S.cur.clip[f.key], sm = sumOf(f, r), ch = S.cur.chosen[f.key] || {}, sv = S.cur.subject[f.key], has = ch.value !== null && ch.value !== undefined;
  const subj = sv === null || sv === undefined || sv === '' ? '' : `Subject: ${sv === true ? 'Yes' : sv === false ? 'No' : (f.key === 'year_built' ? sv : (+sv).toLocaleString())}`;
  const collapsed = S.cur.collapsed[f.key] ?? !r.tested, meta = [f.urar, f.unit, subj].filter(Boolean).join(' · ');
  const headL = `<div class="row"><button class="ghost small tog" data-act="toggle" data-k="${f.key}" aria-label="${collapsed ? 'Expand' : 'Collapse'} ${esc(f.label)}">${collapsed ? '+' : '−'}</button><div><h2>${esc(f.label)}</h2><span class="muted">${meta}</span></div></div>`;
  if (collapsed) return `<div class="card adj mini ${ch.done ? 'done' : ''}"><div class="row between">${headL}<div class="r"><b>${has ? fmtAdj(f, ch.value) : 'no adjustment'}</b>${ch.done ? ' <span class="pill ok">Done</span>' : ''}<div class="muted">${sm.used ? `${fmtAdj(f, sm.low)} to ${fmtAdj(f, sm.high)} · ${sm.used} analyses` : r.tested ? 'no usable result' : 'not testable in your data'}</div></div></div></div>`;
  const mid = sm.median === null ? null : roundAdj(f, sm.median), pk = sm.peak === null ? null : roundAdj(f, sm.peak);
  const rows = r.results.map(x => { const out = x.value !== null && !x.reason && !ex[x.id] && !sm.inClip(x), off = x.value === null || x.reason || out, mine = ex[x.id]; return `<tr class="${off || mine ? 'off' : ''}"><td>${esc(x.method)}</td><td>${x.tier === 'none' ? '' : `<i class="dot" style="background:${TCOL[x.tier]}"></i>${esc(x.tierLabel)}`}</td><td class="r">${fmtAdj(f, x.value)}</td><td>${x.reason ? 'Not used: ' + esc(x.reason) : mine ? 'Removed by you' : out ? 'Not used: outside the range you set' : esc(x.note)}</td><td>${x.value !== null && !x.reason ? `<button class="ghost small" data-act="rx" data-id="${esc(x.id)}">${mine ? 'Restore' : 'Remove'}</button>` : ''}</td></tr>`; }).join('');
  let limits = '';
  if (sm.cand.length >= 2 && sm.fullHigh > sm.fullLow) { const lo = clip && clip.lo !== null && clip.lo !== undefined ? clip.lo : sm.fullLow, hi = clip && clip.hi !== null && clip.hi !== undefined ? clip.hi : sm.fullHigh, step = (sm.fullHigh - sm.fullLow) / 200;
    limits = `<div class="limits"><span class="muted">Cut off outliers: keep results from</span><label><span>Low ${fmtAdj(f, lo)}</span><input type="range" data-clip="lo" data-k="${f.key}" min="${sm.fullLow}" max="${sm.fullHigh}" step="${step}" value="${lo}"></label><label><span>High ${fmtAdj(f, hi)}</span><input type="range" data-clip="hi" data-k="${f.key}" min="${sm.fullLow}" max="${sm.fullHigh}" step="${step}" value="${hi}"></label>${clip ? `<button class="ghost small" data-act="clipreset" data-k="${f.key}">Reset</button>` : ''}</div>`; }
  return `<div class="card adj ${ch.done ? 'done' : ''}"><div class="row between">${headL}<label class="chk"><input type="checkbox" data-chosen="${f.key}" ${ch.done ? 'checked' : ''}> Done</label></div>
  ${sm.used ? dotplot(f, r, sm, ch) : `<div class="empty small">${sm.cand.length ? 'Every result is outside the range you set.' : r.tested ? 'No method gave a usable result.' : 'Your data cannot test this feature: the sales do not differ on it.'} If the subject and a comparable differ here and you have no other support, UAD 3.6 calls for $0 in the adjustment line.</div>`}
  ${limits}
  <div class="pick"><label><span>Your adjustment (${f.unit})</span><input data-chosen="${f.key}" inputmode="decimal" value="${ch.value ?? ''}" placeholder="${mid !== null ? 'middle is ' + mid : ''}"></label>${mid !== null ? `<button class="ghost small" data-act="usemid" data-k="${f.key}" data-v="${mid}">Use middle (${fmtAdj(f, mid)})</button>` : ''}${pk !== null && pk !== mid ? `<button class="ghost small" data-act="usemid" data-k="${f.key}" data-v="${pk}">Use strongest cluster (${fmtAdj(f, pk)})</button>` : ''}<button class="ghost small" data-act="zero" data-k="${f.key}">$0, no measurable difference</button></div>
  ${sm.used ? `<p class="muted">Range ${fmtAdj(f, sm.low)} to ${fmtAdj(f, sm.high)} · middle ${fmtAdj(f, sm.median)}${sm.peak !== null ? ' · strongest cluster near ' + fmtAdj(f, sm.peak) : ''} · ${sm.used} of ${r.results.length} analyses used${sm.clipped ? ` · ${sm.clipped} cut off by your range` : ''}${sm.used < 3 ? ' · <b>thin support: weigh this lightly</b>' : ''}</p>` : ''}
  <details data-det="${f.key}" ${S.openDet[f.key] ? 'open' : ''}><summary>All ${r.results.length} analyses and why some were not used</summary><div class="scroll short"><table class="list"><thead><tr><th>Method</th><th>Dataset</th><th class="r">Result</th><th>Basis</th><th></th></tr></thead><tbody>${rows}</tbody></table></div></details></div>`;
}
function vExport() {
  const items = X.included(S.cur, runAnalysis(), featList());
  if (!items.length) return `<div class="empty">Nothing to export yet. Enter an adjustment for at least one feature in Step 2.</div>`;
  const anyDone = items.some(i => i.ch.done), text = X.commentary(S.cur, S.data, items, fmtAdj);
  return `<div class="card"><h2>What goes in the export</h2><p class="muted">${anyDone ? 'Features you marked Done in Step 2.' : 'No feature is marked Done yet, so every feature with an adjustment entered is included.'}</p>
  <table class="list"><thead><tr><th>Feature</th><th>URAR row</th><th class="r">Adjustment</th><th>Range of results given weight</th><th class="r">Analyses</th></tr></thead><tbody>${items.map(({ f, r, ch, sm }) => `<tr><td>${esc(f.label)}</td><td>${f.urar}</td><td class="r"><b>${fmtAdj(f, ch.value)}</b> ${f.unit}</td><td>${sm.used ? fmtAdj(f, sm.low) + ' to ' + fmtAdj(f, sm.high) : 'not testable'}</td><td class="r">${sm.used} of ${r.results.length}</td></tr>`).join('')}</tbody></table></div>
  <div class="card"><div class="row between"><h2>Commentary for the report</h2><button data-act="copytext">Copy commentary</button></div><p class="muted">Paste into Reconciliation of Sales Comparison Approach (22.16.01). It is rebuilt from your choices each time; add your own wording in the box under it and it is carried into the text and the PDF.</p>
  <textarea id="commentary" readonly rows="14">${esc(text)}</textarea>
  <label><span>Your additional comments (surveys, builder price sheets, agent interviews)</span><textarea data-sess="extra_comments" rows="3">${esc(S.cur.extra_comments || '')}</textarea></label></div>
  <div class="card"><h2>Files</h2><p class="muted">The summary PDF is the one for the report: your adjustments, the result of each method behind them, and the explanation, in one or two pages. The full workfile PDF adds a page per feature with its chart and every analysis. The exhibit images are one picture per feature. The workfile workbook is the record to keep: every sale used, every sale left out and why, and the working behind each method, so the results can be recreated by hand.</p>
  <div class="row wrap"><button data-act="dlsum">Download summary PDF (1 to 2 pages)</button><button class="ghost" data-act="dlxlsx">Download workfile workbook (.xlsx)</button><button class="ghost" data-act="dlpdf">Download full workfile PDF</button><button class="ghost" data-act="dlzip">Download exhibit images (.zip)</button><span id="exportmsg" class="muted">${esc(S.exportMsg || '')}</span></div>
  ${S.cur.workfile_saved ? `<p class="muted">Team record: workfile workbook last saved ${esc(S.cur.workfile_saved.slice(0, 16).replace('T', ' '))} UTC. <a href="#" data-act="dlkept">Download the saved copy</a></p>` : store.mode === 'team' ? '<p class="muted">Downloading the workfile workbook also saves a copy to the team record for this session.</p>' : ''}</div>`;
}
// Dot plot with a heat strip: one row per method family, x = adjustment in dollars, color = dataset.
function dotplot(f, r, sm, ch) {
  const fams = A.FAMILIES.filter(fm => sm.ok.some(x => x.family === fm)), W = 560, L = 132, R = 16, T = 46, RH = 26, H = T + fams.length * RH + 26, clip = S.cur && S.cur.clip[f.key];
  const vals = sm.ok.map(x => x.value); if (!clip) vals.push(0); if (ch.value !== null && ch.value !== undefined) vals.push(ch.value);
  let x0 = Math.min(...vals), x1 = Math.max(...vals); const pad = (x1 - x0 || Math.abs(x1) || 1) * 0.08; if (clip || x0 < 0) x0 -= pad; x1 += pad;
  const X = v => L + (v - x0) / (x1 - x0) * (W - L - R), ticks = [0, 1, 2, 3, 4].map(i => x0 + (x1 - x0) * i / 4), rad = n => n === null ? 5 : n < 10 ? 4 : n < 100 ? 5.5 : 7;
  const bins = 60, den = A.density(sm.ok, x0, x1, bins), bw = (W - L - R) / bins;
  const heat = `<text x="${L - 10}" y="${T - 13}" text-anchor="end" class="ax lab">Where results cluster</text>` + den.map((d, i) => `<rect x="${(L + i * bw).toFixed(1)}" y="${T - 22}" width="${(bw + 0.4).toFixed(1)}" height="12" fill="#1f5c46" fill-opacity="${(0.04 + 0.96 * d).toFixed(2)}" stroke="none"/>`).join('');
  const rowsSvg = fams.map((fm, i) => { const y = T + i * RH + RH / 2, pts = sm.ok.filter(x => x.family === fm), lo = Math.min(...pts.map(p => p.value)), hi = Math.max(...pts.map(p => p.value));
    return `<text x="${L - 10}" y="${y + 4}" text-anchor="end" class="ax lab">${fm}</text><line x1="${L}" x2="${W - R}" y1="${y}" y2="${y}" class="grid"/><line x1="${X(lo)}" x2="${X(hi)}" y1="${y}" y2="${y}" class="span"/>` + pts.sort((a, b) => (b.n || 0) - (a.n || 0)).map(p => { const cx = X(p.value).toFixed(1), tip = `<title>${esc(p.method)}${p.tierLabel ? ' on ' + esc(p.tierLabel) : ''}: ${fmtAdj(f, p.value)}${p.note ? ' (' + esc(p.note) + ')' : ''}</title>`; return p.tier === 'none' ? `<rect x="${cx - 4.5}" y="${y - 4.5}" width="9" height="9" transform="rotate(45 ${cx} ${y})" class="mk" fill="${TCOL.none}">${tip}</rect>` : `<circle cx="${cx}" cy="${y}" r="${rad(p.n)}" class="mk" fill="${TCOL[p.tier]}">${tip}</circle>`; }).join(''); }).join('');
  const bottom = T + fams.length * RH, has = ch.value !== null && ch.value !== undefined;
  return `<svg viewBox="0 0 ${W} ${H}" class="chart" role="img" aria-label="${esc(f.label)}: results by method, ${fmtAdj(f, sm.low)} to ${fmtAdj(f, sm.high)}">
  ${ticks.map((v, i) => `<line x1="${X(v)}" x2="${X(v)}" y1="${T}" y2="${bottom}" class="grid"/><text x="${X(v)}" y="${bottom + 16}" text-anchor="${i === 4 ? 'end' : 'middle'}" class="ax">${fmtAdj(f, v)}</text>`).join('')}
  ${heat}<line x1="${X(sm.median)}" x2="${X(sm.median)}" y1="${T - 24}" y2="${bottom}" class="eff"/><text x="${X(sm.median)}" y="${T - 28}" text-anchor="${X(sm.median) > W - 80 ? 'end' : 'middle'}" class="ax">middle ${fmtAdj(f, sm.median)}</text>
  ${rowsSvg}${has ? `<line x1="${X(ch.value)}" x2="${X(ch.value)}" y1="${T - 24}" y2="${bottom + 4}" class="chosen"/>` : ''}</svg>${has ? `<div class="legend"><span><i class="ln" style="background:var(--ink);height:3px"></i>Your adjustment: ${fmtAdj(f, ch.value)}</span></div>` : ''}`;
}

(async function init() { if (store.gate) await store.gate($('#main')); $('#mode').textContent = store.label || 'Local mode: saved in this browser'; S.sessions = await store.listSessions(); render(); })();
window.__S = S;
window.addEventListener('unhandledrejection', e => { S.msg = 'Something went wrong while saving or loading: ' + ((e.reason && e.reason.message) || e.reason); try { render(); } catch (x) {} });
