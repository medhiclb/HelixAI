import { createContext, useCallback, useEffect, useRef, useState } from "react";

export const GoogleSessions = createContext(null);

function expiration(credential) {
  return credential?.expiresAt ?? credential?.expires;
}

// 08/12/2026 : le renouvellement par le serveur n’est demandé qu’après un échange durable
// réussi sur ce navigateur. Sans CRM_GOOGLE_LOGIN_CLIENT_SECRET, aucun échange n’a lieu,
// donc aucune requête de plus : le CRM se comporte comme avant. La marque ne contient que
// l’identifiant de l’utilisateur, jamais de jeton.
const offlineMark = service => "helix-crm:google-offline:" + service;

export function rememberOffline(service, userId) {
  try {
    if (userId) localStorage.setItem(offlineMark(service), userId);
    else localStorage.removeItem(offlineMark(service));
  } catch {
    // Sans stockage, la connexion durable vaut pour l’onglet ouvert seulement.
  }
}

function offlineRemembered(service, userId) {
  try {
    return localStorage.getItem(offlineMark(service)) === userId;
  } catch {
    return false;
  }
}

export function useGoogleSession(service, userId) {
  const key = "helix-crm:google:" + service;
  const current = useRef(null);
  const [session, setSession] = useState(null);

  useEffect(() => {
    const previous = current.current;
    current.current = null;
    if (!userId && !previous) return;
    let restored = null;
    try {
      const saved = JSON.parse(sessionStorage.getItem(key));
      if (userId && saved?.userId === userId &&
        typeof saved.credential?.token === "string" && expiration(saved.credential) > Date.now()) {
        restored = saved.credential;
      } else {
        sessionStorage.removeItem(key);
      }
    } catch {
      // La navigation reste utilisable si le navigateur refuse le stockage.
    }
    current.current = userId ? { userId, credential: restored } : null;
    setSession(current.current);
  }, [key, userId]);

  const setCredential = useCallback(update => {
    const active = current.current;
    if (!active || active.userId !== userId) return;
    const credential = typeof update === "function" ? update(active.credential) : update;
    if (credential === active.credential) return;
    const next = { userId, credential };
    current.current = next;
    try {
      if (credential && expiration(credential) > Date.now()) sessionStorage.setItem(key, JSON.stringify(next));
      else sessionStorage.removeItem(key);
    } catch {
      // L’autorisation reste disponible en mémoire.
    }
    setSession(next);
  }, [key, userId]);

  const credential = session?.userId === userId ? session?.credential ?? null : null;
  useEffect(() => {
    if (!credential) return;
    const timer = setTimeout(() => {
      setCredential(active => active === credential ? null : active);
    }, Math.max(0, expiration(credential) - Date.now()));
    return () => clearTimeout(timer);
  }, [credential, setCredential]);

  useEffect(() => {
    if (!userId || session?.userId !== userId || credential || !offlineRemembered(service, userId)) return;
    const controller = new AbortController();
    offlineRequest("google_offline_refresh", service, undefined, controller.signal)
      .then(restored => {
        if (controller.signal.aborted) return;
        // Cookie absent, révoqué ou d’un autre compte : on cesse de le redemander.
        if (!restored || restored.userId !== userId) rememberOffline(service, null);
        else setCredential(active => active || restored);
      }).catch(() => {});
    return () => controller.abort();
  }, [service, userId, session?.userId, credential, setCredential]);

  return [expiration(credential) > Date.now() ? credential : null, setCredential];
}

export async function offlineRequest(action, service, code, signal) {
  const response = await fetch("/api/postgres-access", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Requested-With": "HelixCRM" },
    body: JSON.stringify({ action, service, code }),
    signal,
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || "Connexion Google indisponible.");
  return result.credential;
}
