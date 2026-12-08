// Client Supabase en mémoire pour les essais de synchronisation (08/12/2026) : il compte les
// écritures par table pour vérifier qu’un cycle sans changement n’écrit rien.
const path=(row,column)=>{const m=column.match(/^(\w+)->>(\w+)$/);return m?(row[m[1]]??{})[m[2]]:row[column];};
const contains=(value,part)=>Object.entries(part).every(([k,v])=>value?.[k]===v);
export function fakeSupabase(tables,{rpc={},users={}}={}) {
 const writes={};
 const count=(t,n)=>{writes[t]=(writes[t]||0)+n;};
 function from(table) {
  tables[table] ||= [];
  const filters=[];let mode='select',payload,options={},range=null,single=null,returning=false;
  const q={
   select(){if(mode!=='select')returning=true;return q;},
   eq(c,v){filters.push(r=>path(r,c)===v);return q;},
   neq(c,v){filters.push(r=>path(r,c)!==v);return q;},
   in(c,v){filters.push(r=>v.includes(path(r,c)));return q;},
   gte(c,v){filters.push(r=>path(r,c)>=v);return q;},
   gt(c,v){filters.push(r=>path(r,c)>v);return q;},
   lt(c,v){filters.push(r=>path(r,c)<v);return q;},
   lte(c,v){filters.push(r=>path(r,c)<=v);return q;},
   contains(c,v){filters.push(r=>contains(r[c],v));return q;},
   order(){return q;},limit(n){range=[0,n-1];return q;},range(a,b){range=[a,b];return q;},
   update(v){mode='update';payload=v;return q;},
   insert(v){mode='insert';payload=v;return q;},
   upsert(v,o={}){mode='upsert';payload=v;options=o;return q;},
   delete(){mode='delete';return q;},
   maybeSingle(){single='maybe';return q;},single(){single='one';return q;},
   then(resolve,reject){return Promise.resolve().then(run).then(resolve,reject);},
  };
  function run() {
   const rows=tables[table];const match=r=>filters.every(f=>f(r));let out;
   if(mode==='select')out=rows.filter(match);
   else if(mode==='update'){out=rows.filter(match);for(const r of out){Object.assign(r,structuredClone(payload));if('revision'in r&&table==='crm_records')r.revision++;}count(table,out.length);}
   else if(mode==='delete'){out=rows.filter(match);tables[table]=rows.filter(r=>!match(r));count(table,out.length);}
   else {
    const list=(Array.isArray(payload)?payload:[payload]).map(x=>structuredClone(x));out=[];
    for(const item of list){
     const keys=(options.onConflict||'id').split(',');
     const prior=mode==='upsert'&&rows.find(r=>keys.every(k=>r[k]===item[k]));
     if(prior)Object.assign(prior,item);else rows.push(table==='crm_records'?{revision:1,...item}:item);
     out.push(prior||rows.at(-1));
    }
    count(table,list.length);
   }
   if(range)out=out.slice(range[0],range[1]+1);
   if(mode!=='select'&&!returning&&!single)return {data:null,error:null};
   if(single)return {data:out[0]?structuredClone(out[0]):null,error:single==='one'&&!out.length?{message:'Aucune ligne'}:null};
   return {data:structuredClone(out),error:null};
  }
  return q;
 }
 return {
  writes,from,
  rpc:async(name,args)=>({data:rpc[name]?rpc[name](args,tables):true,error:null}),
  auth:{admin:{getUserById:async id=>({data:{user:users[id]||null}})}},
 };
}
