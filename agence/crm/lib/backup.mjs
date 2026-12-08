import {gzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {check,AppError} from './crm.mjs';
// 08/12/2026 : la sauvegarde construisait toute la base dans un seul jsonb (crm_business_backup),
// refusé au-delà de 50 Mo : avec l’historique et les corps de mails, elle aurait cessé de tourner.
// Elle lit désormais chaque table par pages, dans l’ordre de sa clé primaire, et écrit des
// fichiers de 16 Mo au plus avant compression, puis un manifeste avec l’empreinte de chacun.
// Contrepartie : les tables ne sont plus lues dans une seule transaction.
export const BACKUP_TABLES={
 crm_workspaces:['id'],crm_members:['workspace_id','user_id'],crm_records:['id'],crm_connections:['id'],
 crm_invites:['workspace_id','email'],crm_oauth_states:['state'],crm_messages:['id'],crm_busy_slots:['id'],
 crm_outbox:['id'],crm_login_limits:['email'],crm_activity:['id'],crm_files:['id'],crm_notifications:['id'],
 crm_mail_work:['workspace_id','message_key'],crm_mail_reads:['workspace_id','message_key','user_id'],
 crm_calendar_accounts:['id'],crm_external_slots:['id'],
};
const BUCKET='crm-backups',PART=16*1024*1024,KEEP_DAYS=7;
const pageSize=table=>table==='crm_messages'?100:500;
export async function backupBusinessData(client,now=new Date()) {
 const existing=await client.storage.getBucket(BUCKET);
 if(existing.error) {
  const created=await client.storage.createBucket(BUCKET,{public:false,fileSizeLimit:10*1024*1024,allowedMimeTypes:['application/gzip']});
  if(created.error && !['409','BucketAlreadyExists'].includes(String(created.error.statusCode || created.error.code)))throw created.error;
 } else if(existing.data.public)throw new AppError('La sauvegarde refuse un espace de stockage public.',503);
 const day=now.toISOString().slice(0,10),folder=`daily/${day}`,written=[];
 const store=async(name,rows)=>{
  const compressed=gzipSync(Buffer.from(JSON.stringify(rows)));
  if(compressed.length>10*1024*1024)throw new AppError('Fichier de sauvegarde compressé trop volumineux : '+name,503);
  const path=`${folder}/${name}.json.gz`;
  const result=await client.storage.from(BUCKET).upload(path,compressed,{contentType:'application/gzip',upsert:true,cacheControl:'0'});
  if(result.error)throw result.error;
  written.push(path);
  return {path,rows:rows.length,bytes:compressed.length,sha256:createHash('sha256').update(compressed).digest('hex')};
 };
 const tables={};
 for(const [table,keys] of Object.entries(BACKUP_TABLES)) {
  const parts=[];let rows=[],size=0,count=0;
  for(let offset=0;;offset+=pageSize(table)) {
   let q=client.from(table).select('*');
   for(const key of keys)q=q.order(key);
   const page=check(await q.range(offset,offset+pageSize(table)-1));
   for(const row of page){rows.push(row);size+=Buffer.byteLength(JSON.stringify(row));}
   count+=page.length;
   if(size>=PART||(page.length<pageSize(table)&&rows.length)){parts.push(await store(`${table}-${String(parts.length+1).padStart(3,'0')}`,rows));rows=[];size=0;}
   if(page.length<pageSize(table))break;
  }
  tables[table]={rows:count,parts};
 }
 const identities=await store('_auth_identities',check(await client.rpc('crm_backup_identities'))||[]);
 const manifest={format:'helix-crm-business-v2',created_at:now.toISOString(),tables,identities,scope:'CRM business tables and auth identity references; no Auth sessions, passwords or Vercel secrets',consistency:'read table by table, page by page; not a single transaction'};
 const saved=await store('manifest',manifest);
 // Fichiers d’un passage antérieur du même jour, puis jours au-delà de la rotation et ancien format.
 const listed=async prefix=>{const r=await client.storage.from(BUCKET).list(prefix,{limit:1000});if(r.error)throw r.error;return r.data||[];};
 const stale=(await listed(folder)).map(f=>`${folder}/${f.name}`).filter(p=>!written.includes(p));
 const oldest=new Date(+now-(KEEP_DAYS-1)*864e5).toISOString().slice(0,10);
 for(const entry of await listed('daily')) {
  if(/^day-\d\.json\.gz$/.test(entry.name))stale.push('daily/'+entry.name);
  else if(/^\d{4}-\d{2}-\d{2}$/.test(entry.name)&&entry.name<oldest)stale.push(...(await listed('daily/'+entry.name)).map(f=>`daily/${entry.name}/${f.name}`));
 }
 if(stale.length){const r=await client.storage.from(BUCKET).remove(stale);if(r.error)throw r.error;}
 return {ok:true,path:saved.path,created_at:manifest.created_at,sha256:saved.sha256,bytes:Object.values(tables).flatMap(t=>t.parts).reduce((n,p)=>n+p.bytes,0),retention:`${KEEP_DAYS} rolling daily snapshots`,scope:manifest.scope};
}
