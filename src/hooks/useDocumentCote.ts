import { useCallback, useEffect, useRef, useState } from "react";
import { getSession, memoriserDocument } from "@/lib/store/sessions";
import { notifySessionsChanged, SESSIONS_CHANGED } from "./useSessions";
import type { ComplementEnvoi, Message } from "./useChat";
import {
  ajouterVersion,
  allerA,
  consigneRevision,
  lireDocument,
  lireRevision,
  REVISION_ENTIERE_MAX,
  remplacerPassage,
  versionCourante,
  versionDepuisReponse,
  type DocumentCote,
  type Passage,
  type VersionDocument,
} from "@/lib/documentCote";
import { titreDuTexte } from "@/lib/pdf";
import { t, tf } from "@/lib/i18n";

/**
 * Le document ouvert à côté du Chat affiché (10/12/2026, lib/documentCote.ts).
 *
 * Le document vit dans le Chat (`Session.document`) : ce crochet le relit à
 * chaque changement des Chats, et écrit par `memoriserDocument`. Ce qui n'est
 * pas gardé : la saisie en cours (versionnée après une pause, à la sortie du
 * champ, ou avant une demande au modèle), le passage sélectionné et la
 * dernière issue d'une révision.
 */

/** Pause de saisie après laquelle une modification à la main devient une version. */
const PAUSE_SAISIE = 1_500;

export interface EtatDocumentCote {
  /** Le document du Chat, `null` s'il n'y en a pas, `"illisible"` s'il n'a pas pu être lu. */
  document: DocumentCote | null | "illisible";
  /** Le panneau est ouvert : les demandes du Chat vont au document. */
  ouvert: boolean;
  /** Texte affiché dans le champ (la saisie en cours, sinon la version affichée). */
  texte: string;
  version: VersionDocument | null;
  titre: string;
  passage: Passage | null;
  /** Une révision du modèle est en cours. */
  enRevision: boolean;
  /** Ce que l'écran dit de la dernière demande (révision appliquée ou non). */
  note: { ton: "ok" | "info" | "erreur"; texte: string } | null;
}

export function titreDeVersion(v: VersionDocument | null): string {
  if (!v) return "";
  if (v.genre === "code") return v.langage ? tf("Code {0}", v.langage) : t("Code");
  return titreDuTexte(v.texte) || t("Document");
}

