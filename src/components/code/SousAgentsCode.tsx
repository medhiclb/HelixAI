import { useState } from "react";
import { Bot, Copy, Pencil, Plus, Trash2 } from "lucide-react";
import { Chip } from "@/components/ui/Chip";
import { Button } from "@/components/ui/Button";
import { Field, Input, Textarea } from "@/components/ui/Field";
import { InfoBox } from "@/components/ui/InfoBox";
import { Modal } from "@/components/ui/Modal";
import { Select } from "@/components/ui/Select";
import {
  BORNES,
  NOMS_RESERVES,
  NOM_SUR,
  OUTILS,
  creerSousAgent,
  exemplesDeSousAgents,
  libelleOutil,
  modifierSousAgent,
  nomPropose,
  supprimerSousAgent,
  useSousAgents,
  type DonneesSousAgent,
  type EtatSousAgents,
  type ModeleProposable,
  type OutilSousAgent,
  type SousAgent,
} from "@/lib/sousAgentsCode";
import { locale, t, tf } from "@/lib/i18n";

type Ouvert = { genre: "nouveau"; initial?: Partial<DonneesSousAgent> } | { genre: "existant"; sousAgent: SousAgent };

/**
 * Sous-agents personnalisés de l'écran Code (14/12/2026,
 * gateway/src/sousAgentsCode.ts) : une puce sur la ligne du dossier, comme
 * RTK, qui ouvre la liste. On y crée, modifie, duplique et supprime les siens,
 * et l'on peut partir de trois exemples. L'agent de code leur confie une tâche
 * quand leur description correspond à ce qu'il doit faire.
 */
export function SousAgentsCodeChip({ disabled }: { disabled?: boolean }) {
  const [ouvert, setOuvert] = useState(false);
  return (
    <>
      <Chip leading={<Bot size={15} strokeWidth={1.75} />} iconeSeule chevron={false} onClick={() => setOuvert(true)} active={ouvert} disabled={disabled}>
        {t("Sous-agents")}
      </Chip>
      {ouvert && <ListeSousAgents onFermer={() => setOuvert(false)} />}
    </>
  );
}

function resumeOutils(s: Pick<SousAgent, "outils" | "extensions">): string {
  if (s.outils.length === 0) return t("Aucun outil : il raisonne sur ce qu'on lui donne.");
  return s.outils
    .map((o) => (o === "modifier" && s.extensions.length ? tf("{0} ({1} seulement)", libelleOutil(o).titre, s.extensions.map((e) => `.${e}`).join(", ")) : libelleOutil(o).titre))
    .join(", ");
}

function nomModele(uid: string | undefined, modeles: ModeleProposable[]): string {
  if (!uid) return t("Modèle de la session");
  const m = modeles.find((x) => x.uid === uid);
  return m ? `${m.nom} (${m.fournisseur})` : tf("{0} (indisponible : il suit la session)", uid);
}

