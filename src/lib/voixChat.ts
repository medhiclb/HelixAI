import { t } from "./i18n";
import { voixLocale } from "./entretiens";
import { etatVoix, genererPassage, lireSon, type EtatVoix } from "./voixNeurale";
import { regrouperPhrases } from "./texteParle";

/**
 * Lecture à voix haute des réponses du Chat, pour le mode voix (08/12/2026).
 *
 * Aucun moteur nouveau : la voix neuronale française de l'instance (Kokoro,
 * `voixNeurale.ts`, celle du prof et de l'entretien), sinon une voix que le
 * système annonce locale (`voixLocale`, celle de l'entretien aussi). Jamais
 * une voix distante : une voix « en ligne » de Chromium enverrait le texte
 * de la réponse chez un fournisseur.
 */

export type SourceVoix =
  | { genre: "neurale"; secours?: SpeechSynthesisVoice }
  | { genre: "systeme"; voix: SpeechSynthesisVoice };

/** Ce qui manque pour lire, et ce que l'écran peut proposer. */
export type ManqueVoix =
  /** Français, voix neuronale installable : l'écran propose de la préparer. */
  | { genre: "neurale"; etat: EtatVoix }
  /** Aucune voix locale pour la langue de l'interface : c'est au système d'en ajouter une. */
  | { genre: "systeme" };

/**
 * Les voix du système arrivent après le chargement de la page dans Chromium :
 * `getVoices()` est vide au premier appel. On attend leur annonce, brièvement.
 */
async function voixSystemePour(langue: string): Promise<SpeechSynthesisVoice | undefined> {
  if (typeof speechSynthesis === "undefined") return undefined;
  const tout = voixLocale(langue);
  if (tout || speechSynthesis.getVoices().length > 0) return tout;
  await new Promise<void>((ok) => {
    const fin = () => {
      clearTimeout(delai);
      speechSynthesis.removeEventListener("voiceschanged", fin);
      ok();
    };
    const delai = setTimeout(fin, 1500);
    speechSynthesis.addEventListener("voiceschanged", fin);
  });
  return voixLocale(langue);
}

/**
 * La voix qui lira, pour la langue de l'interface. La voix neuronale passe
 * d'abord en français (elle n'existe que dans cette langue) ; la voix du
 * système la remplace si elle échoue en cours de route.
 */
export async function choisirVoix(langue: string): Promise<{ source: SourceVoix } | { manque: ManqueVoix }> {
  const systeme = await voixSystemePour(langue);
  if (langue === "fr") {
    const neurale = await etatVoix();
    if (neurale?.installee) return { source: { genre: "neurale", secours: systeme } };
    if (!systeme && neurale?.installable) return { manque: { genre: "neurale", etat: neurale } };
  }
  if (systeme) return { source: { genre: "systeme", voix: systeme } };
  return { manque: { genre: "systeme" } };
}

const annulation = () => new DOMException("Aborted", "AbortError");

/** Une phrase par la voix du système. Rendue quand elle est dite, rejetée si on l'arrête. */
function direSysteme(texte: string, voix: SpeechSynthesisVoice, signal: AbortSignal, debut: () => void): Promise<void> {
  return new Promise((ok, non) => {
    if (signal.aborted) return non(annulation());
    const phrase = new SpeechSynthesisUtterance(texte);
    phrase.voice = voix;
    phrase.lang = voix.lang;
    phrase.rate = 1;
    let fini = false;
    const terminer = (e?: unknown) => {
      if (fini) return;
      fini = true;
      signal.removeEventListener("abort", arreter);
      if (e) non(e);
      else ok();
    };
    const arreter = () => {
      speechSynthesis.cancel();
      terminer(annulation());
    };
    phrase.onstart = () => debut();
    phrase.onend = () => terminer();
    phrase.onerror = (e) =>
      terminer(e.error === "canceled" || e.error === "interrupted" ? annulation() : new Error(t("La lecture vocale s'est interrompue. Réessayez.")));
    signal.addEventListener("abort", arreter, { once: true });
    speechSynthesis.speak(phrase);
  });
}

