// export.js: turns the chosen adjustments into what goes in the report:
// commentary text, a PDF support document, and one image exhibit per feature.
import * as A from './analysis.js';

const money = v => '$' + Math.round(v).toLocaleString();
const us = d => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(d || ''); return m ? `${m[2]}/${m[3]}/${m[1]}` : (d || ''); };
const TIER_LABEL = { comps: 'Comps', competing: 'Competing', neighborhood: 'Neighborhood' };

// Features that go in the export: those marked Done, or if none are, every feature with an adjustment entered.
export function included(session, res, feats = A.FEATURES) {
  const has = f => { const c = session.chosen[f.key]; return c && c.value !== null && c.value !== undefined && isFinite(c.value); };
  feats = feats.filter(f => res[f.key]); const done = feats.filter(f => has(f) && session.chosen[f.key].done);
  return (done.length ? done : feats.filter(has)).map(f => ({ f, r: res[f.key], ch: session.chosen[f.key], sm: A.summary(res[f.key].results, session.excludedResults, (session.clip || {})[f.key]) }));
}

export function commentary(session, data, items, fmtAdj) {
  const s = session.settings, tiers = Object.keys(TIER_LABEL).filter(t => data[t]);
  const sets = tiers.map(t => { const m = data[t].summary, k = data[t].cleaned.kept.length; return `${TIER_LABEL[t]} (${k} settled sales used of ${m.rows} records, sold ${us(m.oldest)} to ${us(m.newest)})`; });
  const fams = [...new Set(items.flatMap(i => i.sm.ok.map(x => x.family)))].map(x => x.toLowerCase());
  const timed = tiers.filter(t => data[t].cleaned.time.fitted).map(t => TIER_LABEL[t]);
  const anyClip = items.some(i => i.sm.clipped);
  const p = [];
  p.push(`Adjustments were derived from market data as of the effective date of ${us(session.effective_date)}, using ${sets.join('; ')}. The smaller sets are drawn from within the larger. Before analysis, ${[s.dropLeasehold ? 'Leasehold transfers were removed' : '', s.dropFinancing.length ? 'sales with ' + s.dropFinancing.join(', ') + ' financing were removed' : '', s.dropDistressed ? 'REO Sales and Short Sales were removed' : '', s.concessionPct > 0 ? `reported Sales Concessions were deducted at ${s.concessionPct}%` : '', s.timeAdjust && timed.length ? `prices were adjusted for market conditions to the effective date from the ${s.dateBasis === 'contract' ? 'Contract Date' : 'Sale Date'}` : 'no adjustment for market conditions was applied'].filter(Boolean).join(', ')}.`);
  if (fams.length) p.push(`Each feature was tested by ${fams.join(', ')} on each dataset where the sales differed on it. Results outside a realistic range${anyClip ? ', outlying results outside the range the appraiser judged credible,' : ''} and results resting on too few sales or pairs were given no weight.`);
  const lines = items.map(({ f, ch, sm }) => ch.value === 0
    ? `${f.label}: $0. ${sm.used ? `Results given weight ranged from ${fmtAdj(f, sm.low)} to ${fmtAdj(f, sm.high)} (${sm.used} analyses); the` : 'The'} difference was considered and no adjustment is supported.`
    : `${f.label}: ${fmtAdj(f, ch.value)} ${f.unit}. ${sm.used ? `Results given weight ranged from ${fmtAdj(f, sm.low)} to ${fmtAdj(f, sm.high)}, midpoint ${fmtAdj(f, sm.median)} (${sm.used} analyses).` : 'The market data could not isolate this feature; the adjustment rests on other support in the workfile.'}${sm.used && (ch.value < sm.low || ch.value > sm.high) ? ' The selected figure is outside that range by the appraiser\'s judgment.' : ''}`);
  p.push(lines.join('\n'));
  if (session.extra_comments) p.push(session.extra_comments.trim());
  p.push('Results for every method and dataset, including those given no weight and why, are retained in the workfile.');
  return p.join('\n\n');
}

