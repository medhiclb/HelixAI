import { useEffect, useRef, useState } from "react";
import { Building2, ExternalLink, Loader2, LogIn } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Field, Input } from "@/components/ui/Field";
import { InfoBox } from "@/components/ui/InfoBox";
import { appelerEntreprise, type PortesEntreprise, type ReponseEntreprise } from "@/lib/connexionEntreprise";
import { t, tf } from "@/lib/i18n";

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

/**
 * Un tour par le navigateur : ouvrir la page du fournisseur, attendre, recevoir
 * la réponse ici. La séance n'arrive que dans cette fenêtre. Quand l'instance ne
 * peut pas savoir que le navigateur est bien celui de cette personne, elle y
 * affiche un code à recopier ici.
 */
export function TourEntreprise({ chemin, corps, plus, libelle, neuf, block, variant = "secondary", disabled, surReponse }: {
  chemin: "commencer" | "relier" | "confirmer" | "essayer";
  corps?: Record<string, unknown>;
  /** Joint à la dernière étape : nom du poste, « rester connecté ». */
  plus?: Record<string, unknown>;
  libelle: string;
  neuf?: boolean;
  block?: boolean;
  variant?: "primary" | "secondary";
  disabled?: boolean;
  /** La réponse finale, bonne ou mauvaise. */
  surReponse: (r: ReponseEntreprise) => void;
}) {
  const [tour, setTour] = useState<{ demande: string; url: string } | null>(null);
  const [codeDemande, setCodeDemande] = useState(false);
  const [code, setCode] = useState("");
  const [faux, setFaux] = useState(false);
  const [occupe, setOccupe] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const finir = useRef(surReponse);
  finir.current = surReponse;
  const joint = useRef(plus);
  joint.current = plus;

  const fermer = () => {
    setTour(null);
    setCodeDemande(false);
    setCode("");
    setFaux(false);
  };

  const lancer = async () => {
    setOccupe(true);
    setErreur(null);
    try {
      const r = await appelerEntreprise(chemin, corps ?? {}, neuf);
      const url = r.corps.url;
      if (!r.ok || typeof url !== "string" || !url.startsWith("https://") || typeof r.corps.demande !== "string") throw new Error(r.corps.error?.message ?? t("L'instance n'a pas répondu."));
      setTour({ demande: r.corps.demande, url });
      window.open(url, "_blank", "noopener,noreferrer");
    } catch (err) {
      setErreur(message(err));
    } finally {
      setOccupe(false);
    }
  };

  const suivre = async (demande: string, saisi?: string): Promise<boolean> => {
    const r = await appelerEntreprise("suivre", { demande, ...joint.current, ...(saisi ? { code: saisi } : {}) }, neuf);
    if (r.ok && r.corps.etat === "attente") return false;
    if (r.ok && r.corps.etat === "code") {
      setCodeDemande(true);
      setFaux(r.corps.faux === true);
      return true;
    }
    fermer();
    if (!r.ok && !r.corps.defi) setErreur(r.corps.error?.message ?? null);
    finir.current(r);
    return true;
  };
  const suite = useRef(suivre);
  suite.current = suivre;

  useEffect(() => {
    if (!tour) return;
    let arret = false;
    let minuterie: ReturnType<typeof setTimeout>;
    const regarder = async () => {
      // Une coupure d'un instant n'annule pas la connexion : on redemande.
      const fini = await suite.current(tour.demande).catch(() => false);
      if (!arret && !fini) minuterie = setTimeout(() => void regarder(), 1500);
    };
    minuterie = setTimeout(() => void regarder(), 1500);
    return () => { arret = true; clearTimeout(minuterie); };
  }, [tour]);

  const valider = async () => {
    if (!tour || !code.trim()) return;
    setOccupe(true);
    try {
      await suivre(tour.demande, code.trim());
      setCode("");
    } catch (err) {
      setErreur(message(err));
    } finally {
      setOccupe(false);
    }
  };

  return (
    <div className="space-y-3">
      {!tour ? (
        <Button variant={variant} icon={occupe ? Loader2 : Building2} block={block} disabled={occupe || disabled} onClick={() => void lancer()}>{libelle}</Button>
      ) : codeDemande ? (
        <>
          <Field label={t("Code affiché dans votre navigateur")} error={faux ? t("Ce code ne correspond pas.") : undefined}>
            <Input value={code} autoFocus inputMode="numeric" autoComplete="one-time-code" maxLength={8} dir="ltr" onChange={(e) => setCode(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") void valider(); }} />
          </Field>
          <Button block={block} disabled={occupe || !code.trim()} onClick={() => void valider()}>{t("Continuer")}</Button>
        </>
      ) : (
        <InfoBox tone="muted" leading={<Loader2 size={15} className="animate-spin" />}>
          <p>{t("Terminez la connexion dans votre navigateur, puis revenez ici.")}</p>
          <a href={tour.url} target="_blank" rel="noopener noreferrer" className="mt-1 inline-flex items-center gap-1 text-foreground underline underline-offset-2">
            <ExternalLink size={13} strokeWidth={1.75} /> {t("La page ne s'est pas ouverte ?")}
          </a>
        </InfoBox>
      )}
      {tour && <Button variant="ghost" size="sm" block={block} onClick={fermer}>{t("Annuler")}</Button>}
      {erreur && <InfoBox tone="warning">{erreur}</InfoBox>}
    </div>
  );
}

/** Identifiant et mot de passe de l'annuaire. */
export function ChampsAnnuaire({ libelle, neuf, chemin = "annuaire", corps, disabled, surReponse }: {
  libelle: string;
  neuf?: boolean;
  chemin?: "annuaire" | "relier" | "essayer";
  corps?: Record<string, unknown>;
  disabled?: boolean;
  surReponse: (r: ReponseEntreprise) => void;
}) {
  const [identifiant, setIdentifiant] = useState("");
  const [motDePasse, setMotDePasse] = useState("");
  const [occupe, setOccupe] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const valider = async () => {
    if (disabled || occupe || !identifiant.trim() || !motDePasse) return;
    setOccupe(true);
    setErreur(null);
    try {
      const r = await appelerEntreprise(chemin, { ...corps, identifiant: identifiant.trim(), [chemin === "annuaire" ? "motDePasse" : "motDePasseEntreprise"]: motDePasse }, neuf);
      if (!r.ok && !r.corps.defi) setErreur(r.corps.error?.message ?? null);
      else setMotDePasse("");
      surReponse(r);
    } catch (err) {
      setErreur(message(err));
    } finally {
      setOccupe(false);
    }
  };
  return (
    <div className="space-y-4">
      <Field label={t("Identifiant d'entreprise")} hint={t("Le même que pour ouvrir votre poste ou votre messagerie.")}>
        <Input value={identifiant} autoFocus={chemin === "annuaire"} autoComplete="username" autoCapitalize="none" spellCheck={false} dir="ltr" onChange={(e) => setIdentifiant(e.target.value)} />
      </Field>
      <Field label={t("Mot de passe d'entreprise")}>
        <Input type="password" autoComplete="current-password" value={motDePasse} onChange={(e) => setMotDePasse(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") void valider(); }} />
      </Field>
      {erreur && <InfoBox tone="warning">{erreur}</InfoBox>}
      <Button icon={occupe ? Loader2 : LogIn} block={chemin === "annuaire"} disabled={disabled || occupe || !identifiant.trim() || !motDePasse} onClick={() => void valider()}>{libelle}</Button>
    </div>
  );
}

/** Les portes de l'écran de connexion : un bouton par fournisseur réglé. Rien, si rien n'est réglé. */
export function PorteEntreprise({ portes, plus, neuf, deplie = false, surReponse }: {
  portes: PortesEntreprise;
  plus?: Record<string, unknown>;
  neuf?: boolean;
  /** Le compte choisi est celui de l'entreprise : les champs sont ouverts d'emblée. */
  deplie?: boolean;
  surReponse: (r: ReponseEntreprise) => void;
}) {
  const [annuaire, setAnnuaire] = useState(deplie && !portes.oidc);
  const [attente, setAttente] = useState<string | null>(null);
  const recevoir = (r: ReponseEntreprise) => {
    setAttente(r.ok && r.corps.etat === "demande" ? String(r.corps.message ?? "") : null);
    if (r.corps.etat !== "demande") surReponse(r);
  };
  if (attente) return <InfoBox leading={<Building2 size={15} strokeWidth={1.75} />}>{attente}</InfoBox>;
  return (
    <div className="space-y-3">
      {portes.oidc && !annuaire && <TourEntreprise chemin="commencer" plus={plus} neuf={neuf} block libelle={tf("Se connecter avec {0}", portes.oidc.nom)} surReponse={recevoir} />}
      {portes.annuaire && (annuaire
        ? <ChampsAnnuaire neuf={neuf} corps={plus} libelle={tf("Se connecter avec {0}", portes.annuaire.nom)} surReponse={recevoir} />
        : <Button variant="secondary" icon={Building2} block onClick={() => setAnnuaire(true)}>{tf("Se connecter avec {0}", portes.annuaire.nom)}</Button>)}
    </div>
  );
}
