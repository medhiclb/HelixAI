import { useEffect, useState } from "react";
import { db } from "../store";
import { loadGoogle } from "./GoogleLogin.jsx";

// 08/12/2026 : flux commun d’autorisation Google côté navigateur (Agenda, Gmail, Drive).
// Il était recopié dans trois composants, avec des écarts de garde et de messages.
export function useGoogleClient(onError, enabled = true, key = "") {
  const [clientId, setClientId] = useState("");
  useEffect(() => {
    if (!enabled || typeof db?.auth.googleChallenge !== "function") return;
    let active = true;
    Promise.all([db.auth.googleChallenge(), loadGoogle()]).then(([result]) => {
      if (result.error || !result.clientId) throw new Error("Connexion Google indisponible.");
      if (active) setClientId(result.clientId);
    }).catch(error => { if (active) onError(error.message); });
    return () => { active = false; };
  }, [enabled, key]);
  return clientId;
}

export function requestGoogleToken({ clientId, scope, hint, denied, interrupted, onToken, onError }) {
  onError("");
  const oauth = window.google.accounts.oauth2;
  oauth.initTokenClient({
    client_id: clientId, scope, ...(hint ? { hint } : {}), include_granted_scopes: false,
    callback: result => {
      if (result.error || !oauth.hasGrantedAllScopes(result, scope)) {
        onError(denied);
        return;
      }
      onToken(result);
    },
    error_callback: () => onError(interrupted),
  }).requestAccessToken();
}
