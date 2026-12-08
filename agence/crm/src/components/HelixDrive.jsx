import React, { useContext, useEffect, useState } from "react";
import { ArrowLeft, ChevronRight, FileText, Folder, HardDrive, Search } from "lucide-react";
import { GoogleSessions } from "../google-sessions.js";
import { useGoogleConfig, connectGoogle } from "./googleToken.js";

const root = { id: "1yJ7sJrrPaDbrLPTKQNG-N_n3HvDcR_1y", name: "Helix" };
const actelyo = { id: "1htXBnWwDxNOqDjDmfw_ipa4rnzDj0aJa", name: "Actelyo" };
const actelyoFolders = [
  actelyo,
  { id: "1l-iRgTd_3rDVV9pfnr2lEuwYVIMSJDD8", name: "Présentation commerciale" },
  { id: "1YbRz7FbgWbd2vwMT_IzAGIO2xWzcz5f_", name: "TechnoDroit et salon" },
  { id: "1gvdEux09EPN2Goe4YguZG8pckh_iWpdb", name: "Stratégie et prospection" },
  { id: "1CUkLAS3h1YGUIK_B8yFrhilc7Df7gM5d", name: "Documentation du logiciel" },
];
const myDrive = { id: "root", name: "Mon Drive" };
const shortcuts = [
  myDrive, { id: "sharedWithMe", name: "Partagés avec moi" }, root, ...actelyoFolders,
  { id: "1x8hS9NYoYOtlluJMNcO5PPAyZyRmsjHV", name: "Comptes rendus Helix" },
  { id: "19c9IpbJatJIiRpAI-s43lyOuEvGHY7Os", name: "Clients Helix" },
  { id: "1CqeNfxTaHZ4V8oGmndM7BN9WGotPru1H", name: "Livrables de prospection Helix" },
];
const folderType = "application/vnd.google-apps.folder";
const scope = "https://www.googleapis.com/auth/drive.metadata.readonly";

function isFolder(file) {
  return (file.shortcutDetails?.targetMimeType || file.mimeType) === folderType;
}

function targetId(file) {
  return file.shortcutDetails?.targetId || file.id;
}

