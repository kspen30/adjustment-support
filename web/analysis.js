// analysis.js: the adjustment methods. Each result is one method run on one dataset for one feature.
// Input sales are already cleaned: price_adj is net of concessions and time-adjusted.

const med = a => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const mean = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : null;
const nv = v => v === true ? 1 : v === false ? 0 : (v === null || v === undefined || v === '' || isNaN(+v)) ? null : +v;

// base: what the realism band is a share of. 'ppu' = median price per unit of the feature, 'price' = median price.
export const FEATURES = [
  { key: 'gla', label: 'Finished Area Above Grade', urar: '22.07.31', unit: 'per sq ft', base: 'ppu', lo: 0, hi: 0.75, minDiff: 50, tol: null, cost: q => new RegExp('finished area above grade, ' + (q || 'Q4'), 'i') },
  { key: 'lot_sf', label: 'Site Size', urar: '22.03.21', unit: 'per sq ft', base: 'ppu', lo: 0, hi: 0.5, minDiff: 500 },
  { key: 'year_built', label: 'Year Built', urar: '22.05.22', unit: 'per year', base: 'price', lo: 0, hi: 0.02, minDiff: 2 },
  { key: 'beds', label: 'Bedrooms', urar: '22.07.27', unit: 'per bedroom', base: 'price', lo: -0.05, hi: 0.1, minDiff: 1 },
  { key: 'baths_full', label: 'Baths - Full', urar: '22.07.29', unit: 'per full bath', base: 'price', lo: 0, hi: 0.1, minDiff: 1, cost: () => /bath - full/i },
  { key: 'baths_half', label: 'Baths - Half', urar: '22.07.29', unit: 'per half bath', base: 'price', lo: 0, hi: 0.06, minDiff: 1, cost: () => /bath - half/i },
  { key: 'garage', label: 'Vehicle Storage (garage)', urar: '22.13.04', unit: 'per garage space', base: 'price', lo: 0, hi: 0.1, minDiff: 0.5, cost: () => /garage space/i },
  { key: 'pool', label: 'Water Features (Inground Pool)', urar: '22.12.11', unit: 'with vs. without', base: 'price', lo: -0.03, hi: 0.15, minDiff: 1, binary: true, cost: () => /inground pool/i },
  { key: 'fireplaces', label: 'Whole Home (Indoor Fireplace)', urar: '22.12.13', unit: 'per fireplace', base: 'price', lo: -0.02, hi: 0.05, minDiff: 1, cost: () => /indoor fireplace/i },
  { key: 'solar', label: 'Energy Efficient and Green Features (Solar)', urar: '22.06.04', unit: 'with vs. without', base: 'price', lo: -0.05, hi: 0.1, minDiff: 1, binary: true },
];
// Optional features the appraiser can switch on.
export const EXTRAS = [
  { key: 'stories', label: 'Levels', urar: '', unit: 'per level', base: 'price', lo: -0.1, hi: 0.1, minDiff: 1 },
  { key: 'carport', label: 'Vehicle Storage (carport)', urar: '22.13.04', unit: 'per carport space', base: 'price', lo: 0, hi: 0.05, minDiff: 1, cost: () => /carport space/i },
  { key: 'spa', label: 'Water Features (Spa)', urar: '22.12.11', unit: 'with vs. without', base: 'price', lo: -0.02, hi: 0.06, minDiff: 1, binary: true, cost: () => /inground spa/i },
  { key: 'bbq', label: 'Outdoor Accessories (Outdoor Kitchen)', urar: '22.12.07', unit: 'with vs. without', base: 'price', lo: -0.02, hi: 0.05, minDiff: 1, binary: true, cost: () => /outdoor kitchen/i },
  { key: 'outdoor_fp', label: 'Outdoor Accessories (Outdoor Fireplace)', urar: '22.12.07', unit: 'with vs. without', base: 'price', lo: -0.02, hi: 0.05, minDiff: 1, binary: true },
  { key: 'basement', label: 'Basement', urar: '', unit: 'with vs. without', base: 'price', lo: -0.05, hi: 0.2, minDiff: 1, binary: true },
  { key: 'hoa_monthly', label: 'Monthly Fee (HOA)', urar: '22.02.05', unit: 'per $1 of monthly fee', base: 'span', lo: -0.3, hi: 0.3, minDiff: 10 },
  { key: 'new_construction', label: 'New construction vs. resale', urar: '', unit: 'new vs. resale', base: 'price', lo: -0.15, hi: 0.15, minDiff: 1, binary: true },
];
export const FAMILIES = ['Paired sales', 'Grouped data', 'Simple regression', 'Multiple regression', 'Sensitivity', 'Depreciated cost', 'Prior choices'];

