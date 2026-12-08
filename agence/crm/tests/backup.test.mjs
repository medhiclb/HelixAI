import test from 'node:test';import assert from 'node:assert/strict';import {gunzipSync} from 'node:zlib';import {createHash} from 'node:crypto';
import {backupBusinessData} from '../lib/backup.mjs';
import {fakeSupabase} from './fake-supabase.mjs';
function storage(files){
 return {getBucket:async()=>({data:{public:false},error:null}),from:()=>({
  upload:async(path,bytes,options)=>{files[path]={bytes,options};return{data:{path},error:null};},
  list:async prefix=>({data:[...new Set(Object.keys(files).filter(p=>p.startsWith(prefix+'/')).map(p=>p.slice(prefix.length+1).split('/')[0]))].map(name=>({name})),error:null}),
  remove:async paths=>{for(const p of paths)delete files[p];return {error:null};},
 })};
}
test('sauvegarde automatique : tables par pages, empreintes, stockage privé et rotation sur sept jours',async()=>{
 const files={'daily/day-6.json.gz':{},'daily/2026-11-01/crm_records-001.json.gz':{},'daily/2026-11-10/manifest.json.gz':{}};
 const messages=Array.from({length:250},(_,i)=>({id:String(i).padStart(4,'0'),body_text:'x'}));
 const client=fakeSupabase({crm_workspaces:[{id:'w'}],crm_records:[{id:'n',data:{name:'Dossier'}}],crm_messages:messages},{rpc:{crm_backup_identities:()=>[{id:'u',email:'a@b.fr'}]}});
 client.storage=storage(files);
 const result=await backupBusinessData(client,new Date('2026-11-14T05:00:00Z'));
 assert.equal(result.ok,true);assert.equal(result.path,'daily/2026-11-14/manifest.json.gz');
 const manifest=JSON.parse(gunzipSync(files[result.path].bytes));
 assert.equal(manifest.tables.crm_messages.rows,250,'lecture par pages jusqu’au bout');
 const part=manifest.tables.crm_records.parts[0];
 assert.equal(createHash('sha256').update(files[part.path].bytes).digest('hex'),part.sha256);
 assert.equal(JSON.parse(gunzipSync(files[part.path].bytes))[0].data.name,'Dossier');
 assert.equal(JSON.parse(gunzipSync(files[manifest.identities.path].bytes))[0].email,'a@b.fr');
 assert.ok(!files['daily/day-6.json.gz'],'ancien format retiré après succès');
 assert.ok(!files['daily/2026-11-01/crm_records-001.json.gz'],'jour hors rotation retiré');
 assert.ok(files['daily/2026-11-10/manifest.json.gz'],'jour récent conservé');
 client.storage.getBucket=async()=>({data:{public:true},error:null});await assert.rejects(backupBusinessData(client),/public/);
});
