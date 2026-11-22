import React, { useEffect, useState } from "react";
import { FileText, Image as ImageIcon } from "lucide-react";
import { db } from "../store";
import { loadGoogle } from "./GoogleLogin.jsx";

const scope = "https://www.googleapis.com/auth/gmail.readonly";
const limit = 10 * 1024 * 1024;

function parts(part, path = "0") {
  const nested = (part?.parts || []).flatMap((child, index) => parts(child, path + "." + index));
  return part?.filename && (part.body?.attachmentId || part.body?.data)
    ? [{ ...part, key: path }, ...nested] : nested;
}

function plainBody(part) {
  if (part?.mimeType === "text/plain" && !part.filename && part.body?.data) {
    try {
      const decoded = atob(part.body.data.replaceAll("-", "+").replaceAll("_", "/"));
      const bytes = Uint8Array.from(decoded, char => char.charCodeAt(0));
      return new TextDecoder().decode(bytes);
    } catch {
      return "";
    }
  }
  for (const child of part?.parts || []) {
    const body = plainBody(child);
    if (body) return body;
  }
  return "";
}

function header(message, name) {
  return message.payload?.headers?.find(field => field.name.toLowerCase() === name)?.value;
}

function previewType(bytes) {
  const starts = signature => signature.every((byte, index) => bytes[index] === byte);
  if (starts([37, 80, 68, 70, 45])) return "application/pdf";
  if (starts([137, 80, 78, 71, 13, 10, 26, 10])) return "image/png";
  if (starts([255, 216, 255])) return "image/jpeg";
  if (starts([71, 73, 70, 56])) return "image/gif";
  return "";
}