export function ListeSousAgents({ onFermer }: { onFermer: () => void }) {
  const { etat, erreur, recharger } = useSousAgents();
  const [ouvert, setOuvert] = useState<Ouvert | null>(null);
  const [erreurAction, setErreurAction] = useState<string | null>(null);
  const [ajout, setAjout] = useState<string | null>(null);
  const liste = etat?.sousAgents ?? [];
  const modeles = etat?.modeles ?? [];
  const plein = liste.length >= BORNES.parCompte;

  const creer = async (d: DonneesSousAgent, cle: string) => {
    setErreurAction(null);
    setAjout(cle);
    try {
      await creerSousAgent(d);
      await recharger();
    } catch (err) {
      setErreurAction(err instanceof Error ? err.message : String(err));
    } finally {
      setAjout(null);
    }
  };

  const dupliquer = (s: SousAgent) => {
    // Un nom libre : « relecteur-copie », puis « relecteur-copie-2 »…
    const base = nomPropose(`${s.nom}-copie`);
    let nom = base;
    for (let i = 2; liste.some((x) => x.nom === nom); i++) nom = nomPropose(`${base}-${i}`);
    setOuvert({ genre: "nouveau", initial: { ...s, nom, modele: s.modele ?? "", exemple: undefined } });
  };

  return (
    <Modal open onClose={onFermer} size="xl">
      <h2 className="text-lg font-semibold text-foreground">{t("Sous-agents")}</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        {t("L'agent de code peut confier une partie du travail à un sous-agent : il lit la description de chacun et choisit celui qui convient. Le sous-agent repart d'un contexte vide, avec sa consigne et seulement les outils cochés.")}
      </p>
      <InfoBox tone="muted" className="mt-3">
        {t("Les approbations restent les mêmes : un outil coché demande votre accord comme pour l'agent principal, un outil décoché est refusé. Avec un petit modèle (8 milliards de paramètres ou moins), l'agent de code ne confie pas de tâches.")}
      </InfoBox>
      {etat?.enAttente && (
        <InfoBox tone="warning" className="mt-3">
          {t("Une session de Code travaille encore : vos changements seront pris en compte à la prochaine demande envoyée quand aucune ne travaille.")}
        </InfoBox>
      )}

      {etat === null && !erreur && <p className="mt-4 text-sm text-muted-foreground">{t("Chargement des sous-agents...")}</p>}
      {erreur && <InfoBox tone="warning" className="mt-4">{erreur}</InfoBox>}
      {etat !== null && liste.length === 0 && (
        <p className="mt-4 text-sm text-muted-foreground">{t("Aucun sous-agent pour l'instant. Créez-en un, ou partez d'un exemple ci-dessous.")}</p>
      )}
      {liste.length > 0 && (
        <ul className="mt-3 divide-y divide-border rounded-xl border border-border">
          {liste.map((s) => (
            <li key={s.id} className="flex items-start gap-3 px-3 py-3">
              <div className="min-w-0 flex-1">
                <p className="truncate font-mono text-sm font-medium text-foreground" dir="ltr">{s.nom}</p>
                <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">{s.description}</p>
                <p className="mt-1 text-[11px] text-muted-foreground">
                  {resumeOutils(s)} · {nomModele(s.modele, modeles)}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-1">
                <Button variant="ghost" size="sm" icon={Pencil} onClick={() => setOuvert({ genre: "existant", sousAgent: s })}>
                  {t("Modifier")}
                </Button>
                <Button variant="ghost" size="sm" icon={Copy} aria-label={tf("Dupliquer {0}", s.nom)} title={t("Dupliquer")} disabled={plein} onClick={() => dupliquer(s)} />
              </div>
            </li>
          ))}
        </ul>
      )}
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <Button icon={Plus} onClick={() => setOuvert({ genre: "nouveau" })} disabled={plein || etat === null}>
          {t("Créer un sous-agent")}
        </Button>
        {plein && <span className="text-xs text-muted-foreground">{tf("{0} sous-agents au plus par compte.", BORNES.parCompte)}</span>}
      </div>
      {erreurAction && <p className="mt-2 text-xs text-destructive">{erreurAction}</p>}

      <h3 className="mt-6 text-sm font-semibold text-foreground">{t("Exemples")}</h3>
      <p className="text-xs text-muted-foreground">{t("À ajouter si vous le souhaitez, puis à adapter.")}</p>
      <ul className="mt-2 divide-y divide-border rounded-xl border border-border">
        {exemplesDeSousAgents().map((x) => {
          const deja = liste.some((s) => s.exemple === x.exemple || s.nom === x.nom);
          return (
            <li key={x.exemple} className="flex items-start gap-3 px-3 py-3">
              <div className="min-w-0 flex-1">
                <p className="font-mono text-sm font-medium text-foreground" dir="ltr">{x.nom}</p>
                <p className="mt-0.5 text-xs text-muted-foreground">{x.description}</p>
                <p className="mt-1 text-[11px] text-muted-foreground">{resumeOutils(x)}</p>
              </div>
              <Button variant="secondary" size="sm" icon={Plus} disabled={deja || plein || etat === null || ajout !== null} onClick={() => void creer(x, x.exemple)}>
                {deja ? t("Ajouté") : t("Ajouter")}
              </Button>
            </li>
          );
        })}
      </ul>

      {ouvert && (
        <EditeurSousAgent
          sousAgent={ouvert.genre === "existant" ? ouvert.sousAgent : null}
          initial={ouvert.genre === "nouveau" ? ouvert.initial : undefined}
          modeles={modeles}
          memoire={etat?.memoire}
          noms={liste.filter((s) => ouvert.genre === "nouveau" || s.id !== ouvert.sousAgent.id).map((s) => s.nom)}
          onFini={() => {
            setOuvert(null);
            void recharger();
          }}
          onFermer={() => setOuvert(null)}
        />
      )}
    </Modal>
  );
}

