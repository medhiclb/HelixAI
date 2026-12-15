import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Briefcase, Check, Cpu, Download, X } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { InfoBox } from "@/components/ui/InfoBox";
import { apiFetch } from "@/lib/endpoint";
import { instance } from "@/lib/instance";
import { locale, t, tf } from "@/lib/i18n";
import {
  chargerOutils,
  installerOutil,
  lireDemarrage,
  METIERS,
  nomMetier,
  noteSection,
  retenirMetier,
  type Demarrage,
  type Metier,
  type OutilMetier,
  type SectionOutils,
} from "@/lib/outilsMetier";

/**
 * Démarrage guidé par métier (15/12/2026). « Quel est votre métier ? » :
 * montré une fois sur l'accueil du Chat, passable, et repris en tête de la
 * page des outils métier pour changer d'avis. Choisir retient le métier sur
 * l'instance (une préférence de la personne) et montre la liste des outils
 * proposés, cochables : rien n'est installé avant le clic sur « Installer ».
 * L'installation est celle de la page des outils métier (pour soi). Le modèle
 * conseillé est celui de la mise en route (provision.ts) ; rien n'est
 * téléchargé d'ici, la page Modèles s'en charge au clic de la personne.
 */

interface ModeleConseille {
  label: string;
  downloadGb: number;
  installe: boolean;
}

/** Le modèle conseillé pour cette machine, ou `null` (poste rattaché à une instance, ou réponse illisible). */
async function lireConseil(): Promise<ModeleConseille | null> {
  if (instance().remote) return null;
  try {
    const res = await apiFetch("/helix/provision", { signal: AbortSignal.timeout(30_000) });
    if (!res.ok) return null;
    const s = (await res.json()) as { recommended?: { key: string; label: string; downloadGb: number }; modeles?: { key: string; installe?: boolean }[]; managed?: boolean };
    if (!s.recommended || s.managed) return null;
    return { label: s.recommended.label, downloadGb: s.recommended.downloadGb, installe: Boolean(s.modeles?.find((m) => m.key === s.recommended!.key)?.installe) };
  } catch {
    return null;
  }
}

