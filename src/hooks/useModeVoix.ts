import { useCallback, useEffect, useRef, useState } from "react";
import * as dictee from "@/lib/dictee";
import { SilenceOral } from "@/lib/silenceOral";
import { langue, t } from "@/lib/i18n";
import { currentUser } from "@/lib/store/identity";
import { decouperPhrases, RepriseParole, texteAPrononcer, type MentionsParole } from "@/lib/texteParle";
import { choisirVoix, LecteurVoix, type ManqueVoix } from "@/lib/voixChat";
import type { Message } from "@/hooks/useChat";

/**
 * Mode voix du Chat (08/12/2026) : on parle, la question est transcrite par
 * l'instance et envoyée, la réponse est lue à voix haute pendant qu'elle
 * s'écrit, puis le micro se rouvre, jusqu'à ce qu'on coupe.
 *
 * Les briques sont celles de l'entretien oral (`ConversationOrale.tsx`) :
 * `Enregistreur` et `transcrire` pour la dictée, `SilenceOral` pour la fin de
 * parole, la voix neuronale ou une voix locale du système pour la lecture.
 *
 * L'état vit dans l'écran Chat et non dans le composeur : au premier envoi
 * d'un Chat neuf, le composeur renaît ailleurs (accueil puis conversation),
 * et le mode voix doit survivre à ce passage.
 */

export type PhaseVoix = "repos" | "preparation" | "ecoute" | "transcription" | "reflexion" | "lecture";

/** Ce qui empêche de commencer, et que l'écran explique au lieu d'échouer en silence. */
export type BesoinVoix =
  | { genre: "dictee"; diag: dictee.DiagnosticDictee }
  | { genre: "voix"; manque: ManqueVoix };

interface Options {
  /** Envoie la question transcrite dans le Chat affiché. */
  envoyer: (texte: string) => Promise<unknown> | void;
  /** Dernier message du Chat affiché s'il vient de l'assistant. */
  reponse: Message | undefined;
  /** Une réponse s'écrit dans ce Chat. */
  occupe: boolean;
  /** Arrête la réponse en cours (reprise de parole pendant qu'elle s'écrit). */
  arreterReponse: () => void;
  /** Chat affiché : en changer coupe le mode voix. */
  cle: string | null;
  /** Couper la lecture quand la personne reparle. */
  coupeLecture: boolean;
}

/** Langues que la dictée de l'instance transcrit (`gateway/src/dictee.ts`). */
const LANGUES_DICTEE = new Set(["fr", "en", "de", "es", "it", "nl", "pt", "zh", "ja", "ar", "ru", "hi"]);
/** Intervalle de mesure du micro. Pas `requestAnimationFrame` : il s'arrête quand la fenêtre est cachée. */
const MESURE_MS = 50;