export function HelixDrive({ actelyoOnly = false, initialFolder }) {
  const [account, setAccount] = useState("");
  const { driveCredential: credential, setDriveCredential: setCredential } = useContext(GoogleSessions);
  const [path, setPath] = useState([initialFolder || (actelyoOnly ? actelyo : myDrive)]);
  const [page, setPage] = useState({ files: [] });
  const [preview, setPreview] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState("");
  const folder = path.at(-1);

  const { clientId, offline } = useGoogleConfig(setError);

  function connect(prompt) {
    connectGoogle({
      service: "drive", offline, clientId, scope, prompt, onError: setError,
      denied: "L’accès en lecture aux métadonnées Drive n’a pas été autorisé.",
      interrupted: "La connexion Drive a été interrompue.",
      onCredential: next => { setAccount(""); setCredential(next); },
    });
  }

  useEffect(() => {
    if (!credential) return;
    const controller = new AbortController();
    fetch("https://www.googleapis.com/drive/v3/about?fields=user(emailAddress)", {
      headers: { Authorization: "Bearer " + credential.token },
      signal: controller.signal,
    }).then(response => response.ok ? response.json() : null).then(profile => {
      if (!controller.signal.aborted) setAccount(profile?.user?.emailAddress || "");
    }).catch(() => {});
    return () => controller.abort();
  }, [credential]);

  async function list(signal, nextPage) {
    if (credential.expires <= Date.now()) {
      setBusy(false);
      setCredential(null);
      setError("La session Drive a expiré. Reconnecte Google Drive.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const params = new URLSearchParams({
        q: (folder.id === "sharedWithMe" ? "sharedWithMe" : `'${folder.id}' in parents`) + " and trashed = false",
        fields: "nextPageToken,files(id,name,mimeType,shortcutDetails(targetId,targetMimeType))",
        supportsAllDrives: "true",
        includeItemsFromAllDrives: "true",
        orderBy: "folder,name_natural",
        pageSize: "100",
      });
      if (search) {
        const term = search.replaceAll("\\", "\\\\").replaceAll("'", "\\'");
        params.set("q", params.get("q") + ` and name contains '${term}'`);
      }
      if (nextPage) params.set("pageToken", nextPage);
      const response = await fetch("https://www.googleapis.com/drive/v3/files?" + params, {
        headers: {
          Authorization: "Bearer " + credential.token,
          ...(folder.resourceKey && { "X-Goog-Drive-Resource-Keys": folder.id + "/" + folder.resourceKey }),
        },
        signal,
      });
      if (response.status === 401 && !signal.aborted) {
        setCredential(active => active === credential ? null : active);
        throw new Error("Reconnecte Google Drive pour continuer.");
      }
      if (!response.ok) {
        const details = await response.json().catch(() => null);
        if (details?.error?.errors?.some(entry => entry.reason === "accessNotConfigured")) {
          throw new Error("L’API Google Drive doit être activée dans le projet Google Cloud Helix CRM.");
        }
        throw new Error("Impossible de charger ce dossier. Vérifie les droits de ton compte Google.");
      }
      const result = await response.json();
      if (!signal.aborted) setPage(previous => ({
        files: nextPage ? [...previous.files, ...(result.files || [])] : result.files || [],
        next: result.nextPageToken,
      }));
    } catch (error) {
      if (!signal.aborted) setError(error.message);
    } finally {
      if (!signal.aborted) setBusy(false);
    }
  }

  const listing = React.useRef(null);
  useEffect(() => {
    const controller = new AbortController();
    listing.current = controller;
    setPage({ files: [] });
    setPreview(null);
    if (credential) list(controller.signal);
    return () => controller.abort();
  }, [folder.id, credential, search]);

  function navigate(nextPath) {
    setQuery("");
    setSearch("");
    setPath(nextPath);
  }

  return <section className={`panel drive-explorer${initialFolder ? " drive-explorer-embedded" : ""}`}>
    {!initialFolder && <nav className="drive-navigation" aria-label="Dossiers favoris">
      <div className="drive-navigation-title"><HardDrive size={17} /> {actelyoOnly ? "Actelyo" : "Drive Helix"}</div>
      {(actelyoOnly ? actelyoFolders : shortcuts).map(item => <button type="button"
        key={item.id} aria-pressed={path[0].id === item.id} onClick={() => navigate([item])}>
        <Folder size={16} aria-hidden="true" /><span>{item.name}</span>
      </button>)}
    </nav>}
    <div className="drive-main">
      <header className="drive-toolbar">
        <nav className="drive-breadcrumbs" aria-label="Chemin du dossier">
          {path.map((item, index) => <React.Fragment key={index + ":" + item.id}>
            {index > 0 && <ChevronRight size={13} aria-hidden="true" />}
            {index === path.length - 1 ? <strong aria-current="location">{item.name}</strong> :
              <button type="button" onClick={() => navigate(path.slice(0, index + 1))}>{item.name}</button>}
          </React.Fragment>)}
        </nav>
        {credential && <div>
          {account && <small>Compte Drive : {account}</small>}
          <button type="button" className="secondary" onClick={() => {
            setAccount("");
            setCredential(null);
            connect("select_account");
          }}>Changer de compte Google</button>
        </div>}
        {credential && !preview && <div className="drive-search">
          <Search size={16} aria-hidden="true" />
          <input type="search" aria-label="Rechercher dans ce dossier" placeholder="Rechercher dans ce dossier"
            value={query} onChange={event => {
              setQuery(event.target.value);
              if (!event.target.value) setSearch("");
            }} onKeyDown={event => {
              if (event.key !== "Enter") return;
              event.preventDefault();
              setSearch(query.trim());
            }} />
          <button type="button" className="secondary" onClick={() => setSearch(query.trim())}>Rechercher</button>
        </div>}
      </header>
      <div className="drive-content">
        {!credential && <div className="drive-empty">
          <Folder size={30} aria-hidden="true" />
          <h3>Ouvrir ce dossier</h3>
          <button type="button" className="primary" disabled={!clientId} onClick={() => connect()}>Connecter Google Drive</button>
        </div>}
        {error && <p role="alert" className="error">{error}</p>}
        {credential && (preview ? <div className="drive-preview">
          <div className="drive-preview-header">
            <button type="button" className="secondary" onClick={() => setPreview(null)}><ArrowLeft size={16} /> Retour aux fichiers</button>
            <strong>{preview.name}</strong>
            <a href={`https://drive.google.com/open?id=${encodeURIComponent(targetId(preview))}`}
              target="_blank" rel="noopener noreferrer">Ouvrir dans Google Drive</a>
          </div>
          <iframe title={preview.name} src={`https://drive.google.com/file/d/${encodeURIComponent(targetId(preview))}/preview`} />
        </div> : <>
          {busy && <p role="status">Chargement du dossier…</p>}
          {!busy && !error && !page.files.length && <p className="drive-empty">{search ? "Aucun résultat dans ce dossier." : "Ce dossier est vide."}</p>}
          <ul className="drive-file-list">
            {page.files.map(file => {
              const Icon = isFolder(file) ? Folder : FileText;
              return <li key={file.id}><button type="button" className="drive-file-row"
                onClick={() => isFolder(file) ? navigate([...path, { name: file.name, id: targetId(file) }]) : setPreview(file)}>
                <Icon size={18} aria-hidden="true" /><span>{file.name}</span><ChevronRight size={16} aria-hidden="true" />
              </button></li>;
            })}
          </ul>
          {page.next && <button type="button" className="secondary" disabled={busy}
            onClick={() => list(listing.current.signal, page.next)}>Afficher la suite</button>}
        </>)}
      </div>
    </div>
  </section>;
}
