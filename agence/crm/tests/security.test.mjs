import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
const A='10000000-0000-4000-a000-000000000001',B='10000000-0000-4000-a000-000000000002',C='10000000-0000-4000-a000-000000000003',W='20000000-0000-4000-a000-000000000001',Z='20000000-0000-4000-a000-000000000002';
test('RLS réelle : espaces isolés, emails privés, jetons et synchronisation inaccessibles au navigateur',async()=>{const db=new PGlite();try{await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create table auth.users(id uuid primary key,email text);create function auth.uid() returns uuid language sql as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;create publication supabase_realtime;grant usage on schema auth to authenticated;grant execute on function auth.uid() to authenticated;alter default privileges in schema public grant all on tables to anon,authenticated,service_role;`);await db.exec(await readFile(new URL('../supabase/schema.sql',import.meta.url),'utf8'));await db.exec(await readFile(new URL('../supabase/migrations/202611130001_connected_crm.sql',import.meta.url),'utf8'));
await db.exec(`insert into auth.users values('${A}','a@example.com'),('${B}','b@example.com'),('${C}','c@example.com');insert into crm_workspaces(id,name) values('${W}','Helix'),('${Z}','Autre espace');insert into crm_members values('${W}','${A}','a@example.com','A','admin'),('${W}','${B}','b@example.com','B','member'),('${Z}','${C}','c@example.com','C','admin');insert into crm_records(id,workspace_id,entity,data) values('30000000-0000-4000-a000-000000000001','${W}','cabinets','{"name":"Cabinet A"}'),('30000000-0000-4000-a000-000000000002','${Z}','cabinets','{"name":"Cabinet C"}');insert into crm_connections(id,workspace_id,user_id,provider,email,encrypted_tokens) values('40000000-0000-4000-a000-000000000001','${W}','${A}','google','a@example.com','secret');insert into crm_messages(workspace_id,user_id,provider,external_id,subject,shared) values('${W}','${A}','google','private','Confidentiel',false),('${W}','${A}','google','shared','Commercial',true),('${Z}','${C}','google','foreign','Autre espace',true);`);
await db.exec(`set role authenticated;select set_config('request.jwt.claim.sub','${B}',false)`);
assert.equal((await db.query('select * from crm_records')).rows.length,1);
assert.deepEqual((await db.query('select subject from crm_messages')).rows.map(r=>r.subject),['Commercial']);
assert.equal((await db.query('select id,email from crm_connections')).rows.length,0);
await assert.rejects(db.query('select encrypted_tokens from crm_connections'),/permission denied/);
await assert.rejects(db.query(`select crm_claim_sync('40000000-0000-4000-a000-000000000001','50000000-0000-4000-a000-000000000001')`),/permission denied/);
await assert.rejects(db.query(`insert into crm_records(workspace_id,entity,data) values('${Z}','cabinets','{}')`),/row-level security/);
await assert.rejects(db.query(`insert into crm_connections(workspace_id,user_id,provider,email,encrypted_tokens) values('${W}','${B}','google','b@example.com','forged')`),/permission denied/);
await assert.rejects(db.query(`update crm_members set role='admin' where user_id='${B}'`),/row-level security/).catch(async()=>{assert.equal((await db.query(`select role from crm_members where user_id='${B}'`)).rows[0].role,'member')});
// Three collaborators aggregate only opted-in mail, including retroactive revocation.
const D='10000000-0000-4000-a000-000000000004';
await db.exec(`reset role;insert into auth.users values('${D}','d@example.com');insert into crm_members values('${W}','${D}','d@example.com','D','member');insert into crm_messages(workspace_id,user_id,provider,external_id,subject,shared) values('${W}','${B}','microsoft','b-shared','B partagé',true),('${W}','${B}','microsoft','b-private','B privé',false),('${W}','${D}','google','d-shared','D partagé',true);set role authenticated;select set_config('request.jwt.claim.sub','${D}',false);`);
assert.deepEqual((await db.query("select subject from crm_messages where shared order by subject")).rows.map(r=>r.subject),['B partagé','Commercial','D partagé'],'la boîte commune agrège les trois membres sans exposer les messages privés');
await db.exec(`reset role;select crm_set_connection_settings('40000000-0000-4000-a000-000000000001','primary',false);set role authenticated;`);
assert.deepEqual((await db.query("select subject from crm_messages where shared order by subject")).rows.map(r=>r.subject),['B partagé','D partagé'],'désactiver le partage retire aussi l’historique de la boîte commune');
await db.exec(`reset role;select crm_set_connection_settings('40000000-0000-4000-a000-000000000001','primary',true);set role authenticated;select set_config('request.jwt.claim.sub','${B}',false);`);
assert.equal((await db.query("select subject from crm_messages where subject='Confidentiel'")).rows.length,1,'le partage explicite couvre aussi les échanges déjà importés');
await db.query("update crm_messages set shared=true where external_id='b-private'");
assert.equal((await db.query("select shared from crm_messages where external_id='b-private'")).rows[0].shared,false,'le navigateur ne peut pas modifier le partage');
await db.exec(`reset role;insert into crm_invites(workspace_id,email) values('${Z}','b@example.com');set role authenticated;select crm_join_invitations();`);
assert.equal((await db.query(`select * from crm_members where user_id='${B}'`)).rows.length,2,'un membre existant peut rejoindre une autre équipe sur invitation');
await db.exec(`reset role;delete from crm_members where workspace_id='${W}' and user_id='${B}';set role authenticated;`);
assert.deepEqual((await db.query('select subject from crm_messages')).rows.map(r=>r.subject),['Autre espace'],'retrait de l’équipe effectif immédiatement');
}finally{await db.close()}});
test('en-têtes : HTTPS imposé, pas de cadre, de plugin ni de balise base étrangère',async()=>{
 // 08/12/2026 : X-Frame-Options seul ne couvre pas base-uri ni object-src, et rien n’imposait HTTPS.
 const headers=Object.fromEntries(JSON.parse(await readFile(new URL('../vercel.json',import.meta.url),'utf8')).headers[0].headers.map(h=>[h.key,h.value]));
 assert.match(headers['Strict-Transport-Security'],/max-age=\d{7,}/);
 for(const rule of ["base-uri 'self'","object-src 'none'","frame-ancestors 'none'"])assert.ok(headers['Content-Security-Policy'].includes(rule),rule);
});