// Two sales are a pair for `key` when they match on everything here except `key`.
const MATCH = [['gla', (a, b) => Math.abs(a - b) <= 0.05 * Math.max(a, b)], ['lot_sf', (a, b) => Math.abs(a - b) <= 0.15 * Math.max(a, b)], ['year_built', (a, b) => Math.abs(a - b) <= 3], ['beds', (a, b) => a === b], ['baths_full', (a, b) => a === b], ['baths_half', (a, b) => a === b], ['garage', (a, b) => Math.floor(a) === Math.floor(b)], ['pool', (a, b) => a === b], ['stories', (a, b) => a === b], ['attach', (a, b) => a === b], ['solar', (a, b) => a === b]];
const same = (ra, rb, k, fn) => { const a = k === 'attach' ? ra[k] : nv(ra[k]), b = k === 'attach' ? rb[k] : nv(rb[k]); if (a === null || b === null) return a === b; return fn(a, b); };

function olsSlope(X, Y) { const mx = mean(X), my = mean(Y); let sxy = 0, sxx = 0, syy = 0; for (let i = 0; i < X.length; i++) { sxy += (X[i] - mx) * (Y[i] - my); sxx += (X[i] - mx) ** 2; syy += (Y[i] - my) ** 2; } if (!sxx) return null; const b = sxy / sxx; return { b, a: my - b * mx, r2: syy ? (sxy * sxy) / (sxx * syy) : 0 }; }
function theilSen(X, Y) { const s = []; const n = X.length, stride = n > 500 ? Math.ceil(n / 500) : 1; for (let i = 0; i < n; i += stride) for (let j = i + 1; j < n; j++) if (X[j] !== X[i]) s.push((Y[j] - Y[i]) / (X[j] - X[i])); return s.length ? med(s) : null; }
function ladSlope(X, Y) { let o = olsSlope(X, Y); if (!o) return null; let { a, b } = o; for (let it = 0; it < 40; it++) { let sw = 0, swx = 0, swy = 0, swxx = 0, swxy = 0; for (let i = 0; i < X.length; i++) { const w = 1 / Math.max(1, Math.abs(Y[i] - a - b * X[i])); sw += w; swx += w * X[i]; swy += w * Y[i]; swxx += w * X[i] * X[i]; swxy += w * X[i] * Y[i]; } const d = sw * swxx - swx * swx; if (Math.abs(d) < 1e-9) break; const nb = (sw * swxy - swx * swy) / d, na = (swy - nb * swx) / sw; if (Math.abs(nb - b) < 1e-6 * (Math.abs(b) + 1)) { a = na; b = nb; break; } a = na; b = nb; } return b; }
// multiple regression on standardized columns; returns coefficients in original units
function multiOls(cols, Y) {
  const n = Y.length, k = cols.length, mu = cols.map(mean), sd = cols.map((c, j) => Math.sqrt(mean(c.map(v => (v - mu[j]) ** 2))) || 1), my = mean(Y);
  const Z = cols.map((c, j) => c.map(v => (v - mu[j]) / sd[j])), A = Array.from({ length: k }, () => Array(k + 1).fill(0));
  for (let r = 0; r < k; r++) { for (let c = 0; c < k; c++) { let s = 0; for (let i = 0; i < n; i++) s += Z[r][i] * Z[c][i]; A[r][c] = s + (r === c ? 1e-8 : 0); } let s = 0; for (let i = 0; i < n; i++) s += Z[r][i] * (Y[i] - my); A[r][k] = s; }
  for (let c = 0; c < k; c++) { let p = c; for (let r = c + 1; r < k; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r; if (Math.abs(A[p][c]) < 1e-9) return null; [A[c], A[p]] = [A[p], A[c]]; for (let r = 0; r < k; r++) if (r !== c) { const m = A[r][c] / A[c][c]; for (let j = c; j <= k; j++) A[r][j] -= m * A[c][j]; } }
  const bz = A.map((r, i) => r[k] / r[i]); let ssr = 0, sst = 0; for (let i = 0; i < n; i++) { let f = my; for (let j = 0; j < k; j++) f += bz[j] * Z[j][i]; ssr += (Y[i] - f) ** 2; sst += (Y[i] - my) ** 2; }
  const coef = bz.map((b, j) => b / sd[j]); return { coef, intercept: my - coef.reduce((a, c, j) => a + c * mu[j], 0), r2: sst ? 1 - ssr / sst : 0 };
}

export function analyze(tiers, subject, costs, prior, feats = FEATURES) {
  // tiers: [{key,label,sales}] ; returns { [featureKey]: { feature, results[], band, tested } }
  const out = {};
  // one multiple regression per dataset, shared by all features
  const multi = {};
  for (const t of tiers) {
    const use = feats.filter(f => new Set(t.sales.map(r => nv(r[f.key])).filter(v => v !== null)).size > 1 && (!f.binary || t.sales.filter(r => nv(r[f.key]) === 1).length >= 3));
    const rows = t.sales.filter(r => use.every(f => nv(r[f.key]) !== null));
    if (use.length && rows.length >= Math.max(20, 6 * use.length)) { const m = multiOls(use.map(f => rows.map(r => nv(r[f.key]))), rows.map(r => r.price_adj)); if (m) multi[t.key] = { ...m, keys: use.map(f => f.key), n: rows.length }; }
    else multi[t.key] = { fail: use.length ? `not enough sales (${rows.length}) for ${use.length} features` : 'no feature varies' };
  }
  for (const f of feats) {
    const det = {}, results = [], add = (family, method, tier, value, n, note, reason) => results.push({ id: `${f.key}|${method}|${tier ? tier.key : 'none'}`, family, method, tier: tier ? tier.key : 'none', tierLabel: tier ? tier.label : '', value: value === null || value === undefined || !isFinite(value) ? null : value, n, note: note || '', reason: reason || '' });
    let bandBase = null;
    for (const t of tiers) {
      const S = t.sales.filter(r => nv(r[f.key]) !== null && r.price_adj > 0), X = S.map(r => nv(r[f.key])), Y0 = S.map(r => r.price_adj);
      const distinct = new Set(X).size, n = S.length;
      if (bandBase === null || t.key === 'neighborhood') { const b = f.base === 'ppu' ? med(S.filter(r => nv(r[f.key]) > 0).map(r => r.price_adj / nv(r[f.key]))) : f.base === 'span' ? (distinct > 1 ? med(Y0) / (Math.max(...X) - Math.min(...X)) : null) : med(Y0); if (b && isFinite(b)) bandBase = b; }
      if (n < 3 || distinct < 2) { const why = n < 3 ? 'not enough sales' : `all ${n} sales have the same value`; for (const [fam, m] of [['Paired sales', 'Paired sales (median)'], ['Grouped data', 'Grouped data (median)'], ['Simple regression', 'OLS'], ['Multiple regression', 'Multiple regression'], ['Sensitivity', 'Sensitivity']]) add(fam, m, t, null, n, '', why); continue; }
      // size control: for every feature except area, first take out the area effect using this dataset's own $/sq ft
      let Y = Y0, ctl = '', ctlv = null, sens = null, olsd = null;
      if (f.key !== 'gla') { const G = S.map(r => nv(r.gla)); if (G.every(g => g > 0) && new Set(G).size > 3) { const o = olsSlope(G, Y0); if (o && o.b > 0) { const mg = med(G); Y = Y0.map((y, i) => y - o.b * (G[i] - mg)); ctlv = { b: o.b, mg }; ctl = `net of size at $${o.b.toFixed(0)}/sq ft`; } } }
      // paired sales
      const diffs = [], pairs = [], minDiff = f.base === 'span' ? (Math.max(...X) - Math.min(...X)) * 0.05 : f.minDiff; let checked = 0;
      for (let i = 0; i < n && checked < 400000; i++) for (let j = i + 1; j < n; j++) { checked++; const dx = X[j] - X[i]; if (Math.abs(dx) < minDiff) continue; if (MATCH.every(([k, fn]) => k === f.key || same(S[i], S[j], k, fn))) { diffs.push((Y0[j] - Y0[i]) / dx); if (pairs.length < 5000) pairs.push([i, j]); } }
      if (diffs.length >= 3) { add('Paired sales', 'Paired sales (median)', t, med(diffs), diffs.length, `${diffs.length} pairs matched on all other features`); add('Paired sales', 'Paired sales (average)', t, mean(diffs), diffs.length, `${diffs.length} pairs matched on all other features`); }
      else add('Paired sales', 'Paired sales (median)', t, null, diffs.length, '', `not enough pairs (${diffs.length} found, 3 needed)`);
      // grouped data
      const cut = f.binary ? 0.5 : med(X), lo = [], hi = []; S.forEach((r, i) => (X[i] > cut ? hi : lo).push(i));
      if (lo.length >= 3 && hi.length >= 3) { for (const [nm, fn] of [['median', med], ['average', mean]]) { const dx = fn(hi.map(i => X[i])) - fn(lo.map(i => X[i])); add('Grouped data', `Grouped data (${nm})`, t, dx ? (fn(hi.map(i => Y[i])) - fn(lo.map(i => Y[i]))) / dx : null, n, `${hi.length} higher vs ${lo.length} lower${ctl ? '; ' + ctl : ''}`, dx ? '' : 'groups do not differ'); } }
      else add('Grouped data', 'Grouped data (median)', t, null, n, '', `not enough sales in each group (${hi.length} and ${lo.length})`);
      // simple regressions
      const cnt = {}; X.forEach(v => cnt[v] = (cnt[v] || 0) + 1); const differ = n - Math.max(...Object.values(cnt));
      if (n >= 8 && differ >= 3) { const o = olsSlope(X, Y); olsd = o; add('Simple regression', 'OLS', t, o && o.b, n, `R² ${o ? o.r2.toFixed(2) : 'n/a'}${ctl ? '; ' + ctl : ''}`); if (!f.binary && distinct >= 3) { add('Simple regression', 'Theil-Sen', t, theilSen(X, Y), n, ctl); add('Simple regression', 'Least absolute deviation', t, ladSlope(X, Y), n, ctl); } }
      else add('Simple regression', 'OLS', t, null, n, '', n < 8 ? `not enough sales (${n}, 8 needed)` : `only ${differ} sales differ from the rest`);
      // multiple regression
      const m = multi[t.key], mi = m && m.keys ? m.keys.indexOf(f.key) : -1;
      if (mi >= 0) add('Multiple regression', 'Multiple regression', t, m.coef[mi], m.n, `controls for ${m.keys.length - 1} other features together; R² ${m.r2.toFixed(2)}`); else add('Multiple regression', 'Multiple regression', t, null, n, '', m && m.fail ? m.fail : 'feature does not vary enough here');
      // sensitivity: the adjustment that leaves adjusted prices tightest (middle 90% of sales)
      if (n >= 8 && bandBase) { const a0 = f.lo * bandBase, a1 = f.hi * bandBase, xr = med(X); let best = null; const grid = []; sens = { grid, xr }; for (let s = 0; s <= 80; s++) { const a = a0 + (a1 - a0) * s / 80, adj = Y.map((y, i) => y - a * (X[i] - xr)).sort((p, q) => p - q), k = Math.floor(adj.length * 0.05), tr = adj.slice(k, adj.length - k), mu = mean(tr), cv = Math.sqrt(mean(tr.map(v => (v - mu) ** 2))) / mu; grid.push([a, cv]); if (!best || cv < best.cv) best = { a, cv, s }; }
        add('Sensitivity', 'Sensitivity', t, best.a, n, `tightest adjusted prices (spread ${(best.cv * 100).toFixed(1)}%)${ctl ? '; ' + ctl : ''}`, best.s === 0 || best.s === 80 ? 'no best value inside the realistic range' : ''); }
      else add('Sensitivity', 'Sensitivity', t, null, n, '', `not enough sales (${n}, 8 needed)`);
      det[t.key] = { S, X, Y0, Y, ctl: ctlv, pairs, cut, lo, hi, ols: olsd, sens };
    }
    // depreciated cost
    const item = f.cost && (costs || []).find(c => f.cost(subject && subject.quality).test(c.item || '') && c.amount > 0);
    if (item) { const ea = nv(subject && subject.effective_age), el = nv(subject && subject.economic_life), dep = ea !== null && el > 0 ? Math.min(1, ea / el) : null; add('Depreciated cost', 'Depreciated cost', null, item.amount * (1 - (dep || 0)), null, `${item.item}: $${item.amount.toLocaleString()} new${dep !== null ? `, less ${(dep * 100).toFixed(0)}% depreciation (effective age ${ea} of ${el} years)` : ', no depreciation taken (enter Effective Age and Economic Life on the subject)'}${item.source ? '; source: ' + item.source : ''}${item.as_of ? ', ' + item.as_of : ''}`); }
    else if (f.cost) add('Depreciated cost', 'Depreciated cost', null, null, null, '', 'no amount in the cost table for this item');
    // prior choices by this team
    const pc = (prior || []).map(p => p[f.key]).filter(v => v !== null && v !== undefined && isFinite(v));
    if (pc.length) { add('Prior choices', 'Prior choices (median)', null, med(pc), pc.length, `${pc.length} earlier sessions`); if (pc.length > 1) add('Prior choices', 'Prior choices (average)', null, mean(pc), pc.length, `${pc.length} earlier sessions`); }
    // realism band
    const band = bandBase ? [f.lo * bandBase, f.hi * bandBase] : null;
    for (const r of results) if (r.value !== null && !r.reason && band && r.family !== 'Depreciated cost' && r.family !== 'Prior choices' && (r.value < band[0] || r.value > band[1])) r.reason = r.value < band[0] ? (band[0] === 0 ? 'negative result: no positive support from this method' : 'below the realistic range') : 'above the realistic range';
    out[f.key] = { feature: f, results, band, det, multi, tested: results.some(r => r.value !== null && r.tier !== 'none') };
  }
  return out;
}
const wt = r => r.n === null || r.n === undefined ? 1 : 1 + Math.log10(1 + r.n);
// Where results cluster: a smoothed, support-weighted density over [x0, x1], scaled 0..1.
export function density(ok, x0, x1, bins = 60) {
  const h = (x1 - x0) / 12 || 1, d = Array.from({ length: bins }, (_, i) => { const x = x0 + (x1 - x0) * (i + 0.5) / bins; return ok.reduce((s, r) => s + wt(r) * Math.exp(-0.5 * ((x - r.value) / h) ** 2), 0); }), mx = Math.max(...d, 1e-12);
  return d.map(v => v / mx);
}
export function summary(results, excluded = {}, clip = null) {
  const inClip = r => !clip || ((clip.lo === null || clip.lo === undefined || r.value >= clip.lo) && (clip.hi === null || clip.hi === undefined || r.value <= clip.hi));
  const cand = results.filter(r => r.value !== null && !r.reason && !excluded[r.id]), ok = cand.filter(inClip), v = ok.map(r => r.value);
  const low = v.length ? Math.min(...v) : null, high = v.length ? Math.max(...v) : null;
  let peak = null; if (v.length >= 3 && high > low) { const d = density(ok, low, high, 100); peak = low + (high - low) * (d.indexOf(Math.max(...d)) + 0.5) / 100; }
  return { ok, cand, clipped: cand.length - ok.length, used: ok.length, total: results.filter(r => r.value !== null).length, low, high, median: med(v), peak, fullLow: cand.length ? Math.min(...cand.map(r => r.value)) : null, fullHigh: cand.length ? Math.max(...cand.map(r => r.value)) : null, inClip };
}
