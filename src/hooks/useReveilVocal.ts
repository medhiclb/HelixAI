import { useEffect, useRef, useState } from "react";
import * as dictee from "@/lib/dictee";
import { langue, t } from "@/lib/i18n";
import { DetecteurVoix, SUITE_MS, encoderWav, lireEntendu, niveau, reechantillonner } from "@/lib/appelVocal";
import { LecteurVoix, choisirVoix } from "@/lib/voixChat";
import { pontAssistant } from "@/lib/assistantBureau";
import { instance } from "@/lib/instance";

/**
 * Réveil vocal de l'assistant de bureau (15/12/2026) : « Salut Gaspard, … »
 * ouvre la fenêtre compacte et envoie la demande, comme un message écrit.
 *
 * Règles, toutes tenues ici :
 *  - **éteint par défaut**, et à chaque lancement : l'état ne vit qu'en
 *    mémoire, dans la fenêtre compacte, qui n'existe qu'une fois ouverte ;
 *  - n'écoute que **fenêtre réduite** : ouverte, le micro est rendu ;
 *  - le micro reste ouvert tant que l'écoute est active, et la pastille le
 *    montre (point rouge, electron/assistant.cjs) ;
 *  - la transcription se fait **sur l'ordinateur**, par la dictée locale de
 *    l'instance (Whisper, `POST /helix/dictee`), jamais par la reconnaissance
 *    vocale du navigateur (qui enverrait le son à Google) ;
 *  - une phrase qui ne commence pas par l'appel est ignorée
 *    (`extraireDemande`), et rien n'en est gardé.
 *
 * Écoute continue sans modèle de détection : le niveau du micro est mesuré par
 * blocs (`DetecteurVoix`, seuil au-dessus du bruit de fond) ; quand quelqu'un
 * parle, le passage (0,6 s d'avant compris, pour ne pas perdre « Salut ») est
 * gardé jusqu'à 1,1 s de silence, 12 s au plus, puis transcrit. Une
 * transcription à la fois : ce qui est dit pendant ce temps n'est pas écouté.
 * Coût : le micro ouvert et un calcul de niveau par bloc (négligeables) ; une
 * transcription Whisper par passage de voix, y compris quand ce n'était pas
 * l'appel (une conversation dans la pièce en déclenche plusieurs).
 */

export type EtatReveil = "eteint" | "suspendu" | "ouverture" | "ecoute" | "transcription";

/** Langues que la dictée de l'instance transcrit (gateway/src/dictee.ts). */
const LANGUES_DICTEE = new Set(["fr", "en", "de", "es", "it", "nl", "pt", "zh", "ja", "ar", "ru", "hi"]);
/** Pré-écoute gardée avant la détection, en secondes. */
const PRE_ECOUTE_S = 0.6;
/** Voix minimale d'un passage pour valoir une transcription (« Salut Léo » tient en 0,6 s). */
const VOIX_MIN_S = 0.45;