export function useDocumentCote(sessionId: string | null) {
  const lire = useCallback(() => (sessionId ? lireDocument(getSession(sessionId)?.document) : null), [sessionId]);
  const [document, setDocument] = useState<DocumentCote | null | "illisible">(lire);
  const [saisie, setSaisie] = useState<string | null>(null);
  const [passage, setPassage] = useState<Passage | null>(null);
  const [enRevision, setEnRevision] = useState(false);
  const [note, setNote] = useState<EtatDocumentCote["note"]>(null);

  // Les valeurs du moment, pour les rappels qui arrivent plus tard (minuterie, fin de réponse).
  const saisieRef = useRef<string | null>(null);
  saisieRef.current = saisie;
  const sessionRef = useRef(sessionId);
  const minuterie = useRef<number | undefined>(undefined);

  useEffect(() => {
    const relire = () => setDocument(lire());
    relire();
    window.addEventListener(SESSIONS_CHANGED, relire);
    window.addEventListener("storage", relire);
    return () => {
      window.removeEventListener(SESSIONS_CHANGED, relire);
      window.removeEventListener("storage", relire);
    };
  }, [lire]);

  /** Écrit le document d'un Chat, relu juste avant : jamais par-dessus un document illisible. */
  const ecrire = useCallback((id: string, changer: (doc: DocumentCote | null) => DocumentCote | null | "trop-long"): boolean => {
    const actuel = lireDocument(getSession(id)?.document);
    if (actuel === "illisible") {
      if (sessionRef.current === id) setNote({ ton: "erreur", texte: t("Le document gardé avec ce Chat n'a pas pu être lu : rien n'a été écrit par-dessus.") });
      return false;
    }
    const suivant = changer(actuel);
    if (suivant === "trop-long") {
      if (sessionRef.current === id) setNote({ ton: "erreur", texte: t("Ce texte dépasse 1 Mo : il n'a pas été gardé comme version du document.") });
      return false;
    }
    if (!suivant || suivant === actuel) return true;
    memoriserDocument(id, suivant);
    notifySessionsChanged();
    return true;
  }, []);

  /** La saisie en cours devient une version (après une pause, à la sortie du champ, avant une demande). */
  const validerSaisie = useCallback(() => {
    window.clearTimeout(minuterie.current);
    const texte = saisieRef.current;
    const id = sessionRef.current;
    if (texte === null || !id) return;
    saisieRef.current = null;
    setSaisie(null);
    ecrire(id, (doc) => {
      if (!doc) return null;
      const v = versionCourante(doc);
      return ajouterVersion(doc, { texte, genre: v.genre, ...(v.langage ? { langage: v.langage } : {}), origine: "main" });
    });
  }, [ecrire]);

  // Changer de Chat garde la saisie dans le Chat qu'on quitte, et repart à neuf.
  useEffect(() => {
    sessionRef.current = sessionId;
    return () => {
      validerSaisie();
      setPassage(null);
      setNote(null);
      setEnRevision(false);
    };
  }, [sessionId, validerSaisie]);

  useEffect(() => () => window.clearTimeout(minuterie.current), []);

  const doc = document && document !== "illisible" ? document : null;
  const version = doc ? versionCourante(doc) : null;

  const saisir = useCallback(
    (texte: string) => {
      saisieRef.current = texte;
      setSaisie(texte);
      setPassage(null);
      window.clearTimeout(minuterie.current);
      minuterie.current = window.setTimeout(validerSaisie, PAUSE_SAISIE);
    },
    [validerSaisie],
  );

  /** « Ouvrir à côté » sous une réponse : elle devient une version du document du Chat, affichée. */
  const ouvrirDepuis = useCallback(
    (message: Message) => {
      const id = sessionRef.current;
      if (!id) return;
      validerSaisie();
      setNote(null);
      setPassage(null);
      ecrire(id, (actuel) => {
        const suivant = ajouterVersion(actuel, versionDepuisReponse(message.content));
        return suivant === "trop-long" ? suivant : { ...suivant, ouvert: true };
      });
    },
    [ecrire, validerSaisie],
  );

  const fermer = useCallback(() => {
    const id = sessionRef.current;
    if (!id) return;
    validerSaisie();
    setPassage(null);
    setNote(null);
    ecrire(id, (actuel) => (actuel && actuel.ouvert ? { ...actuel, ouvert: false } : actuel));
  }, [ecrire, validerSaisie]);

  const allerAVersion = useCallback(
    (rang: number) => {
      const id = sessionRef.current;
      if (!id) return;
      validerSaisie();
      setPassage(null);
      ecrire(id, (actuel) => (actuel ? allerA(actuel, rang) : actuel));
    },
    [ecrire, validerSaisie],
  );

  const choisirPassage = useCallback((debut: number, fin: number, texte: string) => {
    setPassage(fin > debut && texte.slice(debut, fin).trim() ? { debut, fin, texte: texte.slice(debut, fin) } : null);
  }, []);

  /**
   * Prépare l'envoi d'une demande tapée dans le Chat quand le panneau est
   * ouvert : la consigne pour le modèle, et ce qu'il faut faire de sa réponse.
   * Rend un message d'erreur à afficher quand la demande ne peut pas partir.
   */
  const preparerEnvoi = useCallback(
    (demande: string): ComplementEnvoi | { erreur: string } => {
      const id = sessionRef.current;
      validerSaisie();
      const actuel = id ? lireDocument(getSession(id)?.document) : null;
      if (!id || !actuel || actuel === "illisible") return { erreur: t("Le document n'a pas pu être lu : la demande n'est pas partie.") };
      const v = versionCourante(actuel);
      const choisi = passage && v.texte.slice(passage.debut, passage.fin) === passage.texte ? passage : null;
      if (!choisi && v.texte.length > REVISION_ENTIERE_MAX) {
        return { erreur: t("Ce document est trop long pour être réécrit en entier par le modèle : sélectionnez dans le panneau le passage à modifier, puis envoyez votre demande.") };
      }
      const titre = titreDeVersion(v);
      setNote(null);
      setEnRevision(true);
      return {
        pourLeModele: consigneRevision(v, titre, demande.trim(), choisi ?? undefined),
        surFin: (contenu, coupee) => {
          if (sessionRef.current === id) setEnRevision(false);
          const dire = (n: EtatDocumentCote["note"]) => {
            if (sessionRef.current === id) setNote(n);
          };
          if (contenu === null) {
            dire({ ton: "info", texte: t("La réponse n'est pas allée à son terme : le document n'a pas changé.") });
            return undefined;
          }
          const lecture = lireRevision(contenu, choisi ? "passage" : "document", !choisi && /^\s*(`{3,}|~{3,})/.test(v.texte));
          if (!lecture.ok) {
            dire({
              ton: "info",
              texte:
                lecture.raison === "absent"
                  ? t("Cette réponse ne contient pas de document révisé : le document n'a pas changé.")
                  : lecture.raison === "tronque" || coupee
                    ? t("La réponse s'est arrêtée avant la fin du document révisé : le document n'a pas changé.")
                    : lecture.raison === "trop-long"
                      ? t("Le document révisé dépasse 1 Mo : le document n'a pas changé.")
                      : t("Le document révisé est vide : le document n'a pas changé."),
            });
            return undefined;
          }
          let rang = 0;
          let remplace = false;
          const ecrit = ecrire(id, (doc) => {
            if (!doc) return doc;
            // Le passage se remet à sa place dans la version d'aujourd'hui, qui a pu changer pendant la réponse.
            const base = versionCourante(doc);
            const texte = choisi ? remplacerPassage(base.texte, choisi, lecture.texte) : lecture.texte;
            if (texte === null) return doc;
            remplace = true;
            const suivant = ajouterVersion(doc, { texte, genre: base.genre, ...(base.langage ? { langage: base.langage } : {}), origine: "ia" });
            // Identique à la version affichée : `ajouterVersion` rend le même document, sans nouvelle version.
            if (suivant !== "trop-long" && suivant !== doc) rang = suivant.courante + 1;
            return suivant;
          });
          if (!ecrit) return undefined;
          if (!remplace) {
            dire({ ton: "info", texte: t("Le passage choisi a changé entre-temps : le document n'a pas été modifié.") });
            return undefined;
          }
          if (sessionRef.current === id) setPassage(null);
          const fait = rang > 0 ? tf("Document mis à jour : version {0}.", rang) : t("Le document révisé est identique : aucune version ajoutée.");
          dire({ ton: "ok", texte: fait });
          // Dans le Chat : l'explication du modèle et une ligne qui renvoie au document, pas le document en double.
          return [lecture.avant, lecture.apres, `*${fait}*`].filter(Boolean).join("\n\n");
        },
      };
    },
    [ecrire, passage, validerSaisie],
  );

  const etat: EtatDocumentCote = {
    document,
    ouvert: doc?.ouvert === true,
    texte: saisie ?? version?.texte ?? "",
    version,
    titre: titreDeVersion(version),
    passage,
    enRevision,
    note,
  };

  return {
    ...etat,
    saisir,
    validerSaisie,
    ouvrirDepuis,
    fermer,
    allerAVersion,
    choisirPassage,
    preparerEnvoi,
    oublierNote: useCallback(() => setNote(null), []),
  };
}

export type DocumentCoteControle = ReturnType<typeof useDocumentCote>;
