import { useState } from "react";
import { Brain, ChevronDown, EyeOff, Loader2, Scale, TriangleAlert, X } from "lucide-react";
import { LogoMark } from "@/components/ui/Logo";
import { TexteRiche } from "@/components/ui/TexteRiche";
import { Select } from "@/components/ui/Select";
import { cn } from "@/lib/cn";
import { nomDuModele, type Cote, type ResultatVote } from "@/lib/arene";
import { sansMarqueursInternes } from "@/lib/marqueursInternes";
import type { GatewayModel } from "@/lib/gateway";
import type { Message, ReponseArene } from "@/hooks/useChat";
import { t, tf } from "@/lib/i18n";

/**
 * Arène de modèles du Chat (14/12/2026) : les deux réponses côte à côte (l'une
 * sous l'autre quand la place manque), le vote, puis la trace du vote sous la
 * réponse gardée. Les noms des modèles sont visibles, sauf à l'aveugle : ils
 * restent cachés jusqu'au choix.
 */

const utilisable = (r: ReponseArene) => !r.error && r.content.trim().length > 0;

/** Le titre d'une colonne : la lettre, et le modèle s'il n'est pas caché. */
function NomCote({ cote, modele, cache }: { cote: Cote; modele: string; cache: boolean }) {
  return (
    <span className="flex min-w-0 items-center gap-2">
      <span className="inline-flex size-5 shrink-0 items-center justify-center rounded-md bg-foreground text-[11px] font-semibold text-background">
        {cote === "a" ? "A" : "B"}
      </span>
      {cache ? (
        <span className="flex items-center gap-1 text-xs text-muted-foreground">
          <EyeOff size={12} strokeWidth={1.75} className="shrink-0" />
          {t("Modèle caché jusqu'au vote")}
        </span>
      ) : (
        <span className="truncate text-xs font-medium text-foreground" title={modele}>
          {nomDuModele(modele)}
        </span>
      )}
    </span>
  );
}

function Colonne({ cote, r, cache }: { cote: Cote; r: ReponseArene; cache: boolean }) {
  const [reflexion, setReflexion] = useState(false);
  return (
    <section className="flex min-w-0 flex-col rounded-xl border border-border bg-card" aria-label={cote === "a" ? t("Réponse A") : t("Réponse B")}>
      <header className="flex items-center gap-2 border-b border-border px-3 py-2">
        <NomCote cote={cote} modele={r.modele} cache={cache} />
        {r.streaming && <Loader2 size={13} className="ms-auto shrink-0 animate-spin text-muted-foreground" />}
      </header>
      <div className="max-h-[32rem] min-h-24 overflow-y-auto px-3 py-2.5">
        {r.streaming && r.statut && <p className="mb-2 text-xs text-muted-foreground">{r.statut}</p>}
        {r.reasoning && (
          <div className="mb-2">
            <button
              type="button"
              onClick={() => setReflexion((o) => !o)}
              aria-expanded={reflexion}
              className="inline-flex items-center gap-1.5 rounded-full bg-muted/70 px-2.5 py-1 text-xs text-muted-foreground hover:text-foreground"
            >
              <Brain size={12} strokeWidth={1.75} />
              {t("Réflexion")}
              <ChevronDown size={12} strokeWidth={2} className={cn("transition-transform", reflexion && "rotate-180")} />
            </button>
            {reflexion && (
              <p dir="auto" className="mt-1.5 whitespace-pre-wrap border-s-2 border-border ps-3 text-xs leading-relaxed text-muted-foreground">
                {r.reasoning}
              </p>
            )}
          </div>
        )}
        {r.content.trim() && (
          <div className="text-sm leading-relaxed text-foreground">
            <TexteRiche texte={sansMarqueursInternes(r.content)} enCours={r.streaming} />
          </div>
        )}
        {r.coupee && !r.streaming && <p className="mt-2 text-xs text-muted-foreground">{r.coupee}</p>}
        {r.error && (
          <p role="alert" className="mt-2 flex items-start gap-2 text-xs text-foreground">
            <TriangleAlert size={13} strokeWidth={1.75} className="mt-0.5 shrink-0 text-destructive" />
            <span className="min-w-0 [overflow-wrap:anywhere]">{r.error}</span>
          </p>
        )}
      </div>
    </section>
  );
}

