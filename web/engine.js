// engine.js: pure data logic. No DOM, no network. Every number in the app comes from here.

const X = '^(?!.*(price|source|\\/|guest|garage|basement|lot ))';
// Canonical fields. `col` patterns are tried in order against lower-cased headers; first hit wins.
export const FIELDS = [
  { key: 'mls_id', label: 'MLS #', type: 'text', col: ['^listing (number|id|#)$', '^mls ?(#|number|id)', 'list(ing)? ?(no|num)'] },
  { key: 'status', label: 'Status', type: 'text', col: ['^status$', '^(listing|mls|standard) ?status'] },
  { key: 'address', label: 'Address', type: 'text', col: ['^short address$', '^(full |street |property )?address'] },
  { key: 'city', label: 'City', type: 'text', col: ['^city$', '^city\\/town', '^city'] },
  { key: 'zip', label: 'Zip', type: 'text', col: ['^zip( code)?$', 'postal'] },
  { key: 'subdivision', label: 'Subdivision', type: 'text', col: ['^subdivision', 'subdivision name'] },
  { key: 'apn', label: 'Parcel #', type: 'text', col: ['^assessor number$', '^tax code$', '^(apn|parcel)( number| id| #)?$', '^tax ?id'] },
  { key: 'lat', label: 'Latitude', type: 'num', col: ['^(geo )?lat'] },
  { key: 'lon', label: 'Longitude', type: 'num', col: ['^(geo )?lon'] },
  { key: 'subtype', label: 'Dwelling type', type: 'text', col: ['^dwelling type$', 'property sub ?type', '^property type$'] },
  { key: 'attach_raw', label: 'Attached/Detached', type: 'text', col: ['^dwelling styles$', '^(attached\\/detached|attachment type)$'] },
  { key: 'list_price', label: 'List Price', type: 'num', col: ['^list price$', '^current price$', '^price$'] },
  { key: 'sold_price', label: 'Sale Price', type: 'num', col: ['^sold price$', '^(close|closed|sale|sales|selling) price$'] },
  { key: 'close_date', label: 'Sale Date', type: 'date', col: ['^close of escrow date$', '^sold date$', '^clos(e|ing|ed) date$', '^(sale|settle\\w*) date$'] },
  { key: 'contract_date', label: 'Contract Date', type: 'date', multi: 'min', col: ['^under contract date$', '^pending date$', '^contract date$', '^contingent date$', 'purchase contract date'] },
  { key: 'list_date', label: 'List Date', type: 'date', col: ['^list(ing)? date$', '^on market date$'] },
  { key: 'dom', label: 'Days on Market', type: 'num', col: ['^cumulative dom$', '^(days on market|dom)$', 'days on market'] },
  { key: 'gla', label: 'Finished Area Above Grade', type: 'num', urar: '22.07.30', col: ['^approx sqft$', '^main house sqft$', '^(living|gla|above grade finished|finished) (area|sq ?ft)', '^(sq ?ft|square (feet|footage))$', X + '(total|building|combined|living).*(sq ?ft|area)'] },
  { key: 'lot_sf', label: 'Site Size (sq ft)', type: 'num', urar: '22.03.20', col: ['^approx lot sqft$', '^lot sq ?ft$', '^lot size( sq ?ft| square feet)?$', '^(?!.*(price|source)).*lot.*sq ?ft'] },
  { key: 'lot_acres', label: 'Site Size (acres)', type: 'num', col: ['^(?!.*(price|source)).*lot.*acre', '^acres$'] },
  { key: 'beds', label: 'Bedrooms', type: 'num', urar: '22.07.26', col: ['^# bedrooms$', '^bedrooms( total)?$', '^beds?$'] },
  { key: 'baths_full', label: 'Baths - Full', type: 'num', urar: '22.07.28', col: ['^full bath(room)?s$', 'baths? ?-? ?full'] },
  { key: 'baths_half', label: 'Baths - Half', type: 'num', urar: '22.07.28', col: ['^half bath(room)?s$', '^1\\/2 baths?$', '^(?!.*:).*half bath'] },
  { key: 'baths_total', label: 'Total baths (MLS)', type: 'num', col: ['^total bath(room)?s$', '^bath(room)?s( total)?$'] },
  { key: 'stories', label: 'Levels', type: 'num', col: ['^exterior stories$', '^stories$', '^levels$', '# of interior levels'] },
  { key: 'year_built', label: 'Year Built', type: 'num', urar: '22.05.21', col: ['^year built$', 'yr built'] },
  { key: 'garage', label: 'Garage spaces', type: 'num', urar: '22.13.04', col: ['garage spaces$', '^garage$'] },
  { key: 'carport', label: 'Carport spaces', type: 'num', col: ['carport spaces$'] },
  { key: 'pool_raw', label: 'Private pool', type: 'text', col: ['^private pool y\\/n$', '^pool( y\\/n| private)?$'] },
  { key: 'fireplaces', label: 'Fireplaces', type: 'num', col: ['^fireplaces total$', '^# of fireplaces$', '^fireplaces?$'] },
  { key: 'basement_raw', label: 'Basement', type: 'text', col: ['^basement(: basement y\\/n)?$', 'basement y\\/n'] },
  { key: 'hoa_monthly_raw', label: 'HOA monthly', type: 'num', col: ['ttl mthly fee equiv', 'hoa amt \\(monthly\\)', '(total )?monthly (hoa|assoc)'] },
  { key: 'hoa_fee', label: 'HOA fee', type: 'num', col: ['association & fees: hoa fee$', '^hoa fee$', '^(hoa|association) (fee|dues|amount)$'] },
  { key: 'hoa_freq', label: 'HOA frequency', type: 'text', col: ['hoa (paid|payment) frequency$', '^(hoa|association) (fee )?freq'] },
  { key: 'financing', label: 'Financing Type', type: 'text', urar: '22.01.26', col: ['^sold info: loan type$', '^how sold$', 'loan type', 'sold terms', '^(buyer |sold |sale )?financ'] },
  { key: 'concession_amt', label: 'Sales Concessions', type: 'num', urar: '22.01.28', col: ['seller concession to buyer', '^sold info: seller concessions$', '^seller (concession|contribution|credit)s?( amount)?$', '^(?!.*buyer concession).*seller.*concession(?!.*\\$\\/%)'] },
  { key: 'concession_unit', label: 'Concession unit ($ or %)', type: 'text', col: ['seller concession \\$\\/%'] },
  { key: 'builder', label: 'Builder', type: 'text', col: ['builder name$'] },
  { key: 'model', label: 'Model', type: 'text', col: ['^model$', 'model name$'] },
  { key: 'remarks', label: 'Public remarks', type: 'text', col: ['^public remarks$', '^property description$', '^(public|marketing) remarks', '^remarks$'] },
  { key: 'sqft_source', label: 'Source of sq ft', type: 'text', col: ['^source of sq ?ft$'] },
  { key: 'solar_own', label: 'Solar ownership', type: 'text', col: ['solar.*ownership'] },
];
export const FIELD = Object.fromEntries(FIELDS.map(f => [f.key, f]));
// Fields the user can edit per property, and the columns shown in the table.
export const TABLE_COLS = ['address', 'status', 'sold_price', 'close_date', 'contract_date', 'concession', 'gla', 'lot_sf', 'beds', 'baths_full', 'baths_half', 'stories', 'year_built', 'garage', 'pool', 'financing', 'subdivision', 'model'];
export const COL_LABEL = { ...Object.fromEntries(FIELDS.map(f => [f.key, f.label])), concession: 'Concessions $', pool: 'Pool' };

