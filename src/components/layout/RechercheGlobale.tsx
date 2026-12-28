import { useDeferredValue, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { AppWindow, Calendar, CircleHelp, FileText, FolderKanban, Loader2, MessageSquare, Receipt, Search, SquareCheckBig, type LucideIcon } from "lucide-react";
import { Aide } from "@/components/layout/Aide";
import { settingsGroups } from "@/components/settings/SettingsShell";
import { Modal } from "@/components/ui/Modal";
import { features } from "@/config/branding";
import { chercherArticles } from "@/lib/aide";
import { cn } from "@/lib/cn";
import { langue, t } from "@/lib/i18n";
import { primaryNav, secondaryNav } from "@/lib/nav";
import { chercherDansLesChats, plier } from "@/lib/rechercheChats";
import { chercherSurInstance, estLeRaccourci, surOuverture, type ResultatInstance } from "@/lib/rechercheGlobale";
import { currentUser } from "@/lib/store/identity";
import { visibleTo as projetsVisibles } from "@/lib/store/projects";
import { estCowork, visibleTo as chatsVisibles } from "@/lib/store/sessions";
import { visibleTo as tachesVisibles } from "@/lib/store/tasks";

interface Ligne {
  cle: string;
  icone: LucideIcon;
  titre: string;
  detail?: string;
  ouvrir: () => void;
}
interface Groupe {
  titre: string;
  lignes: Ligne[];
}

/** La recherche unique (28/12/2026, src/lib/rechercheGlobale.ts) : une fenêtre, tout au clavier. */
export function RechercheGlobale() {
  const [ouverte, setOuverte] = useState(false);
  const [article, setArticle] = useState<string | null>(null);
  useEffect(() => {
    const touche = (e: KeyboardEvent) => {
      if (!estLeRaccourci(e) || e.isComposing) return;
      e.preventDefault();
      // Pas au-dessus d'une autre fenêtre : choisir un résultat changerait de page et perdrait ce qu'on y saisissait.
      setOuverte((o) => !o && !document.querySelector('[role="dialog"][aria-modal="true"]'));
    };
    document.addEventListener("keydown", touche);
    const sans = surOuverture(() => setOuverte(true));
    return () => {
      document.removeEventListener("keydown", touche);
      sans();
    };
  }, []);
  return (
    <>
      {/* Montée à l'ouverture seulement : fermée, elle ne lit rien et n'oublie rien d'une recherche précédente. */}
      {ouverte && <Fenetre fermer={() => setOuverte(false)} aide={setArticle} />}
      <Aide open={article !== null} article={article ?? undefined} onClose={() => setArticle(null)} />
    </>
  );
}

function Fenetre({ fermer, aide }: { fermer: () => void; aide: (id: string) => void }) {
  const navigate = useNavigate();
  const [saisie, setSaisie] = useState("");
  const terme = useDeferredValue(saisie.trim());
  const [distant, setDistant] = useState<{ terme: string; resultat: ResultatInstance | null } | null>(null);
  const [choisi, setChoisi] = useState(0);
  const champ = useRef<HTMLInputElement>(null);
  const liste = useRef<HTMLDivElement>(null);

  useEffect(() => champ.current?.focus(), []);
  const surInstance = terme.length >= 2;
  useEffect(() => {
    if (!surInstance) return;
    const arret = new AbortController();
    const minuterie = setTimeout(() => {
      void chercherSurInstance(terme, arret.signal).then((resultat) => !arret.signal.aborted && setDistant({ terme, resultat }));
    }, 250);
    return () => {
      clearTimeout(minuterie);
      arret.abort();
    };
  }, [terme, surInstance]);
  const recu = surInstance && distant?.terme === terme ? distant.resultat : null;
  const enCours = surInstance && distant?.terme !== terme;

  const groupes = useMemo<Groupe[]>(() => {
    const aller = (chemin: string, state?: Record<string, string>) => () => navigate(chemin, state ? { state } : undefined);
    const moi = currentUser();
    const q = plier(terme);
    const contient = (...textes: (string | undefined)[]) => textes.some((x) => x && plier(x).includes(q));
    const jour = (d?: string) => (d ? new Date(d).toLocaleDateString(langue(), { day: "numeric", month: "short", year: "numeric" }) : undefined);
    const chats = chercherDansLesChats(chatsVisibles(moi), terme).slice(0, q ? 6 : 8);
    const g: Groupe[] = [
      {
        titre: q ? t("Chats") : t("Chats récents"),
        lignes: chats.map(({ session: s, extrait }) => ({ cle: `c${s.id}`, icone: estCowork(s) ? AppWindow : MessageSquare, titre: s.title, detail: extrait ?? jour(s.updatedAt), ouvrir: aller(`${estCowork(s) ? "/cowork" : "/"}?c=${encodeURIComponent(s.id)}`) })),
      },
    ];
    if (!q) return g;
    const ecrans = [...primaryNav, ...secondaryNav].map((x) => ({ ...x, detail: undefined as string | undefined }));
    const reglages = settingsGroups.flatMap((x) => x.entries.map((i) => ({ ...i, detail: t("Réglages") })));
    g.push(
      { titre: t("Aller à"), lignes: [...ecrans, ...reglages].filter((x) => contient(x.label)).slice(0, 5).map((x) => ({ cle: x.path, icone: x.icon, titre: x.label, detail: x.detail, ouvrir: aller(x.path) })) },
      { titre: t("Fichiers"), lignes: (features.bibliotheque ? (recu?.fichiers ?? []) : []).map((f) => ({ cle: `f${f.id}`, icone: FileText, titre: f.titre, detail: f.extrait ?? f.ou ?? jour(f.date), ouvrir: aller("/bibliotheque", { recherche: f.titre }) })) },
      { titre: t("Réunions"), lignes: (features.reunions ? (recu?.reunions ?? []) : []).map((r) => ({ cle: `r${r.id}`, icone: Calendar, titre: r.titre, detail: r.extrait ?? jour(r.date), ouvrir: aller("/reunions", { reunion: r.id }) })) },
      { titre: t("Devis et factures"), lignes: (recu?.factures ?? []).map((f) => ({ cle: `d${f.id}`, icone: Receipt, titre: f.titre, detail: f.extrait ?? jour(f.date), ouvrir: aller("/services/factures", { facture: f.id }) })) },
      { titre: t("Projets"), lignes: (features.projets ? projetsVisibles(moi) : []).filter((p) => contient(p.name, p.description)).slice(0, 5).map((p) => ({ cle: `p${p.id}`, icone: FolderKanban, titre: p.name, detail: p.description || undefined, ouvrir: aller("/projets", { projet: p.id }) })) },
      { titre: t("Tâches"), lignes: (features.taches ? tachesVisibles(moi) : []).filter((x) => contient(x.title, x.description)).slice(0, 5).map((x) => ({ cle: `t${x.id}`, icone: SquareCheckBig, titre: x.title, detail: x.description || undefined, ouvrir: aller("/taches", { tache: x.id }) })) },
      { titre: t("Aide"), lignes: chercherArticles(terme).sort((a, b) => Number(contient(b.titre)) - Number(contient(a.titre))).slice(0, 4).map((a) => ({ cle: `a${a.id}`, icone: CircleHelp, titre: a.titre, detail: a.resume, ouvrir: () => aide(a.id) })) },
    );
    return g.filter((x) => x.lignes.length > 0);
  }, [terme, recu, navigate, aide]);

  const plates = groupes.flatMap((g) => g.lignes);
  const actif = Math.min(choisi, Math.max(0, plates.length - 1));
  useEffect(() => setChoisi(0), [terme]);
  useEffect(() => {
    liste.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" });
  }, [actif, groupes]);
  const ouvrir = (l?: Ligne) => {
    if (!l) return;
    fermer();
    l.ouvrir();
  };

  let rang = -1;
  return (
    <Modal open onClose={fermer} size="lg" hideClose className="flex max-h-[70vh] flex-col self-start overflow-hidden p-0 mt-[10vh]">
      <div className="flex shrink-0 items-center gap-3 border-b border-border px-4 py-3">
        {enCours ? <Loader2 size={18} className="shrink-0 animate-spin text-muted-foreground" /> : <Search size={18} strokeWidth={1.75} className="shrink-0 text-muted-foreground" />}
        <input
          ref={champ}
          value={saisie}
          maxLength={200}
          dir="auto"
          role="combobox"
          aria-expanded
          aria-controls="recherche-globale"
          aria-activedescendant={plates[actif] ? `rg-${actif}` : undefined}
          aria-label={t("Rechercher partout")}
          placeholder={t("Chats, fichiers, réunions, réglages...")}
          className="w-full bg-transparent text-base text-foreground placeholder:text-muted-foreground focus:outline-none"
          onChange={(e) => setSaisie(e.target.value)}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return;
            if (e.key === "ArrowDown" || e.key === "ArrowUp") {
              e.preventDefault();
              if (plates.length) setChoisi((actif + (e.key === "ArrowDown" ? 1 : plates.length - 1)) % plates.length);
            } else if (e.key === "Enter") {
              e.preventDefault();
              ouvrir(plates[actif]);
            }
          }}
        />
      </div>
      <div ref={liste} id="recherche-globale" role="listbox" aria-label={t("Résultats")} className="min-h-0 flex-1 overflow-y-auto p-2">
        {plates.length === 0 && <Mot>{enCours ? t("Recherche...") : terme ? t("Rien ne correspond.") : t("Tapez un mot pour chercher partout.")}</Mot>}
        {groupes.map((g) => (
          <div key={g.titre} role="group" aria-label={g.titre} className="mb-1">
            {g.lignes.length > 0 && <p className="px-3 pb-1 pt-2 text-xs font-medium text-muted-foreground">{g.titre}</p>}
            {g.lignes.map((l) => {
              rang += 1;
              const ici = rang;
              const Icone = l.icone;
              return (
                <button
                  key={l.cle}
                  id={`rg-${ici}`}
                  type="button"
                  role="option"
                  tabIndex={-1}
                  aria-selected={ici === actif}
                  onMouseMove={() => ici !== actif && setChoisi(ici)}
                  onClick={() => ouvrir(l)}
                  className={cn("flex w-full items-center gap-3 rounded-xl px-3 py-2 text-start", ici === actif && "bg-muted")}
                >
                  <Icone size={17} strokeWidth={1.75} className="shrink-0 text-muted-foreground" />
                  <span className="min-w-0 flex-1">
                    <span dir="auto" className="block truncate text-sm text-foreground">{l.titre}</span>
                    {l.detail && <span dir="auto" className="block truncate text-xs text-muted-foreground">{l.detail}</span>}
                  </span>
                </button>
              );
            })}
          </div>
        ))}
        {recu?.partiel && <Mot>{t("Tous les textes n'ont pas pu être lus. Ajoutez un mot pour préciser.")}</Mot>}
        {surInstance && !enCours && !recu && <Mot>{t("L'instance n'a pas répondu : fichiers et réunions ne sont pas dans cette liste.")}</Mot>}
      </div>
    </Modal>
  );
}

const Mot = ({ children }: { children: ReactNode }) => <p className="px-3 py-3 text-sm text-muted-foreground" role="status">{children}</p>;
