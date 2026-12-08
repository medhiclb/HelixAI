import test from 'node:test';import assert from 'node:assert/strict';
import {fakeSupabase} from './fake-supabase.mjs';
import {encrypt} from '../lib/server.mjs';
import {inboundAttachments} from '../lib/inbound-attachments.mjs';
test('pièce jointe Gmail : retrouvée par partId alors que l’attachmentId change à chaque lecture',async()=>{
 process.env.TOKEN_ENCRYPTION_KEY='c'.repeat(64);
 const W='w',U='10000000-0000-4000-a000-000000000001';
 const client=fakeSupabase({
  crm_messages:[{id:'m',workspace_id:W,user_id:U,provider:'google',external_id:'g1',shared:true,deleted:false,cabinet_id:null}],
  crm_connections:[{id:'c',workspace_id:W,user_id:U,provider:'google',encrypted_tokens:encrypt({access_token:'t',expires_at:Date.now()+3600000})}],
  crm_members:[{workspace_id:W,user_id:U}],crm_files:[],
 });
 const uploaded=[];
 client.storage={getBucket:async()=>({data:{public:false},error:null}),from:()=>({upload:async(path,bytes)=>{uploaded.push([path,bytes.toString()]);return {error:null};},createSignedUrl:async()=>({data:{signedUrl:'https://stockage.test/lien'},error:null})})};
 let reads=0;
 const previous=globalThis.fetch;
 globalThis.fetch=async url=>{
  const u=String(url);
  if(u.includes('/attachments/'))return u.endsWith('/attachments/id-'+reads)?new Response(JSON.stringify({data:Buffer.from('contenu').toString('base64url')})):new Response('{}',{status:400});
  reads++;
  return new Response(JSON.stringify({payload:{parts:[{partId:'1',filename:'devis.pdf',mimeType:'application/pdf',body:{attachmentId:'id-'+reads,size:7}}]}}));
 };
 try{
  const ctx={client,user:{id:U},workspace:W};
  const {attachments}=await inboundAttachments(ctx,'m');
  assert.deepEqual(attachments,[{id:'1',name:'devis.pdf',size:7,mime:'application/pdf'}]);
  const result=await inboundAttachments(ctx,'m',attachments[0].id);
  assert.equal(result.url,'https://stockage.test/lien');
  assert.equal(uploaded[0][1],'contenu');
 }finally{globalThis.fetch=previous;}
});