/** Les deux réponses d'une arène pas encore tranchée, et le vote. */
export function ReponsesArene({
  message,
  onChoisir,
}: {
  message: Message;
  /** Absent (Chat d'une autre personne) : on lit sans voter. */
  onChoisir?: (id: string, vote: ResultatVote | null) => void;
}) {
  const a = message.arene!;
  const enCours = a.a.streaming || a.b.streaming || message.streaming;
  const okA = utilisable(a.a);
  const okB = utilisable(a.b);
  const bouton =
    "rounded-lg border border-border bg-background px-3 py-1.5 text-sm font-medium text-foreground transition-colors hover:bg-muted disabled:opacity-40";
  return (
    <div className="flex gap-3">
      <LogoMark size={26} className="mt-0.5 shrink-0" />
      <div className="cq min-w-0 flex-1">
        <p className="mb-2 flex items-center gap-1.5 text-xs text-muted-foreground">
          <Scale size={13} strokeWidth={1.75} className="shrink-0" />
          {a.parallele
            ? t("Arène : les deux réponses s'écrivent en même temps.")
            : t("Arène : les deux réponses s'écrivent l'une après l'autre, pour ménager la mémoire de la machine.")}
        </p>
        <div className="grid gap-3 cq-md:grid-cols-2">
          <Colonne cote="a" r={a.a} cache={a.aveugle} />
          <Colonne cote="b" r={a.b} cache={a.aveugle} />
        </div>
        {!enCours && onChoisir && okA && okB && (
          <div className="mt-3 rounded-xl border border-border bg-muted/40 px-3 py-2.5">
            <p className="mb-2 text-sm text-foreground">{t("Laquelle est la meilleure ?")}</p>
            <div className="flex flex-wrap gap-2">
              <button type="button" className={bouton} onClick={() => onChoisir(message.id, "a")}>
                {t("A est meilleure")}
              </button>
              <button type="button" className={bouton} onClick={() => onChoisir(message.id, "b")}>
                {t("B est meilleure")}
              </button>
              <button type="button" className={bouton} onClick={() => onChoisir(message.id, "egalite")}>
                {t("Égalité")}
              </button>
            </div>
            <p className="mt-2 text-xs text-muted-foreground">
              {t("La réponse choisie devient la suite du Chat (A en cas d'égalité) ; l'autre reste consultable dessous. Seuls les noms des modèles et le résultat sont enregistrés, jamais la question ni les réponses.")}
            </p>
          </div>
        )}
        {!enCours && onChoisir && okA !== okB && (
          <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl border border-border bg-muted/40 px-3 py-2.5 text-sm text-foreground">
            <span className="min-w-0 flex-1">{okA ? t("Seule la réponse A est arrivée : il n'y a rien à comparer, aucun vote ne sera enregistré.") : t("Seule la réponse B est arrivée : il n'y a rien à comparer, aucun vote ne sera enregistré.")}</span>
            <button type="button" className={bouton} onClick={() => onChoisir(message.id, null)}>
              {okA ? t("Continuer avec la réponse A") : t("Continuer avec la réponse B")}
            </button>
          </div>
        )}
        {enCours && <p className="mt-2 text-xs text-muted-foreground">{t("Le vote s'ouvre quand les deux réponses sont finies.")}</p>}
      </div>
    </div>
  );
}

/**
 * Sous la réponse gardée : ce que l'arène a décidé, et l'autre réponse,
 * repliée. Les noms des modèles s'y lisent, même après une arène à l'aveugle.
 */