export function ChoixMetier({ mode }: { mode: "accueil" | "page" }) {
  const [demarrage, setDemarrage] = useState<Demarrage | null>(null);
  const [outils, setOutils] = useState<OutilMetier[] | null>(null);
  const [conseil, setConseil] = useState<ModeleConseille | null>(null);
  const [choisi, setChoisi] = useState<Metier | null>(null);
  const [changer, setChanger] = useState(false);
  const [coches, setCoches] = useState<string[]>([]);
  const [occupe, setOccupe] = useState(false);
  const [message, setMessage] = useState<{ ton: "info" | "warning"; texte: string } | null>(null);
  const [ferme, setFerme] = useState(false);
  // La question avait déjà une réponse (métier ou « passer ») quand l'écran s'est ouvert.
  const [dejaRepondu, setDejaRepondu] = useState(false);

  useEffect(() => {
    let vivant = true;
    lireDemarrage()
      .then((d) => {
        if (!vivant) return;
        setDemarrage(d);
        setDejaRepondu(d.metier !== null);
        if (mode === "page" && d.metier && d.metier !== "passe") setChoisi(d.metier as Metier);
      })
      .catch(() => undefined);
    return () => {
      vivant = false;
    };
  }, [mode]);

  const ouvrirProposition = async (m: Metier, outilsDuMetier: string[]) => {
    setChoisi(m);
    setChanger(false);
    setMessage(null);
    const liste = outils ?? (await chargerOutils().then((l) => l.modeles).catch(() => null));
    if (liste) setOutils(liste);
    // Cochés d'office : ceux qui ne sont pas encore installés pour la personne.
    setCoches(outilsDuMetier.filter((id) => !liste?.find((o) => o.id === id)?.installe.moi));
    if (!conseil) void lireConseil().then(setConseil);
  };

  // Sur la page : le métier déjà choisi montre sa proposition sans clic.
  useEffect(() => {
    if (mode !== "page" || !demarrage || !choisi || outils) return;
    void ouvrirProposition(choisi, demarrage.metiers.find((x) => x.cle === choisi)?.outils ?? []);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, demarrage]);

  if (!demarrage || ferme) return null;
  // L'accueil ne repose pas la question une fois qu'elle a eu une réponse (choix ou « passer »).
  if (mode === "accueil" && dejaRepondu) return null;

  const choisir = async (m: Metier) => {
    setOccupe(true);
    try {
      const r = await retenirMetier(m);
      setDemarrage({ ...demarrage, metier: m });
      await ouvrirProposition(m, r.outils);
    } catch (e) {
      setMessage({ ton: "warning", texte: e instanceof Error ? e.message : String(e) });
    } finally {
      setOccupe(false);
    }
  };

  // Fermer après avoir choisi garde le métier ; fermer sans choisir retient « passé ».
  const passer = async () => {
    setFerme(true);
    if (!choisi) await retenirMetier("passe").catch(() => undefined);
  };

  const installer = async () => {
    setOccupe(true);
    setMessage(null);
    const echecs: string[] = [];
    let faits = 0;
    for (const id of coches) {
      try {
        await installerOutil(id, "moi");
        faits += 1;
      } catch (e) {
        echecs.push(e instanceof Error ? e.message : String(e));
      }
    }
    const liste = await chargerOutils().then((l) => l.modeles).catch(() => null);
    if (liste) setOutils(liste);
    setCoches([]);
    setOccupe(false);
    setMessage(
      echecs.length
        ? { ton: "warning", texte: [tf("{0} outil(s) installé(s).", faits), ...echecs].join(" ") }
        : { ton: "info", texte: tf("{0} outil(s) installé(s). Retrouvez leurs agents dans le sélecteur d'agent du Chat, et leurs consignes en tapant « / ».", faits) },
    );
  };

  const proposes = choisi ? demarrage.metiers.find((x) => x.cle === choisi)?.outils ?? [] : [];
  const montrerChoix = !choisi || changer;

  return (
    <section className="mt-6 rounded-2xl border border-border bg-card p-5 text-start" aria-labelledby="choix-metier-titre">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2">
          <Briefcase size={17} className="text-muted-foreground" aria-hidden="true" />
          <h2 id="choix-metier-titre" className="text-base font-semibold">
            {montrerChoix ? t("Quel est votre métier ?") : tf("Votre métier : {0}", nomMetier(choisi!))}
          </h2>
        </div>
        {mode === "accueil" && (
          <button type="button" className="text-muted-foreground hover:text-foreground" aria-label={t("Passer cette étape")} onClick={() => void passer()}>
            <X size={16} aria-hidden="true" />
          </button>
        )}
      </div>

      {montrerChoix ? (
        <>
          <p className="mt-1 text-sm text-muted-foreground">
            {t("Choisissez-le pour voir les outils prêts pour vous. Rien n'est installé sans votre accord, et vous pourrez changer d'avis dans Services, Outils métier.")}
          </p>
          <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label={t("Métiers")}>
            {METIERS.map((m) => (
              <button
                key={m}
                type="button"
                disabled={occupe}
                aria-pressed={choisi === m}
                onClick={() => void choisir(m)}
                className={`rounded-full border px-3 py-1.5 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                  choisi === m ? "border-accent bg-accent/10 text-foreground" : "border-border text-muted-foreground hover:text-foreground"
                }`}
              >
                {nomMetier(m)}
              </button>
            ))}
          </div>
          {mode === "accueil" && (
            <button type="button" className="mt-3 text-xs text-muted-foreground underline underline-offset-2 hover:text-foreground" onClick={() => void passer()}>
              {t("Passer cette étape")}
            </button>
          )}
        </>
      ) : (
        <>
          {noteSection(choisi as SectionOutils) && <p className="mt-1 text-xs text-muted-foreground">{noteSection(choisi as SectionOutils)}</p>}
          <p className="mt-2 text-sm text-muted-foreground">{t("Outils proposés pour vous. Décochez ceux dont vous n'avez pas besoin : rien n'est installé avant votre clic.")}</p>
          <ul className="mt-3 space-y-2">
            {proposes.map((id) => {
              const o = outils?.find((x) => x.id === id);
              if (!o) return null;
              const deja = Boolean(o.installe.moi);
              return (
                <li key={id}>
                  <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-border px-3 py-2 text-sm">
                    <input
                      type="checkbox"
                      className="mt-1"
                      disabled={deja || occupe}
                      checked={deja || coches.includes(id)}
                      onChange={(e) => setCoches((c) => (e.target.checked ? [...c, id] : c.filter((x) => x !== id)))}
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block font-medium text-foreground">{o.titre}</span>
                      <span className="block text-xs text-muted-foreground">{o.description}</span>
                      {deja && (
                        <span className="mt-0.5 inline-flex items-center gap-1 text-xs text-success">
                          <Check size={12} aria-hidden="true" />
                          {t("Installé pour vous")}
                        </span>
                      )}
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
          {conseil && (
            <div className="mt-3 flex items-start gap-2 rounded-xl bg-muted px-3 py-2 text-sm">
              <Cpu size={15} className="mt-0.5 shrink-0 text-muted-foreground" aria-hidden="true" />
              <p className="text-muted-foreground">
                {conseil.installe
                  ? tf("Modèle conseillé pour cette machine : {0}, déjà installé. Vos textes restent sur cette machine.", conseil.label)
                  : tf("Modèle conseillé pour cette machine : {0} (environ {1} Go). Il garde vos textes sur cette machine ; installez-le depuis Modèles quand vous voulez.", conseil.label, conseil.downloadGb.toLocaleString(locale()))}{" "}
                {!conseil.installe && (
                  <Link to="/modeles" className="font-medium text-foreground underline underline-offset-2">
                    {t("Ouvrir Modèles")}
                  </Link>
                )}
              </p>
            </div>
          )}
          {message && <InfoBox tone={message.ton} className="mt-3">{message.texte}</InfoBox>}
          <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
            <Button variant="ghost" size="sm" disabled={occupe} onClick={() => setChanger(true)}>
              {t("Changer de métier")}
            </Button>
            <Link to="/services/outils-metier" className="text-sm text-muted-foreground underline underline-offset-2 hover:text-foreground">
              {t("Voir le détail des outils")}
            </Link>
            <Button icon={Download} size="sm" disabled={occupe || coches.length === 0} onClick={() => void installer()}>
              {occupe ? t("Un instant…") : tf("Installer pour moi ({0})", coches.length)}
            </Button>
          </div>
        </>
      )}
    </section>
  );
}

export default ChoixMetier;
