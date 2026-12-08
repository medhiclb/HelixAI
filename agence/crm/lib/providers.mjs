import { jsonFetch } from "./server.mjs";
import { emails, googleBody, safeNext, AppError } from "./crm.mjs";
export const googleBase = "https://www.googleapis.com/calendar/v3/calendars/";
export const graph = "https://graph.microsoft.com/v1.0";
export const calendarBase = (c) =>
  c.provider === "google"
    ? googleBase + encodeURIComponent(c.calendar_id || "primary")
    : c.calendar_id === "primary"
    ? graph + "/me/calendar"
    : graph + "/me/calendars/" + encodeURIComponent(c.calendar_id);
const header = (m, name) =>
  m.payload?.headers?.find((h) => h.name.toLowerCase() === name)?.value || "";
export function googleMessage(m) {
  return {
    external_id: m.id,
    sender: header(m, "from"),
    recipients: [...emails(header(m, "to")), ...emails(header(m, "cc"))],
    subject: header(m, "subject"),
    sent_at: new Date(Number(m.internalDate)).toISOString(),
    snippet: m.snippet || "",
    body_text: googleBody(m.payload).slice(0, 100000),
    thread_id: m.threadId,
    internet_message_id: header(m, "message-id"),
    deleted: (m.labelIds || []).includes("TRASH"),
  };
}
export function microsoftMessage(m) {
  return {
    external_id: m.id,
    sender: m.from?.emailAddress?.address || "",
    recipients: [...(m.toRecipients || []), ...(m.ccRecipients || [])]
      .map((x) => x.emailAddress?.address)
      .filter(Boolean),
    subject: m.subject || "",
    sent_at: m.sentDateTime || m.receivedDateTime,
    snippet: m.bodyPreview || "",
    body_text:
      m.body?.contentType?.toLowerCase() === "text"
        ? m.body.content.slice(0, 100000)
        : m.bodyPreview || "",
    thread_id: m.conversationId,
    internet_message_id: m.internetMessageId,
    deleted: false,
  };
}
export function normalizeGoogleEvent(e) {
  return {
    external_id: e.id,
    name: e.summary || "Rendez-vous",
    starts_at: e.start?.dateTime || e.start?.date,
    ends_at: e.end?.dateTime || e.end?.date,
    all_day: !!e.start?.date,
    location: e.location || e.hangoutLink || "",
    attendees: (e.attendees || []).map((x) => x.email).filter(Boolean),
    description: e.description || "",
    private: e.visibility === "private" || e.visibility === "confidential",
    cancelled: e.status === "cancelled",
    free: e.transparency === "transparent",
    can_edit: !!e.organizer?.self,
    crm_id: e.extendedProperties?.private?.helix_id,
    remote_etag: e.etag,
  };
}
const utc = (value) =>
  !value ? null : /([zZ]|[+-]\d\d:\d\d)$/.test(value) ? value : value + "Z";
