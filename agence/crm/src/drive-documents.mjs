export function driveDocumentId(value){
 try{const u=new URL(value);if(u.protocol!=='https:'||!['drive.google.com','docs.google.com'].includes(u.hostname))return null;return u.pathname.match(/^\/(?:file|document|spreadsheets|presentation)\/d\/([a-zA-Z0-9_-]+)(?:\/|$)/)?.[1]||null;}catch{return null;}
}

export function driveLinks(records) {
 const links = new Map();
 for (const record of records) {
  // Texte écrit par un visiteur du site (formulaire de contact) : ses liens Drive ne deviennent
  // pas des aperçus ouverts avec le compte Google de l’équipe (hameçonnage, audit du 09/12/2026).
  if (record.site_delivery_id) continue;
  for (const line of (record.description || "").split("\n")) {
   for (const match of line.matchAll(/https:\/\/[^\s<>"')]+/g)) {
    const href = match[0].replace(/[.,;]+$/, "");
    let url;
    try { url = new URL(href); } catch { continue; }
    const file = driveDocumentId(href);
    const folder = url.hostname === "drive.google.com" && url.pathname.match(/^\/drive\/folders\/([\w-]+)\/?$/)?.[1];
    if ((!file && !folder) || links.has(file || folder)) continue;
    const label = line.slice(0, match.index).trim().replace(/[:–—]+\s*$/, "").trim();
    const resourceKey = url.searchParams.get("resourcekey");
    const preview = file && new URL(url.pathname.replace(
      /^(\/(?:file|document|spreadsheets|presentation)\/d\/[\w-]+)(?:\/.*)?$/, "$1/preview"
    ), url.origin);
    if (preview && resourceKey) preview.searchParams.set("resourcekey", resourceKey);
    links.set(file || folder, { href, file, folder, resourceKey, previewUrl: preview?.href,
      label: label || record.name || "Document Drive" });
   }
  }
 }
 return [...links.values()];
}
