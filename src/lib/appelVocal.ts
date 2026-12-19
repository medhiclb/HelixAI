/**
 * Assistant de bureau (15/12/2026) : son nom, et le réveil vocal
 * (« Salut Gaspard, … »).
 *
 * Module pur, sans import : `scripts/essai-gaspard.mjs` l'exécute tel quel
 * dans Node. Rien ici n'écoute ni n'envoie : le micro, la transcription (sur
 * l'ordinateur, par la dictée locale) et l'envoi sont dans
 * `hooks/useReveilVocal.ts`.
 *
 * Règles :
 *  - le nom vient du profil ; vide, c'est « Gaspard ». 32 caractères au plus,
 *    sans caractère de contrôle ni de réordonnancement bidirectionnel (même
 *    règle que le processus principal, electron/assistant/placement.cjs) ;
 *  - une phrase entendue ne compte que si elle **commence** par l'appel : une
 *    salutation (« salut », « hello », « hey »…) suivie du nom. Tout le reste
 *    est ignoré. Seule la demande qui suit l'appel part, comme un message écrit ;
 *  - l'appel seul fait répondre « Oui, comment puis-je vous aider ? » et écouter la phrase suivante
 *    (`lireEntendu`, 19/12/2026).
 */

export const NOM_ASSISTANT_DEFAUT = "Gaspard";
export const NOM_ASSISTANT_MAX = 32;

// eslint-disable-next-line no-control-regex
const INVISIBLES = /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g;

/** Le nom à afficher et à appeler. */
export function nomAssistant(brut?: string | null): string {
  if (typeof brut !== "string") return NOM_ASSISTANT_DEFAUT;
  const net = brut.replace(INVISIBLES, "").replace(/\s+/g, " ").trim();
  const coupe = Array.from(net).slice(0, NOM_ASSISTANT_MAX).join("").trim();
  return coupe || NOM_ASSISTANT_DEFAUT;
}

/** Un mot sans accent, sans ponctuation, en minuscules : « Hé, » → « he », « Gaspard. » → « gaspard ». */
export function normaliserMot(mot: string): string {
  return mot
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, "");
}

/**
 * Salutations admises avant le nom. Celles de la demande (salut, hello, hey),
 * leurs voisines courantes que Whisper écrit pour la même intention, et celle
 * que l'écran propose dans chaque langue de l'interface (« Hola », « Hallo »,
 * « Привет », « 你好 », « こんにちは », « مرحبا », « नमस्ते »). Rangées
 * normalisées, comme les mots entendus.
 */
export const SALUTATIONS = new Set(
  [
    "salut",
    "hello",
    "hey",
    "hé",
    "hi",
    "bonjour",
    "coucou",
    "ok",
    "okay",
    "hola",
    "hallo",
    "ciao",
    "привет",
    "здравствуй",
    "你好",
    "嗨",
    "こんにちは",
    "ねえ",
    "مرحبا",
    "أهلا",
    "नमस्ते",
  ].map(normaliserMot),
);

/*
 * Les écritures sans espace (chinois, japonais) collent la salutation au nom
 * (« 你好Gaspard ») : une suite de ces caractères est un mot à elle seule.
 */
