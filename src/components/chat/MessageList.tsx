import { memo, useEffect, useRef, useState } from "react";
import {
  ChevronDown,
  TriangleAlert,
  Brain,
  Wrench,
  Loader2,
  Check,
  Circle,
  ListTree,
  Download,
  FileText,
  BookOpenText,
  Timer,
  Globe,
  ExternalLink,
  Scissors,
  History,
  Sparkles,
  Wand2,
  FileDown,
  PanelRightOpen,
  Copy,
  RotateCcw,
  Pencil,
  EyeOff,
} from "lucide-react";
import { exporterDocx, exporterPdf } from "@/lib/pdf";
import { dureeCourte, dureeMesuree, useMaintenant } from "@/lib/durees";
import type { Citation } from "@/lib/connaissances";
import { LogoMark } from "@/components/ui/Logo";
import { Avatar } from "@/components/ui/Avatar";
import { Popover } from "@/components/ui/Popover";
import { PiecesJointesMessage } from "./PiecesJointesMessage";
import { ReponsesArene, TraceArene } from "./Arene";
import type { ResultatVote } from "@/lib/arene";
import { cn } from "@/lib/cn";
import { copierTexte } from "@/lib/pressePapiers";
import type { DureesReponse, EtapePlan, Message, ToolTrace } from "@/hooks/useChat";
import { TexteRiche } from "@/components/ui/TexteRiche";
import { BLOC_DESSINE } from "@/components/ui/riche/Schema";
import { urlImage, type ImageCreee } from "@/lib/images";
import { cibleAffichee, libelleOutil } from "@/lib/libellesOutils";
import { lienSur, siteDe, type SourceWeb } from "@/lib/rechercheWeb";
import { t, tf } from "@/lib/i18n";
import { sansMarqueursInternes } from "@/lib/marqueursInternes";

/**
 * Bloc de raisonnement repliable (modèles à canal de réflexion séparé).
 *
 * Avec sa durée depuis le 27/09/2026, comme ailleurs (« Réflexion : 12 s ») :
 * un compteur qui avance tant que le modèle réfléchit, puis le temps qu'il y a
 * passé, toutes phases comprises. Une réponse d'avant, sans mesure, garde
 * l'ancien libellé : aucune durée n'est reconstituée.
 */
function Reasoning({ text, live, durees }: { text: string; live?: boolean; durees?: DureesReponse }) {
  const [open, setOpen] = useState(false);
  const enCours = durees?.reflexionDepuis !== undefined;
  const maintenant = useMaintenant(enCours);
  const ecoulee = enCours ? (durees.reflexion ?? 0) + Math.max(0, maintenant - durees.reflexionDepuis!) : durees?.reflexion;
  return (
    <div className="mb-2">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="inline-flex items-center gap-1.5 rounded-full bg-muted/70 px-2.5 py-1 text-xs text-muted-foreground transition-colors hover:text-foreground"
      >
        <Brain size={13} strokeWidth={1.75} />
        {live ? (
          <>
            {t("Réflexion en cours...")}
            {ecoulee !== undefined && <span className="tabular-nums opacity-70">{dureeCourte(ecoulee)}</span>}
          </>
        ) : ecoulee ? (
          tf("Réflexion : {0}", dureeMesuree(ecoulee))
        ) : (
          t("Réflexion")
        )}
        <ChevronDown
          size={12}
          strokeWidth={2}
          className={cn("transition-transform", open && "rotate-180")}
        />
      </button>
      {open && (
        <p dir="auto" className="mt-1.5 whitespace-pre-wrap border-s-2 border-border ps-3 text-xs leading-relaxed text-muted-foreground">
          {text}
        </p>
      )}
    </div>
  );
}


/**
 * Plan suivi par l'agent sur une demande lourde.
 *
 * Une tâche découpée peut occuper plusieurs minutes. Sans cette liste,
 * l'utilisateur n'a devant lui qu'un curseur qui clignote : il ne sait ni ce
 * que l'agent est en train de faire, ni combien il reste, ni si c'est bloqué.
 * Ce n'est pas de l'ornement, c'est ce qui rend l'attente supportable.
 */