export function useReveilVocal({
  nom,
  envoyer,
}: {
  nom: string;
  /** La demande dite après l'appel ; vide : l'appel seul, la fenêtre s'ouvre et rien ne part. */
  envoyer: (demande: string) => void;
}) {
  const pont = pontAssistant();
  const [actif, setActif] = useState(false);
  /** La fenêtre compacte est-elle à l'écran ? Ouverte, on n'écoute pas. */
  const [visible, setVisible] = useState(true);
  const [etat, setEtat] = useState<EtatReveil>("eteint");
  const [erreur, setErreur] = useState<string | null>(null);
  /** L'appel seul a été entendu : « Oui, comment puis-je vous aider ? », et la phrase suivante est attendue (`lireEntendu`). */
  const [suite, setSuite] = useState(false);
  const [diag, setDiag] = useState<dictee.DiagnosticDictee | null | undefined>(undefined);

  const nomRef = useRef(nom);
  nomRef.current = nom;
  const envoyerRef = useRef(envoyer);
  envoyerRef.current = envoyer;
  const actifRef = useRef(actif);
  actifRef.current = actif;

  const disponible = Boolean(pont) && dictee.captureDisponible();
  /*
   * Poste rattaché à l'instance d'une entreprise : la dictée y transcrit sur
   * le serveur, le son quitterait donc l'ordinateur. Le réveil vocal reste
   * éteint, et le bouton le dit.
   */
  const distante = instance().remote;
  const dicteePrete = diag?.installee === true;

  useEffect(() => {
    if (!disponible) return;
    void dictee.etat().then(setDiag);
    void pont?.etat().then((e) => setVisible(e.visible !== false)).catch(() => undefined);
    const sansVisibilite = pont?.surVisibilite((v) => setVisible(v));
    const sansArret = pont?.surArretEcoute(() => setActif(false));
    return () => {
      sansVisibilite?.();
      sansArret?.();
    };
  }, [disponible, pont]);

  useEffect(() => {
    if (!actif || distante) {
      setEtat("eteint");
      return;
    }
    if (visible) {
      setEtat("suspendu");
      return;
    }
    let arrete = false;
    let flux: MediaStream | null = null;
    let contexte: AudioContext | null = null;
    let source: MediaStreamAudioSourceNode | null = null;
    let noeud: ScriptProcessorNode | null = null;
    const detecteur = new DetecteurVoix();
    let preEcoute: Float32Array[] = [];
    let segment: Float32Array[] | null = null;
    let tailleAvant = 0;
    let occupe = false;
    /*
     * L'appel seul (19/12/2026) : jusqu'à `suiteJusqua`, la phrase suivante
     * est la demande, sans redire l'appel. Le « Oui, comment puis-je vous aider ? » dit à voix haute ne
     * doit pas être pris pour cette phrase : rien n'est écouté pendant qu'il
     * est dit, ni un court instant après (`muetJusqua`).
     */
    let suiteJusqua = 0;
    let segmentDansLaSuite = false;
    let parle = false;
    let muetJusqua = 0;
    /** La réponse en cours de lecture, pour la couper si la personne parle par-dessus. */
    let lecteurEnCours: LecteurVoix | null = null;
    let coupee = false;
    /*
     * Couper la parole (19/12/2026, demandé par Medhi) : pendant la réponse,
     * un second détecteur, plus exigeant, guette une voix. Plus fort et plus
     * long que le premier, pour ne pas prendre pour une voix ce que le haut-
     * parleur renvoie dans le micro de sa propre réponse (l'annulation d'écho
     * du micro en retire déjà l'essentiel).
     */
    const detecteurCoupure = new DetecteurVoix(0.06, 300, 1100, 12_000);
    /** Blocs gardés quand la personne coupe : le début de sa phrase, pas la fin de la réponse. */
    const BLOCS_COUPURE = 4;
    let minuterieSuite: ReturnType<typeof setTimeout> | null = null;
    const finirSuite = () => {
      suiteJusqua = 0;
      if (minuterieSuite) clearTimeout(minuterieSuite);
      minuterieSuite = null;
      setSuite(false);
    };
    /** Les SUITE_MS d'écoute de la phrase suivante, comptées depuis maintenant ; rien de plus : la fenêtre s'ouvre. */
    const armerSuite = () => {
      if (minuterieSuite) clearTimeout(minuterieSuite);
      suiteJusqua = performance.now() + SUITE_MS;
      minuterieSuite = setTimeout(() => {
        minuterieSuite = null;
        if (occupe || segment) return;
        finirSuite();
        pont?.ouvrir();
      }, SUITE_MS);
    };
    /*
     * « Oui, comment puis-je vous aider ? » à voix haute, par la voix locale
     * du Chat (voixChat.ts, jamais une voix en ligne). Pendant l'écoute, la
     * fenêtre est cachée : sans aucune voix sur le poste, personne ne saurait
     * que Gaspard attend. La fenêtre s'ouvre alors, comme avant, pour écrire.
     */
    const direOui = async () => {
      parle = true;
      coupee = false;
      detecteurCoupure.remettre();
      try {
        const choix = await choisirVoix(langue());
        if (!("source" in choix)) throw new Error("aucune voix");
        if (coupee) return;
        const lecteur = new LecteurVoix(choix.source, () => undefined);
        lecteurEnCours = lecteur;
        lecteur.ajouter([t("Oui, comment puis-je vous aider ?")]);
        await lecteur.terminer();
        // Le temps de la phrase suivante part de la fin de la réponse, pas de son début.
        if (!arrete && suiteJusqua) armerSuite();
      } catch {
        // Coupée par la personne : elle parle, on l'écoute.
        if (coupee) return;
        if (!arrete && suiteJusqua) {
          finirSuite();
          pont?.ouvrir();
        }
      } finally {
        lecteurEnCours = null;
        if (!coupee) {
          parle = false;
          muetJusqua = performance.now() + 300;
        }
      }
    };
    /** La personne parle par-dessus la réponse : elle se tait, et l'écoute commence avec le début de sa phrase. */
    const couperLaParole = () => {
      coupee = true;
      parle = false;
      muetJusqua = 0;
      lecteurEnCours?.arreter();
      lecteurEnCours = null;
      if (suiteJusqua) armerSuite();
      preEcoute = preEcoute.slice(-BLOCS_COUPURE);
      detecteur.remettre();
    };

    const traiter = async (blocs: Float32Array[], frequence: number, avant: number, dansLaSuite: boolean) => {
      const total = blocs.reduce((n, b) => n + b.length, 0);
      // Sans la pré-écoute ni le silence de fin : la voix seule.
      if ((total - avant) / frequence - detecteur.silenceFinMs / 1000 < VOIX_MIN_S) return;
      occupe = true;
      setEtat("transcription");
      try {
        const tout = new Float32Array(total);
        let position = 0;
        for (const b of blocs) {
          tout.set(b, position);
          position += b.length;
        }
        const wav = encoderWav(reechantillonner(tout, frequence, 16_000), 16_000);
        const l = langue();
        const resultat = await dictee.transcrire(new Blob([wav.buffer as ArrayBuffer], { type: "audio/wav" }), LANGUES_DICTEE.has(l) ? l : "fr");
        // Coupée entre-temps (bouton, menu) : rien ne part.
        if (!actifRef.current) return;
        const entendu = lireEntendu(resultat.texte, nomRef.current, dansLaSuite);
        if (entendu.genre === "ignore") return;
        if (entendu.genre === "appel") {
          // « Salut Gaspard. » tout seul : « Oui, comment puis-je vous aider ? », et la phrase suivante est écoutée.
          finirSuite();
          setSuite(true);
          // Rien de plus dans le temps imparti : la fenêtre s'ouvre, comme avant, pour écrire.
          armerSuite();
          void direOui();
          return;
        }
        finirSuite();
        pont?.ouvrir();
        envoyerRef.current(entendu.demande.slice(0, 6000));
      } catch {
        // Une transcription manquée (instance occupée, bruit illisible) : on continue d'écouter.
      } finally {
        occupe = false;
        if (!arrete) setEtat("ecoute");
      }
    };

    setEtat("ouverture");
    setErreur(null);
    void (async () => {
      try {
        flux = await navigator.mediaDevices.getUserMedia({
          audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true },
          video: false,
        });
        if (arrete) {
          flux.getTracks().forEach((p) => p.stop());
          return;
        }
        contexte = new AudioContext();
        source = contexte.createMediaStreamSource(flux);
        /*
         * ScriptProcessorNode, et non AudioWorklet : un module de travail
         * demanderait un script chargé depuis une adresse blob:, que la
         * politique de l'interface refuse (script-src 'self').
         */
        noeud = contexte.createScriptProcessor(4096, 1, 1);
        const frequence = contexte.sampleRate;
        const maxPre = Math.ceil((PRE_ECOUTE_S * frequence) / 4096);
        noeud.onaudioprocess = (e) => {
          const bloc = new Float32Array(e.inputBuffer.getChannelData(0));
          if (parle && !segment) {
            // Pendant la réponse : on garde le son, au cas où la personne couperait.
            preEcoute.push(bloc);
            if (preEcoute.length > maxPre) preEcoute.shift();
            if (detecteurCoupure.observer(niveau(bloc), performance.now()) === "debut") couperLaParole();
            else detecteur.remettre();
            return;
          }
          if (performance.now() < muetJusqua && !segment) {
            detecteur.remettre();
            preEcoute = [];
            return;
          }
          const evenement = detecteur.observer(niveau(bloc), performance.now());
          if (segment) segment.push(bloc);
          else {
            preEcoute.push(bloc);
            if (preEcoute.length > maxPre) preEcoute.shift();
          }
          if (evenement === "debut" && !segment) {
            if (occupe) {
              detecteur.remettre();
              return;
            }
            segment = preEcoute;
            segmentDansLaSuite = performance.now() < suiteJusqua;
            tailleAvant = Math.max(0, preEcoute.length - 2) * 4096;
            preEcoute = [];
          } else if (evenement === "fin" && segment) {
            const fini = segment;
            segment = null;
            void traiter(fini, frequence, tailleAvant, segmentDansLaSuite);
          }
        };
        source.connect(noeud);
        // Sans sortie branchée, Chromium n'appelle pas le nœud ; il n'écrit rien : silence.
        noeud.connect(contexte.destination);
        // Créé hors d'un clic (la fenêtre vient d'être réduite) : on le relance au cas où le navigateur l'aurait suspendu.
        if (contexte.state === "suspended") await contexte.resume().catch(() => undefined);
        pont?.ecoute(true);
        setEtat("ecoute");
      } catch (err) {
        if (arrete) return;
        setErreur(dictee.messageErreurMicro(err));
        setActif(false);
      }
    })();

    return () => {
      arrete = true;
      lecteurEnCours?.arreter();
      finirSuite();
      if (noeud) noeud.onaudioprocess = null;
      noeud?.disconnect();
      source?.disconnect();
      void contexte?.close().catch(() => undefined);
      flux?.getTracks().forEach((p) => p.stop());
      pont?.ecoute(false);
    };
  }, [actif, visible, pont, distante]);

  const basculer = () => {
    if (actif) {
      setActif(false);
      return;
    }
    if (distante) return;
    setErreur(null);
    // Relue au moment d'allumer : installée depuis le micro du champ entre-temps.
    void dictee.etat().then((d) => {
      setDiag(d);
      if (d?.installee) setActif(true);
    });
  };

  return { disponible, distante, dicteePrete, diag, actif, etat, erreur, suite, basculer };
}
