import { useEffect, useState } from "react";
import { useGoogleConfig, connectGoogle } from "./googleToken.js";

const scope = "https://www.googleapis.com/auth/calendar.events.readonly";

// 22/11/2026 : l’autorisation vient de l’application (google-sessions.js) pour survivre
// aux changements d’écran et de semaine.
export function useGoogleAgenda(user, weekStart, weekEnd, credential, setCredential) {
  const currentCredential = credential?.userId === user?.id ? credential : null;
  const token = currentCredential && currentCredential.expiresAt > Date.now() ? currentCredential.token : "";
  const expired = currentCredential && !token;
  const [items, setItems] = useState([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const { clientId, offline } = useGoogleConfig(setError, !!user, user?.id);

  function connect() {
    connectGoogle({
      service: "agenda", offline, userId: user.id, clientId, scope, hint: user.email, onError: setError,
      denied: "Google Agenda n’a pas autorisé la lecture des événements.",
      interrupted: "Connexion Google Agenda interrompue.",
      onCredential: setCredential,
    });
  }

  useEffect(() => {
    if (!token) return;
    const timer = setTimeout(() => {
      setCredential(current => current?.token === token ? null : current);
      setError("La session Google Agenda a expiré. Reconnecte ton compte.");
    }, Math.max(0, currentCredential.expiresAt - Date.now()));
    return () => clearTimeout(timer);
  }, [token, currentCredential, setCredential]);

  useEffect(() => {
    setItems([]);
    if (!token || !user) return;
    const controller = new AbortController();
    const { signal } = controller;
    const base = "https://www.googleapis.com/calendar/v3/calendars/primary/events";
    const params = new URLSearchParams({
      timeMin: weekStart, timeMax: weekEnd, singleEvents: "true", maxResults: "250",
      fields: "nextPageToken,summary,items(id,status,summary,start,end,visibility,htmlLink)",
    });
    async function load() {
      setBusy(true);
      setError("");
      try {
        const events = [];
        do {
          const response = await fetch(base + "?" + params, {
            headers: { Authorization: "Bearer " + token }, signal,
          });
          if (!response.ok) {
            if (response.status === 401) {
              setCredential(current => current?.token === token ? null : current);
              throw new Error("La session Google Agenda a expiré. Reconnecte ton compte.");
            }
            const details = await response.json().catch(() => null);
            if (details?.error?.details?.some(item => item.reason === "SERVICE_DISABLED")) {
              throw new Error("L’API Google Agenda doit être activée dans le projet Google Cloud Helix CRM.");
            }
            throw new Error("Impossible de charger Google Agenda.");
          }
          const page = await response.json();
          for (const event of page.items || []) {
            const startsAt = event.start?.dateTime || (event.start?.date && event.start.date + "T00:00:00");
            const endsAt = event.end?.dateTime || (event.end?.date && event.end.date + "T00:00:00");
            if (!startsAt || !endsAt || event.status === "cancelled") continue;
            const hidden = ["private", "confidential"].includes(event.visibility);
            const sourceUrl = !hidden && typeof event.htmlLink === "string" &&
              /^https:\/\/www\.google\.com\/calendar\//.test(event.htmlLink) ? event.htmlLink : null;
            events.push({
              id: "google-agenda:" + event.id,
              source_key: "google-calendar:" + event.id,
              name: hidden ? "Occupé" : event.summary || "Événement Google Agenda",
              starts_at: startsAt, ends_at: endsAt, all_day: Boolean(event.start.date),
              entity: "google", owner: user.id, member_ids: [user.id], sourceUrl,
            });
          }
          if (page.nextPageToken) params.set("pageToken", page.nextPageToken);
          else params.delete("pageToken");
        } while (params.has("pageToken"));
        if (!signal.aborted) setItems(events);
      } catch (error) {
        if (!signal.aborted) setError(error.message);
      } finally {
        if (!signal.aborted) setBusy(false);
      }
    }
    load();
    return () => controller.abort();
  }, [token, user?.id, weekStart, weekEnd, setCredential]);

  return { items: token ? items : [], error: error || (expired ? "La session Google Agenda a expiré. Reconnecte ton compte." : ""), busy: !!token && busy, connected: !!token, canConnect: !!clientId, connect };
}