function PlanSuivi({ etapes, revue }: { etapes: EtapePlan[]; revue?: "encours" | "fait" | "incomplet" }) {
  // Une étape redécoupée ne compte pas : ce sont ses parties qui se font.
  const aFaire = etapes.filter((e) => e.etat !== "decoupee");
  const faites = aFaire.filter((e) => e.etat === "fait").length;

  return (
    <div className="mb-2.5 rounded-xl border border-border bg-muted/40 px-3 py-2.5">
      <p className="mb-2 text-xs font-medium text-muted-foreground">
        {t("Plan de travail :")}{" "}
        {/* Deux appels écrits en entier : un modèle choisi par une condition échappait au relevé (i18n.mjs), donc à la traduction. */}
        {faites > 1 ? tf("{0} étapes faites sur {1}", faites, aFaire.length) : tf("{0} étape faite sur {1}", faites, aFaire.length)}
      </p>
      <ol className="space-y-1.5">
        {etapes.map((e, i) => (
          <li
            key={e.chemin ?? i}
            className="flex items-start gap-2 text-xs leading-relaxed"
            style={{ paddingInlineStart: `${(e.profondeur ?? 0) * 1.1}rem` }}
          >
            {e.etat === "decoupee" ? (
              <ListTree size={12} strokeWidth={1.75} className="mt-0.5 shrink-0 text-muted-foreground" />
            ) : e.etat === "encours" ? (
              <Loader2 size={12} className="mt-0.5 shrink-0 animate-spin text-foreground" />
            ) : e.etat === "fait" ? (
              <Check size={12} strokeWidth={2.5} className="mt-0.5 shrink-0 text-success" />
            ) : e.etat === "echec" ? (
              <TriangleAlert size={12} strokeWidth={2} className="mt-0.5 shrink-0 text-destructive" />
            ) : (
              <Circle size={12} strokeWidth={1.75} className="mt-0.5 shrink-0 text-muted-foreground/50" />
            )}
            <span
              className={cn(
                e.etat === "attente" && "text-muted-foreground/70",
                e.etat === "encours" && "text-foreground",
                e.etat === "fait" && "text-muted-foreground",
                e.etat === "echec" && "text-foreground",
              )}
            >
              {e.titre}
              {e.reprise && (
                <span className="text-muted-foreground/70">{" "}{t("(redemandée)")}</span>
              )}
              {e.controlee && e.etat !== "decoupee" && (
                <span className="text-muted-foreground/70">{" "}{t("(contrôlée)")}</span>
              )}
              {e.etat === "decoupee" && (
                <span className="text-muted-foreground/70">{" "}{t("(trop grosse : découpée en parties)")}</span>
              )}
            </span>
          </li>
        ))}
      </ol>
      {revue && (
        <p className="mt-2 flex items-center gap-2 border-t border-border pt-2 text-xs text-muted-foreground">
          {revue === "encours" ? (
            <Loader2 size={12} className="shrink-0 animate-spin text-foreground" />
          ) : revue === "fait" ? (
            <Check size={12} strokeWidth={2.5} className="shrink-0 text-success" />
          ) : (
            <TriangleAlert size={12} strokeWidth={2} className="shrink-0 text-warning" />
          )}
          {revue === "encours"
            ? t("Revue finale : la demande entière est relue contre le résultat réel...")
            : revue === "fait"
              ? t("Revue finale : rien ne manque.")
              : t("Revue finale : des manques ont été trouvés, et des compléments ajoutés.")}
        </p>
      )}
    </div>
  );
}

/**
 * Activité des outils MCP pendant la réponse.
 *
 * Chaque étape dit son temps depuis le 27/09/2026 : celui qui passe tant
 * qu'elle tourne, puis ce qu'elle a duré. Une recherche web de 40 s ne se
 * confond plus avec une lecture de fichier instantanée.
 */
function ToolTraces({ traces }: { traces: ToolTrace[] }) {
  /*
   * L'index de la trace ouverte, et non un simple booleen : partage entre
   * toutes les traces, il depliait les apercus de tous les outils d'un coup
   * des qu'on cliquait sur l'un d'eux.
   */
  const [ouverte, setOuverte] = useState<number | null>(null);
  const maintenant = useMaintenant(traces.some((trace) => trace.running && trace.debut !== undefined));
  return (
    <div className="mb-2 space-y-1">
      {traces.map((t, i) => {
        const detail = t.cible ?? (t.libelle ? null : cibleAffichee(t.args));
        const open = ouverte === i;
        const duree = t.running
          ? t.debut !== undefined
            ? dureeCourte(Math.max(0, maintenant - t.debut))
            : null
          : t.duree !== undefined
            ? dureeMesuree(t.duree)
            : null;
        return (
          <div key={`${t.name}-${i}`} className="text-xs">
            <button
              type="button"
              aria-expanded={open}
              onClick={() => setOuverte(open ? null : i)}
              className="inline-flex max-w-full items-center gap-1.5 rounded-full bg-muted/70 px-2.5 py-1 text-muted-foreground transition-colors hover:text-foreground"
            >
              {t.running ? (
                <Loader2 size={12} className="shrink-0 animate-spin" />
              ) : t.ok ? (
                <Check size={12} strokeWidth={2.5} className="shrink-0 text-success" />
              ) : (
                <TriangleAlert size={12} strokeWidth={2} className="shrink-0 text-destructive" />
              )}
              <Wrench size={11} strokeWidth={1.75} className="shrink-0" />
              <span className="truncate">
                {t.libelle ?? libelleOutil(t.name)}
                {detail && <span className="opacity-70"> · {detail}</span>}
              </span>
              {/* Hors de la partie tronquée : un long chemin ne doit pas cacher la durée. */}
              {duree && <span className="shrink-0 tabular-nums opacity-70">{duree}</span>}
            </button>
            {open && t.preview && (
              <pre className="mt-1 max-h-40 overflow-auto whitespace-pre-wrap break-words border-s-2 border-border ps-3 text-[11px] leading-relaxed text-muted-foreground">
                {t.preview}
              </pre>
            )}
          </div>
        );
      })}
    </div>
  );
}

/**
 * Une image créée sur la machine. Lue par la séance de la personne (l'image
 * est servie à son auteur et à qui voit le Chat où elle a été créée), gardée
 * en adresse locale le temps de l'affichage.
 */
