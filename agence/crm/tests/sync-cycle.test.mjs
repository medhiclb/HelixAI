import test from 'node:test';import assert from 'node:assert/strict';
import {fakeSupabase} from './fake-supabase.mjs';
import {encrypt} from '../lib/server.mjs';
import {syncConnection,sameMeeting} from '../lib/sync.mjs';
import {messagePage} from '../lib/providers.mjs';
import {SHARED_WORKSPACE as W} from '../lib/access.mjs';
const U='10000000-0000-4000-a000-000000000001',C='20000000-0000-4000-a000-000000000001',CAB='30000000-0000-4000-a000-000000000001',M='30000000-0000-4000-a000-000000000002',X='30000000-0000-4000-a000-000000000003';
const soon=h=>new Date(Date.now()+h*3600000).toISOString();
function setup(events,mail={}){
 process.env.TOKEN_ENCRYPTION_KEY='b'.repeat(64);
 const tables={
  crm_connections:[{id:C,workspace_id:W,user_id:U,provider:'google',email:'medhi@example.test',calendar_id:'primary',sync_state:{},share_emails:true,encrypted_tokens:encrypt({access_token:'t',expires_at:Date.now()+3600000}),sync_lock_id:null}],
  crm_members:[{workspace_id:W,user_id:U}],
  crm_records:[
   {id:CAB,workspace_id:W,entity:'cabinets',revision:1,data:{name:'Cabinet',email:'client@cabinet.fr'}},
   // Rendez-vous publié depuis le CRM dont la mise à jour après publication a échoué.
   {id:M,workspace_id:W,entity:'meetings',revision:1,data:{name:'Démo',owner:U,cabinet_id:CAB,starts_at:soon(48),ends_at:soon(49)}},
   // Rendez-vous déjà annulé : ne doit pas être réécrit à chaque cycle.
   {id:X,workspace_id:W,entity:'meetings',revision:4,data:{name:'Ancien',owner:U,connection_id:C,external_id:'gone',status:'Annulé',starts_at:soon(5),ends_at:soon(6),generation:'old'}},
  ],
  crm_busy_slots:[],crm_messages:[],
 };
 const client=fakeSupabase(tables,{
  rpc:{crm_claim_sync:({c,lock_id},t)=>{t.crm_connections.find(r=>r.id===c).sync_lock_id=lock_id;return true;}},
  users:{[U]:{email:'medhi@example.test',email_confirmed_at:'2026-11-01T00:00:00Z'}},
 });
 const previous=globalThis.fetch,fetched=[];
 globalThis.fetch=async url=>{
  const u=String(url);
  if(u.includes('gmail.googleapis.com')){
   fetched.push(u);
   // Suivi des suppressions (08/12/2026) : profil et historique sans changement.
   if(u.includes('/profile')||u.includes('/history?'))return new Response(JSON.stringify({historyId:'100'}));
   const id=decodeURIComponent(u.match(/messages\/([^?]+)/)?.[1]||'');
   if(!id)return new Response(JSON.stringify({messages:Object.keys(mail).map(id=>({id}))}));
   return new Response(JSON.stringify(mail[id]));
  }
  if(u.includes('/events?'))return new Response(JSON.stringify({items:events}));
  throw Error('URL inattendue '+u);
 };
 return {tables,client,fetched,restore:()=>{globalThis.fetch=previous;}};
}
test('agenda : un cycle sans changement n’écrit aucune fiche et ne réannule rien',async()=>{
 const events=[
  {id:'e1',summary:'Point client',start:{dateTime:soon(24)},end:{dateTime:soon(25)},attendees:[{email:'client@cabinet.fr'}],etag:'"1"'},
  {id:'gone',status:'cancelled',etag:'"2"'},
 ];
 const {tables,client,restore}=setup(events);
 try{
  await syncConnection(client,tables.crm_connections[0]);
  assert.equal(client.writes.crm_records,1,'une seule création');
  const first=client.writes.crm_records;
  await syncConnection(client,tables.crm_connections[0]);
  await syncConnection(client,tables.crm_connections[0]);
  assert.equal(client.writes.crm_records,first,'aucune réécriture quand rien ne change');
  assert.equal(tables.crm_records.find(r=>r.id===X).revision,4,'un rendez-vous déjà annulé reste intact');
  const imported=tables.crm_records.find(r=>r.data.external_id==='e1');
  assert.equal(imported.data.status,'Prévu','un rendez-vous inchangé n’est pas pris pour un rendez-vous supprimé');
  assert.equal(tables.crm_busy_slots.length,1);
 }finally{restore();}
});
test('agenda : un événement publié depuis le CRM retrouve sa fiche par helix_id, sans doublon',async()=>{
 const events=[{id:'ac'+M.replaceAll('-',''),summary:'Démo',start:{dateTime:soon(48)},end:{dateTime:soon(49)},attendees:[{email:'client@cabinet.fr'}],extendedProperties:{private:{helix_id:M}},organizer:{self:true},etag:'"3"'}];
 const {tables,client,restore}=setup(events);
 try{
  await syncConnection(client,tables.crm_connections[0]);
  const meetings=tables.crm_records.filter(r=>r.entity==='meetings'&&r.data.status!=='Annulé');
  assert.equal(meetings.length,1,'pas de doublon');
  assert.equal(meetings[0].id,M);assert.equal(meetings[0].data.external_id,events[0].id);assert.equal(meetings[0].data.connection_id,C);
 }finally{restore();}
});
test('agenda : la génération seule ne compte pas comme un changement',()=>{
 assert.ok(sameMeeting({a:1,b:{c:2},generation:'x'},{b:{c:2},a:1,generation:'y'}));
 assert.ok(!sameMeeting({a:1,generation:'x'},{a:2,generation:'x'}));
});
test('messagerie : en-têtes d’abord, corps pour les seuls messages retenus, brouillons exclus',async()=>{
 const tables0={};
 const headers=(from,to)=>[{name:'From',value:from},{name:'To',value:to},{name:'Subject',value:'Objet'}];
 tables0.contact={id:'30000000-0000-4000-a000-000000000004',workspace_id:W,entity:'contacts',revision:1,data:{name:'Sans entreprise',email:'seul@exemple.fr'}};
 const mail={
  m1:{id:'m1',internalDate:String(Date.now()),labelIds:['INBOX'],payload:{headers:headers('seul@exemple.fr','medhi@example.test')}},
  m2:{id:'m2',internalDate:String(Date.now()),labelIds:['DRAFT'],payload:{headers:headers('medhi@example.test','client@cabinet.fr')}},
  m3:{id:'m3',internalDate:String(Date.now()),labelIds:['INBOX'],payload:{headers:headers('inconnu@ailleurs.fr','medhi@example.test')}},
 };
 const {tables,client,fetched,restore}=setup([],mail);
 tables.crm_records.push(tables0.contact);
 // La lecture complète (format=full) n’existe que pour m1.
 const full={...mail.m1,payload:{...mail.m1.payload,mimeType:'text/plain',body:{data:Buffer.from('Bonjour').toString('base64url')}}};
 const base=globalThis.fetch;
 globalThis.fetch=async url=>String(url).includes('format=full')?(fetched.push(String(url)),new Response(JSON.stringify(full))):base(url);
 try{
  await syncConnection(client,tables.crm_connections[0]);
  assert.ok(fetched.some(u=>u.includes('-in%3Adrafts')),'brouillons exclus de la recherche');
  assert.deepEqual(fetched.filter(u=>u.includes('format=full')).map(u=>u.match(/messages\/(\w+)/)[1]),['m1']);
  assert.ok(fetched.filter(u=>u.includes('format=metadata')).length===3);
  assert.deepEqual(tables.crm_messages.map(m=>[m.external_id,m.cabinet_id,m.body_text]),[['m1',null,'Bonjour']]);
 }finally{restore();}
});
test('messagerie Outlook : brouillons filtrés, élément supprimé marqué, corps non demandé',async()=>{
 const previous=globalThis.fetch,urls=[];
 globalThis.fetch=async url=>{const u=decodeURIComponent(String(url).replaceAll('+',' '));urls.push(u);
  if(u.includes('/mailFolders/deleteditems'))return new Response(JSON.stringify({id:'corbeille'}));
  return new Response(JSON.stringify({value:[{id:'a',parentFolderId:'inbox',from:{emailAddress:{address:'x@y.fr'}}},{id:'b',parentFolderId:'corbeille'},{id:'c',isDraft:true}]}));};
 try{
  const state={since:'2026-12-01T00:00:00Z'};
  const page=await messagePage({provider:'microsoft'},'t',state);
  assert.deepEqual(page.items.map(m=>[m.external_id,m.deleted]),[['a',false],['b',true]]);
  const list=urls.find(u=>u.includes('/me/messages?'));
  assert.ok(list.includes('isDraft eq false'));assert.ok(!/[,=]body[,&]/.test(list),'pas de corps dans la liste');
  assert.equal(page.items[0].body_text,undefined);
 }finally{globalThis.fetch=previous;}
});
