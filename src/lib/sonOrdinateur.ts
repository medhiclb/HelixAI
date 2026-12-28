import { useEffect, useState } from "react";
import { branding } from "@/config/branding";
import { t, tf } from "@/lib/i18n";
import { plateformePoste } from "@/lib/plateforme";

/**
 * Le son de l'ordinateur (28/12/2026), en plus du micro : les voix d'une
 * réunion en ligne, même avec un casque. Dans l'application de bureau
 * seulement ; electron/sonOrdinateur.cjs dit où c'est possible et n'accorde la
 * demande que juste après un clic.
 */

interface Pont {
  disponible: () => Promise<boolean>;
  preparer: () => Promise<boolean>;
}

const pont = (): Pont | undefined =>
  typeof window === "undefined" ? undefined : (window as unknown as { helix?: { sonOrdinateur?: Pont } }).helix?.sonOrdinateur;

/** L'option a-t-elle un sens sur ce poste ? */
export function useSonOrdinateur(): boolean {
  const [possible, setPossible] = useState(false);
  useEffect(() => {
    let monte = true;
    void pont()?.disponible().then((v) => monte && setPossible(v === true)).catch(() => undefined);
    return () => {
      monte = false;
    };
  }, []);
  return possible;
}

const CLE = "helix:reunions-son-ordinateur";
/** Dernier choix fait sur ce poste : reprendre un enregistrement interrompu le suit. */
export const choixSonOrdinateur = (): boolean => localStorage.getItem(CLE) === "1";
export const retenirSonOrdinateur = (oui: boolean): void => localStorage.setItem(CLE, oui ? "1" : "0");

/** Où l'autoriser, selon le système. */
export function aideSonOrdinateur(): string {
  return plateformePoste() === "darwin"
    ? tf("Autorisez {0} dans Réglages Système, Confidentialité et sécurité, Enregistrement de l'écran et de l'audio système, puis recommencez.", branding.name)
    : t("Vérifiez la sortie du son choisie dans les réglages du système, puis recommencez.");
}

/**
 * Ouvre le son de l'ordinateur. À appeler en premier après le clic : le
 * navigateur n'accepte la demande que dans les secondes qui le suivent.
 */
export async function ouvrirSonOrdinateur(): Promise<MediaStream> {
  const refus = () => new Error(`${t("Le son de l'ordinateur n'a pas pu être ouvert.")} ${aideSonOrdinateur()}`);
  if (!(await pont()?.preparer().catch(() => false))) throw refus();
  let flux: MediaStream;
  try {
    flux = await navigator.mediaDevices.getDisplayMedia({
      // Une image est obligatoire dans la demande : la plus petite, arrêtée dès la ligne suivante.
      video: { width: 2, height: 2, frameRate: 1 },
      // Le son tel quel : une annulation d'écho effacerait justement les voix qu'on veut.
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
    });
  } catch {
    throw refus();
  }
  for (const piste of flux.getVideoTracks()) {
    piste.stop();
    flux.removeTrack(piste);
  }
  if (flux.getAudioTracks().length === 0) throw refus();
  return flux;
}

/** Contraintes du micro quand le son de l'ordinateur est capté à part : sans annulation d'écho, qui abîmerait les voix des autres. */
export const MICRO_AVEC_ORDINATEUR: MediaTrackConstraints = { channelCount: 1, echoCancellation: false, noiseSuppression: true, autoGainControl: true };

/**
 * Le micro et l'ordinateur en un seul son. `muet` dit si rien n'est encore venu
 * de l'ordinateur : macOS ne signale pas un refus, il rend un silence parfait.
 */
export function melanger(contexte: AudioContext, micro: MediaStream, ordinateur: MediaStream): { sortie: AudioNode; muet: () => boolean } {
  // Deux voix fortes en même temps dépasseraient le maximum : le compresseur les retient.
  const sortie = contexte.createDynamicsCompressor();
  const source = contexte.createMediaStreamSource(ordinateur);
  contexte.createMediaStreamSource(micro).connect(sortie);
  source.connect(sortie);
  const analyseur = contexte.createAnalyser();
  source.connect(analyseur);
  const bloc = new Float32Array(analyseur.fftSize);
  let entendu = false;
  return {
    sortie,
    muet: () => {
      if (!entendu) {
        analyseur.getFloatTimeDomainData(bloc);
        entendu = bloc.some((v) => v !== 0);
      }
      return !entendu;
    },
  };
}