function ImageGeneree({ image }: { image: ImageCreee }) {
  const [url, setUrl] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    let vivant = true;
    let adresse: string | null = null;
    void urlImage(image.id).then((u) => {
      adresse = u;
      if (vivant) setUrl(u);
      else if (u) URL.revokeObjectURL(u);
    });
    return () => {
      vivant = false;
      if (adresse) URL.revokeObjectURL(adresse);
    };
  }, [image.id]);
  const nom = `${image.description.slice(0, 40).replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "") || (image.video ? "video" : "image")}.${image.video ? "webm" : "png"}`;
  return (
    <figure className="mt-3 w-full max-w-[460px]">
      <div
        className="overflow-hidden rounded-2xl border border-border bg-muted"
        style={{ aspectRatio: `${image.largeur} / ${image.hauteur}` }}
      >
        {url && image.video ? (
          // Une vidéo créée sur la machine (27/09/2026) : lue sur place, en boucle, comme un aperçu.
          <video src={url} controls loop playsInline className="h-full w-full object-cover" aria-label={image.description} />
        ) : url ? (
          <img src={url} alt={image.description} className="h-full w-full object-cover" />
        ) : (
          <div className="flex h-full items-center justify-center text-xs text-muted-foreground">
            {url === null ? (image.video ? t("Vidéo indisponible sur ce poste.") : t("Image indisponible sur ce poste.")) : <Loader2 size={16} className="animate-spin" />}
          </div>
        )}
      </div>
      {url && (
        <a
          href={url}
          download={nom}
          className="mt-2 inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground"
        >
          <Download size={13} strokeWidth={1.75} />
          {t("Télécharger")}
        </a>
      )}
    </figure>
  );
}

/**
 * Citations des bases de connaissances, sous la réponse.
 *
 * Mis en avant : les passages que la réponse cite ([1], [2]...). Les autres
 * ont été donnés au modèle sans qu'il s'en serve : mesuré le 25/09/2026, la
 * recherche remonte toujours cinq passages, même pour une question à laquelle
 * aucun document ne répond (les scores de similarité se tassent entre 0,63 et
 * 0,80). Les afficher comme des sources ferait dire à l'écran que la réponse
 * vient de documents qui n'en parlent pas. Ils restent consultables, repliés,
 * et dits pour ce qu'ils sont.
 */
function Sources({ message }: { message: Message }) {
  const [ouverte, setOuverte] = useState<number | null>(null);
  const [autres, setAutres] = useState(false);
  const s = message.sources;
  if (!s) return null;
  const citesDansLeTexte = new Set([...message.content.matchAll(/\[(\d{1,2})\]/g)].map((m) => Number(m[1])));
  const citees = s.citations.filter((c) => citesDansLeTexte.has(c.n));
  const nonCitees = s.citations.filter((c) => !citesDansLeTexte.has(c.n));
  const ligne = (c: Citation) => (
    <div key={c.n} className="text-xs">
      <button
        type="button"
        aria-expanded={ouverte === c.n}
        onClick={() => setOuverte(ouverte === c.n ? null : c.n)}
        className="inline-flex max-w-full items-center gap-1.5 rounded-full bg-muted/70 px-2.5 py-1 text-muted-foreground transition-colors hover:text-foreground"
      >
        <FileText size={12} strokeWidth={1.75} className="shrink-0" />
        <span className="truncate">
          [{c.n}] {c.document}
          <span className="opacity-70"> · {c.base}</span>
        </span>
      </button>
      {ouverte === c.n && (
        <p className="mt-1 whitespace-pre-wrap border-s-2 border-border ps-3 text-[11px] leading-relaxed text-muted-foreground">
          {c.extrait}
          {c.extrait.length >= 600 ? "..." : ""}
        </p>
      )}
    </div>
  );
  return (
    <div className="mt-3 space-y-1.5">
      {citees.length > 0 && (
        <>
          <p className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
            <BookOpenText size={13} strokeWidth={1.75} />
            {t("Sources")}
          </p>
          {citees.map(ligne)}
        </>
      )}
      {!message.streaming && nonCitees.length > 0 && (
        <div>
          <button
            type="button"
            aria-expanded={autres}
            onClick={() => setAutres((a) => !a)}
            className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
          >
            {citees.length > 0
              ? tf("{0} autre(s) passage(s) consulté(s), non cité(s)", nonCitees.length)
              : tf("{0} passage(s) des bases de connaissances consulté(s), aucun cité par la réponse", nonCitees.length)}
            <ChevronDown size={12} strokeWidth={2} className={cn("transition-transform", autres && "rotate-180")} />
          </button>
          {autres && <div className="mt-1.5 space-y-1.5">{nonCitees.map(ligne)}</div>}
        </div>
      )}
      {s.citations.length === 0 && !s.erreur && (
        <p className="text-xs text-muted-foreground">{t("Bases de connaissances consultées : aucun passage ne s'approchait de la question.")}</p>
      )}
      {s.erreur && <p className="text-xs text-muted-foreground">{s.erreur}</p>}
      {(s.ignorees ?? 0) > 0 && (
        <p className="text-xs text-muted-foreground">
          {tf("{0} base(s) de connaissances ignorée(s) : vous n'y avez pas accès.", s.ignorees)}
        </p>
      )}
      {(s.aReindexer ?? 0) > 0 && (
        <p className="text-xs text-muted-foreground">
          {tf("{0} document(s) indexé(s) par un autre modèle que celui de la machine : ils n'ont pas été consultés. Réindexez la base.", s.aReindexer)}
        </p>
      )}
    </div>
  );
}

/**
 * Mémoire de la conversation, sous la réponse (16/10/2026,
 * gateway/src/memoireConversation.ts) : une ligne discrète, comme les
 * sources, qui dit combien d'extraits plus anciens de ce Chat ont été rendus
 * au modèle. Elle ne dit pas qu'il s'en est servi : seulement qu'il les avait.
 */
