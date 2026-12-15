import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { AppWindow, Ear, EarOff, Loader2, Minus, Plus, TriangleAlert, Volume2, VolumeX } from "lucide-react";
import { Composer } from "@/components/chat/Composer";
import { MessageList } from "@/components/chat/MessageList";
import { FileAttente } from "@/components/chat/FileAttente";
import { PortraitAssistant } from "@/components/assistant/PortraitAssistant";
import { IconButton } from "@/components/ui/IconButton";
import { Button } from "@/components/ui/Button";
import { InfoBox } from "@/components/ui/InfoBox";
import { useApparence } from "@/hooks/useApparence";
import { useChat } from "@/hooks/useChat";
import { useProfile } from "@/hooks/useProfile";
import { useModels } from "@/hooks/useModels";
import { useAttachments } from "@/hooks/useAttachments";
import { useNomAssistant } from "@/hooks/useNomAssistant";
import { useReveilVocal } from "@/hooks/useReveilVocal";
import { buildSystemPrompt } from "@/lib/store/profile";
import { DEFAULT_AGENT, instructionsPourLeChat } from "@/lib/store/agents";
import { clearCurrentUser, isSignedIn } from "@/lib/store/identity";
import { isConfigured } from "@/lib/instance";
import { SEANCE_EXPIREE } from "@/lib/endpoint";
import { nomAssistant } from "@/lib/appelVocal";
import { reconnaitreCommande, type CommandeRapide } from "@/lib/commandesRapides";
import { capability as capaciteEcran, runAction } from "@/lib/computer";
import { ScreenApproval } from "@/components/cowork/ScreenApproval";
import { ouvrirApplication, pontAssistant, titreOnglet } from "@/lib/assistantBureau";
import { decouperPhrases, texteAPrononcer } from "@/lib/texteParle";
import { choisirVoix, LecteurVoix } from "@/lib/voixChat";
import { branding } from "@/config/branding";
import { langue, t, tf } from "@/lib/i18n";

/**
 * Vue compacte de l'assistant de bureau (15/12/2026) : `?vue=assistant`
 * (src/main.tsx). Dans l'application de bureau, c'est la fenêtre qui s'ouvre
 * depuis la pastille (electron/assistant.cjs) ; dans un navigateur, un onglet.
 *
 * C'est le Chat de la personne, en petit : même instance, même séance, même
 * modèle (celui du profil), mêmes outils, même agent par défaut. La
 * conversation est un Chat ordinaire, qui entre dans la liste des Chats de la
 * fenêtre principale par la synchronisation (relève toutes les 4 s).
 */
export function AppAssistant() {
  useApparence();
  const [connecte] = useState(() => isConfigured() && isSignedIn());
  const pont = pontAssistant();

  useEffect(() => {
    // Séance expirée ou révoquée : on recharge, comme la fenêtre principale (App.tsx).
    const expiree = () => void clearCurrentUser().finally(() => window.location.reload());
    window.addEventListener(SEANCE_EXPIREE, expiree);
    return () => window.removeEventListener(SEANCE_EXPIREE, expiree);
  }, []);

  /*
   * Pas encore de séance : elle s'ouvre dans la fenêtre principale. La fenêtre
   * compacte a reçu son coffre au chargement ; rouverte, elle se recharge pour
   * relire la séance ouverte entre-temps.
   */
  useEffect(() => {
    if (connecte || !pont) return;
    return pont.surVisibilite((visible) => {
      if (visible) window.location.reload();
    });
  }, [connecte, pont]);

  if (!connecte) {
    const nom = nomAssistant();
    return (
      <div className="flex h-screen flex-col bg-background">
        <EnTete nom={nom} statut="" />
        <div className="flex flex-1 flex-col items-center justify-center gap-4 px-6 text-center">
          <PortraitAssistant nom={nom} size={64} />
          <p className="text-sm text-muted-foreground">
            {tf("Connectez-vous dans la fenêtre principale de {0}, puis rouvrez cette fenêtre.", branding.name)}
          </p>
          <Button onClick={ouvrirApplication}>{tf("Ouvrir {0}", branding.name)}</Button>
        </div>
      </div>
    );
  }

  // Un routeur en mémoire : les composants du Chat en ont besoin, et cette vue n'a pas d'autre écran.
  return (
    <MemoryRouter>
      <Routes>
        <Route path="*" element={<VueAssistant />} />
      </Routes>
    </MemoryRouter>
  );
}