export function useModeVoix(o: Options) {
  const [phase, setPhaseEtat] = useState<PhaseVoix>("repos");
  const [erreur, setErreur] = useState("");
  const [besoin, setBesoin] = useState<BesoinVoix | null>(null);
  const [secondes, setSecondes] = useState(0);
  const [derniereQuestion, setDerniereQuestion] = useState("");

  const phaseRef = useRef<PhaseVoix>("repos");
  const setPhase = (p: PhaseVoix) => {
    phaseRef.current = p;
    setPhaseEtat(p);
  };
  const options = useRef(o);
  options.current = o;
  const present = useRef(true);
  const generation = useRef(0);
  const auteur = useRef(currentUser().id);

  // Session du mode voix : micro de mesure, enregistrement en cours, lecture.
  const flux = useRef<MediaStream | null>(null);
  const contexte = useRef<AudioContext | null>(null);
  const analyseur = useRef<AnalyserNode | null>(null);
  const minuterie = useRef<number | undefined>(undefined);
  const enregistreur = useRef<dictee.Enregistreur | null>(null);
  const controle = useRef<AbortController | null>(null);
  const lecteur = useRef<LecteurVoix | null>(null);
  const silence = useRef(new SilenceOral());
  const reprise = useRef(new RepriseParole());
  const debutEcoute = useRef(0);
  const source = useRef<Awaited<ReturnType<typeof choisirVoix>> | null>(null);
  /** Réponse attendue : celle qui suivra `idAvant`, et le nombre de ses phrases déjà confiées à la voix. */
  const cible = useRef<{ idAvant: string | null; lues: number; vue: boolean } | null>(null);

  const valable = (g: number) => present.current && generation.current === g && auteur.current === currentUser().id;

  const mentions = (): MentionsParole => ({
    code: t("Un bloc de code est affiché à l'écran."),
    tableau: t("Un tableau est affiché à l'écran."),
    lien: t("un lien"),
    image: t("une image"),
  });

  /** Coupe ce qui est en cours (écoute, transcription, lecture) sans quitter le mode voix. */
  const couperTour = () => {
    generation.current++;
    controle.current?.abort();
    controle.current = null;
    enregistreur.current?.abandonner();
    enregistreur.current = null;
    lecteur.current?.arreter();
    lecteur.current = null;
    cible.current = null;
  };

  /** Quitte le mode voix : tout est relâché, micro compris (son voyant doit s'éteindre). */
  const arreter = useCallback(() => {
    couperTour();
    window.clearInterval(minuterie.current);
    minuterie.current = undefined;
    flux.current?.getTracks().forEach((p) => p.stop());
    flux.current = null;
    analyseur.current = null;
    void contexte.current?.close().catch(() => {});
    contexte.current = null;
    if (present.current) setPhase("repos");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const echouer = (e: unknown, g: number) => {
    if (!valable(g)) return;
    if (e instanceof DOMException && e.name === "AbortError") return;
    arreter();
    setErreur(e instanceof Error ? e.message : String(e));
  };

  const ecouter = async () => {
    couperTour();
    const g = generation.current;
    setPhase("preparation");
    const r = new dictee.Enregistreur();
    enregistreur.current = r;
    try {
      await r.demarrer();
    } catch (e) {
      r.abandonner();
      if (enregistreur.current === r) enregistreur.current = null;
      echouer(new Error(dictee.messageErreurMicro(e)), g);
      return;
    }
    if (!valable(g)) {
      r.abandonner();
      return;
    }
    silence.current = new SilenceOral();
    debutEcoute.current = performance.now();
    setSecondes(0);
    setPhase("ecoute");
  };

  const terminerEcoute = async () => {
    if (phaseRef.current !== "ecoute") return;
    const g = generation.current;
    const r = enregistreur.current;
    enregistreur.current = null;
    if (!r) return;
    setPhase("transcription");
    try {
      const son = await r.arreter();
      if (!valable(g)) return;
      const abort = new AbortController();
      controle.current = abort;
      const l = langue();
      const resultat = await dictee.transcrire(son, LANGUES_DICTEE.has(l) ? l : "fr", abort.signal);
      if (!valable(g)) return;
      const texte = resultat.texte.trim().slice(0, 6000);
      // Rien de reconnu (un bruit, une toux) : on réécoute, sans rien envoyer.
      if (!texte) return void ecouter();
      setDerniereQuestion(texte);
      await poser(texte, g);
    } catch (e) {
      r.abandonner();
      echouer(e, g);
    }
  };

  /** Envoie la question, puis lit la réponse au fil de l'eau (voir l'effet plus bas). */
  const poser = async (texte: string, g: number) => {
    setPhase("reflexion");
    // Une réponse coupée par une reprise de parole met un instant à s'arrêter.
    for (let i = 0; i < 100 && options.current.occupe; i++) {
      await new Promise((ok) => setTimeout(ok, 100));
      if (!valable(g)) return;
    }
    if (options.current.occupe) throw new Error(t("Une réponse est encore en cours dans ce Chat. Réessayez quand elle sera finie."));
    const choix = source.current;
    if (!choix || !("source" in choix)) return;
    lecteur.current = new LecteurVoix(choix.source, () => {
      if (valable(g) && phaseRef.current === "reflexion") setPhase("lecture");
    });
    cible.current = { idAvant: options.current.reponse?.id ?? null, lues: 0, vue: false };
    await options.current.envoyer(texte);
    // La question n'est pas partie (Chat occupé ailleurs, refus) : on le dit au lieu d'attendre sans fin.
    await new Promise((ok) => setTimeout(ok, 1500));
    if (valable(g) && cible.current && !cible.current.vue && !options.current.occupe) {
      throw new Error(t("La question n'est pas partie. Réessayez."));
    }
  };

  // La réponse s'écrit : ses phrases terminées partent à la voix, la suite à la fin.
  const { reponse, occupe } = o;
  useEffect(() => {
    const c = cible.current;
    const l = lecteur.current;
    if (!c || !l || !reponse || reponse.id === c.idAvant) return;
    c.vue = true;
    const fini = !reponse.streaming && !occupe;
    const phrases = decouperPhrases(texteAPrononcer(reponse.content, mentions(), !fini), fini);
    if (phrases.length > c.lues) {
      l.ajouter(phrases.slice(c.lues));
      c.lues = phrases.length;
    }
    if (!fini) return;
    cible.current = null;
    const g = generation.current;
    l.terminer().then(
      () => {
        if (!valable(g)) return;
        lecteur.current = null;
        void ecouter();
      },
      (e) => echouer(e, g),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reponse, occupe]);

  /** Mesure du micro : fin de parole pendant l'écoute, reprise de parole pendant la lecture. */
  const mesurer = () => {
    const a = analyseur.current;
    if (!a) return;
    const donnees = new Uint8Array(a.fftSize);
    a.getByteTimeDomainData(donnees);
    let somme = 0;
    for (const x of donnees) somme += ((x - 128) / 128) ** 2;
    const niveau = Math.sqrt(somme / donnees.length);
    const maintenant = performance.now();
    if (phaseRef.current === "ecoute") {
      const s = Math.floor((maintenant - debutEcoute.current) / 1000);
      setSecondes(s);
      if (s >= dictee.DICTEE_MAX_SECONDES || silence.current.observer(niveau, maintenant)) void terminerEcoute();
    } else if (phaseRef.current === "lecture" && options.current.coupeLecture) {
      if (reprise.current.observer(niveau, maintenant)) parlerMaintenant();
    } else {
      reprise.current.remettre();
    }
  };
  const mesurerRef = useRef(mesurer);
  mesurerRef.current = mesurer;

  /** Coupe la lecture (et la réponse si elle s'écrit encore) pour reprendre la parole. */
  const parlerMaintenant = () => {
    if (phaseRef.current !== "lecture" && phaseRef.current !== "reflexion") return;
    reprise.current.remettre();
    if (options.current.occupe) options.current.arreterReponse();
    void ecouter();
  };

  const demarrer = async () => {
    if (phaseRef.current !== "repos") return;
    setErreur("");
    setBesoin(null);
    auteur.current = currentUser().id;
    const g = ++generation.current;
    setPhase("preparation");
    try {
      if (!dictee.captureDisponible()) throw new Error(t("Ce poste ne permet pas de capturer le micro."));
      const diag = await dictee.etat();
      if (!valable(g)) return;
      if (!diag) throw new Error(t("Dictée indisponible : l'instance ne répond pas."));
      if (!diag.installee) {
        setPhase("repos");
        setBesoin({ genre: "dictee", diag });
        return;
      }
      const choix = await choisirVoix(langue());
      if (!valable(g)) return;
      if ("manque" in choix) {
        setPhase("repos");
        setBesoin({ genre: "voix", manque: choix.manque });
        return;
      }
      source.current = choix;
      // Micro de mesure, ouvert pour toute la durée du mode voix : le voyant du système le montre.
      const f = await navigator.mediaDevices.getUserMedia({
        audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true },
        video: false,
      });
      if (!valable(g)) {
        f.getTracks().forEach((p) => p.stop());
        return;
      }
      flux.current = f;
      const ctx = new AudioContext();
      contexte.current = ctx;
      const a = ctx.createAnalyser();
      a.fftSize = 1024;
      ctx.createMediaStreamSource(f).connect(a);
      analyseur.current = a;
      void ctx.resume().catch(() => {});
      minuterie.current = window.setInterval(() => mesurerRef.current(), MESURE_MS);
      await ecouter();
    } catch (e) {
      const message = e instanceof DOMException ? new Error(dictee.messageErreurMicro(e)) : e;
      echouer(message, g);
    }
  };

  // Échap coupe le mode voix, sauf quand une fenêtre est ouverte par-dessus (Échap la ferme, elle).
  const actif = phase !== "repos";
  useEffect(() => {
    if (!actif) return;
    const touche = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      if (document.querySelector('[role="dialog"][aria-modal="true"]')) return;
      arreter();
    };
    document.addEventListener("keydown", touche);
    return () => document.removeEventListener("keydown", touche);
  }, [actif, arreter]);

  // Un autre Chat ouvert : le mode voix s'arrête. Le premier envoi d'un Chat neuf (null → id) n'en est pas un.
  const cleAvant = useRef(o.cle);
  useEffect(() => {
    const avant = cleAvant.current;
    cleAvant.current = o.cle;
    if (avant !== null && avant !== o.cle) arreter();
  }, [o.cle, arreter]);

  useEffect(() => {
    present.current = true;
    const changerCompte = () => {
      arreter();
      setDerniereQuestion("");
    };
    window.addEventListener("helix:identite-changee", changerCompte);
    return () => {
      window.removeEventListener("helix:identite-changee", changerCompte);
      arreter();
      present.current = false;
    };
  }, [arreter]);

  return {
    phase,
    actif,
    erreur,
    besoin,
    secondes,
    derniereQuestion,
    demarrer,
    arreter,
    parlerMaintenant,
    /** Termine l'écoute sans attendre le silence. */
    finirQuestion: () => void terminerEcoute(),
    oublierBesoin: () => setBesoin(null),
    effacerErreur: () => setErreur(""),
  };
}

export type ModeVoix = ReturnType<typeof useModeVoix>;