export function TraceArene({ message }: { message: Message }) {
  const [ouverte, setOuverte] = useState(false);
  const a = message.arene;
  if (!a?.choisie) return null;
  const gardee = a[a.choisie];
  const autre = a.choisie === "a" ? a.b : a.a;
  const lettreAutre = a.choisie === "a" ? "B" : "A";
  const nomGarde = nomDuModele(gardee.modele);
  const nomAutre = nomDuModele(autre.modele);
  return (
    <div className="mt-3 space-y-1.5 text-xs text-muted-foreground">
      <p className="flex items-start gap-1.5">
        <Scale size={13} strokeWidth={1.75} className="mt-px shrink-0" />
        <span className="min-w-0 [overflow-wrap:anywhere]">
          {a.vote === "egalite"
            ? tf("Arène : égalité entre {0} et {1} ; la réponse de {0} est gardée.", nomGarde, nomAutre)
            : a.vote
              ? tf("Arène : la réponse de {0} a été préférée à celle de {1}.", nomGarde, nomAutre)
              : tf("Arène : seule la réponse de {0} est arrivée, gardée sans vote.", nomGarde)}
          {a.aveugle && a.vote && <> {t("(à l'aveugle)")}</>}
        </span>
      </p>
      {a.voteEnregistre === false && (
        <p role="alert" className="flex items-start gap-1.5 text-destructive">
          <TriangleAlert size={13} strokeWidth={1.75} className="mt-px shrink-0" />
          <span className="min-w-0 [overflow-wrap:anywhere]">{tf("Vote non enregistré : {0}", a.erreurVote ?? "")}</span>
        </p>
      )}
      {autre.content.trim() && (
        <div>
          <button
            type="button"
            aria-expanded={ouverte}
            onClick={() => setOuverte((o) => !o)}
            className="inline-flex items-center gap-1 text-start hover:text-foreground"
          >
            {ouverte ? tf("Masquer la réponse {0} ({1})", lettreAutre, nomAutre) : tf("Voir la réponse {0} ({1})", lettreAutre, nomAutre)}
            <ChevronDown size={12} strokeWidth={2} className={cn("transition-transform", ouverte && "rotate-180")} />
          </button>
          {ouverte && (
            <div className="mt-1.5 rounded-xl border border-border bg-muted/30 px-3 py-2.5 text-sm leading-relaxed text-foreground">
              <TexteRiche texte={sansMarqueursInternes(autre.content)} />
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * Le choix des deux modèles, au-dessus du champ, tant que le mode « Comparer »
 * est actif. Il dit avant l'envoi comment les réponses viendront.
 */
export function ChoixArene({
  modeles,
  a,
  b,
  aveugle,
  parallele,
  onChange,
  onFermer,
}: {
  modeles: GatewayModel[];
  a?: string;
  b?: string;
  aveugle: boolean;
  parallele: boolean;
  onChange: (choix: { a?: string; b?: string; aveugle?: boolean }) => void;
  onFermer: () => void;
}) {
  const options = modeles.map((m) => ({ value: m.uid, label: m.id }));
  const pret = Boolean(a && b && a !== b);
  return (
    <div className="cq mb-2 rounded-xl border border-border bg-muted/40 px-3 py-2.5">
      <div className="mb-2 flex items-center gap-2">
        <Scale size={14} strokeWidth={1.75} className="shrink-0 text-foreground" />
        <span className="text-sm font-medium text-foreground">{t("Comparer deux modèles")}</span>
        <button
          type="button"
          onClick={onFermer}
          aria-label={t("Quitter la comparaison")}
          title={t("Quitter la comparaison")}
          className="ms-auto inline-flex size-6 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
        >
          <X size={14} strokeWidth={1.75} />
        </button>
      </div>
      <div className="grid gap-2 cq-sm:grid-cols-2">
        <label className="flex min-w-0 flex-col gap-1 text-xs text-muted-foreground">
          {t("Modèle A")}
          <Select value={a} onChange={(v) => onChange({ a: v })} options={options} placeholder={t("Choisir un modèle")} />
        </label>
        <label className="flex min-w-0 flex-col gap-1 text-xs text-muted-foreground">
          {t("Modèle B")}
          <Select value={b} onChange={(v) => onChange({ b: v })} options={options} placeholder={t("Choisir un modèle")} />
        </label>
      </div>
      <label className="mt-2 flex items-center gap-2 text-xs text-foreground">
        <input type="checkbox" checked={aveugle} onChange={(e) => onChange({ aveugle: e.target.checked })} />
        {t("À l'aveugle : cacher les noms jusqu'au vote")}
      </label>
      <p className="mt-1.5 text-xs text-muted-foreground">
        {modeles.length < 2
          ? t("Il faut au moins deux modèles disponibles pour comparer.")
          : a && a === b
            ? t("Choisissez deux modèles différents.")
            : !pret
              ? t("Choisissez les deux modèles, puis posez votre question.")
              : parallele
                ? t("Les deux réponses s'écriront en même temps. Sans outils ni recherche sur le web, pour qu'aucune action ne soit faite deux fois.")
                : t("Deux modèles de cette machine : la réponse B attendra la fin de la réponse A, pour ne pas charger les deux en mémoire à la fois. Sans outils ni recherche sur le web, pour qu'aucune action ne soit faite deux fois.")}
      </p>
    </div>
  );
}
