import { DetecteurVoix, encoderWav, niveau, reechantillonner } from "@/lib/appelVocal";
import { apiFetch } from "@/lib/endpoint";
import { t } from "@/lib/i18n";
import { melanger, ouvrirSonOrdinateur } from "@/lib/sonOrdinateur";

/**
 * Sous-titres en direct (28/12/2026), côté écran : le micro, et si on le veut
 * le son de l'ordinateur (sonOrdinateur.ts), est écouté en continu, coupé aux silences, et chaque phrase part à l'instance
 * (gateway/src/sousTitres.ts). Une seule demande à la fois : si la machine
 * prend du retard, les phrases en attente partent ensemble au lieu de se
 * perdre. Le texte ne vit qu'ici ; fermer la fenêtre l'efface.
 */

export interface Ligne {
  id: number;
  texte: string;
  traduction?: string;
  /** Le modèle de la machine n'a pas pu la traduire. */
  sansTraduction?: boolean;
}

const FREQUENCE = 16_000;
const BLOC = 4096;
/** Au-delà, un regroupement ferait attendre plus longtemps que le retard qu'il rattrape. */
const REGROUPE_MAX_S = 25;
/** Un claquement de porte n'est pas une phrase. */
const VOIX_MIN_S = 0.35;
const SILENCE_MS = 600;

/** Pur : retire de la file ce qui part maintenant, sans dépasser la borne (toujours au moins une phrase). */
export function regrouper(file: Float32Array[], maxEchantillons: number): Float32Array {
  const pris: Float32Array[] = [];
  let total = 0;
  while (file.length > 0 && (pris.length === 0 || total + file[0]!.length <= maxEchantillons)) {
    const s = file.shift()!;
    pris.push(s);
    total += s.length;
  }
  const tout = new Float32Array(total);
  let position = 0;
  for (const s of pris) {
    tout.set(s, position);
    position += s.length;
  }
  return tout;
}

async function lire<T>(res: Response): Promise<T> {
  const corps = (await res.json().catch(() => ({}))) as T & { error?: { message?: string } };
  if (!res.ok) throw new Error(corps.error?.message ?? t("L'instance n'a pas répondu."));
  return corps;
}

export class SousTitres {
  private flux: MediaStream[] = [];
  private ordinateurMuet: (() => boolean) | null = null;
  private contexte: AudioContext | null = null;
  private noeud: ScriptProcessorNode | null = null;
  private arrete = false;
  private file: Float32Array[] = [];
  private occupe = false;
  private aTraduire: Ligne[] = [];
  private traduit = false;
  private readonly coupure = new AbortController();
  private numero = 0;
  private dernieres: string[] = [];

  constructor(
    private readonly options: { ordinateur: boolean; langue: () => string; vers: () => string; ligne: (l: Ligne) => void; retard: (secondes: number) => void; erreur: (message: string | null) => void },
  ) {}

  async demarrer(): Promise<void> {
    // L'ordinateur d'abord : sa demande n'est acceptée que juste après le clic.
    if (this.options.ordinateur) this.flux.push(await ouvrirSonOrdinateur());
    const flux = await navigator.mediaDevices.getUserMedia({
      // Sans annulation d'écho : elle effacerait la voix des autres, qui sort des haut-parleurs.
      audio: { channelCount: 1, echoCancellation: false, noiseSuppression: true, autoGainControl: true },
      video: false,
    });
    this.flux.push(flux);
    if (this.arrete) return this.relacher();
    const contexte = new AudioContext();
    this.contexte = contexte;
    let source: AudioNode;
    if (this.options.ordinateur) {
      const melange = melanger(contexte, flux, this.flux[0]!);
      source = melange.sortie;
      this.ordinateurMuet = melange.muet;
    } else source = contexte.createMediaStreamSource(flux);
    // ScriptProcessorNode : la politique de l'interface refuse le script qu'un AudioWorklet demande (useReveilVocal.ts).
    const noeud = contexte.createScriptProcessor(BLOC, 1, 1);
    this.noeud = noeud;
    const detecteur = new DetecteurVoix(0.012, 80, SILENCE_MS, 12_000);
    const maxAvant = Math.ceil((0.5 * contexte.sampleRate) / BLOC);
    let avant: Float32Array[] = [];
    let segment: Float32Array[] | null = null;
    noeud.onaudioprocess = (e) => {
      const bloc = new Float32Array(e.inputBuffer.getChannelData(0));
      const evenement = detecteur.observer(niveau(bloc), performance.now());
      if (segment) segment.push(bloc);
      else {
        avant.push(bloc);
        if (avant.length > maxAvant) avant.shift();
      }
      if (evenement === "debut") {
        segment = avant;
        avant = [];
      } else if (evenement === "fin" && segment) {
        const fini = segment;
        segment = null;
        const echantillons = regrouper(fini, Infinity);
        if (echantillons.length / contexte.sampleRate - SILENCE_MS / 1000 < VOIX_MIN_S) return;
        this.file.push(reechantillonner(echantillons, contexte.sampleRate, FREQUENCE));
        void this.transcrire();
      }
    };
    source.connect(noeud);
    noeud.connect(contexte.destination);
    if (contexte.state === "suspended") await contexte.resume().catch(() => undefined);
  }

