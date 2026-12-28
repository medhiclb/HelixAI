import { execFile, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { availableParallelism } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { diagnosticDictee, environnementHorsLigne, exclusif, installerExigences, interpreteur, modulePresent, racine } from "./atelier.ts";
import { t, tf } from "./langue.ts";

/**
 * Savoir qui parle dans une réunion (28/12/2026), sur la machine de l'instance.
 *
 * sherpa-onnx (Apache 2.0) découpe le son en tours de parole, calcule une
 * empreinte de chaque passage et regroupe ceux qui se ressemblent. Les
 * empreintes ne vivent que dans la mémoire de ce processus : rien n'en sort,
 * rien n'en est écrit. Il ne rend que « de 12,0 s à 15,4 s, voix 2 ». On ne
 * peut donc pas reconnaître quelqu'un d'une réunion à l'autre, et c'est voulu :
 * une empreinte vocale est une donnée biométrique.
 *
 * Même environnement Python que la dictée, parce que c'est faster-whisper qui
 * sait lire tous les formats de son ; même mécanique : versions et empreintes
 * figées (atelier-paquets.json), modèles à révision épinglée, essai hors ligne
 * avant de se dire prêt.
 *
 * Licences relevées le 28/12/2026 aux sources :
 *  - sherpa-onnx et sherpa-onnx-core 2.0.4 : Apache 2.0 (espeak-ng, GPL, en est
 *    sorti à la version 2.0.0 : ne pas revenir à une version 1) ;
 *  - découpage : pyannote segmentation 3.0, MIT (CNRS), le fichier LICENSE est
 *    dans le dépôt de la conversion ;
 *  - empreintes : CAM++ zh_en de 3D-Speaker, Apache 2.0 (fiche ModelScope).
 * Écartés : NeMo (TitaNet) et WeSpeaker, dont les poids sont sous CC-BY-4.0.
 * À savoir : la bibliothèque compilée de sherpa-onnx contient des composants
 * qui ne sont ni Apache ni MIT : kissfft et pybind11 (BSD-3), hclust-cpp
 * (BSD-2), Eigen (MPL-2.0, par kaldi-decoder et kaldi-hmm-gmm).
 *
 * Choix du modèle et du seuil, mesurés le 28/12/2026 (Mac M4) sur cinq
 * enregistrements de 2 à 4 personnes, en WAV puis dans le format de
 * l'enregistreur (Opus, 32 kbit/s) : à 0,6, le bon nombre de voix à chaque
 * fois, et dix sur dix une fois trois d'entre eux mis bout à bout. À 0,5, une
 * voix de trop sur deux d'entre eux. Deux voix de synthèse très proches
 * (Thomas et Jacques) restent confondues, quel que soit le réglage.
 */

const HF = "https://huggingface.co/csukuangfj";
const MODELES = {
  decoupage: {
    fichier: "decoupage.onnx",
    chemin: "sherpa-onnx-pyannote-segmentation-3-0/resolve/9403a6902bb58e3d5ae8c7e77c3422de279db2e0/model.onnx",
    sha256: "220ad67ca923bef2fa91f2390c786097bf305bceb5e261d4af67b38e938e1079",
    octets: 5_992_913,
  },
  empreinte: {
    fichier: "empreinte.onnx",
    chemin: "speaker-embedding-models/resolve/7829dca2f727a909e19d85983779c16db91a8f98/3dspeaker_speech_campplus_sv_zh_en_16k-common_advanced.onnx",
    sha256: "53cab20ba8f2eb2f6e2d89ecc18e88ef3222169b61b4419cbc13666744a4574b",
    octets: 28_281_165,
  },
} as const;
type Modele = (typeof MODELES)[keyof typeof MODELES];

/** Paquets et modèles, le plus gros système (Windows) compris. */
const TELECHARGEMENT_MO = 55;
/** Mesuré le 28/12/2026 (Mac M4) : 90 minutes prennent 3 min 30 et 1,6 Go. Au-delà de trois heures, trop de mémoire. */
export const DUREE_MAX_S = 3 * 3600;

const dossier = () => join(racine(), "voix");
const temoin = () => join(dossier(), "pret.json");
const chemin = (m: Modele) => join(dossier(), m.fichier);
const conforme = (b: Buffer, m: Modele) => b.length === m.octets && createHash("sha256").update(b).digest("hex") === m.sha256;

export interface DiagnosticVoix {
  installee: boolean;
  telechargementMo: number;
}

export function diagnosticVoix(): DiagnosticVoix {
  let installee = false;
  try {
    // Le témoin nomme les modèles essayés : en changer demande une nouvelle installation.
    const pret = JSON.parse(readFileSync(temoin(), "utf8")) as { empreintes?: unknown };
    installee = pret.empreintes === empreintesAttendues() && modulePresent("sherpa_onnx") && Object.values(MODELES).every((m) => existsSync(chemin(m)));
  } catch {
    /* jamais installée */
  }
  return { installee, telechargementMo: TELECHARGEMENT_MO };
}
const empreintesAttendues = () => Object.values(MODELES).map((m) => m.sha256).join(" ");

/* ---- Installation, à la demande ------------------------------------------- */

export interface ProgresVoix {
  message: string;
  percent: number;
}

async function telecharger(m: Modele, avancer: (part: number) => void): Promise<void> {
  const surDisque = await readFile(chemin(m)).catch(() => null);
  if (surDisque && conforme(surDisque, m)) return;
  // Hugging Face renvoie vers son serveur de fichiers : la redirection est suivie, l'empreinte fait foi.
  const r = await fetch(`${process.env.HELIX_VOIX_URL ?? HF}/${m.chemin}`, { signal: AbortSignal.timeout(20 * 60_000) });
  if (!r.ok || !r.body) throw new Error(tf("Le téléchargement a échoué ({0}). Réessayez.", r.status));
  const morceaux: Buffer[] = [];
  let total = 0;
  for await (const b of r.body as unknown as AsyncIterable<Uint8Array>) {
    total += b.length;
    if (total > m.octets) break;
    morceaux.push(Buffer.from(b));
    avancer(total / m.octets);
  }
  const recu = Buffer.concat(morceaux);
  if (total !== m.octets || !conforme(recu, m)) throw new Error(t("Le fichier téléchargé ne correspond pas à la version attendue : il n'a pas été gardé. Réessayez."));
  await writeFile(`${chemin(m)}.partiel`, recu, { mode: 0o600 });
  await rename(`${chemin(m)}.partiel`, chemin(m));
}

/** Installe la séparation des voix. Refuse si une autre installation occupe l'environnement Python. */
export function preparerVoix(onProgres: (p: ProgresVoix) => void): Promise<void> {
  return exclusif(async () => {
    if (!(await diagnosticDictee()).installee) throw new Error(t("Installez d'abord la transcription."));
    await mkdir(dossier(), { recursive: true });
    await rm(temoin(), { force: true });
    onProgres({ message: t("Installation du moteur..."), percent: 5 });
    await installerExigences("voix");
    onProgres({ message: t("Téléchargement des modèles..."), percent: 40 });
    await telecharger(MODELES.decoupage, (p) => onProgres({ message: t("Téléchargement des modèles..."), percent: Math.round(40 + p * 10) }));
    await telecharger(MODELES.empreinte, (p) => onProgres({ message: t("Téléchargement des modèles..."), percent: Math.round(50 + p * 40) }));
    onProgres({ message: t("Essai hors ligne..."), percent: 92 });
    const { stdout } = await promisify(execFile)(interpreteur(), ["-I", "-c", SCRIPT, ...reglages(0)], {
      timeout: 3 * 60_000,
      env: environnementHorsLigne(),
    });
    if (!stdout.includes("@@FIN@@")) throw new Error(t("L'essai n'a rien rendu : la séparation des voix n'est pas prête."));
    await writeFile(temoin(), JSON.stringify({ empreintes: empreintesAttendues(), installeLe: new Date().toISOString() }, null, 2), "utf8");
    onProgres({ message: t("La séparation des voix est prête."), percent: 100 });
  });
}

/* ---- Tours de parole ------------------------------------------------------- */

/**
 * Constante du module, rien n'y est interpolé. Sans fichier : l'essai après
 * installation, deux secondes de silence. Plusieurs fichiers : les parties d'un
 * enregistrement repris, mises bout à bout pour qu'une voix garde son numéro.
 */
const SCRIPT = String.raw`
import json, sys
import numpy
from faster_whisper.audio import decode_audio
import sherpa_onnx as s

decoupage, empreinte, nombre, fils, duree_max = sys.argv[1], sys.argv[2], int(sys.argv[3]), int(sys.argv[4]), int(sys.argv[5])
fichiers = sys.argv[6:]
son = numpy.concatenate([decode_audio(f, sampling_rate=16000) for f in fichiers]) if fichiers else numpy.zeros(32000, dtype=numpy.float32)
if len(son) > duree_max * 16000:
    sys.exit(3)
config = s.OfflineSpeakerDiarizationConfig(
    segmentation=s.OfflineSpeakerSegmentationModelConfig(
        pyannote=s.OfflineSpeakerSegmentationPyannoteModelConfig(model=decoupage), num_threads=fils),
    embedding=s.SpeakerEmbeddingExtractorConfig(model=empreinte, num_threads=fils),
    clustering=s.FastClusteringConfig(num_clusters=nombre if nombre > 0 else -1, threshold=0.6),
    min_duration_on=0.3,
    min_duration_off=0.5,
)
if not config.validate():
    sys.exit(4)
dernier = -1
def suivi(fait, total):
    global dernier
    p = int(fait * 100 / max(1, total))
    if p >= dernier + 5:
        dernier = p
        sys.stdout.write("@@PART@@%d\n" % p)
        sys.stdout.flush()
    return 0
moteur = s.OfflineSpeakerDiarization(config)
for r in moteur.process(son, callback=suivi).sort_by_start_time():
    sys.stdout.write("@@TOUR@@" + json.dumps({"d": round(r.start, 2), "f": round(r.end, 2), "v": r.speaker}) + "\n")
sys.stdout.write("@@FIN@@\n")
`;

const FILS = Math.max(1, Math.min(4, availableParallelism()));
const reglages = (personnes: number) => [chemin(MODELES.decoupage), chemin(MODELES.empreinte), String(personnes), String(FILS), String(DUREE_MAX_S)];

export interface Tour {
  debut: number;
  fin: number;
  voix: number;
}

/** Les tours de parole de ces fichiers, mis bout à bout. `personnes` : 0 quand on ne sait pas combien elles sont. */
export async function toursDeParole(fichiers: string[], personnes: number, suivi: (p: number) => void): Promise<Tour[]> {
  // Relus à chaque fois, comme les modèles de la lecture des scans : 34 Mo, un dixième de seconde.
  for (const m of Object.values(MODELES)) if (!conforme(await readFile(chemin(m)), m)) throw new Error(`modèle altéré : ${m.fichier}`);
  return new Promise((ok, non) => {
    const p = spawn(interpreteur(), ["-I", "-c", SCRIPT, ...reglages(personnes), ...fichiers], { env: environnementHorsLigne(), stdio: ["ignore", "pipe", "pipe"] });
    const tours: Tour[] = [];
    let reste = "";
    let erreur = "";
    let fini = false;
    // Un vingtième de la durée sur un Mac M4 : deux heures couvrent trois heures de son sur une machine dix fois plus lente.
    const minuteur = setTimeout(() => p.kill("SIGKILL"), 2 * 3600_000);
    p.stdout.on("data", (b: Buffer) => {
      reste += b.toString("utf8");
      const lignes = reste.split("\n");
      reste = lignes.pop() ?? "";
      for (const l of lignes) {
        if (l.startsWith("@@PART@@")) suivi(Number(l.slice(8)) || 0);
        else if (l.startsWith("@@TOUR@@")) {
          const x = JSON.parse(l.slice(8)) as { d: number; f: number; v: number };
          tours.push({ debut: x.d, fin: x.f, voix: x.v });
        } else if (l.startsWith("@@FIN@@")) fini = true;
      }
    });
    p.stderr.on("data", (b: Buffer) => { erreur = (erreur + b.toString("utf8")).slice(-1000); });
    p.on("error", (e) => { clearTimeout(minuteur); non(e); });
    p.on("close", (code) => {
      clearTimeout(minuteur);
      if (fini && code === 0) ok(tours);
      else non(new Error(`séparation des voix arrêtée (${code}) ${erreur.split("\n").slice(-3).join(" | ")}`));
    });
  });
}

/* ---- Qui a dit quoi --------------------------------------------------------- */

/** Un mot de Whisper : début, fin, texte (avec son espace devant). */
export type Mot = [number, number, string];
export interface Passage {
  debut: number;
  fin: number;
  texte: string;
  mots?: Mot[];
  /** Numéro de la personne, dans l'ordre où elles prennent la parole ; absent : on ne sait pas. */
  qui?: number;
}

const FIN_DE_PHRASE = /[.?!…。？！؟।]["»”')\]]*$/;
/** Une voix entendue moins d'une seconde en tout est un bruit ou un chevauchement, pas une personne. */
const VOIX_MIN_S = 1;

/**
 * Donne à chaque passage la personne qui parle, et coupe ceux où elle change.
 * Pur. Whisper et la séparation des voix ne tombent pas d'accord au dixième de
 * seconde : une coupure proche d'une fin de phrase s'y cale, sans quoi le
 * dernier mot de l'un passait à l'autre.
 */
export function attribuer(passages: Passage[], tours: Tour[], personnes = 0): { passages: Passage[]; personnes: number } {
  const temps = new Map<number, number>();
  for (const x of tours) temps.set(x.voix, (temps.get(x.voix) ?? 0) + x.fin - x.debut);
  const utiles = personnes > 0 ? tours : tours.filter((x) => temps.get(x.voix)! >= VOIX_MIN_S);
  const voixDe = (debut: number, fin: number): number | undefined => {
    let meilleure: number | undefined;
    let score = -Infinity;
    for (const x of utiles) {
      // Positif : durée commune. Négatif : distance au tour le plus proche.
      const s = Math.min(fin, x.fin) - Math.max(debut, x.debut);
      if (s > score) {
        score = s;
        meilleure = x.voix;
      }
    }
    return score > -2 ? meilleure : undefined;
  };

  const sortie: Passage[] = [];
  for (const p of passages) {
    const { mots, ...reste } = p;
    if (!mots?.length) {
      sortie.push({ ...reste, qui: voixDe(p.debut, p.fin) });
      continue;
    }
    const voix = mots.map((m) => voixDe(m[0], m[1]));
    for (let i = 1; i < mots.length; i++) {
      if (voix[i] === voix[i - 1]) continue;
      const cale = [0, 1, -1, 2, -2].map((d) => i + d).find((j) => j > 0 && j <= mots.length && FIN_DE_PHRASE.test(mots[j - 1]![2].trim()));
      if (cale === undefined || cale === i) continue;
      for (let k = Math.min(cale, i); k < Math.max(cale, i); k++) voix[k] = cale > i ? voix[i - 1] : voix[i];
      i = Math.max(cale, i);
    }
    let debut = 0;
    for (let i = 1; i <= mots.length; i++) {
      if (i < mots.length && voix[i] === voix[debut]) continue;
      const texte = mots.slice(debut, i).map((m) => m[2]).join("").trim();
      if (texte) sortie.push({ debut: debut === 0 ? p.debut : mots[debut]![0], fin: i === mots.length ? p.fin : mots[i - 1]![1], texte, qui: voix[debut] });
      debut = i;
    }
  }

  const numeros = new Map<number, number>();
  for (const p of sortie) {
    if (p.qui === undefined) {
      delete p.qui;
      continue;
    }
    if (!numeros.has(p.qui)) numeros.set(p.qui, numeros.size + 1);
    p.qui = numeros.get(p.qui)!;
  }
  return { passages: sortie, personnes: numeros.size };
}
