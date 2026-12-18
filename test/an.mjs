import fs from 'fs'; import Papa from 'papaparse';
import * as E from '../web/engine.js'; import * as A from '../web/analysis.js';
const U='/mnt/user-data/uploads/';
const files=[['comps','Comps','8c66d283-Comps_example_export.csv'],['competing','Competing','01e82ae1-COMPETING_PROPERTIES_EXAMPLE_EXPORT.csv'],['neighborhood','Neighborhood','099d167b-fULL_NEIGHBOHROD_EXAMPLE_EXPORT.csv']];
function load(list){return list.map(([key,label,f])=>{const p=Papa.parse(fs.readFileSync(U+f,'utf8').replace(/^\uFEFF/,''),{header:true,skipEmptyLines:'greedy'});const {mapping}=E.suggestMapping(p.meta.fields,p.data);const {records}=E.normalize(p.meta.fields,p.data,mapping);return {key,label,sales:E.cleanup(records,{},'2026-12-17').kept};});}
const t0=Date.now();
for (const set of [files,[['neighborhood','Tucson','6c60a01e-MLSSAZ_EXAMPLE_EXPORT.csv']]]){
 const res=A.analyze(load(set),{quality:'Q4',effective_age:0,economic_life:60},[{item:'Inground Pool (each)',amount:45000,source:'test'}],[{gla:70},{gla:80}]);
 for(const k in res){const r=res[k],s=A.summary(r.results);console.log(`\n${r.feature.label} [band ${r.band?r.band.map(v=>Math.round(v)).join('..'):'-'}] used ${s.used}/${s.total} low ${s.low&&s.low.toFixed(0)} med ${s.median&&s.median.toFixed(0)} high ${s.high&&s.high.toFixed(0)}`);
  r.results.forEach(x=>console.log('   ',(x.method+' / '+(x.tierLabel||'-')).padEnd(46),x.value===null?'   n/a':String(Math.round(x.value)).padStart(7),x.reason?'EXCL: '+x.reason:x.note));}
}
console.log('ms',Date.now()-t0);