  private async transcrire(): Promise<void> {
    if (this.occupe) return this.direRetard();
    this.occupe = true;
    try {
      while (this.file.length > 0 && !this.arrete) {
        const son = regrouper(this.file, REGROUPE_MAX_S * FREQUENCE);
        this.direRetard();
        try {
          const wav = encoderWav(son, FREQUENCE);
          const r = await lire<{ texte: string }>(
            await apiFetch(`/helix/sous-titres?langue=${encodeURIComponent(this.options.langue())}`, { method: "POST", headers: { "Content-Type": "audio/wav" }, body: new Blob([wav.buffer as ArrayBuffer]), signal: this.coupure.signal }),
          );
          this.options.erreur(null);
          if (!r.texte) continue;
          const l: Ligne = { id: ++this.numero, texte: r.texte };
          this.options.ligne(l);
          if (this.options.vers()) {
            this.aTraduire.push(l);
            void this.traduire();
          }
        } catch (err) {
          if (this.arrete) return;
          this.options.erreur(err instanceof Error ? err.message : String(err));
        }
      }
    } finally {
      this.occupe = false;
      this.direRetard();
    }
  }

  /** À part de la transcription : une traduction lente ne retarde pas les phrases suivantes. */
  private async traduire(): Promise<void> {
    if (this.traduit) return;
    this.traduit = true;
    try {
      while (this.aTraduire.length > 0 && !this.arrete) {
        const l = this.aTraduire.shift()!;
        const vers = this.options.vers();
        if (!vers) continue;
        try {
          const r = await lire<{ texte: string }>(
            await apiFetch("/helix/sous-titres/traduire", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ texte: l.texte, vers, avant: this.dernieres.join(" ") }), signal: this.coupure.signal }),
          );
          this.options.ligne({ ...l, traduction: r.texte });
        } catch (err) {
          if (this.arrete) return;
          this.options.ligne({ ...l, sansTraduction: true });
          this.options.erreur(err instanceof Error ? err.message : String(err));
        }
        this.dernieres = [...this.dernieres, l.texte].slice(-2);
      }
    } finally {
      this.traduit = false;
    }
  }

  private direRetard(): void {
    this.options.retard(Math.round(this.file.reduce((s, x) => s + x.length, 0) / FREQUENCE));
  }

  arreter(): void {
    this.arrete = true;
    this.coupure.abort();
    this.file = [];
    this.aTraduire = [];
    if (this.noeud) this.noeud.onaudioprocess = null;
    this.noeud?.disconnect();
    void this.contexte?.close().catch(() => undefined);
    this.relacher();
  }

  private relacher(): void {
    for (const f of this.flux) f.getTracks().forEach((p) => p.stop());
    this.flux = [];
  }

  /** Le son de l'ordinateur est demandé, et rien n'en est encore venu. */
  get muet(): boolean {
    return this.ordinateurMuet?.() ?? false;
  }
}

/** Pur : le texte à garder, l'original puis sa traduction. */
export const enTexte = (lignes: Ligne[]): string => `${lignes.map((l) => (l.traduction ? `${l.texte}\n${l.traduction}\n` : l.texte)).join("\n")}\n`;