function MemoireUtilisee({ message }: { message: Message }) {
  const m = message.memoire;
  if (!m || m.extraits <= 0) return null;
  return (
    <p className="mt-3 flex items-center gap-1.5 text-xs text-muted-foreground">
      <History size={13} strokeWidth={1.75} className="shrink-0" />
      {m.autresChats
        ? tf("{0} extrait(s) plus ancien(s) de vos Chats rendu(s) à l'assistant, dont {1} d'un autre Chat", m.extraits, m.autresChats)
        : tf("{0} extrait(s) plus ancien(s) de ce Chat rendu(s) à l'assistant", m.extraits)}
    </p>
  );
}

/**
 * Compétences données en entier au modèle pour cette réponse (23/10/2026,
 * gateway/src/competences.ts) : une ligne discrète, comme la mémoire. Elle
 * nomme celles qui correspondaient à la demande ; elle ne prétend pas que le
 * modèle les a suivies.
 */
function CompetencesUtilisees({ message }: { message: Message }) {
  const noms = message.competences;
  if (!noms || noms.length === 0) return null;
  return (
    <p className="mt-3 flex items-center gap-1.5 text-xs text-muted-foreground" title={t("Donnée en entier à l'assistant pour cette demande")}>
      <Sparkles size={13} strokeWidth={1.75} className="shrink-0" />
      {noms.length === 1 ? tf("Compétence : {0}", noms[0]) : tf("Compétences : {0}", noms.join(", "))}
    </p>
  );
}

/** Mode Auto (28/12/2026, gateway/src/modeAuto.ts) : quand il change de modèle, il dit lequel et pourquoi. */
function ChoixAuto({ message }: { message: Message }) {
  if (!message.auto) return null;
  return (
    <p className="mt-3 flex items-center gap-1.5 text-xs text-muted-foreground">
      <Wand2 size={13} strokeWidth={1.75} className="shrink-0" />
      <span className="min-w-0 [overflow-wrap:anywhere]">{message.auto}</span>
    </p>
  );
}

/**
 * Masquage avant l'envoi (15/12/2026, gateway/src/anonymisation.ts) : une
 * ligne discrète, comme les compétences, qui dit combien de valeurs sont
 * parties masquées chez le modèle distant. Le nombre seul : les valeurs
 * restent dans la réponse, à leur place.
 */
function MasquageUtilise({ message }: { message: Message }) {
  const m = message.masquage;
  if (!m) return null;
  return (
    <p className="mt-3 flex items-center gap-1.5 text-xs text-muted-foreground" title={t("La détection automatique peut manquer des éléments : relisez avant d'envoyer un texte très sensible.")}>
      <EyeOff size={13} strokeWidth={1.75} className="shrink-0" />
      {m.nombre === 0
        ? t("Masquage actif : aucun nom ni coordonnée trouvé à masquer")
        : m.nombre === 1
          ? t("1 élément masqué avant l'envoi")
          : tf("{0} éléments masqués avant l'envoi", m.nombre)}
      {m.impose ? ` · ${t("imposé par l'administrateur")}` : ""}
    </p>
  );
}

/**
 * Sources de la recherche sur le web, sous la réponse (28/09/2026), sur le
 * modèle des citations des bases de connaissances : en avant, celles que la
 * réponse cite par leur numéro ([3]) ; les autres, repliées et dites pour ce
 * qu'elles sont. Un petit modèle oublie souvent les numéros : les pages
 * qu'il a ouvertes restent alors montrées, sous « Pages consultées », sans
 * les faire passer pour des citations.
 *
 * Chaque source est un lien vers la page, ouvert hors de l'application
 * (electron/main.cjs, `setWindowOpenHandler`), et seulement en http ou https.
 */
function SourcesWeb({ message }: { message: Message }) {
  const [autres, setAutres] = useState(false);
  const liste = message.sourcesWeb;
  if (!liste || liste.length === 0) return null;
  const citesDansLeTexte = new Set([...message.content.matchAll(/\[(\d{1,3})\]/g)].map((m) => Number(m[1])));
  const citees = liste.filter((s) => citesDansLeTexte.has(s.n));
  const enAvant = citees.length > 0 ? citees : liste.filter((s) => s.lue);
  const reste = liste.filter((s) => !enAvant.includes(s));
  const lien = (s: SourceWeb) => {
    const href = lienSur(s.adresse);
    const contenu = (
      <>
        <Globe size={12} strokeWidth={1.75} className="shrink-0" />
        <span className="truncate">
          [{s.n}] {s.titre}
          <span className="opacity-70"> · {siteDe(s.adresse)}</span>
        </span>
        {href && <ExternalLink size={11} strokeWidth={1.75} className="shrink-0 opacity-70" />}
      </>
    );
    const classe =
      "inline-flex max-w-full items-center gap-1.5 rounded-full bg-muted/70 px-2.5 py-1 text-xs text-muted-foreground transition-colors hover:text-foreground";
    return href ? (
      <a key={s.n} href={href} target="_blank" rel="noreferrer noopener" title={s.adresse} className={classe}>
        {contenu}
      </a>
    ) : (
      <span key={s.n} title={s.adresse} className={classe}>
        {contenu}
      </span>
    );
  };
  return (
    <div className="mt-3 space-y-1.5">
      {enAvant.length > 0 && (
        <>
          <p className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
            <Globe size={13} strokeWidth={1.75} />
            {citees.length > 0 ? t("Sources du web") : t("Pages consultées sur le web")}
          </p>
          <div className="flex min-w-0 flex-wrap gap-1.5">{enAvant.map(lien)}</div>
        </>
      )}
      {!message.streaming && reste.length > 0 && (
        <div>
          <button
            type="button"
            aria-expanded={autres}
            onClick={() => setAutres((a) => !a)}
            // À gauche : à 375 px, la phrase passe sur deux lignes, centrées par défaut dans un bouton (28/09/2026).
            className="inline-flex items-center gap-1 text-start text-xs text-muted-foreground hover:text-foreground"
          >
            {enAvant.length > 0
              ? tf("{0} autre(s) résultat(s) de recherche, non cité(s)", reste.length)
              : tf("{0} résultat(s) de recherche consulté(s), aucun cité par la réponse", reste.length)}
            <ChevronDown size={12} strokeWidth={2} className={cn("transition-transform", autres && "rotate-180")} />
          </button>
          {autres && <div className="mt-1.5 flex min-w-0 flex-wrap gap-1.5">{reste.map(lien)}</div>}
        </div>
      )}
    </div>
  );
}

