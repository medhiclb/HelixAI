import React, { useState } from "react";
import { readAll, saveRecord } from "../store";

const order = ["cabinets", "contacts", "notes", "meetings", "events"];

function key(record, entity) {
  const name = (record.name || "").trim().toLowerCase();
  if (entity === "contacts") return (record.email || "").trim().toLowerCase() || name;
  if (entity === "meetings" || entity === "events") {
    return JSON.stringify([name, new Date(record.starts_at).getTime()]);
  }
  return name;
}

function validRecord(record) {
  if (!record || !order.includes(record.entity) || typeof record.source_key !== "string" ||
      !/^(google-calendar|crm-import):[\w-]+$/.test(record.source_key) ||
      typeof record.name !== "string" || !record.name.trim() || record.name.length > 250) return false;
  for (const field of ["email", "role", "phone", "description", "cabinet_source", "contact_source"]) {
    if (record[field] !== undefined && (typeof record[field] !== "string" || record[field].length > 2000)) return false;
  }
  if (!["meetings", "events"].includes(record.entity)) return true;
  return typeof record.starts_at === "string" && typeof record.ends_at === "string" &&
    new Date(record.starts_at) < new Date(record.ends_at);
}

export function PlanningImport({ workspace, owner, refresh, contactsOnly = false }) {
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
          payload.records.length > 300 || !payload.records.every(validRecord)) throw Error("Fichier d’import invalide.");
      const selected = contactsOnly
        ? payload.records.filter(record => record.entity === "contacts" || record.entity === "cabinets")
        : payload.records;
      if (!selected.length) throw Error("Ce fichier ne contient aucun contact ni entreprise.");
      setRecords(selected);
      setMessage(selected.length + " éléments prêts à importer.");
    } catch (error) { setMessage(error.message); }
  }

  async function save() {
    setBusy(true);
    let added = 0;
    let updated = 0;
    let skipped = 0;
    try {
      const current = await readAll(workspace);
      const resolved = new Map();
      for (const entity of order) {
        for (const record of current[entity]) {
          if (record.source_key) resolved.set(record.source_key, record.id);
        }
      }
      for (const record of [...records].sort((a, b) => order.indexOf(a.entity) - order.indexOf(b.entity))) {
        const candidates = ["meetings", "events"].includes(record.entity)
          ? [...current.meetings, ...current.events] : current[record.entity];
        const existing = candidates.find(item => item.id === resolved.get(record.source_key)) ||
          candidates.find(item => key(item, record.entity) === key(record, record.entity)) ||
          (record.entity === "contacts"
            ? candidates.find(item => (!item.email?.trim() || !record.email?.trim()) &&
                item.name?.trim().toLowerCase() === record.name.trim().toLowerCase() &&
                (!item.cabinet_id || !resolved.has(record.cabinet_source) ||
                  item.cabinet_id === resolved.get(record.cabinet_source)))
            : undefined);
        const cabinetId = resolved.get(record.cabinet_source);
        const contactId = resolved.get(record.contact_source);
        if (existing) {
          resolved.set(record.source_key, existing.id);
          if (record.entity === "contacts") {
            const missing = {};
            for (const field of ["email", "role", "phone"]) {
              if (!existing[field]?.trim() && record[field]?.trim()) missing[field] = record[field].trim();
            }
            if (!existing.cabinet_id && cabinetId) missing.cabinet_id = cabinetId;
            if (Object.keys(missing).length) {
              const saved = await saveRecord(record.entity, { ...existing, ...missing }, workspace);
              Object.assign(existing, saved);
              updated++;
              continue;
            }
          }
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
        const fields = { id, owner, name: record.name.trim(), source_key: record.source_key };
        for (const field of ["email", "role", "phone", "description", "starts_at", "ends_at"]) {
          if (record[field]) fields[field] = record[field];
        }
        if (record.all_day === true) fields.all_day = true;
        if (record.source_key.startsWith("google-calendar:")) fields.source = "Google Agenda";
        if (cabinetId) fields.cabinet_id = cabinetId;
        if (contactId) fields.contact_id = contactId;
        const saved = await saveRecord(record.entity, fields, workspace);
        current[record.entity].push(saved);
        resolved.set(record.source_key, saved.id);
        added++;
      }
      setRecords([]);
      setMessage(added + " ajout(s), " + updated + " contact(s) complété(s), " + skipped + " déjà présent(s).");
    } catch (error) {
      setMessage(added + " ajout(s) avant l’arrêt. Relance l’import pour les éléments restants. " + error.message);
    } finally {
      try { await refresh(); } finally { setBusy(false); }
    }
  }

  return <details className="panel team-tools">
    <summary>{contactsOnly ? "Importer des contacts" : "Importer des fiches ou des rendez-vous"}</summary>
    <label>Fichier d’import CRM
      <input type="file" accept=".json,application/json" disabled={busy} onChange={event => {
        const file = event.target.files?.[0];
        if (file) choose(file);
        event.target.value = "";
      }} />
    </label>
    {message && <p role="status">{message}</p>}
    {records.length > 0 && <button type="button" className="secondary" disabled={busy} onClick={save}>
      {busy ? "Import en cours…" : "Importer dans le CRM"}
    </button>}
  </details>;
}
