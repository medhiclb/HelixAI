import test from 'node:test';import assert from 'node:assert/strict';
import {fakeSupabase} from './fake-supabase.mjs';
import {encrypt} from '../lib/server.mjs';
import {syncConnection} from '../lib/sync.mjs';
import {SHARED_WORKSPACE as W} from '../lib/access.mjs';
// Suppressions Gmail propagées à la boîte commune (08/12/2026) : faux client Gmail qui sert le
// profil, l’historique et l’état de chaque message, sans réseau.
const U='10000000-0000-4000-a000-000000000001',C='20000000-0000-4000-a000-000000000001',CAB='30000000-0000-4000-a000-000000000001';
const stored=(id,extra={})=>({id:'m-'+id,workspace_id:W,user_id:U,provider:'google',external_id:id,subject:'Objet '+id,cabinet_id:CAB,direction:'received',shared:true,deleted:false,...extra});
const json=(body,status=200)=>new Response(JSON.stringify(body),{status});
function setup({gmail={},messages=[],gmailState}){
 process.env.TOKEN_ENCRYPTION_KEY='b'.repeat(64);
 const tables={
  crm_connections:[{id:C,workspace_id:W,user_id:U,provider:'google',email:'medhi@example.test',calendar_id:'primary',sync_state:gmailState?{gmail:gmailState}:{},share_emails:true,encrypted_tokens:encrypt({access_token:'t',expires_at:Date.now()+3600000}),sync_lock_id:null}],
  crm_members:[{workspace_id:W,user_id:U}],
  crm_records:[{id:CAB,workspace_id:W,entity:'cabinets',revision:1,data:{name:'Cabinet',email:'client@cabinet.fr'}}],
  crm_busy_slots:[],crm_messages:messages,
 };
 const client=fakeSupabase(tables,{
  rpc:{crm_claim_sync:({c,lock_id},t)=>{t.crm_connections.find(r=>r.id===c).sync_lock_id=lock_id;return true;}},
  users:{[U]:{email:'medhi@example.test',email_confirmed_at:'2026-11-01T00:00:00Z'}},
 });
 const previous=globalThis.fetch,calls=[];
 globalThis.fetch=async url=>{
  const u=new URL(String(url));calls.push(u);
  if(u.hostname==='gmail.googleapis.com'){
   if(u.pathname.endsWith('/profile'))return json({historyId:gmail.current||'900'});
   if(u.pathname.endsWith('/history'))return gmail.history(u);
   const id=u.pathname.match(/messages\/([^/]+)$/)?.[1];
   if(id){const m=gmail.box?.[decodeURIComponent(id)];return m?json(m):json({error:{code:404}},404);}
   return json({messages:[]});
  }
  if(u.pathname.endsWith('/events'))return json({items:[]});
  throw Error('URL inattendue '+u);
 };
 return {tables,client,calls,restore:()=>{globalThis.fetch=previous;}};
}
const row=(tables,id)=>tables.crm_messages.find(m=>m.external_id===id);
test('Gmail : un message effacé est marqué supprimé, avec ses liens CRM',async()=>{
 const history=u=>{
  assert.equal(u.searchParams.get('startHistoryId'),'500');
  assert.deepEqual(u.searchParams.getAll('historyTypes'),['messageDeleted','labelAdded','labelRemoved']);
  return json({historyId:'640',history:[{id:'600',messagesDeleted:[{message:{id:'efface'}}]}]});
 };
 const {tables,client,restore}=setup({gmail:{history},gmailState:{history:'500'},messages:[stored('efface',{assignee:U}),stored('garde')]});
 try{
  const result=await syncConnection(client,tables.crm_connections[0]);
  assert.equal(row(tables,'efface').deleted,true);
  assert.equal(row(tables,'efface').cabinet_id,CAB,'le rattachement à l’entreprise reste');
  assert.equal(row(tables,'efface').assignee,U,'le suivi reste');
  assert.equal(row(tables,'garde').deleted,false);
  assert.equal(tables.crm_messages.length,2,'aucune ligne retirée');
  assert.deepEqual(tables.crm_connections[0].sync_state.gmail,{history:'640'});
  assert.equal(result.pending,false);
 }finally{restore();}
});
test('Gmail : corbeille propagée, restauration rétablie, autres étiquettes ignorées',async()=>{
 const pages={
  '':{historyId:'700',nextPageToken:'p2',history:[
   {id:'610',labelsAdded:[{message:{id:'corbeille'},labelIds:['TRASH']},{message:{id:'lu'},labelIds:['STARRED']}]},
   {id:'620',labelsAdded:[{message:{id:'revenu'},labelIds:['TRASH']}]},
  ]},
  p2:{historyId:'710',history:[{id:'630',labelsRemoved:[{message:{id:'revenu'},labelIds:['TRASH']},{message:{id:'ancien'},labelIds:['TRASH']}]}]},
 };
 const history=u=>{assert.equal(u.searchParams.get('startHistoryId'),'500','même point de départ pour chaque page');return json(pages[u.searchParams.get('pageToken')||'']);};
 const {tables,client,restore}=setup({gmail:{history},gmailState:{history:'500'},messages:[stored('corbeille'),stored('lu'),stored('revenu'),stored('ancien',{deleted:true})]});
 try{
  await syncConnection(client,tables.crm_connections[0]);
  assert.equal(row(tables,'corbeille').deleted,true);
  assert.equal(row(tables,'lu').deleted,false);
  assert.equal(row(tables,'revenu').deleted,false,'mis à la corbeille puis restauré');
  assert.equal(row(tables,'ancien').deleted,false,'restauré depuis la corbeille');
  assert.deepEqual(tables.crm_connections[0].sync_state.gmail,{history:'710'});
 }finally{restore();}
});
test('Gmail : historyId trop ancien (404), relecture complète sans perte puis retour à l’historique',async()=>{
 let asked=0;
 const history=()=>{asked++;return json({error:{code:404,message:'Requested entity was not found.'}},404);};
 const box={present:{id:'present',labelIds:['INBOX']},jete:{id:'jete',labelIds:['TRASH']},restaure:{id:'restaure',labelIds:['INBOX']}};
 const {tables,client,calls,restore}=setup({gmail:{history,box,current:'990'},gmailState:{history:'12'},
  messages:[stored('present'),stored('jete'),stored('disparu'),stored('restaure',{deleted:true})]});
 try{
  const result=await syncConnection(client,tables.crm_connections[0]);
  assert.equal(asked,1);
  assert.equal(row(tables,'present').deleted,false,'un message encore dans Gmail reste visible');
  assert.equal(row(tables,'jete').deleted,true);
  assert.equal(row(tables,'disparu').deleted,true);
  assert.equal(row(tables,'restaure').deleted,false);
  assert.equal(tables.crm_messages.length,4,'aucune ligne retirée');
  assert.ok(tables.crm_messages.every(m=>m.cabinet_id===CAB),'liens CRM gardés');
  assert.deepEqual(tables.crm_connections[0].sync_state.gmail,{history:'990'},'historyId pris avant la relecture');
  assert.equal(result.pending,false);
  assert.ok(calls.filter(u=>u.pathname.includes('/messages/')).every(u=>u.searchParams.get('format')==='minimal'),'état seul, sans corps');
  // Le passage suivant repart de l’historique, sans relire chaque message.
  globalThis.fetch=async url=>{const u=new URL(String(url));
   if(u.pathname.endsWith('/history')){assert.equal(u.searchParams.get('startHistoryId'),'990');return json({historyId:'995'});}
   if(u.pathname.endsWith('/events'))return json({items:[]});
   if(u.pathname.includes('/messages/'))throw Error('relecture inattendue');
   return json({messages:[]});};
  await syncConnection(client,tables.crm_connections[0]);
  assert.deepEqual(tables.crm_connections[0].sync_state.gmail,{history:'995'});
 }finally{restore();}
});
test('Gmail : premier passage sans historyId, point de départ pris sur le profil',async()=>{
 const {tables,client,restore}=setup({gmail:{box:{}},messages:[]});
 try{
  const result=await syncConnection(client,tables.crm_connections[0]);
  assert.deepEqual(tables.crm_connections[0].sync_state.gmail,{history:'900'});
  assert.equal(result.pending,false);
 }finally{restore();}
});
