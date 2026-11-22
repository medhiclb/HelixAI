import { useEffect, useState } from "react";
import { db } from "../store";
import { loadGoogle } from "./GoogleLogin.jsx";

const scope = "https://www.googleapis.com/auth/calendar.events.readonly";

export function useGoogleAgenda(user, weekStart, weekEnd) {
  const [clientId, setClientId] = useState("");
  const [token, setToken] = useState("");
  const [items, setItems] = useState([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!user || !db?.auth.googleChallenge) return;
    let active = true;
    Promise.all([db.auth.googleChallenge(), loadGoogle()]).then(([result]) => {
      if (result.error || !result.clientId) throw new Error("Connexion Google indisponible.");
      if (active) setClientId(result.clientId);
    }).catch(error => { if (active) setError(error.message); });
    return () => { active = false; };
  }, [user?.id]);

  function connect() {
    setError("");
    const oauth = window.google.accounts.oauth2;
    oauth.initTokenClient({
      client_id: clientId, scope, hint: user.email, include_granted_scopes: false,
      callback: result => {
        if (result.error || !oauth.hasGrantedAllScopes(result, scope)) {
          setError("Google Agenda n’a pas autorisé la lecture des événements.");
          return;
        }
        setToken(result.access_token);
      },
      error_callback: () => setError("Connexion Google Agenda interrompue."),
    }).requestAccessToken();
  }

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
              setToken("");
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
  }, [token, user?.id, weekStart, weekEnd]);

  return { items, error, busy: !!token && busy, connected: !!token, canConnect: !!clientId, connect };
}
