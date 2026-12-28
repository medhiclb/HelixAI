import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowUp, Check, Copy, Languages, ListCollapse, Loader2, MessageSquare, PenLine, Reply, Replace, SpellCheck, Square, TriangleAlert, X } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";
import { IconButton } from "@/components/ui/IconButton";
import { InfoBox } from "@/components/ui/InfoBox";
import { Input, Textarea } from "@/components/ui/Field";
import { Select } from "@/components/ui/Select";
import { TexteRiche } from "@/components/ui/TexteRiche";
import { LogoMark } from "@/components/ui/Logo";
import { useApparence } from "@/hooks/useApparence";
import { useModels } from "@/hooks/useModels";
import { currentUser, isSignedIn } from "@/lib/store/identity";
import { loadProfile } from "@/lib/store/profile";
import { isConfigured } from "@/lib/instance";
import { SEANCE_EXPIREE } from "@/lib/endpoint";
import { modeleEnLigne } from "@/lib/anonymisation";
import { streamChat } from "@/lib/gateway";
import { sansMarqueursInternes } from "@/lib/marqueursInternes";
import { CONSIGNE_MAX, messagesPour, TEXTE_MAX, type ActionPartout } from "@/lib/partoutConsignes";
import { pontPartout, type MotifPartout, type SelectionPartout } from "@/lib/partout";
import { branding } from "@/config/branding";
import { langue, LANGUES, t, tf } from "@/lib/i18n";

/**
 * « Helix partout » (28/12/2026) : la petite fenêtre du raccourci global
 * (electron/partout.cjs). Elle reçoit la sélection, la travaille avec le
 * modèle du Chat, et rend la réponse à copier ou à remettre à sa place.
 *
 * Le texte vient d'ailleurs : aucun outil, aucune base, aucune compétence
 * n'est donné au modèle ici, et la réponse passe par `TexteRiche`, qui
 * n'interprète aucun HTML et ne rend aucun lien. Rien n'est enregistré, sauf
 * si la personne ouvre l'échange dans un Chat.
 */

/** La sélection ne se demande qu'une fois : le processus principal l'oublie après l'avoir remise. */
let selection: Promise<SelectionPartout> | undefined;
const demanderSelection = () => (selection ??= pontPartout()?.selection() ?? Promise.resolve({ texte: "", motif: "vide", remplacer: false }));

const nomLangue = (code: string) => LANGUES.find((l) => l.code === code)?.nom ?? "Anglais";

function avisPour(motif: MotifPartout): string {
  switch (motif) {
    case "accessibilite":
      return tf("Sans l'autorisation Accessibilité, {0} ne peut pas copier à votre place : copiez le texte, puis tapez le raccourci.", branding.name);
    case "wayland":
      return t("Sur ce bureau, copiez d'abord le texte, puis tapez le raccourci.");
    case "systeme":
      return t("La sélection n'a pas pu être lue. Copiez le texte, puis collez-le ici.");
    case "confidentiel":
      return t("Le presse-papiers contient un élément marqué confidentiel : il n'a pas été lu. Copiez autre chose, puis réessayez.");
    case "irremplacable":
      return t("Le presse-papiers contient des fichiers ou un contenu qui serait perdu. Copiez votre texte vous-même, puis retapez le raccourci.");
    case "nonRemis":
      return t("Ce que vous aviez copié avant n'a pas pu être remis dans le presse-papiers.");
    case "long":
      return tf("Ce texte est trop long pour cette fenêtre ({0} caractères au plus). Joignez-le plutôt à un Chat.", TEXTE_MAX);
    case "vide":
      return t("Aucun texte sélectionné. Sélectionnez un texte puis retapez le raccourci, ou collez-le ici.");
  }
}

export function AppPartout() {
  useApparence();
  const [connecte, setConnecte] = useState(() => isConfigured() && isSignedIn());
  useEffect(() => {
    document.title = branding.name;
    // Se reconnecter se fait dans la fenêtre principale : cette fenêtre ne range aucun secret.
    const expiree = () => setConnecte(false);
    window.addEventListener(SEANCE_EXPIREE, expiree);
    // Échap ferme, sauf si une liste ouverte l'a pris pour elle (Select.tsx).
    const touche = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.isComposing) pontPartout()?.fermer();
    };
    window.addEventListener("keydown", touche);
    return () => {
      window.removeEventListener(SEANCE_EXPIREE, expiree);
      window.removeEventListener("keydown", touche);
    };
  }, []);

  return (
    <div className="flex h-screen flex-col bg-background">
      <header className="assistant-poignee flex shrink-0 items-center gap-2 border-b border-border px-3 py-2">
        <LogoMark size={20} />
        <p className="min-w-0 flex-1 truncate text-sm font-semibold text-foreground">{branding.name}</p>
        <IconButton icon={X} label={t("Fermer")} size={30} iconSize={16} onClick={() => pontPartout()?.fermer()} />
      </header>
      {connecte ? (
        <VuePartout />
      ) : (
        <div className="flex flex-1 flex-col items-center justify-center gap-4 px-6 text-center">
          <p className="text-sm text-muted-foreground">{tf("Connectez-vous dans la fenêtre principale de {0}, puis retapez le raccourci.", branding.name)}</p>
          <Button onClick={() => pontPartout()?.ouvrirApplication()}>{tf("Ouvrir {0}", branding.name)}</Button>
        </div>
      )}
    </div>
  );
}

