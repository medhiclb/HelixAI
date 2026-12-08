import { randomUUID } from "node:crypto";
import { access, check, withBudget, decrypt, remainingBudget } from "./server.mjs";
import { stableId, emails, AppError } from "./crm.mjs";
import { messagePage, messageBody, calendarPage, gmailHistoryId, gmailHistoryPage, gmailDeleted } from "./providers.mjs";
import { imapPage } from "./imap.mjs";
import { isAllowedEmail, SHARED_WORKSPACE } from "./access.mjs";
export async function recordsForSync(client,workspace,entities,contains) {
  const rows=[];
  for(let offset=0;;offset+=500) {
    let q=client.from("crm_records").select("id,entity,data,revision").eq("workspace_id",workspace).in("entity",entities).order("id").range(offset,offset+499);
    if(contains) q=q.contains("data",contains);
    const page=check(await q);
    rows.push(...page);
    if(page.length<500)return rows;
  }
}
export function chunks(values,size) {
  const out=[];
  for(let i=0;i<values.length;i+=size)out.push(values.slice(i,i+size));
  return out;
}
// 08/12/2026 : comparaison stable d’une fiche de rendez-vous, sans la génération du cycle
// (qui change à chaque passage) ni l’ordre des clés.
const canonical=value=>JSON.stringify(value,(_k,v)=>v&&typeof v==="object"&&!Array.isArray(v)?Object.fromEntries(Object.entries(v).filter(([k,x])=>k!=="generation"&&x!==undefined).sort(([a],[b])=>a.localeCompare(b))):v);
export const sameMeeting=(before,after)=>canonical(before)===canonical(after);
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// 08/12/2026 : fiches déjà connues pour une page d’agenda, en lectures groupées.
// crm_id (helix_id côté Google, transactionId côté Microsoft) rattache un événement publié
// depuis le CRM même si la mise à jour de la fiche après publication a échoué : sans cela,
// la synchronisation créait un doublon. On ne rattache qu’une fiche du même propriétaire,
// pas encore liée à un autre compte.
export async function meetingsForPage(client,connection,events) {
  const select=()=>client.from("crm_records").select("id,data,revision").eq("workspace_id",connection.workspace_id).eq("entity","meetings");
  const byId=new Map(),byCrmId=new Map(),byExternal=new Map();
  const ids=events.map(e=>stableId(`${connection.id}:${connection.calendar_id}:${e.external_id}`));
  for(const part of chunks(ids,50))for(const r of check(await select().in("id",part)))byId.set(r.id,r);
  const crmIds=[...new Set(events.map(e=>e.crm_id).filter(x=>typeof x==="string"&&uuid.test(x)))];
  for(const part of chunks(crmIds,50))for(const r of check(await select().in("id",part)))
    if(r.data?.owner===connection.user_id&&(!r.data.external_id||r.data.connection_id===connection.id))byCrmId.set(r.id,r);
  const externals=[...new Set(events.map(e=>e.external_id).filter(Boolean))];
  for(const part of chunks(externals,20))for(const r of check(await select().contains("data",{connection_id:connection.id}).in("data->>external_id",part)))
    if(!byExternal.has(r.data.external_id))byExternal.set(r.data.external_id,r);
  return {byId,byCrmId,byExternal};
}
// 08/12/2026 : propage dans la boîte commune les suppressions faites dans Gmail (corbeille ou
// effacement), avant la relève, à partir de l’historyId gardé dans sync_state.gmail. Seule la
// colonne deleted change : la ligne garde son entreprise, son suivi et ses pièces jointes, comme
// un message Outlook placé dans « Éléments supprimés ». Sans historyId valable (premier passage,
// ou plus d’une semaine sans synchronisation : 404 de Gmail), on relit l’état de chaque message
// déjà enregistré, par tranches et dans le budget de la fonction, après avoir pris l’historyId
// courant : ce qui change pendant la relecture sera vu par l’historique au passage suivant.
// L’étape s’arrête quand il reste moins de 20 s, pour laisser la relève et l’agenda passer.
export async function followGmailDeletions(client, connection, token, state) {
  let g = { ...state.gmail };
  const mark = async (changes) => {
    for (const value of [true, false]) {
      const ids = [...changes].filter(([, v]) => v === value).map(([id]) => id);
      for (const part of chunks(ids, 50))
        check(await client.from("crm_messages").update({ deleted: value })
          .eq("workspace_id", connection.workspace_id).eq("user_id", connection.user_id)
          .eq("provider", "google").in("external_id", part).neq("deleted", value));
    }
  };
  if (g.history && !g.recheck) {
    for (let pages = 0; pages < 5 && remainingBudget() > 20000; pages++) {
      let page;
      try {
        page = await gmailHistoryPage(token, g.history, g.next);
      } catch (error) {
        if (error.providerStatus !== 404) throw error;
        g = {};
        break;
      }
      await mark(page.changes);
      if (page.next) g.next = page.next;
      else {
        g = { history: page.history || g.history };
        break;
      }
    }
  }
  if (!g.history || g.recheck) {
    if (!g.recheck && remainingBudget() > 20000)
      g = { recheck: { base: await gmailHistoryId(token), after: "" } };
    for (let checked = 0; g.recheck && checked < 200 && remainingBudget() > 20000; ) {
      const stored = check(await client.from("crm_messages").select("external_id,deleted")
        .eq("workspace_id", connection.workspace_id).eq("user_id", connection.user_id)
        .eq("provider", "google").gt("external_id", g.recheck.after)
        .order("external_id").limit(50));
      const changes = new Map();
      for (const part of chunks(stored, 5)) {
        const now = await Promise.all(part.map((m) => gmailDeleted(token, m.external_id)));
        part.forEach((m, i) => now[i] !== m.deleted && changes.set(m.external_id, now[i]));
      }
      await mark(changes);
      checked += stored.length;
      if (stored.length < 50) g = { history: g.recheck.base };
      else g.recheck = { ...g.recheck, after: stored.at(-1).external_id };
    }
  }
  state.gmail = g;
}
export function syncConnection(client, connection, milliseconds = 45000) {
  return withBudget(() => syncImplementation(client, connection), milliseconds);
}
async function syncImplementation(client, connection) {
  if (connection.workspace_id !== SHARED_WORKSPACE) throw new AppError("Espace Helix requis.",403);
  const lock = randomUUID();
  const acquired = check(
    await client.rpc("crm_claim_sync", { c: connection.id, lock_id: lock })
  );
  if (!acquired)
    throw new AppError(
      "Une synchronisation de ce compte est déjà en cours.",
      409
    );
  const begin = new Date().toISOString();
  let state;
  let mailCount = 0,
    eventCount = 0;
  try {
    connection=check(await client.from('crm_connections').select('*').eq('id',connection.id).single());
    state={...connection.sync_state};
    const { data: member } = await client
      .from("crm_members")
      .select("user_id")
      .eq("workspace_id", connection.workspace_id)
      .eq("user_id", connection.user_id)
      .single();
    if (!member)
      throw new AppError(
        "Le propriétaire du compte ne fait plus partie de l’espace.",
        403
      );
    const {data: owner} = await client.auth.admin.getUserById(connection.user_id);
    if (!owner?.user?.email_confirmed_at || !(await isAllowedEmail(client, owner.user.email))) throw new AppError("Accès révoqué.",403);
    const token = connection.provider === "imap" ? null : await access(client, connection);
    const records=await recordsForSync(client,connection.workspace_id,["cabinets","contacts"]);
    // 08/12/2026 : un contact sans entreprise compte aussi (comme l’annonce la boîte commune) ;
    // sa valeur est null, et seul le rattachement à une entreprise reste facultatif.
    const lookup = new Map(
      records
        .map((r) => [
          r.data.email?.trim().toLowerCase(),
          r.entity === "cabinets" ? r.id : r.data.cabinet_id || null,
        ])
        .filter(([email]) => email)
    );
    if (connection.provider === "imap") {
      let page;
      try {page=await imapPage(decrypt(connection.encrypted_tokens),state.imap,lookup);}
      catch {throw new AppError("Relève IMAP impossible. Vérifiez les autorisations et les paramètres de la messagerie.",502);}
      if(page.items.length) check(await client.from("crm_messages").upsert(page.items.map(m=>({...m,workspace_id:connection.workspace_id,user_id:connection.user_id,provider:"imap",shared:true})),{onConflict:"workspace_id,user_id,provider,external_id"}));
      state.imap=page.state;
      check(await client.from("crm_connections").update({sync_state:state,last_sync_at:begin,sync_error:null,next_sync_at:new Date(Date.now()+(page.pending?15000:60000)).toISOString()}).eq("id",connection.id).eq("sync_lock_id",lock));
      return {messages:page.items.length,meetings:0,pending:page.pending};
    }
    state.mail = state.mail || {
      since: new Date(Date.now() - 30 * 86400000).toISOString(),
      cycle: begin,
    };
    if (!state.mail.cycle) state.mail.cycle = begin;
    if (connection.provider === "google")
      await followGmailDeletions(client, connection, token, state);
    const messages = await messagePage(connection, token, state.mail);
    for (const m of messages.items) {
      const sender = emails(m.sender)[0];
      const direction =
        sender === connection.email.toLowerCase() ? "sent" : "received";
      const related = [
        sender,
        ...m.recipients.map((x) => x.toLowerCase()),
      ].filter((x) => x !== connection.email.toLowerCase());
      const contacts = related.filter((x) => lookup.has(x));
      if (!contacts.length) continue;
      const cabinet_id = contacts.map((x) => lookup.get(x)).find(Boolean) || null;
      // Corps lu seulement pour un message retenu, et pas pour un message supprimé.
      const body_text = m.deleted ? undefined : await messageBody(connection, token, m);
      check(
        await client.from("crm_messages").upsert(
          {
            ...m,
            body_text,
            workspace_id: connection.workspace_id,
            user_id: connection.user_id,
            provider: connection.provider,
            cabinet_id,
            direction,
            shared: connection.share_emails,
          },
          { onConflict: "workspace_id,user_id,provider,external_id" }
        )
      );
      mailCount++;
    }
    state.mail = messages.next
      ? { ...state.mail, next: messages.next }
      : {
          since: new Date(
            new Date(state.mail.cycle).getTime() - 300000
          ).toISOString(),
          next: null,
        };
    // Commit mail progress independently. A calendar failure must not lose the mail cursor.
    check(
      await client
        .from("crm_connections")
        .update({ sync_state: state })
        .eq("id", connection.id)
        .eq("sync_lock_id", lock)
    );
    state.calendar = state.calendar || {
      start: new Date(Date.now() - 30 * 86400000).toISOString(),
      end: new Date(Date.now() + 180 * 86400000).toISOString(),
      generation: randomUUID(),
    };
    const page = await calendarPage(connection, token, state.calendar);
    const generation = state.calendar.generation;
    // 08/12/2026 : un rendez-vous inchangé n’est plus réécrit à chaque cycle (une ligne
    // d’historique et une révision de plus par minute). On retient seulement son identifiant,
    // pour ne pas le croire supprimé de l’agenda en fin de cycle.
    const kept = new Set(state.calendar.kept || []);
    const known = await meetingsForPage(client, connection, page.items);
    const busy = [],
      released = [];
    let interrupted = false;
    for (const event of page.items) {
      // Assez de temps pour finir proprement : la même page reprendra au passage suivant.
      if (remainingBudget() < 5000) {
        interrupted = true;
        break;
      }
      const id = stableId(
        `${connection.id}:${connection.calendar_id}:${event.external_id}`
      );
      // A calendar event created in the CRM keeps its original record identity (no duplicate).
      const existing =
        known.byId.get(id) ||
        known.byCrmId.get(event.crm_id) ||
        known.byExternal.get(event.external_id) ||
        null;
      if (event.cancelled) {
        released.push(id);
        // Déjà annulé : rien à réécrire.
        if (existing && existing.data.status !== "Annulé") {
          const changed=check(await client.from("crm_records").update({data:{...existing.data,status:"Annulé"}}).eq("id",existing.id).eq("revision",existing.revision).select("id").maybeSingle());
          if(!changed)throw new AppError("Ce rendez-vous a changé pendant la synchronisation. Réessayez.",409);
        }
        continue;
      }
      if (
        !event.starts_at ||
        !event.ends_at ||
        new Date(event.ends_at) <= new Date(event.starts_at)
      )
        continue;
      const cabinet_id = event.private
        ? null
        : event.attendees.map((x) => lookup.get(x.toLowerCase())).find(Boolean);
      if (cabinet_id || existing) {
        if (event.private) {
          if (existing)
            check(
              await client.from("crm_records").delete().eq("id", existing.id)
            );
        } else {
          const recordId = existing?.id || id;
          const recordData={
                ...existing?.data,
                ...event,
                ...(existing?.data?.calendar_dirty
                  ? {
                      name: existing.data.name,
                      starts_at: existing.data.starts_at,
                      ends_at: existing.data.ends_at,
                      description: existing.data.description,
                      location: existing.data.location,
                      remote_etag: existing.data.remote_etag,
                    }
                  : {}),
                id: recordId,
                cabinet_id: cabinet_id || existing?.data?.cabinet_id || "",
                attendees: existing?.data?.calendar_dirty
                  ? existing.data.attendees
                  : event.attendees.join(", "),
                owner: connection.user_id,
                provider: connection.provider,
                calendar_id: connection.calendar_id,
                connection_id: connection.id,
                generation,
                status:
                  existing?.data?.status === "Réalisé" ? "Réalisé" : "Prévu",
                calendar_linked: true,
              };
          if (existing && sameMeeting(existing.data, recordData)) {
            kept.add(existing.id);
          } else {
            const write=existing
              ? client.from("crm_records").update({data:recordData}).eq("id",recordId).eq("revision",existing.revision)
              : client.from("crm_records").insert({id:recordId,workspace_id:connection.workspace_id,entity:"meetings",data:recordData});
            const written=check(await write.select("id").maybeSingle());
            if(!written)throw new AppError("Un rendez-vous a changé pendant la synchronisation. Elle reprendra sans écraser vos modifications.",409);
            kept.delete(recordId);
            eventCount++;
          }
        }
      }
      // Busy slots contain no title, participants, location or description.
      if (!event.free)
        busy.push({
          id,
          workspace_id: connection.workspace_id,
          user_id: connection.user_id,
          connection_id: connection.id,
          external_id: event.external_id,
          generation,
          starts_at: event.starts_at,
          ends_at: event.ends_at,
        });
      else released.push(id);
    }
    // 08/12/2026 : créneaux écrits en une fois par page plutôt qu’un appel par événement.
    if (busy.length)
      check(
        await client
          .from("crm_busy_slots")
          .upsert(busy, { onConflict: "connection_id,external_id" })
      );
    for (const ids of chunks(released, 50))
      check(await client.from("crm_busy_slots").delete().in("id", ids));
    if (interrupted) {
      state.calendar = { ...state.calendar, kept: [...kept] };
    } else if (page.next) {
      state.calendar = { ...state.calendar, kept: [...kept], next: page.next };
    } else {
      check(
        await client
          .from("crm_busy_slots")
          .delete()
          .eq("connection_id", connection.id)
          .neq("generation", generation)
          .gte("starts_at", state.calendar.start)
          .lt("starts_at", state.calendar.end)
      );
      // 08/12/2026 : la fenêtre avance chaque jour ; sans cette purge, les créneaux passés
      // s’accumulaient et le planning relisait des milliers de lignes inutiles.
      check(
        await client
          .from("crm_busy_slots")
          .delete()
          .eq("connection_id", connection.id)
          .lt("ends_at", new Date(Date.now() - 30 * 86400000).toISOString())
      );
      const imported=await recordsForSync(client,connection.workspace_id,["meetings"],{connection_id:connection.id});
      for (const r of imported) {
        if (
          r.data.generation !== generation &&
          !kept.has(r.id) &&
          r.data.status !== "Annulé" &&
          r.data.starts_at >= state.calendar.start &&
          r.data.starts_at < state.calendar.end
        ) {
          const marked=check(await client.from("crm_records").update({data:{...r.data,status:"Annulé"}}).eq("id",r.id).eq("revision",r.revision).select("id").maybeSingle());
          if(!marked)throw new AppError("Un rendez-vous a changé pendant la synchronisation. Réessayez.",409);
        }
      }
      state.calendar = null;
    }
    const pending =
      interrupted || !!state.mail?.next || !!state.calendar?.next ||
      (connection.provider === "google" && (!state.gmail?.history || !!state.gmail?.next || !!state.gmail?.recheck));
    check(
      await client
        .from("crm_connections")
        .update({
          sync_state: state,
          last_sync_at: begin,
          sync_error: null,
          next_sync_at: new Date(
            Date.now() + (pending ? 15000 : 300000)
          ).toISOString(),
        })
        .eq("id", connection.id)
        .eq("sync_lock_id", lock)
    );
    return { messages: mailCount, meetings: eventCount, pending };
  } catch (error) {
    await client
      .from("crm_connections")
      .update({
        sync_error: error.message,
        next_sync_at: new Date(Date.now() + 900000).toISOString(),
      })
      .eq("id", connection.id)
      .eq("sync_lock_id", lock);
    throw error;
  } finally {
    await client
      .from("crm_connections")
      .update({ sync_locked_until: null, sync_lock_id: null })
      .eq("id", connection.id)
      .eq("sync_lock_id", lock);
  }
}