/*
 * Redessinée seulement quand son message change (08/12/2026). Chaque morceau
 * de réponse reçu remplace le seul message en cours (`patch`, useChat.ts) :
 * les autres gardent le même objet, et n'ont plus à être remis en forme.
 */
const Bubble = memo(function Bubble({
  message,
  onContinuer,
  onOuvrirACote,
  onRegenerer,
  onModifier,
  onChoisirArene,
}: {
  message: Message;
  onContinuer?: () => void;
  onOuvrirACote?: (message: Message) => void;
  /** Arène pas encore tranchée (14/12/2026) : le vote, ou garder la seule réponse arrivée. */
  onChoisirArene?: (id: string, vote: ResultatVote | null) => void;
  /** La dernière réponse seulement, quand rien ne s'écrit (14/12/2026). */
  onRegenerer?: () => void;
  /** Une question de la personne, quand rien ne s'écrit : le Chat repart de la version modifiée (14/12/2026). */
  onModifier?: (id: string, texte: string) => void;
}) {
  const isUser = message.role === "user";
  const contenuRef = useRef<HTMLDivElement>(null);
  const [edition, setEdition] = useState<string | null>(null);

  if (isUser) {
    // Les pièces jointes en cartes au-dessus du texte ; sans texte tapé, les cartes seules (27/09/2026).
    const pieces = message.pieces ?? [];
    const texte = pieces.length > 0 && message.content === `(${pieces.map((p) => p.nom).join(", ")})` ? "" : message.content;
    if (edition !== null && onModifier) {
      const valider = () => {
        const nouveau = edition.trim();
        if (!nouveau && pieces.length === 0) return;
        setEdition(null);
        onModifier(message.id, nouveau);
      };
      return (
        <div className="flex justify-end gap-3">
          <div className="flex w-full max-w-[80%] flex-col items-end gap-2">
            <PiecesJointesMessage pieces={pieces} />
            <div className="w-full rounded-2xl border border-border bg-card p-2 shadow-sm">
              <textarea
                dir="auto"
                autoFocus
                aria-label={t("Modifier le message")}
                value={edition}
                onChange={(e) => setEdition(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Escape") setEdition(null);
                  if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    valider();
                  }
                }}
                rows={Math.min(10, Math.max(2, edition.split("\n").length))}
                className="w-full resize-none bg-transparent px-2 py-1.5 text-[15px] leading-relaxed text-foreground outline-none"
              />
              <div className="flex flex-wrap items-center justify-end gap-2 px-1 pb-0.5">
                <span className="me-auto text-xs text-muted-foreground">{t("La suite du Chat sera remplacée par la nouvelle réponse.")}</span>
                <button
                  type="button"
                  onClick={() => setEdition(null)}
                  className="rounded-lg px-2.5 py-1 text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
                >
                  {t("Annuler")}
                </button>
                <button
                  type="button"
                  onClick={valider}
                  disabled={!edition.trim() && pieces.length === 0}
                  className="rounded-lg bg-foreground px-2.5 py-1 text-xs font-medium text-background disabled:opacity-40"
                >
                  {t("Envoyer")}
                </button>
              </div>
            </div>
          </div>
          <Avatar size={28} className="mt-0.5 shrink-0" />
        </div>
      );
    }
    return (
      <div className="group/question flex justify-end gap-3">
        <div className="flex max-w-[80%] flex-col items-end gap-2">
          <PiecesJointesMessage pieces={pieces} />
          {texte && (
            <div className="max-w-full rounded-2xl rounded-ee-md bg-muted px-4 py-2.5 text-[15px] leading-relaxed text-foreground">
              {/*
                Une adresse ou un chemin long, sans espace, passe à la ligne
                n'importe où (tournée à l'écran du 28/09/2026) : à 375 px, il
                élargissait la bulle et tout le Chat défilait de côté.
              */}
              {/* `dir="auto"` : le message s'aligne selon sa propre langue, pas celle de l'interface (30/09/2026). */}
              <p dir="auto" className="whitespace-pre-wrap [overflow-wrap:anywhere]">{texte}</p>
            </div>
          )}
          {(texte || onModifier) && (
            <div className="flex items-center gap-0.5 text-muted-foreground/80 opacity-0 transition-opacity focus-within:opacity-100 group-hover/question:opacity-100 [@media(hover:none)]:opacity-100">
              {texte && <BoutonCopier texte={texte} />}
              {onModifier && (
                <button
                  type="button"
                  onClick={() => setEdition(texte)}
                  aria-label={t("Modifier le message")}
                  title={t("Modifier le message")}
                  className="inline-flex size-6 items-center justify-center rounded-md hover:bg-muted hover:text-foreground"
                >
                  <Pencil size={13} strokeWidth={1.75} />
                </button>
              )}
            </div>
          )}
        </div>
        <Avatar size={28} className="mt-0.5 shrink-0" />
      </div>
    );
  }

  // Deux réponses côte à côte, tant que la personne n'a pas choisi (Arene.tsx).
  if (message.arene && !message.arene.choisie) return <ReponsesArene message={message} onChoisir={onChoisirArene} />;

  return (
    <div className="group/reponse flex gap-3">
      <LogoMark size={26} className="mt-0.5 shrink-0" />
      <div className="min-w-0 flex-1">
        {/* Ce qui se passe avant la réponse, au lieu d'une bulle vide. */}
        {message.streaming && message.statut && (
          <p className="mb-2 flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 size={13} className="shrink-0 animate-spin" />
            {message.statut}
          </p>
        )}
        {message.reasoning && (
          <Reasoning
            text={message.reasoning}
            /*
             * Mesurée (Chat) : en cours tant qu'une phase de réflexion est
             * ouverte. Sans mesure (Code, qui la reçoit d'un bloc), comme
             * avant : tant que rien n'est écrit.
             */
            live={
              message.streaming &&
              (message.durees?.reflexionDepuis !== undefined || (message.durees?.reflexion === undefined && !message.content))
            }
            durees={message.durees}
          />
        )}
        {message.plan && message.plan.length > 0 && <PlanSuivi etapes={message.plan} revue={message.revue} />}
        {message.tools && message.tools.length > 0 && (
          <ToolTraces traces={message.tools} />
        )}
        {/*
          * La réponse, puis l'erreur s'il y en a une. L'erreur remplaçait la
          * réponse : une coupure au milieu d'un plan effaçait de l'écran tout
          * ce qui avait déjà été écrit (et fait), récapitulatif compris.
          */}
        {(!message.error || message.content.trim()) && (
          <div className="text-[15px] leading-relaxed text-foreground">
            {/* Les modèles écrivent en Markdown : mis en forme, sans jamais interpréter de HTML. */}
            <div ref={contenuRef}>
              <TexteRiche texte={sansMarqueursInternes(message.content)} enCours={message.streaming} />
            </div>
            {message.streaming && (
              <span className="ms-0.5 inline-block h-4 w-[2px] translate-y-0.5 animate-pulse bg-foreground/70" />
            )}
            {message.image && <ImageGeneree image={message.image} />}
          </div>
        )}
        <TraceArene message={message} />
        <Sources message={message} />
        <SourcesWeb message={message} />
        <MemoireUtilisee message={message} />
        <CompetencesUtilisees message={message} />
        <ChoixAuto message={message} />
        <MasquageUtilise message={message} />
        {message.error && (
          <p
            role="alert"
            className={cn(
              "flex items-start gap-2 rounded-xl border border-destructive/30 bg-destructive/[0.06] px-3 py-2.5 text-sm text-foreground",
              message.content.trim() && "mt-3",
            )}
          >
            <TriangleAlert size={15} strokeWidth={1.75} className="mt-0.5 shrink-0 text-destructive" />
            {/* Coupé n'importe où s'il le faut : une clé masquée (« sk-proj-****… ») sortait de la bulle (29/09/2026). */}
            <span className="min-w-0 [overflow-wrap:anywhere]">{message.error}</span>
          </p>
        )}
        {/*
          * Réponse coupée par sa longueur (16/10/2026) : sans cette note, elle
          * finissait au milieu d'une phrase sans rien qui le dise. « Continuer »
          * demande la suite ; la conversation repart raccourcie si la place
          * manque (gateway/src/historique.ts).
          */}
        {message.coupee && !message.streaming && !message.error && (
          <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl border border-border bg-muted/40 px-3 py-2 text-sm text-muted-foreground">
            <Scissors size={14} strokeWidth={1.75} className="shrink-0" />
            <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{message.coupee}</span>
            {onContinuer && (
              <button
                type="button"
                onClick={onContinuer}
                className="rounded-lg border border-border bg-background px-2.5 py-1 text-xs font-medium text-foreground transition-colors hover:bg-muted"
              >
                {t("Continuer")}
              </button>
            )}
          </div>
        )}
        {!message.streaming && (
          <PiedReponse
            durees={message.durees}
            onRegenerer={onRegenerer}
            export={
              message.content.trim()
                ? {
                    texte: sansMarqueursInternes(message.content),
                    contenu: contenuRef,
                    ouvrirACote: onOuvrirACote ? () => onOuvrirACote({ ...message, content: sansMarqueursInternes(message.content) }) : undefined,
                  }
                : undefined
            }
          />
        )}
      </div>
    </div>
  );
});