const norm = h => String(h || '').toLowerCase().replace(/\s+/g, ' ').trim();
const isYes = v => /^(y|yes|true|x|1)$/i.test(String(v ?? '').trim());
const isNo = v => /^(n|no|false|0|none)$/i.test(String(v ?? '').trim());
export const num = v => { if (v === null || v === undefined) return null; const s = String(v).replace(/[$,\s]/g, ''); if (s === '' || isNaN(+s)) return null; return +s; };
export function parseDate(v) {
  const s = String(v ?? '').trim(); if (!s) return null; let m;
  if ((m = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})/))) { let y = +m[3]; if (y < 100) y += 2000; return iso(y, +m[1], +m[2]); }
  if ((m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/))) return iso(+m[1], +m[2], +m[3]);
  return null;
}
const iso = (y, m, d) => (m < 1 || m > 12 || d < 1 || d > 31) ? null : `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
export const dayNum = s => s ? Math.round(Date.parse(s + 'T00:00:00Z') / 864e5) : null;
export const fingerprint = headers => { let h = 5381; for (const c of headers.map(norm).sort().join('|')) h = ((h << 5) + h + c.charCodeAt(0)) >>> 0; return headers.length + '-' + h.toString(36); };
const median = a => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const avg = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : null;

// ---------- 1. Mapping ----------
export function suggestMapping(headers, rows) {
  const fill = h => rows.reduce((n, r) => n + (String(r[h] ?? '').trim() ? 1 : 0), 0);
  const mapping = {}, how = {};
  for (const f of FIELDS) {
    const hits = [];
    for (const p of f.col) {
      const re = new RegExp(p, 'i');
      const c = headers.filter(h => re.test(norm(h)) && !/(private|agent).*remarks/i.test(h) && !hits.includes(h));
      c.sort((a, b) => fill(b) - fill(a));
      hits.push(...c);
      if (hits.length && !f.multi) break;
    }
    mapping[f.key] = f.multi ? hits.slice(0, 3) : (hits[0] || null);
    how[f.key] = hits.length ? 'matched' : 'missing';
  }
  return { mapping, how, fingerprint: fingerprint(headers) };
}

// Checkbox-style groups ("Pool: Heated" = Yes) and value-coded columns, detected by header.
function flags(headers) {
  const g = re => headers.filter(h => re.test(norm(h)));
  return {
    pool: g(/^(private )?pool( features)?: /), spa: g(/^spa: /), stories: g(/^stories: /),
    newc: g(/construction status: (new construction|to be built|under construction|complete spec)|: new construction$/), newcCol: g(/^construction status$/),
    distress: g(/(special|distress|listing cond|sale type|^ownership$)/), rights: g(/^ownership$|method of title|property rights|land lease fee y\/n/),
    solar: g(/solar (panels|pv)/), age: g(/age restrict/), view: g(/^view: /), fpYN: g(/^fireplace ?y\/?n$/), fpGroup: g(/^fireplace( features)?: /),
    bbq: g(/built-?in (bbq|barbecue)|outdoor kitchen/), outfp: g(/exterior fireplace|fireplace location: patio/),
  };
}

// ---------- 2. Normalize ----------
export function normalize(headers, rows, mapping) {
  const F = flags(headers), flagsOut = [];
  const get = (r, k) => { const m = mapping[k]; if (!m) return ''; if (Array.isArray(m)) return m.map(h => r[h]).filter(v => String(v ?? '').trim()); return r[m] ?? ''; };
  const anyYes = (r, hs, skip = /: (none|no)$|community/i) => hs.some(h => !skip.test(h) && isYes(r[h]));
  const recs = rows.map((r, i) => {
    const o = { _row: i };
    for (const f of FIELDS) {
      let v = get(r, f.key);
      if (f.multi) { const ds = v.map(parseDate).filter(Boolean).sort(); o[f.key] = ds[0] || null; continue; }
      o[f.key] = f.type === 'num' ? num(v) : f.type === 'date' ? parseDate(v) : String(v).trim();
    }
    const st = o.status.toLowerCase();
    o.status_raw = o.status;
    o.status = /^(c|s|closed|sold|settled)/.test(st) ? 'Settled Sale' : /^(a|active)($| )/.test(st) && !/under|contract/.test(st) ? 'Active' : /^(p|u|pending|under|ucb|ccbs|contingent)/.test(st) || /under contract|pending/.test(st) ? 'Pending' : 'Off Market';
    if (o.status !== 'Settled Sale' && o.sold_price && o.close_date && !st) o.status = 'Settled Sale';
    // attached / detached and segment
    const sub = (o.subtype + ' ' + o.attach_raw).toLowerCase();
    o.attach = /attached|\bth\b|town|condo|\bcnd\b|patio home|twin|duplex/.test(sub) && !/detached/.test(o.attach_raw.toLowerCase()) ? 'Attached' : 'Detached';
    // pool, spa, stories, fireplaces
    o.pool = o.pool_raw ? isYes(o.pool_raw) : F.pool.length ? anyYes(r, F.pool) : null;
    o.spa = F.spa.length ? anyYes(r, F.spa, /: (none|no|other)$|community/i) : null;
    if (o.stories === null && F.stories.length) { const h = F.stories.find(h => isYes(r[h])); if (h) o.stories = /three|3/.test(norm(h)) ? 3 : /two|2/.test(norm(h)) ? 2 : /one|1/.test(norm(h)) ? 1 : null; }
    if (o.fireplaces === null) { if (F.fpYN.length) o.fireplaces = isYes(r[F.fpYN[0]]) ? 1 : isNo(r[F.fpYN[0]]) ? 0 : null; else if (F.fpGroup.length) o.fireplaces = anyYes(r, F.fpGroup, /: none$|fire pit|exterior/i) ? 1 : 0; }
    o.basement = o.basement_raw ? isYes(o.basement_raw) : null;
    // baths
    if (o.baths_full === null && o.baths_total !== null) { o.baths_full = Math.floor(o.baths_total); o.baths_half = o.baths_total % 1 ? 1 : 0; }
    // lot
    if (o.lot_sf === null && o.lot_acres !== null) o.lot_sf = Math.round(o.lot_acres * 43560);
    // HOA to monthly
    const fq = o.hoa_freq.toLowerCase(), div = /quarter/.test(fq) ? 3 : /semi/.test(fq) ? 6 : /annual|year/.test(fq) ? 12 : 1;
    o.hoa_monthly = o.hoa_monthly_raw !== null ? o.hoa_monthly_raw : o.hoa_fee !== null ? Math.round(o.hoa_fee / div) : null;
    // rights, distress, new construction
    o.leasehold = F.rights.some(h => /lease ?hold/i.test(r[h] || '') || (/land lease/i.test(h) && isYes(r[h])));
    o.transfer = 'Typically Motivated';
    for (const h of F.distress) { const v = String(r[h] ?? ''), hn = norm(h);
      if ((isYes(v) && /(reo|lender owned|bank owned|hud owned|foreclos)/.test(hn)) || /\b(reo|bank owned|foreclos)/i.test(v)) o.transfer = 'REO Sale';
      else if ((isYes(v) && /short sale/.test(hn)) || /short sale/i.test(v)) { if (o.transfer !== 'REO Sale') o.transfer = 'Short Sale'; }
      else if (isYes(v) && /probate|estate/.test(hn) && o.transfer === 'Typically Motivated') o.transfer = 'Estate Sale';
    }
    o.new_construction = anyYes(r, F.newc) || F.newcCol.some(h => /^new/i.test(r[h] || ''));
    o.solar = anyYes(r, F.solar) || !!o.solar_own;
    o.age_restricted = F.age.length ? F.age.some(h => isYes(r[h])) : null;
    o.view = F.view.filter(h => isYes(r[h]) && !/: none$/i.test(h)).map(h => h.split(': ')[1]).join(', ');
    o.bbq = F.bbq.length ? anyYes(r, F.bbq) : null; o.outdoor_fp = F.outfp.length ? anyYes(r, F.outfp) : null;
    // financing to URAR enumerations
    const fn = o.financing.toLowerCase();
    o.financing = !fn ? '' : /cash/.test(fn) ? 'Cash' : /fha/.test(fn) ? 'FHA' : /\bva\b/.test(fn) ? 'VA' : /usda|farm/.test(fn) ? 'USDA' : /conv/.test(fn) ? 'Conventional' : /private|owner|carry|seller/.test(fn) ? 'Private' : 'Other';
    // concessions: percent-coded values become dollars
    const price = o.sold_price || o.list_price || 0; let c = o.concession_amt; o.concession_pct_coded = false;
    if (c !== null && c > 0) { const pct = o.concession_unit ? /%/.test(o.concession_unit) : (c <= 10 && price > 10000); if (pct) { c = Math.round(price * c / 100); o.concession_pct_coded = true; } }
    o.concession = c === null ? null : c;
    o.builder_key = (o.builder || '').toUpperCase().replace(/[^A-Z ]/g, '').replace(/\b(HOMES?|INC|LLC|COMPANY|CO|COMMUNITIES|OF|ARIZONA|THE|CORP|CORPORATION)\b/g, '').replace(/\s+/g, '').trim();
    o.subdivision_key = (o.subdivision || '').toUpperCase().replace(/\s+/g, ' ').trim();
    for (const k of ['attach_raw', 'pool_raw', 'basement_raw', 'hoa_monthly_raw', 'concession_unit', 'baths_total', 'concession_amt']) delete o[k];
    return o;
  });
  // merge builder spellings that differ by a typo (edit distance <= 2 on keys of 6+ letters)
  const cnt = {}; recs.forEach(r => { if (r.builder_key) cnt[r.builder_key] = (cnt[r.builder_key] || 0) + 1; });
  const keys = Object.keys(cnt).sort((a, b) => cnt[b] - cnt[a]), alias = {};
  keys.forEach((k, i) => { if (alias[k]) return; for (const j of keys.slice(i + 1)) if (!alias[j] && j.length >= 6 && k.length >= 6 && j[0] === k[0] && lev(k, j) <= 1) alias[j] = k; });
  recs.forEach(r => { if (alias[r.builder_key]) r.builder_key = alias[r.builder_key]; });
  const rawNames = new Set(recs.map(r => r.builder).filter(Boolean)).size, mergedNames = new Set(recs.map(r => r.builder_key).filter(Boolean)).size;
  if (rawNames > mergedNames) flagsOut.push({ rawNames, mergedNames });
  return { records: recs, builderMerge: flagsOut[0] || null };
}
function lev(a, b) { if (Math.abs(a.length - b.length) > 2) return 9; let p = Array.from({ length: b.length + 1 }, (_, i) => i); for (let i = 1; i <= a.length; i++) { const c = [i]; for (let j = 1; j <= b.length; j++) c[j] = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); p = c; } return p[b.length]; }

// Apply per-cell edits (overrides) and manual exclusions saved by the user.
export function applyEdits(records, edits = {}) {
  return records.map(r => { const e = edits[r.mls_id || r._row]; if (!e) return r; const o = { ...r, ...(e.values || {}) }; o._edited = Object.keys(e.values || {}); if (e.excluded) o._excluded = true; return o; });
}

// ---------- 3. Transactional cleanup, in order ----------
export const DEFAULT_SETTINGS = { dropLeasehold: true, dropFinancing: [], dropDistressed: true, concessionPct: 100, dateBasis: 'contract', timeAdjust: true, timeOrder: 1, noAdjustDays: 0 };
export function cleanup(records, settings, effectiveDate) {
  const s = { ...DEFAULT_SETTINGS, ...settings }, steps = [], dropped = [];
  let cur = records;
  const step = (name, keep, reason) => { const k = [], before = cur.length; for (const r of cur) { if (keep(r)) k.push(r); else dropped.push({ rec: r, reason: reason(r) }); } cur = k; steps.push({ name, removed: before - k.length, left: k.length }); };
  step('Not a settled sale', r => r.status === 'Settled Sale' && r.sold_price > 0, r => `Listing Status: ${r.status}`);
  step('Removed by appraiser', r => !r._excluded, () => 'Removed by appraiser');
  // exact duplicates: same parcel (or address), same sale date and price
  const seen = new Set();
  step('Duplicate record', r => { const k = (r.apn || r.address) + '|' + r.close_date + '|' + r.sold_price; if (seen.has(k)) return false; seen.add(k); return true; }, () => 'Duplicate of another record (same parcel, date, price)');
  step('Property Rights Appraised', r => !(s.dropLeasehold && r.leasehold), () => 'Leasehold');
  step('Financing Type', r => !s.dropFinancing.includes(r.financing), r => `Financing Type: ${r.financing}`);
  step('Transfer Terms', r => !(s.dropDistressed && (r.transfer === 'REO Sale' || r.transfer === 'Short Sale')), r => `Transfer Terms: ${r.transfer}`);
  // concessions
  let conc = 0;
  cur = cur.map(r => { const d = Math.round((r.concession || 0) * s.concessionPct / 100); if (d) conc++; return { ...r, concession_deducted: d, price_net: r.sold_price - d }; });
  steps.push({ name: 'Sales Concessions', removed: 0, left: cur.length, note: `${conc} sales adjusted at ${s.concessionPct}% of the reported concession` });
  // market conditions
  const time = fitTime(cur, s, effectiveDate);
  cur = cur.map(r => { const f = time.factor(r); return { ...r, time_factor: f, time_date: time.dateOf(r), price_adj: Math.round(r.price_net * f) }; });
  steps.push({ name: 'Market Conditions', removed: 0, left: cur.length, note: time.note });
  return { kept: cur, dropped, steps, time: time.summary };
}

function fitTime(recs, s, effectiveDate) {
  const dateOf = r => (s.dateBasis === 'contract' ? (r.contract_date || r.close_date) : r.close_date);
  const pts = recs.map(r => ({ d: dayNum(dateOf(r)), y: r.price_net, sf: r.gla })).filter(p => p.d !== null && p.y > 0);
  const eff = dayNum(effectiveDate), none = note => ({ factor: () => 1, dateOf, note, summary: { fitted: false, note, points: pts } });
  if (!s.timeAdjust) return none('Time adjustment turned off');
  if (pts.length < 10) return none(`Not adjusted: only ${pts.length} dated sales (10 needed for a trend)`);
  if (eff === null) return none('Not adjusted: no effective date set');
  const d0 = Math.min(...pts.map(p => p.d)), d1 = Math.max(...pts.map(p => p.d)), span = Math.max(1, d1 - d0);
  // trend on price per sq ft when area is known for all sales, otherwise on price
  const useSf = pts.every(p => p.sf > 0), Y = pts.map(p => useSf ? p.y / p.sf : p.y), T = pts.map(p => (p.d - d0) / span);
  const order = Math.min(4, Math.max(1, s.timeOrder | 0)), coef = polyfit(T, Y, order);
  if (!coef) return none('Not adjusted: trend could not be fitted');
  const f = t => coef.reduce((a, c, i) => a + c * Math.pow(t, i), 0);
  const mean = avg(Y), ssT = Y.reduce((a, y) => a + (y - mean) ** 2, 0), ssR = Y.reduce((a, y, i) => a + (y - f(T[i])) ** 2, 0), r2 = ssT ? 1 - ssR / ssT : 0;
  const tEff = Math.min(1, Math.max(0, (eff - d0) / span)), fEff = f(tEff);
  const clamped = eff > d1 + 30 || eff < d0;
  const factor = r => { const d = dayNum(dateOf(r)); if (d === null) return 1; if (Math.abs(eff - d) <= s.noAdjustDays) return 1; const v = f(Math.min(1, Math.max(0, (d - d0) / span))); if (!(v > 0) || !(fEff > 0)) return 1; return Math.min(1.35, Math.max(0.65, fEff / v)); };
  const annual = f(0) > 0 ? ((f(1) / f(0)) ** (365 / span) - 1) * 100 : 0;
  const note = `${order === 1 ? 'Linear' : 'Order-' + order + ' polynomial'} trend on ${useSf ? 'price per sq ft' : 'price'}, ${s.dateBasis === 'contract' ? 'Contract Date' : 'Sale Date'}; ${pts.length} sales; R² ${r2.toFixed(2)}; about ${annual >= 0 ? '+' : ''}${annual.toFixed(1)}% per year${clamped ? '; effective date is outside the sales window, so the trend is held flat past the last sale' : ''}`;
  return { factor, dateOf, note, summary: { fitted: true, note, order, r2, annualPct: annual, useSf, coef, d0, span, points: pts, eff, line: Array.from({ length: 41 }, (_, i) => ({ d: d0 + span * i / 40, y: f(i / 40) })) } };
}
// least squares polynomial via normal equations (t is scaled to 0..1 so this stays well conditioned)
function polyfit(T, Y, k) {
  const n = k + 1, A = Array.from({ length: n }, () => Array(n + 1).fill(0));
  for (let i = 0; i < T.length; i++) for (let r = 0; r < n; r++) { for (let c = 0; c < n; c++) A[r][c] += Math.pow(T[i], r + c); A[r][n] += Y[i] * Math.pow(T[i], r); }
  for (let c = 0; c < n; c++) { let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r; if (Math.abs(A[p][c]) < 1e-12) return null; [A[c], A[p]] = [A[p], A[c]]; for (let r = 0; r < n; r++) if (r !== c) { const m = A[r][c] / A[c][c]; for (let j = c; j <= n; j++) A[r][j] -= m * A[c][j]; } }
  return A.map((r, i) => r[n] / r[i]);
}

// ---------- 4. Data health report ----------
export const TEST_FEATURES = [['gla', 'Finished Area Above Grade'], ['lot_sf', 'Site Size'], ['beds', 'Bedrooms'], ['baths_full', 'Baths - Full'], ['baths_half', 'Baths - Half'], ['stories', 'Levels'], ['year_built', 'Year Built'], ['garage', 'Garage spaces'], ['pool', 'Inground Pool'], ['fireplaces', 'Indoor Fireplace'], ['solar', 'Solar'], ['hoa_monthly', 'Monthly Fee']];
export function summarize(records) {
  const cl = records.filter(r => r.status === 'Settled Sale' && r.sold_price > 0), p = cl.map(r => r.sold_price), d = cl.map(r => r.close_date).filter(Boolean).sort();
  const by = {}; records.forEach(r => by[r.status] = (by[r.status] || 0) + 1);
  return { rows: records.length, byStatus: by, settled: cl.length, oldest: d[0] || null, newest: d[d.length - 1] || null, low: p.length ? Math.min(...p) : null, avg: p.length ? Math.round(avg(p)) : null, high: p.length ? Math.max(...p) : null, median: median(p) };
}
export function health(tier, records, mapping, cleaned, subject, effectiveDate) {
  const out = [], add = (level, title, detail) => out.push({ tier, level, title, detail });
  const cl = records.filter(r => r.status === 'Settled Sale'), n = records.length, kept = cleaned.kept;
  const miss = ['status', 'sold_price', 'close_date', 'gla', 'address'].filter(k => !mapping[k] || (Array.isArray(mapping[k]) && !mapping[k].length));
  if (miss.length) add('error', 'Required columns not found', `No column was matched for: ${miss.map(k => FIELD[k].label).join(', ')}. Set them in the column mapping.`);
  if (n - cl.length) add('info', 'Rows that are not settled sales', `${n - cl.length} of ${n} rows are active, pending, or off market. They stay out of adjustment math and are kept for market context.`);
  const pc = cl.filter(r => r.concession_pct_coded).length; if (pc) add('warn', 'Concessions entered as a percent', `${pc} sales report the concession as a percent of price. They were converted to dollars before deducting.`);
  const wc = cl.filter(r => r.concession > 0); if (cl.length) add('info', 'Sales Concessions', `${wc.length} of ${cl.length} settled sales report concessions${wc.length ? `; median ${(median(wc.map(r => r.concession / r.sold_price)) * 100).toFixed(1)}% of price, highest ${(Math.max(...wc.map(r => r.concession / r.sold_price)) * 100).toFixed(1)}%` : ''}.`);
  const dup = cleaned.dropped.filter(d => /Duplicate/.test(d.reason)).length; if (dup) add('warn', 'Duplicate records removed', `${dup} records repeat another record's parcel, sale date, and price.`);
  const byP = {}; kept.forEach(r => { const k = r.apn || r.address; (byP[k] = byP[k] || []).push(r); });
  const res = Object.values(byP).filter(a => a.length > 1); if (res.length) add('info', 'Resales of the same property', `${res.length} properties sold more than once in this set (for example ${res[0][0].address}: ${[...res[0]].sort((a, b) => (a.close_date || '').localeCompare(b.close_date || '')).map(r => '$' + r.sold_price.toLocaleString() + ' on ' + r.close_date).join(', then ')}). These are kept and are candidate paired sales.`);
  const nc = cl.filter(r => r.new_construction).length; if (cl.length && nc / cl.length > 0.3) add('warn', 'Builder sales dominate', `${nc} of ${cl.length} settled sales are new construction. Price differences may reflect builder options and incentives that MLS does not report.`);
  const ey = effectiveDate ? +effectiveDate.slice(0, 4) : null, fy = ey ? records.filter(r => r.year_built > ey).length : 0; if (fy) add('warn', 'Year Built after the effective date', `${fy} rows show a Year Built later than ${ey}.`);
  const hg = records.filter(r => r.garage !== null && r.garage % 1 !== 0).length; if (hg) add('info', 'Half garage spaces', `${hg} rows report half spaces (2.5, 3.5). UAD 3.6 reports whole Dedicated Parking Spaces and puts the extra area in Vehicle Storage Area (22.13.01).`);
  const dist = cleaned.dropped.filter(d => /Transfer Terms/.test(d.reason)).length; if (dist) add('info', 'REO and short sales removed', `${dist} settled sales were removed under Transfer Terms.`);
  const types = {}; records.forEach(r => { const k = r.attach + (r.subtype ? ' / ' + r.subtype : ''); types[k] = (types[k] || 0) + 1; });
  if (new Set(records.map(r => r.attach)).size > 1) add('warn', 'Attached and detached properties are mixed', Object.entries(types).map(([k, v]) => `${v} ${k}`).join(', ') + '. Consider filtering to the subject\'s type.');
  const ar = records.filter(r => r.age_restricted).length; if (ar && ar < n) add('warn', 'Age-restricted and unrestricted properties are mixed', `${ar} of ${n} rows are age restricted.`);
  if (cleaned.time.fitted && cleaned.time.r2 < 0.1) add('warn', 'Weak market trend', `The time trend explains almost none of the price variation (R² ${cleaned.time.r2.toFixed(2)}, about ${cleaned.time.annualPct.toFixed(1)}% per year). Consider turning the Market Conditions adjustment off for this set, or supporting it another way.`);
  const far = kept.filter(r => r.time_factor && Math.abs(r.time_factor - 1) > 0.15).length; if (far) add('warn', 'Large time adjustments', `${far} sales moved more than 15% for Market Conditions. Check the trend chart.`);
  const noGla = cl.filter(r => !r.gla).length; if (noGla) add('warn', 'Missing Finished Area Above Grade', `${noGla} settled sales have no area.`);
  const noCd = cl.filter(r => !r.contract_date).length; if (cl.length && noCd) add('info', 'Missing Contract Date', `${noCd} of ${cl.length} settled sales have no Contract Date; Sale Date is used for those.`);
  // which features can be tested in this tier
  const variance = TEST_FEATURES.map(([k, label]) => { const c = {}; kept.forEach(r => { const v = r[k]; if (v !== null && v !== undefined && v !== '') c[v] = (c[v] || 0) + 1; }); const vals = Object.keys(c), isNum = ['gla', 'lot_sf', 'year_built', 'hoa_monthly'].includes(k);
    const groups = Object.values(c).filter(x => x >= 3).length, testable = isNum ? vals.length >= 5 : groups >= 2;
    return { key: k, label, distinct: vals.length, testable, note: !vals.length ? 'no data' : vals.length === 1 ? `all ${isNum ? '' : 'sales are '}${fmtVal(k, vals[0])}` : isNum ? `${fmtN(k, Math.min(...vals.map(Number)))} to ${fmtN(k, Math.max(...vals.map(Number)))}` : Object.entries(c).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([v, x]) => `${fmtVal(k, v)}: ${x}`).join(', ') }; });
  // subject fit
  if (subject && kept.length) { for (const [k, label] of [['gla', 'Finished Area Above Grade'], ['lot_sf', 'Site Size'], ['year_built', 'Year Built']]) { const v = num(subject[k]), xs = kept.map(r => r[k]).filter(x => x !== null); if (v !== null && xs.length && (v < Math.min(...xs) || v > Math.max(...xs))) add('warn', `Subject is outside this set on ${label}`, `Subject ${fmtN(k, v)}; set runs ${fmtN(k, Math.min(...xs))} to ${fmtN(k, Math.max(...xs))}.`); } }
  return { flags: out, variance };
}
const fmtN = (k, v) => k === 'year_built' ? String(v) : v.toLocaleString();
const fmtVal = (k, v) => v === 'true' ? 'yes' : v === 'false' ? 'no' : v;

// Subject from an MLS row: same mapping, plus a note on how current the listing is.
export function subjectFromListing(rec, effectiveDate) {
  const s = {}; for (const k of ['address', 'city', 'zip', 'subdivision', 'apn', 'gla', 'lot_sf', 'beds', 'baths_full', 'baths_half', 'stories', 'year_built', 'garage', 'carport', 'pool', 'fireplaces', 'basement', 'hoa_monthly', 'builder', 'model', 'attach', 'solar', 'mls_id', 'list_price', 'list_date', 'new_construction']) s[k] = rec[k] ?? null;
  const current = rec.status === 'Active' || rec.status === 'Pending';
  s.source = current ? 'Current listing' : 'Past listing';
  s.source_note = `${s.source} (MLS # ${rec.mls_id || 'n/a'}, ${rec.status}${rec.list_date ? ', listed ' + rec.list_date : ''}${rec.close_date ? ', sold ' + rec.close_date : ''})`;
  return s;
}
