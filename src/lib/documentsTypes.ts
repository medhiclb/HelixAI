import { apiFetch } from "@/lib/endpoint";
import { t } from "@/lib/i18n";
import { getSession } from "@/lib/store/sessions";

/**
 * Documents types remplis (15/12/2026), côté écran. L'instance garde les
 * modèles, relève leurs champs et écrit le document rempli
 * (gateway/src/documentsTypes.ts, gateway/src/docxChamps.ts) ; l'écran
 * dépose, montre les champs, demande des valeurs (saisies, ou proposées par
 * un modèle à partir d'un Chat, d'une fiche ou d'un document de Fichiers),
 * les fait valider, puis télécharge le résultat.
 */

export type GenreChamp = "accolades" | "controle" | "fusion" | "formulaire";

export interface ChampDocument {
  nom: string;
  genres: GenreChamp[];
  occurrences: number;
}

export interface DocumentType {
  id: string;
  nom: string;
  visibilite: "prive" | "organisation";
  outil: string | null;
  taille: number;
  champs: ChampDocument[];
  createdAt: string;
  estAuteur: boolean;
  supprimable: boolean;
}

export interface ListeDocumentsTypes {
  admin: boolean;
  documents: DocumentType[];
  bornes: { octets: number; source: number };
}

async function lire<T>(res: Response): Promise<T> {
  const corps = (await res.json().catch(() => ({}))) as T & { error?: { message?: string } };
  if (!res.ok) throw new Error(corps.error?.message ?? t("L'instance n'a pas répondu."));
  return corps;
}

const poster = (chemin: string, corps: unknown) =>
  apiFetch(chemin, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corps) });

export async function listerDocumentsTypes(): Promise<ListeDocumentsTypes> {
  return lire<ListeDocumentsTypes>(await apiFetch("/helix/documents-types"));
}

export async function deposerDocumentType(fichier: File, options: { nom: string; visibilite: "prive" | "organisation"; outil?: string }): Promise<DocumentType> {
  const p = new URLSearchParams({ nom: options.nom, visibilite: options.visibilite });
  if (options.outil) p.set("outil", options.outil);
  const res = await apiFetch(`/helix/documents-types?${p.toString()}`, {
    method: "POST",
    headers: { "Content-Type": "application/octet-stream" },
    body: await fichier.arrayBuffer(),
  });
  return (await lire<{ document: DocumentType }>(res)).document;
}

export async function supprimerDocumentType(id: string): Promise<void> {
  await lire(await poster(`/helix/documents-types/${encodeURIComponent(id)}/supprimer`, {}));
}

export interface SourceValeurs {
  conversation?: string;
  fiche?: string;
  document?: string;
  /** Le modèle choisi ; absent : un modèle de la machine seulement. */
  modele?: string;
}

export async function proposerValeurs(id: string, source: SourceValeurs): Promise<{ valeurs: Record<string, string>; modele: string; origine: string }> {
  return lire(await poster(`/helix/documents-types/${encodeURIComponent(id)}/proposer`, source));
}

export async function remplirDocumentType(id: string, valeurs: Record<string, string>): Promise<Blob> {
  const res = await poster(`/helix/documents-types/${encodeURIComponent(id)}/remplir`, { valeurs });
  if (!res.ok) await lire(res);
  return res.blob();
}

/** Le texte d'un Chat, tel que la personne l'a lu : question, réponse, dans l'ordre. */
export function texteDuChat(id: string, plafond: number): string {
  const s = getSession(id);
  if (!s) return "";
  const lignes = s.messages.map((m) => `${m.role === "user" ? t("Vous") : t("Assistant")} : ${m.content}`);
  const texte = lignes.join("\n\n");
  // La fin du Chat d'abord : c'est là que sont les informations les plus récentes.
  return texte.length > plafond ? texte.slice(texte.length - plafond) : texte;
}

export function nomGenreChamp(g: GenreChamp): string {
  switch (g) {
    case "controle":
      return t("contrôle de contenu");
    case "fusion":
      return t("champ de fusion");
    case "formulaire":
      return t("champ de formulaire");
    default:
      return t("entre accolades");
  }
}
