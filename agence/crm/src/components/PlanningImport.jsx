import React, { useState } from "react";
import { readAll, saveRecord } from "../store";

function key(record) {
  return JSON.stringify([record.name.trim().toLowerCase(), new Date(record.starts_at).getTime()]);
}

export function PlanningImport({ workspace, owner, refresh }) {
  const [records, setRecords] = useState([]);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function choose(file) {
    setRecords([]);
    setMessage("");
    try {
      if (file.size > 1024 * 1024) throw Error("Fichier trop volumineux.");
      const payload = JSON.parse(await file.text());
      if (payload.version !== 1 || !Array.isArray(payload.records) || !payload.records.length ||
          payload.records.length > 300 || !payload.records.every(record =>
            record && ["meetings", "events"].includes(record.entity) &&
            typeof record.source_key === "string" && /^google-calendar:[\w-]+$/.test(record.source_key) &&
            typeof record.name === "string" && record.name.trim() && record.name.length <= 250 &&
            typeof record.starts_at === "string" && typeof record.ends_at === "string" &&
            new Date(record.starts_at) < new Date(record.ends_at))) throw Error("Fichier d’import invalide.");
      setRecords(payload.records);
      setMessage(payload.records.length + " rendez-vous et événements prêts à importer.");
    } catch (error) { setMessage(error.message); }
  }

  async function save() {
    setBusy(true);
    let added = 0;
    let skipped = 0;
    try {
      const current = await readAll(workspace);
      const existing = [...current.meetings, ...current.events];
      const sources = new Set(existing.map(record => record.source_key));
      const schedules = new Set(existing.map(key));
      for (const record of records) {
        if (sources.has(record.source_key) || schedules.has(key(record))) {
          skipped++;
          continue;
        }
        const hash = new Uint8Array(await crypto.subtle.digest(
          "SHA-256", new TextEncoder().encode(workspace + ":" + record.source_key)
        )).slice(0, 16);
        hash[6] = (hash[6] & 15) | 128;
        hash[8] = (hash[8] & 63) | 128;
        const hex = Array.from(hash, byte => byte.toString(16).padStart(2, "0")).join("");
        const id = [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join("-");
        await saveRecord(record.entity, {
          id, owner, name: record.name.trim(), starts_at: record.starts_at, ends_at: record.ends_at,
          all_day: record.all_day === true, source: "Google Agenda", source_key: record.source_key,
        }, workspace);
        sources.add(record.source_key);
        schedules.add(key(record));
        added++;
      }
      setRecords([]);
      setMessage(added + " ajout(s), " + skipped + " déjà présent(s).");
    } catch (error) {
      setMessage(added + " ajout(s) avant l’arrêt. Relance l’import pour les éléments restants. " + error.message);
    } finally {
      try { await refresh(); } finally { setBusy(false); }
    }
  }

  return <details className="panel team-tools">
    <summary>Importer des rendez-vous depuis un fichier</summary>
    <label>Fichier d’import du planning
      <input type="file" accept=".json,application/json" disabled={busy} onChange={event => {
        const file = event.target.files?.[0];
        if (file) choose(file);
        event.target.value = "";
      }} />
    </label>
    {message && <p role="status">{message}</p>}
    {records.length > 0 && <button type="button" className="secondary" disabled={busy} onClick={save}>
      {busy ? "Import en cours…" : "Importer dans ce planning"}
    </button>}
  </details>;
}