/**
 * Enregistre la réponse en PDF (08/12/2026, Medhi : « on peut pas générer de
 * pdf depuis l'IA »). Mise en page par l'instance (gateway/src/pdf.ts), ou par
 * l'impression du navigateur quand l'instance ne la fait pas. Et en Word, le
 * même jour : le document est écrit par l'instance (gateway/src/ooxml.ts).
 *
 * Rangés dans un menu (10/12/2026, Medhi : « avoir pdf word en dessous comme
 * ça j'aime pas, ça dénature le chat fluide, mets-les ailleurs dans une
 * case ») : une seule icône discrète au bout de la ligne de durée, visible au
 * survol de la réponse ou au clavier, qui ouvre « Ouvrir à côté », PDF et Word.
 */
/** Copier le texte d'un message (14/12/2026), par le presse-papiers de l'application (pressePapiers.ts). */
function BoutonCopier({ texte }: { texte: string }) {
  const [etat, setEtat] = useState<"copie" | "echec" | null>(null);
  const copier = async () => {
    const ok = await copierTexte(texte);
    setEtat(ok ? "copie" : "echec");
    setTimeout(() => setEtat(null), 2000);
  };
  const libelle = etat === "copie" ? t("Copié") : etat === "echec" ? t("Copie impossible") : t("Copier");
  return (
    <button
      type="button"
      onClick={() => void copier()}
      aria-label={libelle}
      title={libelle}
      className="inline-flex size-6 items-center justify-center rounded-md hover:bg-muted hover:text-foreground"
    >
      {etat === "copie" ? (
        <Check size={13} strokeWidth={2.25} className="text-success" />
      ) : etat === "echec" ? (
        <TriangleAlert size={13} strokeWidth={1.75} className="text-destructive" />
      ) : (
        <Copy size={13} strokeWidth={1.75} />
      )}
    </button>
  );
}