export function normalizeMicrosoftEvent(e) {
  return {
    external_id: e.id,
    name: e.subject || "Rendez-vous",
    starts_at: utc(e.start?.dateTime),
    ends_at: utc(e.end?.dateTime),
    all_day: e.isAllDay || false,
    location: e.location?.displayName || e.onlineMeeting?.joinUrl || "",
    attendees: (e.attendees || [])
      .map((x) => x.emailAddress?.address)
      .filter(Boolean),
    description: e.bodyPreview || "",
    private: ["private", "confidential"].includes(e.sensitivity),
    cancelled: e.isCancelled || false,
    free: e.showAs === "free",
    can_edit: !!e.isOrganizer,
    // 08/12/2026 : la publication envoie transactionId = identifiant de la fiche CRM.
    crm_id: e.transactionId || undefined,
    remote_etag: e["@odata.etag"],
  };
}
// 08/12/2026 : la relève lit d’abord les en-têtes (expéditeur, destinataires, objet) ; le corps
// n’est demandé que pour les messages qui concernent un contact du CRM (messageBody), au lieu
// de télécharger chaque mail en entier pour en écarter la plupart. Les brouillons sont exclus,
// et un message Outlook placé dans « Éléments supprimés » est marqué supprimé.
const mailHeaders = (token) => ({
  Authorization: `Bearer ${token}`,
  Prefer: 'outlook.body-content-type="text"',
});
export async function messagePage(connection, token, state) {
  const headers = mailHeaders(token);
  if (connection.provider === "google") {
    const params = new URLSearchParams({
      maxResults: "25",
      q: `after:${Math.floor(
        new Date(state.since).getTime() / 1000
      )} -in:trash -in:spam -in:drafts`,
    });
    if (state.next) params.set("pageToken", state.next);
    const page = await jsonFetch(
      "https://gmail.googleapis.com/gmail/v1/users/me/messages?" + params,
      { headers }
    );
    const metadata = new URLSearchParams({ format: "metadata" });
    for (const name of ["From", "To", "Cc", "Subject", "Message-ID"])
      metadata.append("metadataHeaders", name);
    const result = [];
    for (let i = 0; i < (page.messages || []).length; i += 5) {
      const batch = await Promise.all(
        page.messages
          .slice(i, i + 5)
          .map((m) =>
            jsonFetch(
              `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(
                m.id
              )}?${metadata}`,
              { headers }
            )
          )
      );
      result.push(
        ...batch
          .filter((m) => !(m.labelIds || []).includes("DRAFT"))
          .map((m) => ({ ...googleMessage(m), body_text: undefined }))
      );
    }
    return { items: result, next: page.nextPageToken || null };
  }
  if (!state.deleted_folder)
    state.deleted_folder =
      (await jsonFetch(graph + "/me/mailFolders/deleteditems?$select=id", { headers })).id || null;
  const url = state.next
    ? safeNext(state.next, "microsoft")
    : graph +
      "/me/messages?" +
      new URLSearchParams({
        $top: "25",
        $orderby: "lastModifiedDateTime asc",
        $filter: `lastModifiedDateTime ge ${state.since} and isDraft eq false`,
        $select:
          "id,subject,from,toRecipients,ccRecipients,sentDateTime,receivedDateTime,bodyPreview,conversationId,internetMessageId,parentFolderId,isDraft",
      });
  const page = await jsonFetch(url, { headers });
  return {
    items: (page.value || [])
      .filter((m) => !m.isDraft)
      .map((m) => ({
        ...microsoftMessage(m),
        body_text: undefined,
        deleted: !!state.deleted_folder && m.parentFolderId === state.deleted_folder,
      })),
    next: page["@odata.nextLink"] || null,
  };
}
// 08/12/2026 : suivi des suppressions Gmail. La relève exclut la corbeille et ne revoit jamais
// un message effacé : un mail supprimé dans Gmail restait donc visible dans la boîte commune.
// L’historique de Gmail (users.history.list depuis un historyId) donne les messages effacés
// (messageDeleted) et ceux mis à la corbeille ou restaurés (étiquette TRASH ajoutée ou retirée).
// Coût de quota : 2 unités par page d’historique, 1 pour le profil, 5 par message relu.
const gmailApi = "https://gmail.googleapis.com/gmail/v1/users/me";
export async function gmailHistoryId(token) {
  const profile = await jsonFetch(gmailApi + "/profile", { headers: mailHeaders(token) });
  if (!profile.historyId) throw new AppError("Réponse Gmail incomplète.", 502);
  return String(profile.historyId);
}
// Une page d’historique : identifiant Gmail → supprimé (true) ou restauré (false), dans l’ordre
// des événements. Un historyId trop ancien (environ une semaine) fait répondre 404 à Gmail :
// l’erreur remonte avec providerStatus, et l’appelant se replie sur une relecture complète.
export async function gmailHistoryPage(token, start, next) {
  const params = new URLSearchParams({ startHistoryId: start, maxResults: "500" });
  for (const type of ["messageDeleted", "labelAdded", "labelRemoved"])
    params.append("historyTypes", type);
  if (next) params.set("pageToken", next);
  const page = await jsonFetch(gmailApi + "/history?" + params, { headers: mailHeaders(token) });
  const changes = new Map();
  const trash = (x) => (x.labelIds || []).includes("TRASH");
  for (const h of page.history || []) {
    for (const x of h.messagesDeleted || []) if (x.message?.id) changes.set(x.message.id, true);
    for (const x of h.labelsAdded || []) if (x.message?.id && trash(x)) changes.set(x.message.id, true);
    for (const x of h.labelsRemoved || []) if (x.message?.id && trash(x)) changes.set(x.message.id, false);
  }
  return { changes, next: page.nextPageToken || null, history: page.historyId ? String(page.historyId) : null };
}
// État actuel d’un message : effacé (404) ou à la corbeille, sinon présent.
export async function gmailDeleted(token, id) {
  try {
    const m = await jsonFetch(
      `${gmailApi}/messages/${encodeURIComponent(id)}?format=minimal&fields=id,labelIds`,
      { headers: mailHeaders(token) }
    );
    return (m.labelIds || []).includes("TRASH");
  } catch (error) {
    if (error.providerStatus === 404) return true;
    throw error;
  }
}
export async function messageBody(connection, token, message) {
  const headers = mailHeaders(token);
  if (connection.provider === "google") {
    const full = await jsonFetch(
      `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(
        message.external_id
      )}?format=full`,
      { headers }
    );
    return googleBody(full.payload).slice(0, 100000);
  }
  const full = await jsonFetch(
    graph + "/me/messages/" + encodeURIComponent(message.external_id) + "?$select=body,bodyPreview",
    { headers }
  );
  return microsoftMessage(full).body_text;
}
export async function calendarPage(connection, token, state) {
  const headers = {
    Authorization: `Bearer ${token}`,
    Prefer: 'outlook.timezone="UTC"',
  };
  const base = calendarBase(connection);
  const params =
    connection.provider === "google"
      ? new URLSearchParams({
          maxResults: "100",
          singleEvents: "true",
          showDeleted: "true",
          timeMin: state.start,
          timeMax: state.end,
        })
      : new URLSearchParams({
          startDateTime: state.start,
          endDateTime: state.end,
          $top: "100",
        });
  if (connection.provider === "google" && state.next)
    params.set("pageToken", state.next);
  const url =
    connection.provider === "google"
      ? base + "/events?" + params
      : state.next
      ? safeNext(state.next, "microsoft")
      : base + "/calendarView?" + params;
  const page = await jsonFetch(url, { headers });
  return {
    items:
      connection.provider === "google"
        ? (page.items || []).map(normalizeGoogleEvent)
        : (page.value || []).map(normalizeMicrosoftEvent),
    next:
      connection.provider === "google"
        ? page.nextPageToken || null
        : page["@odata.nextLink"] || null,
  };
}