/** En-tête : portrait, nom, et ce qu'on y règle. Sert de poignée à la fenêtre sans cadre. */
function EnTete({ nom, statut, children }: { nom: string; statut: string; children?: React.ReactNode }) {
  const pont = pontAssistant();
  return (
    <header className="assistant-poignee flex shrink-0 items-center gap-2 border-b border-border px-3 py-2">
      <PortraitAssistant nom={nom} size={32} />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold text-foreground">{nom}</p>
        {statut && <p className="truncate text-xs text-muted-foreground">{statut}</p>}
      </div>
      {children}
      {pont && <IconButton icon={Minus} label={t("Réduire")} size={30} iconSize={16} onClick={() => pont.reduire()} />}
    </header>
  );
}

const mentions = () => ({
  code: t("Un bloc de code est affiché à l'écran."),
  tableau: t("Un tableau est affiché à l'écran."),
  lien: t("un lien"),
  image: t("une image"),
});

function VueAssistant() {
  const { profile, update } = useProfile();
  const nom = useNomAssistant();

  useEffect(() => {
    document.title = titreOnglet(nom);
  }, [nom]);

  /*
   * Le profil changé dans la fenêtre principale (nom, modèle) : même stockage,
   * mais l'événement interne ne traverse pas les fenêtres. Celui du navigateur,
   * si.
   */
  useEffect(() => {
    const surStockage = (e: StorageEvent) => {
      if (e.key?.startsWith("helix:profile:")) window.dispatchEvent(new Event("helix:profile-changed"));
    };
    window.addEventListener("storage", surStockage);
    return () => window.removeEventListener("storage", surStockage);
  }, []);

  const { models } = useModels();
  const modelUid = profile.preferredModelUid;
  const effort = profile.preferredEffort ?? "moyen";
  const jointes = useAttachments(modelUid);
  const origin = useMemo(() => {
    const model = models.find((m) => m.uid === modelUid);
    return model && model.backendId !== "lmstudio" ? "cloud" : "local";
  }, [models, modelUid]);
  const systemPrompt = useMemo(
    () =>
      buildSystemPrompt(
        profile,
        branding.name,
        [instructionsPourLeChat(DEFAULT_AGENT), tf("Dans cette fenêtre, la personne t'appelle {0}.", nom)].filter(Boolean).join("\n\n"),
      ),
    [profile, nom],
  );
  const chat = useChat({
    model: modelUid,
    effort,
    systemPrompt,
    origin,
    tools: (profile.outilsChat ?? false) && DEFAULT_AGENT.toolsEnabled,
    connaissances: [],
    web: false,
    approfondie: false,
    competences: true,
  });
  const chatRef = useRef(chat);
  chatRef.current = chat;

  const [draft, setDraft] = useState("");
  const [fileRefusee, setFileRefusee] = useState(false);
  const mettreEnFile = () => {
    const ajout = chat.mettreEnFile(draft, jointes.pieces);
    if (!ajout) return;
    if (!ajout.ok) {
      setFileRefusee(true);
      return;
    }
    setFileRefusee(false);
    setDraft("");
    jointes.vider();
  };
  /*
   * Commandes rapides (15/12/2026, commandesRapides.ts) : « descends »,
   * « ouvre Mail », « nouveau Chat »… s'exécutent tout de suite, sans le
   * modèle. Ce qui touche l'ordinateur passe par le contrôle de l'écran de
   * l'instance : il doit agir sur cette machine (mode « hôte » de Cowork), et
   * ses accords valent ici comme dans Cowork (la carte s'affiche dans cette
   * fenêtre). Rend `true` si la phrase était une commande.
   */
  const [avisCommande, setAvisCommande] = useState<string | null>(null);
  const executerCommande = useCallback(
    (texte: string): boolean => {
      const commande: CommandeRapide | null = reconnaitreCommande(texte, branding.name);
      if (!commande) return false;
      setAvisCommande(null);
      if (commande.type === "nouveau_chat") {
        chatRef.current.reset();
        return true;
      }
      if (commande.type === "ouvrir_helix") {
        ouvrirApplication();
        return true;
      }
      if (commande.type === "reduire") {
        pontAssistant()?.reduire();
        return true;
      }
      void (async () => {
        const cap = await capaciteEcran();
        if (cap.mode !== "hote") {
          setAvisCommande(
            tf("Pour que {0} agisse sur cet ordinateur, activez le contrôle de cette machine dans Cowork (Réglages de l'écran). La demande n'a pas été faite.", nom),
          );
          return;
        }
        const resultat =
          commande.type === "defiler"
            ? await runAction({ action: "defiler", direction: commande.direction, quantite: 5 })
            : await runAction({ action: "ouvrir_app", texte: commande.nom });
        setAvisCommande(resultat.ok ? null : resultat.message || t("La commande n'a pas abouti."));
      })();
      return true;
    },
    [nom],
  );

  const submit = () => {
    if (!chat.busy && jointes.pieces.length === 0 && executerCommande(draft)) {
      setDraft("");
      return;
    }
    if (chat.busy) {
      mettreEnFile();
      return;
    }
    const texte = draft;
    const pieces = jointes.pieces;
    setDraft("");
    jointes.vider();
    void chat.send(texte, pieces);
  };

  /* Réveil vocal : la demande dite après l'appel part comme un message écrit. */
  const envoyerDit = useCallback((demande: string) => {
    if (executerCommande(demande)) return;
    const c = chatRef.current;
    if (c.busy) c.mettreEnFile(demande, []);
    else void c.send(demande, []);
  }, [executerCommande]);
  const reveil = useReveilVocal({ nom, envoyer: envoyerDit });
  const [avisReveil, setAvisReveil] = useState<string | null>(null);
  const basculerReveil = () => {
    if (!reveil.actif && reveil.distante) {
      setAvisReveil(t("Le réveil vocal ne fonctionne que si l'instance tourne sur cet ordinateur : ici, le son partirait vers le serveur pour être transcrit."));
      return;
    }
    if (!reveil.actif && reveil.diag !== undefined && !reveil.dicteePrete) {
      setAvisReveil(t("Le réveil vocal a besoin de la dictée locale : installez-la depuis le micro du champ de saisie, puis réessayez."));
      return;
    }
    setAvisReveil(null);
    reveil.basculer();
  };

  /* « Écouter la réponse » : chaque réponse finie est lue, par une voix de cet ordinateur. */
  const lecture = profile.assistantLecture === true;
  const lecteur = useRef<LecteurVoix | null>(null);
  const [lit, setLit] = useState(false);
  const [avisVoix, setAvisVoix] = useState<string | null>(null);
  const arreterLecture = () => {
    lecteur.current?.arreter();
    lecteur.current = null;
    setLit(false);
  };
  useEffect(() => () => lecteur.current?.arreter(), []);
  const lire = async (contenu: string) => {
    arreterLecture();
    setAvisVoix(null);
    const choix = await choisirVoix(langue());
    if ("manque" in choix) {
      setAvisVoix(
        choix.manque.genre === "neurale"
          ? t("La voix n'est pas encore prête : préparez-la depuis le mode voix du Chat, dans la fenêtre principale.")
          : t("Aucune voix de cet ordinateur ne lit cette langue : ajoutez-en une dans les réglages de langue du système."),
      );
      return;
    }
    const l = new LecteurVoix(choix.source, () => setLit(true));
    lecteur.current = l;
    l.ajouter(decouperPhrases(texteAPrononcer(contenu, mentions(), false), true));
    try {
      await l.terminer();
    } catch {
      /* arrêtée, ou voix en échec : rien de plus à dire */
    } finally {
      if (lecteur.current === l) {
        lecteur.current = null;
        setLit(false);
      }
    }
  };
  const derniere = chat.messages.at(-1);
  const reponseFinie = !chat.busy && derniere?.role === "assistant" && !derniere.error && derniere.content.trim() ? derniere : null;
  const occupeAvant = useRef(chat.busy);
  useEffect(() => {
    const avant = occupeAvant.current;
    occupeAvant.current = chat.busy;
    // Seulement quand une réponse vient de finir, pas à la réouverture d'un Chat.
    if (lecture && avant && reponseFinie) void lire(reponseFinie.content);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chat.busy]);
  const basculerLecture = () => {
    if (lecture) {
      update({ assistantLecture: false });
      arreterLecture();
      return;
    }
    update({ assistantLecture: true });
    if (reponseFinie) void lire(reponseFinie.content);
  };

  const statut = reveil.actif
    ? reveil.etat === "suspendu"
      ? t("Réveil vocal activé : l'écoute reprend quand la fenêtre est réduite")
      : t("Réveil vocal : écoute en cours")
    : lit
      ? t("Lecture de la réponse")
      : "";

  return (
    <div className="flex h-screen flex-col bg-background">
      <EnTete nom={nom} statut={statut}>
        <IconButton icon={Plus} label={t("Nouveau Chat")} size={30} iconSize={16} onClick={() => chat.reset()} />
        {reveil.disponible && (
          <IconButton
            icon={reveil.actif ? EarOff : Ear}
            active={reveil.actif}
            size={30}
            iconSize={16}
            label={
              reveil.actif
                ? t("Arrêter le réveil vocal")
                : reveil.distante
                  ? t("Réveil vocal indisponible : l'instance ne tourne pas sur cet ordinateur")
                  : reveil.diag !== undefined && !reveil.dicteePrete
                  ? t("Réveil vocal indisponible : la dictée locale n'est pas installée")
                  : tf("Activer le réveil vocal : dites « Salut {0} », puis votre demande", nom)
            }
            aria-pressed={reveil.actif}
            onClick={basculerReveil}
          />
        )}
        <IconButton
          icon={lecture ? Volume2 : VolumeX}
          active={lecture}
          size={30}
          iconSize={16}
          label={lecture ? t("Ne plus lire les réponses") : t("Écouter la réponse")}
          aria-pressed={lecture}
          onClick={basculerLecture}
        />
        <IconButton icon={AppWindow} label={tf("Ouvrir {0}", branding.name)} size={30} iconSize={16} onClick={ouvrirApplication} />
      </EnTete>

      {reveil.actif && (
        <div className="flex shrink-0 items-center gap-2 border-b border-border bg-muted/50 px-3 py-1.5 text-xs text-foreground" role="status">
          <span className="h-2 w-2 shrink-0 rounded-full bg-destructive" aria-hidden />
          <span>
            {tf("Réveil vocal activé. Fenêtre réduite, le micro reste ouvert et {0} répond à « Salut {0} » ; le son est transcrit sur cet ordinateur.", nom)}
          </span>
        </div>
      )}

      <div className="min-h-0 flex-1 overflow-y-auto px-3 py-3">
        {chat.messages.length > 0 ? (
          <MessageList messages={chat.messages} onContinuer={chat.busy ? undefined : () => void chat.send(t("Continue ta réponse."))} />
        ) : (
          <div className="flex h-full flex-col items-center justify-center gap-3 px-4 text-center">
            <PortraitAssistant nom={nom} size={64} />
            <p className="text-base font-medium text-foreground">{tf("Bonjour, je suis {0}.", nom)}</p>
            <p className="text-sm text-muted-foreground">
              {tf("C'est votre Chat de {0}, en petit : même modèle, mêmes réglages, et la conversation se retrouve dans la liste des Chats.", branding.name)}
            </p>
          </div>
        )}
      </div>

      {/* Les accords du contrôle de l'écran, demandés par une commande rapide, s'affichent ici. */}
      <ScreenApproval />

      <div className="shrink-0 px-3 pb-3">
        <Composer
          placeholder={tf("Écrire à {0}…", nom)}
          value={draft}
          onChange={setDraft}
          onSubmit={submit}
          busy={chat.busy}
          onStop={chat.stop}
          onMettreEnFile={mettreEnFile}
          sansModele
          pieces={jointes.pieces}
          piecesEnLecture={jointes.enLecture}
          onAjouterFichiers={(f) => void jointes.ajouter(f)}
          onRetirerPiece={jointes.retirer}
          enTete={
            <FileAttente
              file={chat.file}
              occupe={chat.busy}
              refusee={fileRefusee}
              onRetirer={chat.retirerDeFile}
              onCommencerEdition={chat.commencerEdition}
              onFinirEdition={chat.finirEdition}
              onReprendre={chat.reprendreFile}
            />
          }
        />
        {[avisCommande, avisReveil, reveil.erreur, avisVoix, jointes.avertissementImage].filter(Boolean).map((avis) => (
          <InfoBox key={avis} tone="muted" className="mt-2" leading={<TriangleAlert size={15} strokeWidth={1.75} />}>
            {avis}
          </InfoBox>
        ))}
        {jointes.erreurs.length > 0 && (
          <InfoBox tone="muted" className="mt-2" leading={<TriangleAlert size={15} strokeWidth={1.75} />}>
            {jointes.erreurs.map((e) => (
              <p key={e.nom}>
                <strong>{e.nom}</strong> : {e.raison}.
              </p>
            ))}
          </InfoBox>
        )}
        {reveil.etat === "transcription" && (
          <p className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground">
            <Loader2 size={12} className="animate-spin" /> {t("Transcription sur cet ordinateur...")}
          </p>
        )}
      </div>
    </div>
  );
}