function VuePartout() {
  const [profil] = useState(() => loadProfile(currentUser().id));
  const { models } = useModels();
  const [texte, setTexte] = useState("");
  const [lue, setLue] = useState(false);
  const [remplacable, setRemplacable] = useState(false);
  const [avis, setAvis] = useState<string | null>(null);
  const [cible, setCible] = useState<string>(() => (langue() === "en" ? "fr" : "en"));
  const [consigne, setConsigne] = useState("");
  const [reponse, setReponse] = useState("");
  const [statut, setStatut] = useState("");
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, setEnCours] = useState<ActionPartout | null>(null);
  const [copie, setCopie] = useState(false);
  /** La dernière demande faite, telle que le Chat la montrera. */
  const [question, setQuestion] = useState("");
  const [modele, setModele] = useState(profil.preferredModelUid);
  const arret = useRef<AbortController | null>(null);
  const premier = useRef<HTMLButtonElement>(null);
  const champ = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    let vivant = true;
    demanderSelection().then(
      (s) => {
        if (!vivant) return;
        setTexte(s.texte);
        setRemplacable(s.remplacer);
        // Lu dans la dernière copie, faute de sélection : c'est peut-être un texte plus ancien, on le dit.
        setAvis(!s.motif ? null : s.texte && s.motif !== "nonRemis" ? t("Texte repris de votre dernière copie.") : avisPour(s.motif));
        setLue(true);
        // Le clavier d'abord : Entrée lance la première action, Tab passe aux suivantes.
        requestAnimationFrame(() => (s.texte ? premier.current : champ.current)?.focus());
      },
      () => vivant && setLue(true),
    );
    return () => {
      vivant = false;
      arret.current?.abort();
    };
  }, []);

  const lancer = useCallback(
    async (action: ActionPartout) => {
      if (texte.length > TEXTE_MAX) {
        setErreur(avisPour("long"));
        return;
      }
      arret.current?.abort();
      const controle = new AbortController();
      arret.current = controle;
      const options = { langueCible: nomLangue(cible), consigne };
      const libelle = action === "traduire" ? tf("Traduction : {0}", t(nomLangue(cible))) : action === "libre" ? consigne.trim() : libelles()[action];
      setQuestion(texte.trim() ? `${libelle}\n\n${texte.trim()}` : libelle);
      setModele(profil.preferredModelUid);
      setEnCours(action);
      setErreur(null);
      setReponse("");
      setStatut("");
      setCopie(false);
      let recu = "";
      try {
        await streamChat(
          {
            messages: messagesPour(action, texte, options),
            // Le modèle, l'effort et le masquage du Chat ; le masquage imposé par l'administrateur est appliqué par l'instance.
            model: profil.preferredModelUid,
            effort: profil.preferredEffort ?? "moyen",
            masquer: profil.masquerAvantEnvoi === true,
            tools: false,
            direct: true,
            signal: controle.signal,
          },
          {
            onModel: (uid) => arret.current === controle && setModele(uid),
            onContent: (morceau) => {
              if (arret.current !== controle) return;
              recu += morceau;
              setStatut("");
              setReponse(sansMarqueursInternes(recu));
            },
            onEvent: (e) => {
              if (arret.current !== controle) return;
              if (e.type === "statut") setStatut(e.message);
              else if (e.type === "reflexion_requalifiee") {
                // La réflexion écrite sans balise n'est pas la réponse (useChat.ts fait de même).
                recu = recu.slice(0, Math.max(0, recu.length - e.caracteres));
                setReponse(sansMarqueursInternes(recu));
              } else if (e.type === "error" || e.type === "coupee") setErreur(e.message);
            },
          },
        );
        if (arret.current === controle && !sansMarqueursInternes(recu).trim()) setErreur((avant) => avant ?? t("Le modèle n'a rien répondu."));
      } catch (err) {
        if (arret.current === controle && !controle.signal.aborted) {
          setErreur(
            err instanceof TypeError
              ? t("L'instance ne répond pas : la réponse n'a pas pu être obtenue. Vérifiez que l'application est ouverte, puis réessayez.")
              : err instanceof Error
                ? err.message
                : String(err),
          );
        }
      } finally {
        if (arret.current === controle) {
          setEnCours(null);
          setStatut("");
        }
      }
    },
    [texte, cible, consigne, profil],
  );

  const pret = Boolean(texte.trim());
  const finie = !enCours && Boolean(reponse.trim());
  const refus = (motif?: string) =>
    motif === "confidentiel" || motif === "irremplacable" || motif === "nonRemis"
      ? avisPour(motif)
      : t("La fenêtre d'origine n'a pas pu être retrouvée. Utilisez « Copier », puis collez.");
  const actions: { action: Exclude<ActionPartout, "libre">; icone: typeof PenLine }[] = [
    { action: "corriger", icone: SpellCheck },
    { action: "reformuler", icone: PenLine },
    { action: "resumer", icone: ListCollapse },
    { action: "repondre", icone: Reply },
    { action: "traduire", icone: Languages },
  ];

  return (
    <>
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-3 py-3">
        {avis && (
          <InfoBox tone="muted" leading={<TriangleAlert size={15} strokeWidth={1.75} />}>
            {avis}
          </InfoBox>
        )}
        <Textarea
          ref={champ}
          rows={reponse ? 2 : 4}
          dir="auto"
          value={texte}
          disabled={!lue}
          aria-label={t("Texte à travailler")}
          placeholder={lue ? t("Votre texte") : t("Lecture de la sélection...")}
          onChange={(e) => {
            setTexte(e.target.value);
            setAvis(null);
          }}
        />
        <div className="flex flex-wrap items-center gap-1.5">
          {actions.map(({ action, icone: Icone }, i) => (
            <Chip
              key={action}
              ref={i === 0 ? premier : undefined}
              chevron={false}
              active={enCours === action}
              disabled={!pret}
              leading={<Icone size={15} strokeWidth={1.75} />}
              className="border border-border"
              onClick={() => void lancer(action)}
            >
              {libelles()[action]}
            </Chip>
          ))}
          <Select className="w-36" value={cible} onChange={setCible} title={t("Langue de la traduction")} options={LANGUES.map((l) => ({ value: l.code, label: t(l.nom) }))} />
        </div>
        <form
          className="flex items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (consigne.trim()) void lancer("libre");
          }}
        >
          <Input
            value={consigne}
            maxLength={CONSIGNE_MAX}
            dir="auto"
            aria-label={t("Votre consigne")}
            placeholder={t("Ou dites quoi en faire...")}
            onChange={(e) => setConsigne(e.target.value)}
          />
          <IconButton type="submit" icon={ArrowUp} label={t("Envoyer")} disabled={!consigne.trim()} />
        </form>
        {enCours && !reponse && (
          <p className="flex items-center gap-2 text-sm text-muted-foreground" role="status">
            <Loader2 size={14} className="animate-spin" /> {statut || t("Réponse en cours...")}
          </p>
        )}
        {reponse && (
          <div className="rounded-xl border border-border bg-card p-3 text-sm text-foreground" aria-live="polite" aria-busy={Boolean(enCours)}>
            <TexteRiche texte={reponse} enCours={Boolean(enCours)} />
          </div>
        )}
        {erreur && (
          <InfoBox tone="warning" leading={<TriangleAlert size={15} strokeWidth={1.75} />}>
            {erreur}
          </InfoBox>
        )}
      </div>
      {(enCours || finie) && (
        <footer className="flex shrink-0 flex-wrap items-center gap-2 border-t border-border px-3 py-2">
          {enCours ? (
            <Button size="sm" variant="secondary" icon={Square} onClick={() => arret.current?.abort()}>
              {t("Arrêter")}
            </Button>
          ) : (
            <>
              {remplacable && (
                <Button
                  size="sm"
                  icon={Replace}
                  onClick={() => void pontPartout()?.remplacer(reponse).then((r) => setErreur(r.ok && !r.motif ? null : refus(r.motif)), () => setErreur(refus()))}
                >
                  {t("Remplacer la sélection")}
                </Button>
              )}
              <Button
                size="sm"
                variant={remplacable ? "secondary" : "primary"}
                icon={copie ? Check : Copy}
                onClick={() =>
                  void pontPartout()
                    ?.copier(reponse.trim())
                    .catch(() => ({ ok: false }))
                    .then((r) => {
                      setCopie(r.ok);
                      setErreur(r.ok ? null : t("La copie a échoué. Sélectionnez le texte et copiez-le au clavier."));
                    })
                }
              >
                {copie ? t("Copié") : t("Copier")}
              </Button>
              <Button
                size="sm"
                variant="ghost"
                icon={MessageSquare}
                onClick={() =>
                  void pontPartout()?.ouvrirChat({
                    question,
                    reponse: reponse.trim(),
                    ...(modele ? { modele } : {}),
                    enLigne: modeleEnLigne(models.find((m) => m.uid === modele)),
                  })
                }
              >
                {t("Ouvrir dans un Chat")}
              </Button>
            </>
          )}
        </footer>
      )}
    </>
  );
}

const libelles = (): Record<Exclude<ActionPartout, "libre">, string> => ({
  corriger: t("Corriger"),
  reformuler: t("Reformuler"),
  resumer: t("Résumer"),
  repondre: t("Répondre"),
  traduire: t("Traduire"),
});