interface ExportReponse {
  texte: string;
  contenu: React.RefObject<HTMLDivElement | null>;
  /** « Ouvrir à côté » (10/12/2026) : la réponse passe dans le panneau Document (PanneauDocument.tsx). */
  ouvrirACote?: () => void;
}

function PiedReponse({ durees, export: exp, onRegenerer }: { durees?: DureesReponse; export?: ExportReponse; onRegenerer?: () => void }) {
  const [ouvert, setOuvert] = useState(false);
  const [travail, setTravail] = useState<"pdf" | "word" | null>(null);
  const [fait, setFait] = useState<string | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  if (durees?.reponse === undefined && !exp && !onRegenerer) return null;
  const lancer = async (quoi: "pdf" | "word") => {
    if (!exp) return;
    setOuvert(false);
    setTravail(quoi);
    setErreur(null);
    try {
      if (quoi === "pdf") await exporterPdf(exp.texte, exp.contenu.current?.innerHTML ?? "");
      else await exporterDocx(exp.texte);
      setFait(quoi === "pdf" ? t("PDF enregistré") : t("Word enregistré"));
      setTimeout(() => setFait(null), 2500);
    } catch (err) {
      setErreur(err instanceof Error ? err.message : String(err));
    } finally {
      setTravail(null);
    }
  };
  const ligne = "flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-start text-sm text-foreground hover:bg-muted";
  const visible = ouvert || travail !== null || fait !== null || erreur !== null;
  return (
    <div className="mt-2 flex min-h-6 flex-wrap items-center gap-2 text-[11px] text-muted-foreground/80">
      <DureeReponse durees={durees} />
      {/* Copier et Régénérer (14/12/2026) : discrets comme le menu, visibles au survol de la réponse, au clavier ou au toucher. */}
      <span
        className={cn(
          "inline-flex items-center gap-0.5 transition-opacity focus-within:opacity-100",
          visible ? "opacity-100" : "opacity-0 group-hover/reponse:opacity-100 [@media(hover:none)]:opacity-100",
        )}
      >
        {exp && <BoutonCopier texte={exp.texte} />}
        {onRegenerer && (
          <button
            type="button"
            onClick={onRegenerer}
            aria-label={t("Régénérer la réponse")}
            title={t("Régénérer la réponse")}
            className="inline-flex size-6 items-center justify-center rounded-md hover:bg-muted hover:text-foreground"
          >
            <RotateCcw size={13} strokeWidth={1.75} />
          </button>
        )}
      </span>
      {exp && (
        <Popover
          open={ouvert}
          onOpenChange={setOuvert}
          side="top"
          align="start"
          width={220}
          trigger={(p) => (
            <button
              type="button"
              onClick={p.onClick}
              aria-expanded={p["aria-expanded"]}
              aria-haspopup={p["aria-haspopup"]}
              aria-label={t("Enregistrer ou ouvrir la réponse")}
              title={t("Enregistrer ou ouvrir la réponse")}
              className={cn(
                "inline-flex size-6 items-center justify-center rounded-md transition-[opacity,color,background-color] hover:bg-muted hover:text-foreground focus-visible:opacity-100",
                visible ? "opacity-100" : "opacity-0 group-hover/reponse:opacity-100 [@media(hover:none)]:opacity-100",
              )}
            >
              {travail ? (
                <Loader2 size={13} className="animate-spin" />
              ) : fait ? (
                <Check size={13} strokeWidth={2.25} className="text-success" />
              ) : (
                <Download size={13} strokeWidth={1.75} />
              )}
            </button>
          )}
        >
          {exp.ouvrirACote && (
            <button
              type="button"
              className={ligne}
              onClick={() => {
                setOuvert(false);
                exp.ouvrirACote?.();
              }}
            >
              <PanelRightOpen size={15} strokeWidth={1.75} className="shrink-0 rtl:-scale-x-100" />
              {t("Ouvrir à côté")}
            </button>
          )}
          <button type="button" className={ligne} onClick={() => void lancer("pdf")}>
            <FileDown size={15} strokeWidth={1.75} className="shrink-0" />
            {t("Enregistrer en PDF")}
          </button>
          <button type="button" className={ligne} onClick={() => void lancer("word")}>
            <FileText size={15} strokeWidth={1.75} className="shrink-0" />
            {t("Enregistrer en Word")}
          </button>
        </Popover>
      )}
      {fait && <span className="text-success">{fait}</span>}
      {erreur && (
        <span role="alert" className="text-destructive">
          {erreur}
        </span>
      )}
    </div>
  );
}