// ----- image exhibits -----
const xml = v => String(v ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
function inlineStyles(svg) { for (const el of svg.querySelectorAll('*')) { const cs = getComputedStyle(el); for (const p of ['fill', 'stroke', 'stroke-width', 'stroke-dasharray', 'stroke-linecap', 'font-size', 'opacity']) { const v = cs.getPropertyValue(p); if (v && v !== 'none' || p === 'fill') el.setAttribute(p, v); } if (el.tagName === 'text') el.setAttribute('font-family', 'Arial, Helvetica, sans-serif'); el.removeAttribute('class'); } for (const t of svg.querySelectorAll('title')) t.remove(); }
export function exhibitSvg(item, session, h) {
  const { f, r, ch, sm } = item, W = 640; let inner = '', ih = 0;
  if (sm.used) { const box = document.createElement('div'); box.style.cssText = 'position:absolute;left:-9999px;top:0;width:560px'; box.innerHTML = h.dotplot(f, r, sm, ch); document.body.appendChild(box); const svg = box.querySelector('svg'); inlineStyles(svg); ih = +svg.getAttribute('viewBox').split(' ')[3]; inner = svg.innerHTML; box.remove(); }
  const sv = session.subject[f.key], subj = sv === null || sv === undefined || sv === '' ? '' : ` · Subject: ${sv === true ? 'Yes' : sv === false ? 'No' : sv}`;
  const tiers = [...new Set(sm.ok.map(x => x.tier))], y0 = 78, H = y0 + ih + 92;
  const legend = tiers.map((t, i) => `<g transform="translate(${40 + i * 150},${y0 + ih + 14})">${t === 'none' ? '<rect x="-4" y="-4" width="8" height="8" transform="rotate(45)" fill="#666"/>' : `<circle r="5" fill="${h.TCOL[t]}"/>`}<text x="10" y="4" font-size="11" fill="#1c2420" font-family="Arial">${t === 'none' ? 'Cost or prior choices' : TIER_LABEL[t]}</text></g>`).join('');
  return { W, H, svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><rect width="${W}" height="${H}" fill="#fff"/><rect width="${W}" height="6" fill="#1f5c46"/>
  <text x="24" y="36" font-size="18" font-weight="700" fill="#1c2420" font-family="Arial">${xml(f.label)}: ${xml(h.fmtAdj(f, ch.value))} ${xml(f.unit)}</text>
  <text x="24" y="56" font-size="11" fill="#5f6b64" font-family="Arial">${xml(session.subject.address || session.name)} · Effective ${xml(us(session.effective_date))} ${f.urar ? ' · URAR ' + f.urar : ''}${xml(subj)}</text>
  <g transform="translate(40,${y0})">${inner}</g>${legend}
  <text x="24" y="${H - 38}" font-size="12" fill="#1c2420" font-family="Arial">${sm.used ? `Range of results given weight: ${xml(h.fmtAdj(f, sm.low))} to ${xml(h.fmtAdj(f, sm.high))} · midpoint ${xml(h.fmtAdj(f, sm.median))} · ${sm.used} of ${r.results.length} analyses` : 'The market data could not isolate this feature.'}</text>
  <text x="24" y="${H - 18}" font-size="10" fill="#5f6b64" font-family="Arial">Each mark is one method on one dataset. The heavy vertical line is the selected adjustment.</text></svg>` };
}
export function svgToPng({ svg, W, H }, scale = 2) {
  return new Promise((res, rej) => { const img = new Image(); img.onload = () => { const c = document.createElement('canvas'); c.width = W * scale; c.height = H * scale; const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height); res(c.toDataURL('image/png')); }; img.onerror = () => rej(new Error('Could not draw the chart image')); img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg); });
}
const safeName = s => String(s || 'subject').replace(/[^A-Za-z0-9 _-]/g, '').trim().replace(/\s+/g, '_').slice(0, 60) || 'subject';
const b64bytes = url => Uint8Array.from(atob(url.split(',')[1]), c => c.charCodeAt(0));

export async function buildZip(session, items, h) {
  const zip = new window.JSZip(); let i = 1;
  for (const it of items) zip.file(`${String(i++).padStart(2, '0')}_${safeName(it.f.label)}.png`, b64bytes(await svgToPng(exhibitSvg(it, session, h))));
  return { filename: `Adjustment_Exhibits_${safeName(session.subject.address || session.name)}.zip`, blob: await zip.generateAsync({ type: 'blob' }) };
}

export async function buildPdf(session, data, items, text, h) {
  const { jsPDF } = window.jspdf, doc = new jsPDF({ unit: 'pt', format: 'letter' }), PW = 612, M = 44, green = [31, 92, 70];
  const tiers = Object.keys(TIER_LABEL).filter(t => data[t]);
  const head = () => { doc.setFillColor(...green); doc.rect(0, 0, PW, 8, 'F'); };
  const foot = () => { const n = doc.getNumberOfPages(); for (let i = 1; i <= n; i++) { doc.setPage(i); doc.setFontSize(8); doc.setTextColor(110); doc.text(`Adjustment Support · ${session.subject.address || session.name} · Effective ${us(session.effective_date)}`, M, 770); doc.text(`Page ${i} of ${n}`, PW - M, 770, { align: 'right' }); } };
  head(); doc.setTextColor(28, 36, 32); doc.setFont('helvetica', 'bold'); doc.setFontSize(20); doc.text('Adjustment Support', M, 52);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(11); doc.text(`${session.subject.address || session.name}${session.subject.city ? ', ' + session.subject.city : ''}`, M, 72); doc.setFontSize(9); doc.setTextColor(95); doc.text(`Effective Date of Appraisal: ${us(session.effective_date)}     Prepared: ${us(new Date().toISOString())}`, M, 87);
  const tbl = (opts) => { doc.autoTable({ margin: { left: M, right: M }, styles: { fontSize: 8.5, cellPadding: 4, textColor: [28, 36, 32] }, headStyles: { fillColor: green, textColor: 255 }, alternateRowStyles: { fillColor: [246, 245, 240] }, didDrawPage: head, ...opts }); return doc.lastAutoTable.finalY; };
  let y = tbl({ startY: 102, head: [['Feature', 'URAR row', 'Adjustment', 'Range of results given weight', 'Midpoint', 'Analyses']], body: items.map(({ f, r, ch, sm }) => [f.label, f.urar, `${h.fmtAdj(f, ch.value)} ${f.unit}`, sm.used ? `${h.fmtAdj(f, sm.low)} to ${h.fmtAdj(f, sm.high)}` : 'not testable', sm.used ? h.fmtAdj(f, sm.median) : '', `${sm.used} of ${r.results.length}`]) });
  y = tbl({ startY: y + 14, head: [['Dataset', 'Records', 'Settled sales', 'Used after cleanup', 'Oldest sale', 'Newest sale', 'Low', 'Average', 'High']], body: tiers.map(t => { const m = data[t].summary; return [TIER_LABEL[t], m.rows, m.settled, data[t].cleaned.kept.length, us(m.oldest), us(m.newest), money(m.low), money(m.avg), money(m.high)]; }) });
  doc.setFont('helvetica', 'bold'); doc.setFontSize(12); doc.setTextColor(28, 36, 32); y += 26; if (y > 700) { doc.addPage(); head(); y = 50; } doc.text('Commentary', M, y); y += 14;
  doc.setFont('helvetica', 'normal'); doc.setFontSize(9.5);
  for (const line of doc.splitTextToSize(text, PW - 2 * M)) { if (y > 745) { doc.addPage(); head(); y = 50; } doc.text(line, M, y); y += 12.5; }
  for (const it of items) {
    doc.addPage(); head(); const ex = exhibitSvg(it, session, h), png = await svgToPng(ex), w = PW - 2 * M, hh = w * ex.H / ex.W; doc.addImage(png, 'PNG', M, 28, w, hh, undefined, 'FAST');
    tbl({ startY: 28 + hh + 10, head: [['Method', 'Dataset', 'Result', 'Basis, or why it was given no weight']], columnStyles: { 2: { halign: 'right' }, 3: { cellWidth: 250 } }, body: it.r.results.map(x => [x.method, x.tier === 'none' ? '' : TIER_LABEL[x.tier], h.fmtAdj(it.f, x.value), x.reason ? 'No weight: ' + x.reason : session.excludedResults[x.id] ? 'No weight: removed by the appraiser' : x.value !== null && !it.sm.inClip(x) ? 'No weight: outside the range set by the appraiser' : x.note.replace(/R²/g, 'R-squared')]) });
  }
  doc.addPage(); head(); doc.setFont('helvetica', 'bold'); doc.setFontSize(12); doc.setTextColor(28, 36, 32); doc.text('Settings and cleanup', M, 50);
  y = 60; for (const t of tiers) y = tbl({ startY: y + 8, head: [[`${TIER_LABEL[t]}: ${(session.datasets[t] || {}).filename || ''}`, 'Removed', 'Left']], body: data[t].cleaned.steps.map(s => [s.name + (s.note ? ' (' + s.note.replace(/R²/g, 'R-squared') + ')' : ''), s.removed || '', s.left]), columnStyles: { 0: { cellWidth: 400 } } });
  foot();
  return { filename: `Adjustment_Support_${safeName(session.subject.address || session.name)}.pdf`, blob: doc.output('blob') };
}

// The one for the report: selected adjustments, the result of each method behind them, and the explanation.
export async function buildSummaryPdf(session, data, items, text, h) {
  const { jsPDF } = window.jspdf, doc = new jsPDF({ unit: 'pt', format: 'letter' }), PW = 612, M = 40, green = [31, 92, 70];
  const head = () => { doc.setFillColor(...green); doc.rect(0, 0, PW, 8, 'F'); };
  head(); doc.setTextColor(28, 36, 32); doc.setFont('helvetica', 'bold'); doc.setFontSize(17); doc.text('Adjustment Support', M, 44);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(10); doc.text(`${session.subject.address || session.name}${session.subject.city ? ', ' + session.subject.city : ''}`, M, 60); doc.setFontSize(8.5); doc.setTextColor(95); doc.text(`Effective Date of Appraisal: ${us(session.effective_date)}     Prepared: ${us(new Date().toISOString())}`, PW - M, 60, { align: 'right' });
  const tbl = (opts) => { doc.autoTable({ margin: { left: M, right: M, bottom: 40 }, styles: { fontSize: 7.5, cellPadding: 3, textColor: [28, 36, 32], overflow: 'linebreak' }, headStyles: { fillColor: green, textColor: 255, fontSize: 7.5 }, alternateRowStyles: { fillColor: [246, 245, 240] }, didDrawPage: head, ...opts }); return doc.lastAutoTable.finalY; };
  const fam = (it, name) => { const v = it.sm.ok.filter(x => x.family === name).map(x => x.value); if (!v.length) return '-'; const lo = Math.min(...v), hi = Math.max(...v); return v.length === 1 || h.fmtAdj(it.f, lo) === h.fmtAdj(it.f, hi) ? h.fmtAdj(it.f, lo) : `${h.fmtAdj(it.f, lo)} to ${h.fmtAdj(it.f, hi)}`; };
  const shown = A.FAMILIES.filter(n => items.some(it => it.sm.ok.some(x => x.family === n)));
  let y = tbl({ startY: 72, head: [['Feature', 'URAR row', 'Selected adjustment', 'Range given weight', 'Midpoint', 'Analyses']], columnStyles: { 2: { fontStyle: 'bold' } }, body: items.map(({ f, r, ch, sm }) => [f.label, f.urar || '', `${h.fmtAdj(f, ch.value)} ${f.unit}`, sm.used ? `${h.fmtAdj(f, sm.low)} to ${h.fmtAdj(f, sm.high)}` : 'not testable', sm.used ? h.fmtAdj(f, sm.median) : '', `${sm.used} of ${r.results.length}`]) });
  doc.setFont('helvetica', 'bold'); doc.setFontSize(9.5); doc.setTextColor(28, 36, 32); doc.text('How each adjustment was derived: results given weight, by method (lowest to highest across the datasets)', M, y + 18);
  y = tbl({ startY: y + 24, head: [['Feature', ...shown, 'Selected']], columnStyles: { [shown.length + 1]: { fontStyle: 'bold' } }, body: items.map(it => [it.f.label, ...shown.map(n => fam(it, n)), h.fmtAdj(it.f, it.ch.value)]) });
  doc.setFont('helvetica', 'bold'); doc.setFontSize(9.5); y += 18; if (y > 700) { doc.addPage(); head(); y = 40; } doc.text('Explanation', M, y); y += 12;
  doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5);
  for (const line of doc.splitTextToSize(text, PW - 2 * M)) { if (y > 752) { doc.addPage(); head(); y = 40; } doc.text(line, M, y); y += line ? 11 : 6; }
  const n = doc.getNumberOfPages(); for (let i = 1; i <= n; i++) { doc.setPage(i); doc.setFontSize(7.5); doc.setTextColor(110); doc.text(`Adjustment Support · ${session.subject.address || session.name} · Effective ${us(session.effective_date)}`, M, 776); doc.text(`Page ${i} of ${n}`, PW - M, 776, { align: 'right' }); }
  return { filename: `Adjustment_Summary_${safeName(session.subject.address || session.name)}.pdf`, blob: doc.output('blob') };
}

// The workfile: every sale used, every sale left out and why, and the working behind each method,
// laid out so the results can be recreated by hand or checked with Excel's own functions.
export function buildWorkbook(session, data, res, feats, h) {
  const XL = window.XLSX, wb = XL.utils.book_new(), tiers = Object.keys(TIER_LABEL).filter(t => data[t]), col = i => XL.utils.encode_col(i);
  const sheet = (name, rows, widths) => { const ws = XL.utils.aoa_to_sheet(rows); ws['!cols'] = (widths || []).map(w => ({ wch: w })); XL.utils.book_append_sheet(wb, ws, name); };
  const F = (f, v) => ({ t: 'n', f, v: v ?? 0 }), fv = v => v === true ? 1 : v === false ? 0 : (v === null || v === undefined || v === '' ? null : v), s = session.settings;
  const sums = feats.filter(f => res[f.key]).map(f => ({ f, r: res[f.key], ch: session.chosen[f.key] || {}, clip: (session.clip || {})[f.key], sm: A.summary(res[f.key].results, session.excludedResults, (session.clip || {})[f.key]) }));
  // size control per dataset (same for every feature except area)
  const ctl = {}; for (const { r } of sums) for (const t of tiers) if (r.det[t] && r.det[t].ctl) ctl[t] = r.det[t].ctl;
  // --- Sales used ---
  const fixed = ['Dataset', 'MLS #', 'Address', 'Subdivision', 'Model', 'Sale Date', 'Contract Date', 'Sale Price', 'Concessions deducted', 'Net price', 'Date used for trend', 'Time factor', 'Adjusted price', 'Price net of size'], fcol = {}, glaCol = col(fixed.length + Math.max(0, feats.findIndex(f => f.key === 'gla')));
  feats.forEach((f, i) => fcol[f.key] = col(fixed.length + i));
  const used = [[...fixed, ...feats.map(f => f.label)]], rowOf = new Map(), range = {};
  for (const t of tiers) { const start = used.length + 1; for (const r of data[t].cleaned.kept) { const n = used.length + 1; rowOf.set(r, n);
      used.push([TIER_LABEL[t], r.mls_id, r.address, r.subdivision, r.model, us(r.close_date), us(r.contract_date), r.sold_price, r.concession_deducted || 0, F(`H${n}-I${n}`, r.price_net), us(r.time_date), +r.time_factor.toFixed(5), F(`ROUND(J${n}*L${n},0)`, r.price_adj), ctl[t] && r.gla > 0 ? F(`M${n}-${ctl[t].b.toFixed(4)}*(${glaCol}${n}-${ctl[t].mg})`, r.price_adj - ctl[t].b * (r.gla - ctl[t].mg)) : F(`M${n}`, r.price_adj), ...feats.map(f => fv(r[f.key]))]); }
    range[t] = [start, used.length]; }
  // --- Summary ---
  const sumRows = [['Adjustment Support workfile'], ['Subject', `${session.subject.address || session.name}${session.subject.city ? ', ' + session.subject.city : ''}`], ['Effective Date of Appraisal', us(session.effective_date)], ['Prepared', us(new Date().toISOString())], [],
    ['Cleanup rules, in order'], ['Property Rights Appraised', s.dropLeasehold ? 'Leasehold removed' : 'All kept'], ['Financing Type removed', s.dropFinancing.join(', ') || 'None'], ['Transfer Terms', s.dropDistressed ? 'REO Sale and Short Sale removed' : 'All kept'], ['Sales Concessions', `${s.concessionPct}% of the reported amount deducted from Sale Price`], ['Market Conditions', s.timeAdjust ? `Adjusted to the effective date from the ${s.dateBasis === 'contract' ? 'Contract Date' : 'Sale Date'}; no adjustment within ${s.noAdjustDays} days` : 'Not adjusted'], [],
    ['Dataset', 'File', 'Records', 'Settled sales', 'Used after cleanup', 'Time trend', 'Size control: $ per sq ft', 'Size control: reference sq ft'], ...tiers.map(t => [TIER_LABEL[t], (session.datasets[t] || {}).filename || '', data[t].summary.rows, data[t].summary.settled, data[t].cleaned.kept.length, data[t].cleaned.time.note, ctl[t] ? +ctl[t].b.toFixed(4) : 'not applied', ctl[t] ? ctl[t].mg : '']), [],
    ['Feature', 'URAR row', 'Selected adjustment', 'Unit', 'Low of results given weight', 'High of results given weight', 'Midpoint', 'Analyses given weight', 'Analyses run', 'Your low limit', 'Your high limit', 'Realistic range low', 'Realistic range high'],
    ...sums.map(({ f, r, ch, clip, sm }) => [f.label, f.urar || '', ch.value ?? '', f.unit, sm.low, sm.high, sm.median, sm.used, r.results.length, clip ? clip.lo : '', clip ? clip.hi : '', r.band ? r.band[0] : '', r.band ? r.band[1] : ''])];
  sheet('Summary', sumRows, [34, 34, 18, 20, 22, 60, 22, 22, 14, 14, 14, 18, 18]);
  // --- Methods ---
  sheet('Methods', [['How each number is produced'], [],
    ['Prices', 'Every method starts from the Adjusted price on the Sales used sheet: Sale Price, less Sales Concessions deducted, times the Time factor.'],
    ['Time factor', 'A trend of price (per sq ft when area is known for every sale) is fitted to each dataset over time. Time factor = trend value at the effective date / trend value at the sale\'s date. See the Time trend sheet for the equation.'],
    ['Price net of size', 'For every feature except Finished Area Above Grade, the area effect is taken out first: Adjusted price - (size control $ per sq ft) x (sale\'s area - reference sq ft). The size control is that dataset\'s own simple regression of Adjusted price on area. Both constants are on the Summary sheet.'],
    ['Paired sales', 'Two sales in the same dataset form a pair when they differ on the feature and match on every other feature: area within 5%, site within 15%, year built within 3 years, and the same bedrooms, baths, garage spaces, pool, levels, attached/detached and solar. Indicated adjustment = difference in Adjusted price / difference in the feature. The result is the median (and the average) of all pairs. At least 3 pairs are needed. Pairs are listed on the Paired sales sheet (first 5,000 per feature and dataset).'],
    ['Grouped data', 'Sales are split at the median of the feature (for a yes/no feature: with and without). Result = (median price of the higher group - median price of the lower group) / (median feature of the higher group - median feature of the lower group); the same with averages. Prices are net of size except for area. At least 3 sales per group.'],
    ['Simple regression: OLS', 'Ordinary least squares slope of price on the feature. Reproduce with the SLOPE formula shown in the Excel check column of the Regression sheet. At least 8 sales, and at least 3 that differ from the rest.'],
    ['Simple regression: Theil-Sen', 'The median of the slopes between every two sales with different feature values.'],
    ['Simple regression: Least absolute deviation', 'The line that minimizes the sum of absolute errors, found by repeated weighted least squares starting from the OLS line.'],
    ['Multiple regression', 'One ordinary least squares model per dataset: Adjusted price on all the features that vary in that dataset, together. Each coefficient is that feature\'s result. Reproduce with LINEST on the Sales used columns listed on the Regression sheet.'],
    ['Sensitivity', '81 candidate adjustments across the realistic range are each applied to every sale (price - candidate x (feature - median feature)). The candidate that leaves the tightest adjusted prices, measured as standard deviation / average of the middle 90% of sales, is the result. Every candidate and its spread is on the Sensitivity sheet.'],
    ['Realistic range', 'A market result outside the realistic range shown on the Summary sheet is given no weight. The range is a share of the median price (or median price per unit) in the neighborhood dataset.'],
    ['Your limits', 'Results outside the low and high limits set by the appraiser are given no weight and are marked on the Results sheet.']], [34, 150]);
  sheet('Sales used', used, [13, 10, 26, 22, 14, 11, 11, 11, 11, 11, 11, 9, 12, 13, ...feats.map(() => 12)]);
  // --- Not used ---
  const not = [['Dataset', 'MLS #', 'Address', 'Listing Status', 'Sale Price', 'Sale Date', 'Reason not used']];
  for (const t of tiers) for (const d of data[t].cleaned.dropped) not.push([TIER_LABEL[t], d.rec.mls_id, d.rec.address, d.rec.status, d.rec.sold_price, us(d.rec.close_date), d.reason]);
  sheet('Not used', not, [13, 10, 28, 14, 12, 11, 60]);
  // --- Results ---
  const rs = [['Feature', 'Method', 'Dataset', 'Result', 'Sales or pairs', 'Basis', 'Weight']];
  for (const { f, r, sm } of sums) for (const x of r.results) rs.push([f.label, x.method, x.tier === 'none' ? '' : TIER_LABEL[x.tier], x.value, x.n, x.note, x.value === null ? 'Not run: ' + x.reason : x.reason ? 'No weight: ' + x.reason : session.excludedResults[x.id] ? 'No weight: removed by the appraiser' : !sm.inClip(x) ? 'No weight: outside the limits set by the appraiser' : 'Given weight']);
  sheet('Results', rs, [34, 26, 13, 12, 12, 60, 50]);
  // --- Paired sales ---
  const ps = [['Feature', 'Dataset', 'Sale A MLS #', 'Sale A address', 'Sale A feature', 'Sale A adjusted price', 'Sale B MLS #', 'Sale B address', 'Sale B feature', 'Sale B adjusted price', 'Feature difference', 'Price difference', 'Indicated adjustment']];
  for (const { f, r } of sums) for (const t of tiers) { const d = r.det[t]; if (!d) continue; for (const [i, j] of d.pairs) { const n = ps.length + 1, a = d.S[i], b = d.S[j]; ps.push([f.label, TIER_LABEL[t], a.mls_id, a.address, d.X[i], d.Y0[i], b.mls_id, b.address, d.X[j], d.Y0[j], F(`I${n}-E${n}`, d.X[j] - d.X[i]), F(`J${n}-F${n}`, d.Y0[j] - d.Y0[i]), F(`L${n}/K${n}`, (d.Y0[j] - d.Y0[i]) / (d.X[j] - d.X[i]))]); } }
  sheet('Paired sales', ps, [30, 13, 11, 26, 12, 14, 11, 26, 12, 14, 12, 12, 14]);
  // --- Grouped data ---
  const md = a => { if (!a.length) return null; const z = [...a].sort((p, q) => p - q), m = z.length >> 1; return z.length % 2 ? z[m] : (z[m - 1] + z[m]) / 2; }, av = a => a.reduce((p, q) => p + q, 0) / a.length;
  const gs = [['Feature', 'Dataset', 'Split', 'Group', 'Sales', 'Median feature', 'Average feature', 'Median price', 'Average price', 'Price used']];
  for (const { f, r } of sums) for (const t of tiers) { const d = r.det[t]; if (!d || d.lo.length < 3 || d.hi.length < 3) continue; for (const [nm, g] of [['Lower', d.lo], ['Higher', d.hi]]) gs.push([f.label, TIER_LABEL[t], f.binary ? 'with vs. without' : `above ${d.cut} vs. at or below`, nm, g.length, md(g.map(i => d.X[i])), av(g.map(i => d.X[i])), md(g.map(i => d.Y[i])), av(g.map(i => d.Y[i])), d.ctl && f.key !== 'gla' ? 'Price net of size' : 'Adjusted price']); }
  sheet('Grouped data', gs, [30, 13, 28, 9, 8, 14, 14, 14, 14, 18]);
  // --- Regression ---
  const rg = [['Simple regression (OLS)'], ['Feature', 'Dataset', 'Sales', 'Slope', 'Intercept', 'R-squared', 'Price column', 'Excel check (SLOPE)']];
  for (const { f, r } of sums) for (const t of tiers) { const d = r.det[t]; if (!d || !d.ols || !fcol[f.key]) continue; const [a, b] = range[t], yc = d.ctl && f.key !== 'gla' ? 'N' : 'M'; rg.push([f.label, TIER_LABEL[t], d.X.length, d.ols.b, d.ols.a, d.ols.r2, yc === 'N' ? 'Price net of size' : 'Adjusted price', F(`SLOPE('Sales used'!${yc}${a}:${yc}${b},'Sales used'!${fcol[f.key]}${a}:${fcol[f.key]}${b})`, d.ols.b)]); }
  rg.push([], ['Multiple regression: Adjusted price on all listed features together'], ['Dataset', 'Sales', 'R-squared', 'Term', 'Coefficient']);
  const mm = sums.length ? sums[0].r.multi : {}; for (const t of tiers) { const m = mm[t]; if (!m || !m.keys) { rg.push([TIER_LABEL[t], '', '', m && m.fail ? 'Not run: ' + m.fail : 'Not run']); continue; } rg.push([TIER_LABEL[t], m.n, m.r2, 'Intercept', m.intercept]); m.keys.forEach((k, i) => rg.push(['', '', '', (feats.find(f => f.key === k) || { label: k }).label, m.coef[i]])); }
  sheet('Regression', rg, [34, 13, 10, 30, 16, 12, 18, 22]);
  // --- Sensitivity ---
  const ss = [['Feature', 'Dataset', 'Reference feature value (median)', 'Candidate adjustment', 'Spread of adjusted prices (%)']];
  for (const { f, r } of sums) for (const t of tiers) { const d = r.det[t]; if (!d || !d.sens) continue; for (const [a, cv] of d.sens.grid) ss.push([f.label, TIER_LABEL[t], d.sens.xr, a, +(cv * 100).toFixed(4)]); }
  sheet('Sensitivity', ss, [30, 13, 28, 20, 26]);
  // --- Time trend ---
  const tt = [['Dataset', 'Fitted', 'Description', 'Trend on', 'First date (t = 0)', 'Days spanned (t = 1)', 'Equation: value(t) = c0 + c1*t + c2*t^2 ...', 'c0', 'c1', 'c2', 'c3', 'c4']];
  for (const t of tiers) { const m = data[t].cleaned.time; tt.push([TIER_LABEL[t], m.fitted ? 'Yes' : 'No', m.note, m.fitted ? (m.useSf ? 'Price per sq ft' : 'Price') : '', m.fitted ? us(new Date(m.d0 * 864e5).toISOString()) : '', m.fitted ? m.span : '', m.fitted ? 't = (date - first date) / days spanned; Time factor = value(t at effective date) / value(t at sale date), with t held between 0 and 1' : '', ...(m.fitted ? m.coef : [])]); }
  sheet('Time trend', tt, [13, 8, 90, 16, 16, 18, 80, 14, 14, 14, 14, 14]);
  const out = XL.write(wb, { bookType: 'xlsx', type: 'array', compression: true });
  return { filename: `Adjustment_Workfile_${safeName(session.subject.address || session.name)}.xlsx`, blob: new Blob([out], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }) };
}

// Save through the host's download prompt when the page runs inside Claude, otherwise a normal browser download.
export async function saveFile({ filename, blob }) {
  let d = null; try { d = await Promise.race([window.claude?.use?.('downloads'), new Promise(r => setTimeout(() => r(null), 4000))]); } catch (e) { d = null; }
  if (d) { await d.save({ filename, data: blob }); return; }
  if (window.claude && window.claude.use) throw { code: 'unavailable' };
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = filename; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