export function EditeurSousAgent({
  sousAgent,
  initial,
  modeles,
  memoire,
  noms,
  onFini,
  onFermer,
}: {
  sousAgent: SousAgent | null;
  initial?: Partial<DonneesSousAgent>;
  modeles: ModeleProposable[];
  memoire?: EtatSousAgents["memoire"];
  /** Noms déjà pris par ses autres sous-agents. */
  noms: string[];
  onFini: () => void;
  onFermer: () => void;
}) {
  const depart = sousAgent ?? initial;
  const [nom, setNom] = useState(depart?.nom ?? "");
  const [description, setDescription] = useState(depart?.description ?? "");
  const [consigne, setConsigne] = useState(depart?.consigne ?? "");
  const [outils, setOutils] = useState<OutilSousAgent[]>(depart?.outils ?? ["lire", "chercher"]);
  const [extensions, setExtensions] = useState((depart?.extensions ?? []).join(", "));
  const [modele, setModele] = useState(depart?.modele ?? "");
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [confirmer, setConfirmer] = useState(false);

  const listeExtensions = extensions
    .split(/[\s,;]+/)
    .map((e) => e.trim().replace(/^\*?\./, "").toLowerCase())
    .filter(Boolean);
  const probleme = !nom
    ? t("Donnez un nom au sous-agent.")
    : !NOM_SUR.test(nom) || nom.length > BORNES.nom
      ? tf("Le nom s'écrit en minuscules sans accent, chiffres et tirets, {0} caractères au plus (par exemple « relecteur »).", BORNES.nom)
      : NOMS_RESERVES.includes(nom) || nom.startsWith("helix")
        ? tf("« {0} » est réservé à l'agent de code : choisissez un autre nom.", nom)
        : noms.includes(nom)
          ? tf("Vous avez déjà un sous-agent « {0} ».", nom)
          : !description.trim()
            ? t("Décrivez quand l'agent doit faire appel à ce sous-agent.")
            : [...description.trim()].length > BORNES.description
              ? tf("La description dépasse {0} caractères.", BORNES.description)
              : !consigne.trim()
                ? t("La consigne du sous-agent est vide.")
                : consigne.length > BORNES.consigne
                  ? tf("La consigne dépasse {0} caractères.", BORNES.consigne)
                  : listeExtensions.some((e) => !/^[a-z0-9]{1,10}$/.test(e))
                    ? t("Une extension s'écrit en lettres et chiffres, sans point (par exemple « md »).")
                    : null;

  const basculer = (o: OutilSousAgent) => setOutils((avant) => (avant.includes(o) ? avant.filter((x) => x !== o) : OUTILS.filter((x) => x === o || avant.includes(x))));

  const enregistrer = async () => {
    if (probleme) return;
    setEnvoi(true);
    setErreur(null);
    const donnees: DonneesSousAgent = {
      nom,
      description: description.trim(),
      consigne,
      outils,
      extensions: outils.includes("modifier") ? listeExtensions : [],
      modele,
      ...(initial?.exemple ? { exemple: initial.exemple } : {}),
    };
    try {
      if (sousAgent) await modifierSousAgent(sousAgent.id, donnees);
      else await creerSousAgent(donnees);
      onFini();
    } catch (err) {
      setErreur(err instanceof Error ? err.message : String(err));
      setEnvoi(false);
    }
  };

  const supprimer = async () => {
    if (!sousAgent) return;
    setEnvoi(true);
    setErreur(null);
    try {
      await supprimerSousAgent(sousAgent.id);
      onFini();
    } catch (err) {
      setErreur(err instanceof Error ? err.message : String(err));
      setEnvoi(false);
    }
  };

  /*
   * Un modèle gardé qui n'est plus proposé reste affiché tel quel, pour qu'on le voie et le change.
   * Les modèles de la machine qui ne tiennent pas à côté de celui de la session sont montrés
   * grisés, avec la raison chiffrée par l'instance (14/12/2026) : on voit ce qu'il faudrait.
   */
  const options = [
    { value: "", label: t("Celui de la session") },
    ...modeles.map((m) => ({
      value: m.uid,
      label: `${m.nom} (${m.fournisseur})`,
      ...(m.local && m.tient === false ? { disabled: true, detail: tf("Ne tient pas en mémoire à côté du modèle de la session : {0}.", m.raison ?? "?") } : {}),
      ...(m.local && m.tient ? { detail: t("Modèle de cette machine : tient en mémoire à côté de celui de la session.") } : {}),
    })),
    ...(modele && !modeles.some((m) => m.uid === modele) ? [{ value: modele, label: tf("{0} (indisponible : il suit la session)", modele) }] : []),
  ];

  return (
    <Modal open onClose={onFermer} size="lg">
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          void enregistrer();
        }}
      >
        <h2 className="text-lg font-semibold text-foreground">{sousAgent ? t("Modifier le sous-agent") : t("Créer un sous-agent")}</h2>
        <Field label={t("Nom")} hint={t("Minuscules sans accent, chiffres et tirets. L'agent de code le voit, ainsi que le suivi.")}>
          <Input autoFocus dir="ltr" maxLength={BORNES.nom} placeholder="relecteur" value={nom} onChange={(e) => setNom(e.target.value.toLowerCase())} />
        </Field>
        <Field
          label={t("Description")}
          hint={tf("C'est elle que lit l'agent de code pour décider de lui confier une tâche : dites ce qu'il fait et quand l'appeler. {0} caractères au plus.", BORNES.description)}
        >
          <Textarea rows={2} maxLength={BORNES.description} placeholder={t("Relit du code déjà écrit et signale les erreurs, sans rien modifier.")} value={description} onChange={(e) => setDescription(e.target.value)} />
        </Field>
        <Field label={t("Consigne")} hint={tf("Ce que fait le sous-agent, comment, et ce qu'il rend. Les règles de sécurité de l'agent de code s'ajoutent d'office. {0} / {1} caractères.", consigne.length, BORNES.consigne)}>
          <Textarea rows={7} value={consigne} onChange={(e) => setConsigne(e.target.value)} />
        </Field>
        <fieldset className="space-y-2">
          <legend className="text-sm font-medium text-foreground">{t("Outils permis")}</legend>
          {OUTILS.map((o) => {
            const l = libelleOutil(o);
            return (
              <label key={o} className="flex cursor-pointer items-start gap-2.5 text-sm">
                <input type="checkbox" className="mt-1" checked={outils.includes(o)} onChange={() => basculer(o)} />
                <span>
                  <span className="text-foreground">{l.titre}</span>
                  <span className="block text-xs text-muted-foreground">{l.detail}</span>
                </span>
              </label>
            );
          })}
          {outils.includes("modifier") && (
            <Field label={t("Limiter l'écriture à ces extensions")} hint={t("Par exemple « md » pour la documentation. Vide : tous les fichiers du projet.")} className="ps-6">
              <Input dir="ltr" placeholder="md, txt" value={extensions} onChange={(e) => setExtensions(e.target.value)} />
            </Field>
          )}
        </fieldset>
        <Field
          label={t("Modèle")}
          hint={
            memoire
              ? tf(
                  "Celui de la session, un modèle distant, ou un autre modèle de cette machine s'il tient en mémoire à côté de celui de la session ({0} Go utilisables ici). S'il ne tient plus au moment de lancer le sous-agent, celui-ci travaille avec le modèle de la session, et le suivi le dit.",
                  memoire.disponibleGo.toLocaleString(locale(), { maximumFractionDigits: 1 }),
                )
              : t("Celui de la session, un modèle distant, ou un autre modèle de cette machine s'il tient en mémoire à côté de celui de la session.")
          }
        >
          <Select value={modele} onChange={setModele} options={options} />
        </Field>
        {erreur && <InfoBox tone="warning">{erreur}</InfoBox>}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            {sousAgent &&
              (confirmer ? (
                <span className="flex items-center gap-2 text-sm">
                  {t("Supprimer pour de bon ?")}
                  <Button variant="destructive" size="sm" disabled={envoi} onClick={() => void supprimer()}>
                    {t("Supprimer")}
                  </Button>
                  <Button variant="ghost" size="sm" onClick={() => setConfirmer(false)}>
                    {t("Annuler")}
                  </Button>
                </span>
              ) : (
                <Button variant="ghost" size="sm" icon={Trash2} onClick={() => setConfirmer(true)}>
                  {t("Supprimer")}
                </Button>
              ))}
          </div>
          <div className="flex gap-2">
            <Button variant="secondary" onClick={onFermer}>
              {t("Annuler")}
            </Button>
            <Button type="submit" disabled={Boolean(probleme) || envoi} title={probleme ?? undefined}>
              {sousAgent ? t("Enregistrer") : t("Créer")}
            </Button>
          </div>
        </div>
        {probleme && (nom || description || consigne) && <p className="text-xs text-muted-foreground">{probleme}</p>}
      </form>
    </Modal>
  );
}