const MOTS = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}ー]+|(?:(?![\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}ー])[\p{L}\p{N}\p{M}'’-])+/gu;

/** Distance d'édition (insertion, suppression, substitution). */
export function distance(a: string, b: string): number {
  if (a === b) return 0;
  const x = Array.from(a);
  const y = Array.from(b);
  let avant = Array.from({ length: y.length + 1 }, (_, j) => j);
  for (let i = 1; i <= x.length; i++) {
    const ligne = [i];
    for (let j = 1; j <= y.length; j++) {
      ligne[j] = Math.min(avant[j] + 1, ligne[j - 1] + 1, avant[j - 1] + (x[i - 1] === y[j - 1] ? 0 : 1));
    }
    avant = ligne;
  }
  return avant[y.length];
}

/**
 * Écart toléré entre le nom entendu et le nom choisi : Whisper écrit
 * « Gaspar » ou « Gaspart » pour « Gaspard ». Rien pour un nom court, où une
 * lettre suffit à changer de mot.
 */
export function tolerance(nomNormalise: string): number {
  const n = Array.from(nomNormalise).length;
  return n <= 3 ? 0 : n <= 6 ? 1 : 2;
}

interface Mot {
  brut: string;
  norme: string;
  fin: number;
}

/**
 * La demande qui suit l'appel, ou `null` si la phrase ne commence pas par
 * l'appel (elle est alors ignorée). Une chaîne vide : l'appel seul, sans
 * demande (« Salut Gaspard. ») ; la fenêtre s'ouvre, rien ne part.
 *
 * Le nom peut tenir en plusieurs mots (« Marie Claire »), et Whisper peut le
 * couper ou le recoller (« Jean-Luc », « Jean Luc ») : on compare les mots
 * recollés, sans accent ni ponctuation.
 */
export function extraireDemande(texte: string, nomBrut?: string | null): string | null {
  if (typeof texte !== "string") return null;
  const nom = normaliserMot(nomAssistant(nomBrut).replace(/\s+/g, ""));
  if (!nom) return null;
  const mots: Mot[] = [];
  for (const m of texte.matchAll(MOTS)) {
    const norme = normaliserMot(m[0]);
    if (norme) mots.push({ brut: m[0], norme, fin: (m.index ?? 0) + m[0].length });
  }
  if (mots.length < 2 || !SALUTATIONS.has(mots[0].norme)) return null;
  const tolere = tolerance(nom);
  let recolle = "";
  for (let i = 1; i < mots.length && i <= 4; i++) {
    recolle += mots[i].norme;
    if (distance(recolle, nom) <= tolere) {
      // Le meilleur découpage : un mot de plus ne doit pas rapprocher davantage du nom.
      const suivant = mots[i + 1] ? recolle + mots[i + 1].norme : null;
      if (suivant && distance(suivant, nom) < distance(recolle, nom)) continue;
      return texte
        .slice(mots[i].fin)
        // Les séparateurs après le nom, pas « ¿ » ni « ¡ » qui ouvrent la demande.
        .replace(/^[\s,.;:!?…،、，。：！？-]+/u, "")
        .trim();
    }
    if (Array.from(recolle).length > Array.from(nom).length + tolere) break;
  }
  return null;
}

/** Temps laissé pour la phrase qui suit l'appel seul (« Salut Gaspard. » … « Oui, comment puis-je vous aider ? »), comptées depuis la fin de cette réponse. */
export const SUITE_MS = 8000;

export type Entendu = { genre: "ignore" } | { genre: "appel" } | { genre: "demande"; demande: string };

/**
 * Ce que vaut une phrase entendue (19/12/2026, demandé par Medhi) : l'appel
 * seul (« Salut Gaspard. ») fait répondre « Oui, comment puis-je vous aider ? » et écouter la phrase
 * suivante, comme un assistant à qui l'on parle en deux temps. Pendant ce
 * temps (`suiteAttendue`), une phrase sans appel est la demande ; une phrase
 * avec appel vaut comme d'ordinaire. Hors de ce temps, seule une phrase qui
 * commence par l'appel compte.
 */
export function lireEntendu(texte: string, nomBrut: string | null | undefined, suiteAttendue: boolean): Entendu {
  const demande = extraireDemande(texte, nomBrut);
  if (demande === "") return { genre: "appel" };
  if (demande) return { genre: "demande", demande };
  if (!suiteAttendue || typeof texte !== "string") return { genre: "ignore" };
  const net = texte.replace(/\s+/g, " ").trim();
  // Un bruit transcrit (« … », « [Musique] ») n'est pas une demande.
  if (!/[\p{L}\p{N}]/u.test(net) || /^[\[(].*[\])]$/u.test(net)) return { genre: "ignore" };
  return { genre: "demande", demande: net };
}

/* ---------------------------- détection de voix --------------------------- */

export type EvenementVoix = "debut" | "fin" | null;

/**
 * Détection de voix simple, par le niveau du micro (moyenne quadratique d'un
 * bloc). Pas de modèle : un seuil au-dessus du bruit de fond, que l'on suit
 * lentement tant que personne ne parle.
 *  - « debut » : la voix tient `dureeDebutMs` au-dessus du seuil ;
 *  - « fin » : `silenceFinMs` de silence après la voix, ou `maxMs` de parole
 *    (une fenêtre d'écoute courte : on ne transcrit jamais un long flot).
 */
export class DetecteurVoix {
  private etat: "attente" | "parole" = "attente";
  private debutVoix: number | null = null;
  private debutParole = 0;
  private derniereVoix = 0;
  /** Bruit de fond estimé, suivi pendant l'attente. */
  bruit = 0.005;

  constructor(
    readonly seuilMin = 0.02,
    readonly dureeDebutMs = 150,
    readonly silenceFinMs = 1100,
    readonly maxMs = 12_000,
  ) {}

  /** Seuil du moment : au moins `seuilMin`, et trois fois le bruit de fond. */
  seuil(): number {
    return Math.max(this.seuilMin, this.bruit * 3);
  }

  enParole(): boolean {
    return this.etat === "parole";
  }

  /** Depuis quand la parole a commencé (ms), 0 hors parole. */
  dureeParole(maintenant: number): number {
    return this.etat === "parole" ? maintenant - this.debutParole : 0;
  }

  observer(niveau: number, maintenant: number): EvenementVoix {
    const voix = niveau >= this.seuil();
    if (this.etat === "attente") {
      if (!voix) {
        this.debutVoix = null;
        // Le bruit de fond suit lentement le niveau, et jamais une voix.
        this.bruit = this.bruit * 0.95 + Math.min(niveau, 0.05) * 0.05;
        return null;
      }
      if (this.debutVoix === null) this.debutVoix = maintenant;
      if (maintenant - this.debutVoix >= this.dureeDebutMs) {
        this.etat = "parole";
        this.debutParole = this.debutVoix;
        this.derniereVoix = maintenant;
        return "debut";
      }
      return null;
    }
    if (voix) this.derniereVoix = maintenant;
    if (maintenant - this.derniereVoix >= this.silenceFinMs || maintenant - this.debutParole >= this.maxMs) {
      this.etat = "attente";
      this.debutVoix = null;
      return "fin";
    }
    return null;
  }

  /** Abandonne la parole en cours (fenêtre ouverte, écoute coupée). */
  remettre(): void {
    this.etat = "attente";
    this.debutVoix = null;
  }
}

/** Niveau d'un bloc d'échantillons : moyenne quadratique. */
export function niveau(bloc: Float32Array): number {
  if (bloc.length === 0) return 0;
  let somme = 0;
  for (let i = 0; i < bloc.length; i++) somme += bloc[i] * bloc[i];
  return Math.sqrt(somme / bloc.length);
}

/* ------------------------------ son en WAV -------------------------------- */

/** Ramène des échantillons à une autre fréquence (moyenne des échantillons couverts). */
export function reechantillonner(source: Float32Array, de: number, vers: number): Float32Array {
  if (de === vers) return source;
  const rapport = de / vers;
  const n = Math.floor(source.length / rapport);
  const sortie = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const debut = Math.floor(i * rapport);
    const fin = Math.min(source.length, Math.max(debut + 1, Math.floor((i + 1) * rapport)));
    let somme = 0;
    for (let j = debut; j < fin; j++) somme += source[j];
    sortie[i] = somme / (fin - debut);
  }
  return sortie;
}

