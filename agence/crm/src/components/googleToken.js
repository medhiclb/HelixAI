import { useEffect, useState } from "react";
import { db } from "../store";
import { loadGoogle } from "./GoogleLogin.jsx";
import { offlineRequest, rememberOffline } from "../google-sessions.js";

// 08/12/2026 : flux commun d’autorisation Google côté navigateur (Agenda, Gmail, Drive).
// Il était recopié dans trois composants, avec des écarts de garde et de messages.
// Le serveur annonce aussi s’il sait garder une connexion durable (`offline`), ce qui
// n’arrive que si CRM_GOOGLE_LOGIN_CLIENT_SECRET et TOKEN_ENCRYPTION_KEY sont posés.
export function useGoogleConfig(onError, enabled = true, key = "") {
  const [config, setConfig] = useState({ clientId: "", offline: false });
  useEffect(() => {
    if (!enabled || typeof db?.auth.googleChallenge !== "function") return;
    let active = true;
    Promise.all([db.auth.googleChallenge(), loadGoogle()]).then(([result]) => {
      if (result.error || !result.clientId) throw new Error("Connexion Google indisponible.");
      if (active) setConfig({ clientId: result.clientId, offline: result.offline === true });
    }).catch(error => { if (active) onError(error.message); });
    return () => { active = false; };
  }, [enabled, key]);
  return config;
}

export function useGoogleClient(onError, enabled = true, key = "") {
  return useGoogleConfig(onError, enabled, key).clientId;
}

export function requestGoogleToken({ clientId, scope, hint, prompt, denied, interrupted, onToken, onError }) {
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
  }).requestAccessToken(prompt ? { prompt } : undefined);
}

// Autorisation partagée entre les écrans (voir google-sessions.js) : même forme pour un
// jeton du navigateur et pour un jeton renouvelé par le serveur (`expires` sert à Drive).
export function tokenCredential(result, userId) {
  const lifetime = Number(result.expires_in);
  if (!result.access_token || !Number.isFinite(lifetime) || lifetime <= 0) return null;
  const expiresAt = Date.now() + lifetime * 1000;
  return { ...(userId ? { userId } : {}), token: result.access_token, expiresAt, expires: expiresAt };
}

// Connexion durable : Google remet un code au navigateur, le serveur l’échange et garde le
// jeton de renouvellement chiffré dans un cookie HttpOnly. Le navigateur ne voit jamais ce
// jeton, seulement des jetons d’accès d’une heure.
function requestGoogleCode({ service, clientId, scope, hint, prompt, denied, interrupted, onCredential, onError }) {
  onError("");
  window.google.accounts.oauth2.initCodeClient({
    client_id: clientId,
    scope: scope + " openid email",
    ...(hint ? { hint } : {}),
    ...(prompt === "select_account" ? { select_account: true } : {}),
    include_granted_scopes: false,
    ux_mode: "popup",
    callback: async result => {
      try {
        if (result.error || !result.code) throw new Error(denied);
        const credential = await offlineRequest("google_offline_exchange", service, result.code);
        if (!credential) throw new Error("Connexion Google durable indisponible.");
        rememberOffline(service, credential.userId);
        onCredential(credential);
      } catch (error) {
        onError(error.message);
      }
    },
    error_callback: () => onError(interrupted),
  }).requestCode();
}

// Sans connexion durable annoncée par le serveur, c’est exactement le flux du navigateur
// d’avant (jeton d’une heure).
export function connectGoogle({ offline, userId, onCredential, ...options }) {
  if (offline) {
    requestGoogleCode({ ...options, onCredential });
    return;
  }
  requestGoogleToken({
    ...options,
    onToken: result => {
      const credential = tokenCredential(result, userId);
      if (!credential) {
        options.onError("Google n’a pas renvoyé de session valide.");
        return;
      }
      onCredential(credential);
    },
  });
}