export function GmailAttachments({ email }) {
  const [clientId, setClientId] = useState("");
  const [token, setToken] = useState("");
  const [query, setQuery] = useState("{Helix Actelyo Plaiades}");
  const [attachmentsOnly, setAttachmentsOnly] = useState(false);
  const [results, setResults] = useState(null);
  const [next, setNext] = useState(null);
  const [message, setMessage] = useState(null);
  const [file, setFile] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    Promise.all([db.auth.googleChallenge(), loadGoogle()]).then(([result]) => {
      if (result.error || !result.clientId) throw new Error("Connexion Google indisponible.");
      if (active) setClientId(result.clientId);
    }).catch(error => { if (active) setError(error.message); });
    return () => { active = false; };
  }, []);
  useEffect(() => () => { if (file) URL.revokeObjectURL(file.url); }, [file]);

  function connect() {
    setError("");
    const oauth = window.google.accounts.oauth2;
    oauth.initTokenClient({
      client_id: clientId, scope, hint: email, include_granted_scopes: false,
      callback: result => {
        if (result.error || !oauth.hasGrantedAllScopes(result, scope)) {
          setError("Google n’a pas autorisé la lecture de Gmail.");
          return;
        }
        setToken(result.access_token);
      },
      error_callback: () => setError("Connexion Gmail interrompue."),
    }).requestAccessToken();
  }

  async function get(path, params) {
    const response = await fetch("https://gmail.googleapis.com/gmail/v1/users/me/" + path +
      (params ? "?" + new URLSearchParams(params) : ""), {
      headers: { Authorization: "Bearer " + token },
    });
    if (response.status === 401) {
      setToken(""); setResults(null); setNext(null); setMessage(null); setFile(null);
      throw new Error("Session Gmail expirée. Reconnecte ton compte Google.");
    }
    if (!response.ok) {
      const details = await response.json().catch(() => null);
      if (details?.error?.details?.some(entry => entry.reason === "SERVICE_DISABLED")) {
        throw new Error("L’API Gmail doit être activée dans le projet Google Cloud Helix CRM.");
      }
      throw new Error("Gmail n’a pas pu charger ces données.");
    }
    return response.json();
  }

  async function run(action) {
    setBusy(true);
    setError("");
    try { await action(); }
    catch (error) { setError(error.message); }
    finally { setBusy(false); }
  }

  async function loadMessages(q, pageToken) {
    const params = { q, maxResults: "25" };
    if (pageToken) params.pageToken = pageToken;
    const list = await get("messages", params);
    const rows = await Promise.all((list.messages || []).map(({ id }) =>
      get("messages/" + encodeURIComponent(id), { format: "metadata", metadataHeaders: "Subject" })));
    setResults(previous => pageToken ? [...previous, ...rows] : rows);
    setNext(list.nextPageToken ? { q, token: list.nextPageToken } : null);
  }

  function search(event) {
    event.preventDefault();
    setFile(null);
    setMessage(null);
    setResults(null);
    setNext(null);
    run(async () => {
      const profile = await get("profile");
      if (profile.emailAddress?.toLowerCase() !== email?.toLowerCase()) {
        setToken("");
        throw new Error("Reconnecte Gmail avec la même adresse que celle du CRM.");
      }
      await loadMessages([attachmentsOnly ? "has:attachment" : "", query.trim()].filter(Boolean).join(" "));
    });
  }

  function openAttachment(attachment) {
    setFile(null);
    run(async () => {
      const body = attachment.body;
      if (body.size > limit) throw new Error("Cette pièce jointe dépasse 10 Mo.");
      const data = body.data || (await get("messages/" + encodeURIComponent(message.id) +
        "/attachments/" + encodeURIComponent(body.attachmentId))).data;
      if (!data || data.length > Math.ceil(limit * 4 / 3) + 4) throw new Error("Pièce jointe indisponible ou trop volumineuse.");
      const bytes = Uint8Array.from(atob(data.replaceAll("-", "+").replaceAll("_", "/")), char => char.charCodeAt(0));
      if (bytes.length > limit) throw new Error("Cette pièce jointe dépasse 10 Mo.");
      const type = previewType(bytes);
      setFile({ name: attachment.filename, type, url: URL.createObjectURL(new Blob([bytes], { type: type || "application/octet-stream" })) });
    });
  }

  const attachments = message ? parts(message.payload) : [];

  return <section className="panel team-tools">
    <h2>Messages Gmail</h2>
    {!token && <button type="button" className="secondary" disabled={!clientId} onClick={connect}>Connecter Gmail en lecture seule</button>}
    {token && <form onSubmit={search}>
      <label>Rechercher dans Gmail
        <input value={query} onChange={event => setQuery(event.target.value)} placeholder="Sujet, expéditeur ou mots-clés Gmail" />
      </label>
      <label className="mail-attachment-filter">
        <span><input type="checkbox" checked={attachmentsOnly}
          onChange={event => setAttachmentsOnly(event.target.checked)} /> Avec pièces jointes uniquement</span>
      </label>
      <button type="submit" className="secondary" disabled={busy}>Rechercher</button>
    </form>}
    {busy && <p role="status">Chargement…</p>}
    {error && <p role="alert">{error}</p>}
    {results?.length === 0 && <p>Aucun mail trouvé.</p>}
    {results?.map(row => <div className="team-row" key={row.id}>
      <div>{header(row, "subject") || "Sans objet"}</div>
      <button type="button" className="secondary" disabled={busy} onClick={() => {
        setMessage(null); setFile(null);
        run(async () => setMessage(await get("messages/" + encodeURIComponent(row.id), { format: "full" })));
      }}>Lire le mail</button>
    </div>)}
    {next && <button type="button" className="secondary" disabled={busy}
      onClick={() => run(() => loadMessages(next.q, next.token))}>Afficher les mails suivants</button>}
    {message && <section className="panel team-tools">
      <h3>{header(message, "subject") || "Sans objet"}</h3>
      <p>{header(message, "from")}</p>
      <div className="gmail-message-body">{plainBody(message.payload) || message.snippet || "Aucun texte disponible."}</div>
      <h4>{attachments.length} pièce{attachments.length === 1 ? "" : "s"} jointe{attachments.length === 1 ? "" : "s"}</h4>
      <div className="gmail-attachment-cards">
        {attachments.map(attachment => {
          const Icon = attachment.mimeType?.startsWith("image/") ? ImageIcon : FileText;
          return <button type="button" className="secondary gmail-attachment-card" key={attachment.key}
            disabled={busy} onClick={() => openAttachment(attachment)}>
            <Icon size={23} aria-hidden="true" />
            <span><strong>{attachment.filename}</strong>
              <small>{Math.ceil((attachment.body.size || 0) / 1024)} Ko · Ouvrir</small></span>
          </button>;
        })}
      </div>
      {file && <div>
        <a className="secondary" download={file.name} href={file.url}>Télécharger {file.name}</a>
        <button type="button" className="secondary" onClick={() => setFile(null)}>Fermer</button>
        {file.type === "application/pdf" ? <iframe title={file.name} src={file.url}
          style={{ width: "100%", height: "65vh", border: 0 }} /> :
          file.type ? <img src={file.url} alt={file.name} style={{ display: "block", maxWidth: "100%", maxHeight: "65vh" }} /> :
          <p>Aperçu indisponible pour ce format.</p>}
      </div>}
    </section>}
  </section>;
}