export function BoutonExport({
  libelle,
  fait,
  aide,
  exporter,
  onErreur,
}: {
  libelle: string;
  fait: string;
  aide: string;
  exporter: () => Promise<void>;
  onErreur: (message: string | null) => void;
}) {
  const [etat, setEtat] = useState<"repos" | "travail" | "fait">("repos");
  const lancer = async () => {
    setEtat("travail");
    onErreur(null);
    try {
      await exporter();
      setEtat("fait");
      setTimeout(() => setEtat("repos"), 2500);
    } catch (err) {
      setEtat("repos");
      onErreur(err instanceof Error ? err.message : String(err));
    }
  };
  return (
    <button
      type="button"
      onClick={() => void lancer()}
      disabled={etat === "travail"}
      className="inline-flex items-center gap-1.5 rounded-md px-1.5 py-1 text-xs text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-60"
      aria-label={aide}
      title={aide}
    >
      {etat === "travail" ? (
        <Loader2 size={13} className="animate-spin" />
      ) : etat === "fait" ? (
        <Check size={13} strokeWidth={2.25} className="text-success" />
      ) : (
        <FileDown size={13} strokeWidth={1.75} />
      )}
      {etat === "fait" ? fait : libelle}
    </button>
  );
}

/**
 * La durée de la réponse entière, discrète, sous la réponse (27/09/2026).
 * Le délai avant le premier mot s'y ajoute quand il dit autre chose que le
 * total : sur un processeur lent, c'est souvent l'essentiel de l'attente.
 */
function DureeReponse({ durees }: { durees?: DureesReponse }) {
  if (durees?.reponse === undefined) return null;
  const premierMot = durees.premierMot !== undefined && durees.reponse - durees.premierMot >= 1000 ? durees.premierMot : undefined;
  return (
    <p className="flex items-center gap-1.5 tabular-nums">
      <Timer size={11} strokeWidth={1.75} className="shrink-0" />
      <span>
        {tf("Réponse en {0}", dureeMesuree(durees.reponse))}
        {premierMot !== undefined && <> · {tf("premier mot après {0}", dureeMesuree(premierMot))}</>}
      </span>
    </p>
  );
}

/**
 * `onContinuer` : demande la suite d'une réponse coupée par sa longueur ;
 * proposé seulement sous la dernière réponse.
 */
export function MessageList({
  messages,
  onContinuer,
  onOuvrirACote,
  onRegenerer,
  onModifier,
  onChoisirArene,
}: {
  messages: Message[];
  /** Le Chat seulement : le choix dans une arène (doit rester la même fonction d'un rendu à l'autre). */
  onChoisirArene?: (id: string, vote: ResultatVote | null) => void;
  onContinuer?: () => void;
  /** Le Chat seulement, rien en cours d'écriture : sous la dernière réponse (14/12/2026). */
  onRegenerer?: () => void;
  /** Le Chat seulement, rien en cours d'écriture : « Modifier » sur les questions (doit rester la même fonction d'un rendu à l'autre). */
  onModifier?: (id: string, texte: string) => void;
  /** Le Chat seulement : « Ouvrir à côté » sous chaque réponse (doit rester la même fonction d'un rendu à l'autre). */
  onOuvrirACote?: (message: Message) => void;
}) {
  const endRef = useRef<HTMLDivElement>(null);
  /*
   * Suivre le texte qui arrive seulement si la personne est en bas (vu par
   * Medhi le 28/09/2026 : pendant la réflexion, impossible de remonter lire
   * la conversation, chaque mot ramenait tout en bas). Dès qu'elle remonte,
   * on ne bouge plus ; elle redescend, le suivi reprend. Un message qu'elle
   * vient d'envoyer ramène toujours en bas.
   */
  const suivre = useRef(true);
  const nombre = useRef(messages.length);

  useEffect(() => {
    const conteneur = endRef.current?.closest(".overflow-y-auto");
    if (!(conteneur instanceof HTMLElement)) return;
    const surDefilement = () => {
      suivre.current = conteneur.scrollHeight - conteneur.scrollTop - conteneur.clientHeight < 80;
    };
    // Un schéma prend sa place une fois la réponse finie (Schema.tsx) : la personne restée en bas y reste.
    const surDessin = () => {
      if (suivre.current) endRef.current?.scrollIntoView({ block: "end" });
    };
    conteneur.addEventListener("scroll", surDefilement, { passive: true });
    conteneur.addEventListener(BLOC_DESSINE, surDessin);
    return () => {
      conteneur.removeEventListener("scroll", surDefilement);
      conteneur.removeEventListener(BLOC_DESSINE, surDessin);
    };
  }, []);

  useEffect(() => {
    const nouveau = messages.length !== nombre.current;
    nombre.current = messages.length;
    if (nouveau && messages[messages.length - 1]?.role === "user") suivre.current = true;
    if (!suivre.current) return;
    // Sans animation : un défilement doux, repris à chaque mot, se battait avec la main de la personne.
    endRef.current?.scrollIntoView({ block: "end" });
  }, [messages]);

  return (
    <div className="space-y-6">
      {messages.map((m, i) => (
        <Bubble
          key={m.id}
          message={m}
          onContinuer={i === messages.length - 1 ? onContinuer : undefined}
          onOuvrirACote={onOuvrirACote}
          onRegenerer={i === messages.length - 1 && m.role === "assistant" ? onRegenerer : undefined}
          onModifier={m.role === "user" ? onModifier : undefined}
          onChoisirArene={m.arene ? onChoisirArene : undefined}
        />
      ))}
      <div ref={endRef} />
    </div>
  );
}

export default MessageList;
