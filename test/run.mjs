import fs from 'fs'; import Papa from 'papaparse';
import * as E from '../web/engine.js';
const U='/mnt/user-data/uploads/';
const files={comps:'8c66d283-Comps_example_export.csv',competing:'01e82ae1-COMPETING_PROPERTIES_EXAMPLE_EXPORT.csv',nbhd:'099d167b-fULL_NEIGHBOHROD_EXAMPLE_EXPORT.csv',tucson:'6c60a01e-MLSSAZ_EXAMPLE_EXPORT.csv',subject:'9e1df68f-EXAMPLE_SUBJECT_EXPORT.csv'};
const eff='2026-12-17';
for (const [t,f] of Object.entries(files)){
  const p=Papa.parse(fs.readFileSync(U+f,'utf8').replace(/^\uFEFF/,''),{header:true,skipEmptyLines:'greedy'});
  const headers=p.meta.fields, rows=p.data;
  const {mapping}=E.suggestMapping(headers,rows);
  if(t==='comps'||t==='tucson'){console.log('\n== mapping',t); for(const k in mapping) console.log('  ',k.padEnd(16),JSON.stringify(mapping[k]));}
  const {records,builderMerge}=E.normalize(headers,rows,mapping);
  const c=E.cleanup(records,{},eff);
  const h=E.health(t,records,mapping,c,{gla:1565,lot_sf:6600,year_built:2026},eff);
  console.log('\n==',t,JSON.stringify(E.summarize(records)),'builders',JSON.stringify(builderMerge));
  console.log(c.steps.map(s=>`${s.name}: -${s.removed} -> ${s.left}${s.note?' ['+s.note+']':''}`).join('\n'));
  h.flags.forEach(f=>console.log(' ',f.level.toUpperCase(),f.title,'|',f.detail));
  console.log(h.variance.map(v=>`${v.label}:${v.testable?'T':'-'}(${v.note})`).join(' ; '));
  if(t==='subject') console.log(JSON.stringify(E.subjectFromListing(records[0],eff)));
  if(t==='nbhd'){const k=c.kept; console.log('sample',JSON.stringify(k[0])); const fs_=k.map(r=>r.time_factor); console.log('factor range',Math.min(...fs_),Math.max(...fs_), 'pool',k.filter(r=>r.pool).length,'pct coded',records.filter(r=>r.concession_pct_coded).length, 'transfer',JSON.stringify(records.reduce((a,r)=>(a[r.transfer]=(a[r.transfer]||0)+1,a),{})),'fin',JSON.stringify(records.reduce((a,r)=>(a[r.financing]=(a[r.financing]||0)+1,a),{})));}
  if(t==='tucson'){const k=c.kept; console.log('pool',records.filter(r=>r.pool).length,'stories',JSON.stringify(records.reduce((a,r)=>(a[r.stories]=(a[r.stories]||0)+1,a),{})),'attach',JSON.stringify(records.reduce((a,r)=>(a[r.attach]=(a[r.attach]||0)+1,a),{})),'transfer',JSON.stringify(records.reduce((a,r)=>(a[r.transfer]=(a[r.transfer]||0)+1,a),{})),'newc',records.filter(r=>r.new_construction).length,'status',JSON.stringify(records.reduce((a,r)=>(a[r.status_raw+'>'+r.status]=(a[r.status_raw+'>'+r.status]||0)+1,a),{})), 'conc>0',records.filter(r=>r.concession>0).length, 'hoa',JSON.stringify(k.slice(0,5).map(r=>r.hoa_monthly)));}
}