/**
 * WAV mono 16 bits : un conteneur que la dictée de l'instance reconnaît
 * (gateway/src/dictee.ts, par ses premiers octets), écrit sans encodeur.
 * Un enregistreur du navigateur commencé à la détection perdrait les premiers
 * mots ; ici, on garde les blocs d'avant (pré-écoute) et on écrit le tout.
 */
export function encoderWav(echantillons: Float32Array, frequence: number): Uint8Array {
  const octets = new Uint8Array(44 + echantillons.length * 2);
  const vue = new DataView(octets.buffer);
  const ascii = (position: number, texte: string) => {
    for (let i = 0; i < texte.length; i++) vue.setUint8(position + i, texte.charCodeAt(i));
  };
  ascii(0, "RIFF");
  vue.setUint32(4, 36 + echantillons.length * 2, true);
  ascii(8, "WAVE");
  ascii(12, "fmt ");
  vue.setUint32(16, 16, true);
  vue.setUint16(20, 1, true); // PCM
  vue.setUint16(22, 1, true); // mono
  vue.setUint32(24, frequence, true);
  vue.setUint32(28, frequence * 2, true);
  vue.setUint16(32, 2, true);
  vue.setUint16(34, 16, true);
  ascii(36, "data");
  vue.setUint32(40, echantillons.length * 2, true);
  for (let i = 0; i < echantillons.length; i++) {
    const v = Math.max(-1, Math.min(1, echantillons[i]));
    vue.setInt16(44 + i * 2, v < 0 ? v * 0x8000 : v * 0x7fff, true);
  }
  return octets;
}
