import {maintainFiles} from "../lib/team-maintenance.mjs";
import { timingSafeEqual } from "node:crypto";
import { admin, check, fail, AppError } from "../lib/server.mjs";
import { backupBusinessData } from "../lib/backup.mjs";
import {syncExternalCalendar} from "../lib/calendars.mjs";
import { syncConnection } from "../lib/sync.mjs";
// 08/12/2026 : la tâche ne passe qu’une fois par jour (plan Vercel Hobby, voir README). Elle
// enchaînait une seule page par compte puis, seulement après, les agendas externes et les
// documents : risque de dépasser 60 s. Tout part en parallèle et chaque compte enchaîne ses
// pages tant qu’il reste du temps avant la limite.
const LIMIT = 50000;
export default async function handler(req, res) {
  try {
    const started = Date.now();
    const expected = "Bearer " + process.env.CRON_SECRET,
      actual = req.headers.authorization || "";
    if (
      req.method !== "GET" ||
      !process.env.CRON_SECRET ||
      Buffer.byteLength(actual) !== Buffer.byteLength(expected) ||
      !timingSafeEqual(Buffer.from(actual), Buffer.from(expected))
    )
      throw new AppError("Non autorisé.", 401);
    const client = admin();
    const left = () => started + LIMIT - Date.now();
    const backupTask=backupBusinessData(client).catch(()=>({ok:false,error:"La sauvegarde métier n’a pas abouti. Vérifiez le stockage et les journaux serveur."}));
    const retentionTask=client.rpc("crm_maintenance",{activity_days:180}).then(check).catch(()=>({ok:false}));
    const documentsTask=maintainFiles(client).catch(()=>({ok:false}));
    const calendarsTask=(async()=>{
      // Trié par dernière tentative : un agenda en échec ne passe plus toujours en premier.
      const accounts=check(await client.from("crm_calendar_accounts").select("*").order("last_attempt_at",{nullsFirst:true}).order("last_sync_at",{nullsFirst:true}).limit(5));
      return Promise.all(accounts.map(async a=>{
        try{
          check(await client.from("crm_calendar_accounts").update({last_attempt_at:new Date().toISOString()}).eq("id",a.id));
          return {id:a.id,ok:true,...await syncExternalCalendar(client,a)};
        }catch{return {id:a.id,ok:false};}
      }));
    })().catch(()=>[]);
    const connections = check(
      await client
        .from("crm_connections")
        .select("*")
        .lte("next_sync_at", new Date().toISOString())
        .order("next_sync_at")
        .limit(10)
    );
    const results = await Promise.all(
      connections.map(async (c) => {
        let pages = 0, pending = true;
        try {
          while (pending && left() > 10000) {
            const r = await syncConnection(client, c, left() - 2000);
            pending = r.pending;
            pages++;
          }
          return { id: c.id, ok: true, pending, pages };
        } catch {
          return { id: c.id, ok: false, pages };
        }
      })
    );
    const [calendars,documents,retention,backup]=await Promise.all([calendarsTask,documentsTask,retentionTask,backupTask]);
    res.status(backup.ok?200:503).json({ processed: results, calendars, documents, retention, backup });
  } catch (e) {
    fail(res, e);
  }
}
