import { AppError, decrypt, encrypt } from "./server.mjs";

// 22/11/2026 : connexions Google durables (Gmail, Drive, Agenda) en mode PostgreSQL. Le jeton
// de renouvellement reste chiffré dans un cookie HttpOnly lié à l’utilisateur et au service ;
// le navigateur ne reçoit que des jetons d’accès d’une heure. Sans
// CRM_GOOGLE_LOGIN_CLIENT_SECRET et TOKEN_ENCRYPTION_KEY, rien ne change : `credential: null`.

const scopes = {
  gmail: "https://www.googleapis.com/auth/gmail.readonly",
  drive: "https://www.googleapis.com/auth/drive.metadata.readonly",
  agenda: "https://www.googleapis.com/auth/calendar.events.readonly",
};
const cookieAge = 365 * 86400;

export function googleOfflineReady() {
  return Boolean(process.env.CRM_GOOGLE_LOGIN_CLIENT_ID &&
    process.env.CRM_GOOGLE_LOGIN_CLIENT_SECRET &&
    /^[a-f0-9]{64}$/i.test(process.env.TOKEN_ENCRYPTION_KEY || ""));
}

export async function googleOffline(req, res, user) {
  const { service, action, code } = req.body;
  if (!Object.hasOwn(scopes, service)) throw new AppError("Service Google inconnu.", 400);
  if (req.headers["x-requested-with"] !== "HelixCRM") throw new AppError("Requête refusée.", 403);
  if (!googleOfflineReady()) return res.json({ credential: null });
  const name = "__Host-helix-offline-" + service;
  const save = (value, age) => res.setHeader("Set-Cookie",
    `${name}=${value}; Max-Age=${age}; Path=/; Secure; HttpOnly; SameSite=Lax`);
  const stored = req.headers.cookie?.split(/;\s*/).find(part => part.startsWith(name + "="))?.slice(name.length + 1);
  let previous;
  try {
    if (stored) previous = decrypt(stored);
  } catch {
    save("", 0);
  }
  if (previous?.userId !== user.id || previous?.service !== service) previous = null;
  const exchange = action === "google_offline_exchange";
  if (!exchange && !previous?.refreshToken) return res.json({ credential: null });
  if (exchange && (typeof code !== "string" || !code || code.length > 2048)) {
    throw new AppError("Code Google invalide.", 400);
  }

  const params = new URLSearchParams({
    client_id: process.env.CRM_GOOGLE_LOGIN_CLIENT_ID,
    client_secret: process.env.CRM_GOOGLE_LOGIN_CLIENT_SECRET,
    // Code obtenu par la fenêtre surgissante de Google (ux_mode popup) : Google attend
    // « postmessage » comme adresse de retour, pas l’origine du CRM.
    ...(exchange ? { grant_type: "authorization_code", code, redirect_uri: "postmessage" }
      : { grant_type: "refresh_token", refresh_token: previous.refreshToken }),
  });
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST", body: params, signal: AbortSignal.timeout(10000),
  });
  const tokens = await response.json();
  if (!response.ok) {
    if (!exchange && tokens.error === "invalid_grant") {
      save("", 0);
      return res.json({ credential: null });
    }
    throw new AppError("Impossible de renouveler la connexion Google.", 502);
  }

  const lifetime = Number(tokens.expires_in);
  if (!tokens.access_token || !Number.isFinite(lifetime) || lifetime <= 0 ||
    (tokens.scope && !tokens.scope.split(/\s+/).includes(scopes[service])) || (exchange && !tokens.scope)) {
    throw new AppError("L’accès Google demandé n’a pas été accordé.", 403);
  }
  if (exchange) {
    const identity = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
      headers: { Authorization: "Bearer " + tokens.access_token },
      signal: AbortSignal.timeout(10000),
    });
    const profile = identity.ok ? await identity.json() : null;
    if (!profile?.email_verified || profile.email?.toLowerCase() !== user.email) {
      throw new AppError("Utilise le même compte Google que pour le CRM.", 403);
    }
  }
  const refreshToken = tokens.refresh_token || previous?.refreshToken;
  if (!refreshToken) throw new AppError("Google n’a pas accordé l’accès durable. Relance la connexion.", 403);
  if (exchange || tokens.refresh_token) {
    save(encrypt({ userId: user.id, service, refreshToken }), cookieAge);
  }
  const expiresAt = Date.now() + lifetime * 1000;
  return res.json({ credential: { userId: user.id, token: tokens.access_token, expiresAt, expires: expiresAt } });
}