/** Taille d'un passage confié à la voix neuronale : un calcul par passage, en avance d'un seul. */
const PASSAGE_MAX = 280;

/**
 * File de lecture d'une réponse. Les phrases arrivent pendant que la réponse
 * s'écrit (`ajouter`), la lecture commence dès la première ; `terminer` dit
 * qu'il n'en viendra plus et rend la fin de la lecture ; `arreter` coupe net.
 */
export class LecteurVoix {
  private file: string[] = [];
  private fini = false;
  private controle = new AbortController();
  private reveil: (() => void) | null = null;
  private source: SourceVoix;
  private readonly fin: Promise<void>;

  constructor(source: SourceVoix, private quandParle: () => void) {
    this.source = source;
    this.fin = this.boucle();
    // La fin est attendue par `terminer` ; sans lui, une erreur ne doit pas rester orpheline.
    this.fin.catch(() => {});
  }

  ajouter(phrases: string[]): void {
    for (const p of phrases) this.file.push(...regrouperPhrases([p], PASSAGE_MAX));
    this.reveiller();
  }

  terminer(): Promise<void> {
    this.fini = true;
    this.reveiller();
    return this.fin;
  }

  arreter(): void {
    this.controle.abort();
    this.reveiller();
  }

  private reveiller() {
    const r = this.reveil;
    this.reveil = null;
    r?.();
  }

  /** Le prochain passage : une phrase pour la voix du système, plusieurs (≤ PASSAGE_MAX) pour la neuronale. */
  private prendre(): string | null {
    if (!this.file.length) return null;
    if (this.source.genre === "systeme") return this.file.shift()!;
    const pris = [this.file.shift()!];
    let taille = pris[0].length;
    while (this.file.length && taille + 1 + this.file[0].length <= PASSAGE_MAX) {
      taille += 1 + this.file[0].length;
      pris.push(this.file.shift()!);
    }
    return regrouperPhrases(pris, PASSAGE_MAX).join(" ");
  }

  /** Attend une phrase, ou la fin. Rend `null` quand tout est dit. */
  private async suivant(): Promise<string | null> {
    for (;;) {
      this.controle.signal.throwIfAborted();
      const p = this.prendre();
      if (p !== null) return p;
      if (this.fini) return null;
      await new Promise<void>((ok) => (this.reveil = ok));
    }
  }

  private async boucle(): Promise<void> {
    const signal = this.controle.signal;
    type Son = { son: Blob | null; erreur: unknown; texte: string };
    const preparer = (texte: string): Promise<Son> =>
      genererPassage(texte, 1, signal).then(
        (son) => ({ son, erreur: null, texte }),
        (erreur) => ({ son: null, erreur, texte }),
      );
    let enAvance: Promise<Son> | null = null;
    try {
      for (;;) {
        if (this.source.genre === "systeme") {
          const texte = await this.suivant();
          if (texte === null) return;
          await direSysteme(texte, this.source.voix, signal, this.quandParle);
          continue;
        }
        if (!enAvance) {
          const texte = await this.suivant();
          if (texte === null) return;
          enAvance = preparer(texte);
        }
        const r: Son = await enAvance;
        enAvance = null;
        signal.throwIfAborted();
        if (!r.son) {
          // La voix neuronale a échoué : la voix du système prend la suite, s'il y en a une.
          const secours = this.source.secours;
          if (!secours) throw r.erreur instanceof Error ? r.erreur : new Error(t("La génération de la voix a échoué. Réessayez."));
          this.source = { genre: "systeme", voix: secours };
          this.file.unshift(r.texte);
          continue;
        }
        // Un seul calcul en avance, lancé pendant que le son courant se joue.
        const prochain = this.prendre();
        if (prochain !== null) enAvance = preparer(prochain);
        await lireSon(r.son, signal, this.quandParle);
      }
    } finally {
      this.controle.abort();
    }
  }
}
