import { useCallback, useEffect, useState, type ReactNode } from "react";
import { CheckCircle2, Loader2, Plus, Trash2 } from "lucide-react";
import { ChampsAnnuaire, TourEntreprise } from "@/components/PorteEntreprise";
import { Card } from "@/components/settings/SettingsShell";
import { ACopier } from "@/components/ui/ACopier";
import { Button } from "@/components/ui/Button";
import { Field, Input, Textarea } from "@/components/ui/Field";
import { IconButton } from "@/components/ui/IconButton";
import { InfoBox } from "@/components/ui/InfoBox";
import { Select } from "@/components/ui/Select";
import { demanderEntreprise, type AnnuaireVu, type BilanEssai, type ModeEntreprise, type MonLien, type OidcVu, type ReglagesEntreprise, type ReponseEntreprise } from "@/lib/connexionEntreprise";
import { formaterDateHeure } from "@/lib/formats";
import { t, tf } from "@/lib/i18n";
import { suisAdministrateur } from "@/lib/invitations";
import { allAccounts } from "@/lib/store/accounts";

/**
 * Réglages, Connexion d'entreprise (24/12/2026, gateway/src/connexionEntreprise.ts).
 *
 * L'ordre de l'écran est celui du travail : régler, essayer, ouvrir. La porte ne
 * s'ouvre qu'après un essai réussi, parce qu'un réglage faux ne se voit sinon
 * que le lendemain matin, quand tout le bureau se connecte.
 */
const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

interface Preuve { motDePasse: string; code: string }
const SANS_PREUVE: Preuve = { motDePasse: "", code: "" };
const corpsPreuve = (p: Preuve) => ({ motDePasse: p.motDePasse, ...(p.code.trim() ? { code: p.code.trim() } : {}) });

function Identite({ preuve, onChange }: { preuve: Preuve; onChange: (p: Preuve) => void }) {
  return (
    <div className="flex flex-wrap gap-4">
      <Field label={t("Votre mot de passe")} className="min-w-52 flex-1">
        <Input type="password" autoComplete="current-password" value={preuve.motDePasse} onChange={(e) => onChange({ ...preuve, motDePasse: e.target.value })} />
      </Field>
      <Field label={t("Code de vérification (si la double authentification est active)")} className="min-w-52 flex-1">
        <Input inputMode="numeric" autoComplete="one-time-code" value={preuve.code} onChange={(e) => onChange({ ...preuve, code: e.target.value })} />
      </Field>
    </div>
  );
}

export function ConnexionEntreprise() {
  const [admin, setAdmin] = useState<boolean | null>(null);
  const [etat, setEtat] = useState<ReglagesEntreprise | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const charger = useCallback(async () => {
    try {
      setEtat(await demanderEntreprise<ReglagesEntreprise>("reglages"));
      setErreur(null);
    } catch (err) {
      setErreur(message(err));
    }
  }, []);
  useEffect(() => {
    void suisAdministrateur().then((oui) => {
      setAdmin(oui);
      if (oui) void charger();
    });
  }, [charger]);

  if (admin === false) return <InfoBox tone="muted">{t("Seul l'administrateur de l'instance règle la connexion avec le compte de l'entreprise.")}</InfoBox>;
  if (!etat) return erreur ? <InfoBox tone="warning">{erreur}</InfoBox> : <Loader2 size={18} className="animate-spin text-muted-foreground" aria-label={t("Chargement")} />;
  return (
    <div className="space-y-5">
      <InfoBox tone="muted">{t("Votre propre compte garde son mot de passe : si le service de l'entreprise tombe en panne, vous entrez toujours.")}</InfoBox>
      {!etat.chiffrement && <InfoBox tone="warning">{t("Le chiffrement des données n'est pas actif sur cette machine : ce réglage ne peut pas être enregistré.")}</InfoBox>}
      {erreur && <InfoBox tone="warning">{erreur}</InfoBox>}
      {etat.demandes.length > 0 && <Demandes etat={etat} surEtat={setEtat} />}
      <Porte mode="oidc" titre={t("Microsoft, Google ou un autre service")} desc={t("Un bouton sur l'écran de connexion mène à la page habituelle de votre entreprise.")} etat={etat} surEtat={setEtat} charger={charger} />
      <Porte mode="annuaire" titre={t("Annuaire de l'entreprise")} desc={t("Active Directory ou LDAP : vos collègues tapent leur identifiant et leur mot de passe habituels.")} etat={etat} surEtat={setEtat} charger={charger} />
      {etat.comptes.length > 0 && <Comptes etat={etat} surEtat={setEtat} />}
    </div>
  );
}

/* --------------------------------- une porte -------------------------------- */

function Porte({ mode, titre, desc, etat, surEtat, charger }: { mode: ModeEntreprise; titre: string; desc: string; etat: ReglagesEntreprise; surEtat: (e: ReglagesEntreprise) => void; charger: () => Promise<void> }) {
  const r = etat[mode];
  const [vue, setVue] = useState<"resume" | "regler" | "ouvrir">("resume");
  const [preuve, setPreuve] = useState(SANS_PREUVE);
  const [bilan, setBilan] = useState<BilanEssai | null>(null);
  const [occupe, setOccupe] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);

  const envoyer = async (sous: string, corps: Record<string, unknown>) => {
    setOccupe(true);
    setErreur(null);
    try {
      surEtat(await demanderEntreprise<ReglagesEntreprise>(sous, { mode, ...corps, ...corpsPreuve(preuve) }));
      setPreuve(SANS_PREUVE);
      setVue("resume");
      setBilan(null);
    } catch (err) {
      setErreur(message(err));
    } finally {
      setOccupe(false);
    }
  };
  const essaye = (rep: ReponseEntreprise) => {
    if (!rep.ok) return;
    setBilan(rep.corps as unknown as BilanEssai);
    void charger();
  };

  return (
    <Card>
      <h3 className="text-lg font-semibold text-foreground">{titre}</h3>
      <p className="mt-1 text-sm text-muted-foreground">{desc}</p>
      {erreur && <InfoBox tone="warning" className="mt-3">{erreur}</InfoBox>}
      {vue === "regler" ? (
        <div className="mt-4 space-y-4">
          {mode === "oidc"
            ? <FormulaireOidc etat={etat} pied={(corps) => <Pied occupe={occupe} preuve={preuve} surPreuve={setPreuve} annuler={() => setVue("resume")} valider={() => void envoyer("regler", corps)} />} />
            : <FormulaireAnnuaire etat={etat} pied={(corps) => <Pied occupe={occupe} preuve={preuve} surPreuve={setPreuve} annuler={() => setVue("resume")} valider={() => void envoyer("regler", corps)} />} />}
        </div>
      ) : !r ? (
        <Button variant="secondary" className="mt-4" disabled={!etat.chiffrement} onClick={() => setVue("regler")}>{t("Régler")}</Button>
      ) : (
        <div className="mt-4 space-y-4">
          <p className="flex items-center gap-2 text-sm text-foreground">
            {r.active && <CheckCircle2 size={16} strokeWidth={1.75} className="shrink-0 text-success" />}
            {r.active ? tf("Ouverte : « Se connecter avec {0} » est sur l'écran de connexion.", r.nom) : r.essaye ? tf("{0} : l'essai a réussi. Il reste à ouvrir.", r.nom) : tf("{0} : essayez avec votre propre compte d'entreprise avant d'ouvrir.", r.nom)}
          </p>
          {bilan && <Bilan bilan={bilan} />}
          {vue === "ouvrir" ? (
            <Pied occupe={occupe} preuve={preuve} surPreuve={setPreuve} annuler={() => setVue("resume")} libelle={r.active ? t("Fermer cette connexion") : t("Ouvrir à tous")} valider={() => void envoyer("activer", { active: !r.active })} />
          ) : (
            <>
              {mode === "annuaire" && !r.essaye && <ChampsAnnuaire chemin="essayer" corps={{ mode }} libelle={t("Essayer")} surReponse={essaye} />}
              <div className="flex flex-wrap items-start gap-2">
                {mode === "oidc" && <TourEntreprise chemin="essayer" corps={{ mode }} variant={r.essaye ? "secondary" : "primary"} libelle={t("Essayer")} surReponse={essaye} />}
                {(r.active || r.essaye) && <Button variant={r.active ? "secondary" : "primary"} onClick={() => setVue("ouvrir")}>{r.active ? t("Fermer cette connexion") : t("Ouvrir à tous")}</Button>}
                <Button variant="secondary" onClick={() => setVue("regler")}>{t("Modifier")}</Button>
              </div>
            </>
          )}
        </div>
      )}
    </Card>
  );
}

function Pied({ occupe, preuve, surPreuve, annuler, valider, libelle }: { occupe: boolean; preuve: Preuve; surPreuve: (p: Preuve) => void; annuler: () => void; valider: () => void; libelle?: string }) {
  return (
    <div className="space-y-4 border-t border-border pt-4">
      <Identite preuve={preuve} onChange={surPreuve} />
      <div className="flex gap-2">
        <Button icon={occupe ? Loader2 : undefined} disabled={occupe || !preuve.motDePasse} onClick={valider}>{libelle ?? t("Enregistrer")}</Button>
        <Button variant="ghost" onClick={annuler}>{t("Annuler")}</Button>
      </div>
    </div>
  );
}

function Bilan({ bilan }: { bilan: BilanEssai }) {
  const { identite: i, exclu } = bilan;
  return (
    <InfoBox tone={exclu ? "warning" : "info"}>
      <p>{tf("Essai réussi : {0}, {1}.", i.nom || t("sans nom"), i.email || t("sans adresse"))}</p>
      {exclu && <p className="mt-1">{tf("Mais ce compte ne pourrait pas entrer. {0}", exclu)}</p>}
      <p className="mt-1">{i.groupes === null ? t("Ses groupes ne sont pas transmis.") : i.groupes.length === 0 ? t("Ce compte n'est dans aucun groupe.") : t("Ses groupes, à copier plus bas si vous en avez besoin :")}</p>
      {i.groupes && i.groupes.length > 0 && <ul className="mt-1 max-h-40 space-y-0.5 overflow-y-auto" dir="ltr">{i.groupes.map((g) => <li key={g} className="font-mono text-xs">{g}</li>)}</ul>}
    </InfoBox>
  );
}

/* -------------------------------- formulaires ------------------------------- */

interface Entree { entree: "demande" | "auto"; groupeRequis: string; correspondances: { distant: string; groupe: string }[]; duree: string }
const entreeDe = (r: OidcVu | AnnuaireVu | null, etat: ReglagesEntreprise): Entree => ({ entree: r?.entree ?? "demande", groupeRequis: r?.groupeRequis ?? "", correspondances: r?.correspondances ?? [], duree: String(etat.duree) });

/** Qui entre, et ce qui l'attend : la même partie pour les deux portes. */
function QuiEntre({ valeur, onChange, etat, exemple }: { valeur: Entree; onChange: (v: Entree) => void; etat: ReglagesEntreprise; exemple: string }) {
  const lignes = valeur.correspondances;
  const poser = (n: number, plus: Partial<{ distant: string; groupe: string }>) => onChange({ ...valeur, correspondances: lignes.map((l, i) => (i === n ? { ...l, ...plus } : l)) });
  return (
    <>
      <Field label={t("À la première connexion d'un collègue")}>
        <Select value={valeur.entree} onChange={(v) => onChange({ ...valeur, entree: v === "auto" ? "auto" : "demande" })} options={[
          { value: "demande", label: t("Vous acceptez sa demande") },
          { value: "auto", label: t("Son compte s'ouvre tout seul"), detail: t("Jamais comme administrateur.") },
        ]} />
      </Field>
      <Field label={t("Seulement les membres de ce groupe (facultatif)")} hint={t("L'essai affiche les groupes de votre compte, écrits comme il faut.")}>
        <Input dir="ltr" placeholder={exemple} value={valeur.groupeRequis} onChange={(e) => onChange({ ...valeur, groupeRequis: e.target.value })} />
      </Field>
      {etat.groupes.length > 0 && (
        <div className="space-y-2">
          <p className="text-sm font-medium text-foreground">{t("Placer dans vos groupes d'ici (facultatif)")}</p>
          <p className="text-xs text-muted-foreground">{t("Relu à chaque connexion : qui quitte le groupe de l'entreprise quitte aussi celui d'ici.")}</p>
          {lignes.map((l, n) => (
            <div key={n} className="flex items-center gap-2">
              <Input dir="ltr" aria-label={t("Groupe de l'entreprise")} placeholder={exemple} value={l.distant} onChange={(e) => poser(n, { distant: e.target.value })} />
              <Select className="w-48 shrink-0" value={l.groupe} onChange={(groupe) => poser(n, { groupe })} options={etat.groupes.map((g) => ({ value: g.id, label: g.nom }))} />
              <IconButton icon={Trash2} label={t("Retirer")} onClick={() => onChange({ ...valeur, correspondances: lignes.filter((_, i) => i !== n) })} />
            </div>
          ))}
          <Button size="sm" variant="secondary" icon={Plus} onClick={() => onChange({ ...valeur, correspondances: [...lignes, { distant: "", groupe: etat.groupes[0]!.id }] })}>{t("Ajouter un groupe")}</Button>
        </div>
      )}
      <Field label={t("Redemander la connexion au bout de")} hint={t("Une personne partie de l'entreprise ne garde pas l'accès au-delà.")}>
        <Select value={valeur.duree} onChange={(duree) => onChange({ ...valeur, duree })} options={[{ value: "12", label: t("12 heures") }, { value: "24", label: t("24 heures") }, { value: "168", label: t("7 jours") }]} />
      </Field>
    </>
  );
}

function Autorite({ valeur, onChange }: { valeur: string; onChange: (v: string) => void }) {
  return (
    <Field label={t("Certificat de l'autorité interne (facultatif)")} hint={t("À coller seulement si votre entreprise signe elle-même ses certificats.")}>
      <Textarea rows={3} dir="ltr" className="font-mono text-xs" placeholder="-----BEGIN CERTIFICATE-----" value={valeur} onChange={(e) => onChange(e.target.value)} />
    </Field>
  );
}

function Etapes({ etapes }: { etapes: string[] }) {
  return <ol className="list-decimal space-y-1 ps-5 text-sm text-muted-foreground">{etapes.map((e) => <li key={e}>{e}</li>)}</ol>;
}

function FormulaireOidc({ etat, pied }: { etat: ReglagesEntreprise; pied: (corps: Record<string, unknown>) => ReactNode }) {
  const r = etat.oidc;
  const [genre, setGenre] = useState<OidcVu["genre"]>(r?.genre ?? "microsoft");
  const [nom, setNom] = useState(r?.nom ?? "Microsoft");
  const [tenant, setTenant] = useState(r?.tenant ?? "");
  const [emetteur, setEmetteur] = useState(r?.genre === "autre" ? r.emetteur : "");
  const [clientId, setClientId] = useState(r?.clientId ?? "");
  const [clientSecret, setClientSecret] = useState("");
  const [domaines, setDomaines] = useState(r?.domaines.join(", ") ?? "");
  const [autorite, setAutorite] = useState(r?.autorite ?? "");
  const [adresse, setAdresse] = useState(r?.adresse ?? "");
  const [entree, setEntree] = useState(() => entreeDe(r, etat));
  const choisir = (g: string) => {
    setGenre(g as OidcVu["genre"]);
    if (["Microsoft", "Google", ""].includes(nom)) setNom(g === "microsoft" ? "Microsoft" : g === "google" ? "Google" : "");
  };
  const retours = adresse.trim() ? [...new Set([...etat.retours.filter((x) => x.startsWith("http://localhost")), `${adresse.trim().replace(/\/+$/, "")}/helix/entreprise/retour`])] : etat.retours;
  return (
    <>
      <Field label={t("Service")}>
        <Select value={genre} onChange={choisir} options={[{ value: "microsoft", label: "Microsoft (Entra ID)" }, { value: "google", label: "Google Workspace" }, { value: "autre", label: t("Autre : Keycloak, Authentik...") }]} />
      </Field>
      <Etapes etapes={genre === "microsoft" ? [
        t("Dans le centre d'administration Microsoft Entra, ouvrez « Inscriptions d'applications », puis « Nouvelle inscription »."),
        t("Choisissez les comptes de cet annuaire uniquement, puis collez l'adresse de retour ci-dessous, de type « Web »."),
        t("Recopiez ici l'ID d'application et l'ID de l'annuaire, affichés sur la page de l'application."),
        t("Dans « Certificats et secrets », créez un secret et copiez sa valeur."),
      ] : genre === "google" ? [
        t("Dans la console Google Cloud, ouvrez « Google Auth Platform » et choisissez une audience interne."),
        t("Dans « Clients », créez un client de type « Application Web » et collez l'adresse de retour ci-dessous dans les URI de redirection autorisés."),
        t("Recopiez ici l'ID client et le code secret."),
      ] : [
        t("Chez votre fournisseur, créez un client OpenID Connect avec un secret et le code d'autorisation."),
        t("Collez-y l'adresse de retour ci-dessous."),
      ]} />
      <div className="space-y-2">
        <p className="text-sm font-medium text-foreground">{t("Adresse de retour")}</p>
        {retours.map((x) => <ACopier key={x} valeur={x} libelle={t("l'adresse de retour")} />)}
        {retours.length > 1 && <p className="text-xs text-muted-foreground">{t("Collez les deux : la première sert sur l'ordinateur de l'instance, la seconde aux autres postes.")}</p>}
      </div>
      <Field label={t("Nom sur le bouton")}><Input maxLength={40} value={nom} onChange={(e) => setNom(e.target.value)} /></Field>
      {genre === "microsoft" && <Field label={t("ID de l'annuaire (locataire)")}><Input dir="ltr" spellCheck={false} placeholder="00000000-0000-0000-0000-000000000000" value={tenant} onChange={(e) => setTenant(e.target.value)} /></Field>}
      {genre === "autre" && <Field label={t("Adresse du fournisseur")}><Input dir="ltr" spellCheck={false} placeholder="https://connexion.mon-entreprise.fr/realms/equipe" value={emetteur} onChange={(e) => setEmetteur(e.target.value)} /></Field>}
      <Field label={t("ID de l'application (client)")}><Input dir="ltr" spellCheck={false} value={clientId} onChange={(e) => setClientId(e.target.value)} /></Field>
      <Field label={t("Secret")} hint={r?.secretPose ? t("Un secret est enregistré. Laissez vide pour le garder.") : undefined}>
        <Input type="password" autoComplete="off" dir="ltr" value={clientSecret} onChange={(e) => setClientSecret(e.target.value)} />
      </Field>
      {genre !== "microsoft" && (
        <Field label={genre === "google" ? t("Domaine de votre organisation") : t("Domaines acceptés (facultatif)")} hint={t("Ce qui suit le @ dans vos adresses. Plusieurs : séparez-les par une virgule.")}>
          <Input dir="ltr" spellCheck={false} placeholder="mon-entreprise.fr" value={domaines} onChange={(e) => setDomaines(e.target.value)} />
        </Field>
      )}
      <QuiEntre valeur={entree} onChange={setEntree} etat={etat} exemple={genre === "microsoft" ? "00000000-0000-0000-0000-000000000000" : "equipe"} />
      <Field label={t("Adresse https de l'instance (facultatif)")} hint={t("Seulement si vos collègues passent par une adresse publique, derrière un serveur frontal.")}>
        <Input dir="ltr" spellCheck={false} placeholder="https://helix.mon-entreprise.fr" value={adresse} onChange={(e) => setAdresse(e.target.value)} />
      </Field>
      {genre === "autre" && <Autorite valeur={autorite} onChange={setAutorite} />}
      {pied({ genre, nom, tenant, emetteur, clientId, clientSecret, domaines, autorite, adresse, ...entree, duree: Number(entree.duree), correspondances: entree.correspondances.filter((c) => c.distant.trim()) })}
    </>
  );
}

function FormulaireAnnuaire({ etat, pied }: { etat: ReglagesEntreprise; pied: (corps: Record<string, unknown>) => ReactNode }) {
  const r = etat.annuaire;
  const [genre, setGenre] = useState<AnnuaireVu["genre"]>(r?.genre ?? "ad");
  const [nom, setNom] = useState(r?.nom ?? "");
  const [hote, setHote] = useState(r?.hote ?? "");
  const [port, setPort] = useState(r ? String(r.port) : "");
  const [securite, setSecurite] = useState<AnnuaireVu["securite"]>(r?.securite ?? "ldaps");
  const [compteDn, setCompteDn] = useState(r?.compteDn ?? "");
  const [compteMotDePasse, setCompteMotDePasse] = useState("");
  const [base, setBase] = useState(r?.base ?? "");
  const [filtre, setFiltre] = useState(r?.filtre ?? etat.filtres.ad);
  const [autorite, setAutorite] = useState(r?.autorite ?? "");
  const [entree, setEntree] = useState(() => entreeDe(r, etat));
  const choisir = (g: string) => {
    setGenre(g as AnnuaireVu["genre"]);
    // Le filtre proposé suit le type d'annuaire ; un filtre écrit à la main reste.
    if ((Object.values(etat.filtres) as string[]).includes(filtre)) setFiltre(etat.filtres[g as AnnuaireVu["genre"]]);
  };
  return (
    <>
      <div className="flex flex-wrap gap-4">
        <Field label={t("Type d'annuaire")} className="min-w-52 flex-1"><Select value={genre} onChange={choisir} options={[{ value: "ad", label: "Active Directory" }, { value: "ldap", label: "LDAP" }]} /></Field>
        <Field label={t("Nom sur le bouton")} className="min-w-52 flex-1"><Input maxLength={40} placeholder={t("Mon entreprise")} value={nom} onChange={(e) => setNom(e.target.value)} /></Field>
      </div>
      <div className="flex flex-wrap gap-4">
        <Field label={t("Serveur")} className="min-w-52 flex-1"><Input dir="ltr" spellCheck={false} placeholder="annuaire.mon-entreprise.fr" value={hote} onChange={(e) => setHote(e.target.value)} /></Field>
        <Field label={t("Chiffrement")} className="w-44"><Select value={securite} onChange={(v) => setSecurite(v === "starttls" ? "starttls" : "ldaps")} options={[{ value: "ldaps", label: "LDAPS" }, { value: "starttls", label: "StartTLS" }]} /></Field>
        <Field label={t("Port")} className="w-24"><Input dir="ltr" inputMode="numeric" placeholder={securite === "ldaps" ? "636" : "389"} value={port} onChange={(e) => setPort(e.target.value)} /></Field>
      </div>
      <Field label={t("Base de recherche")} hint={t("La branche de l'annuaire où sont vos collègues.")}><Input dir="ltr" spellCheck={false} placeholder="dc=mon-entreprise,dc=fr" value={base} onChange={(e) => setBase(e.target.value)} /></Field>
      <Field label={t("Compte de lecture")} hint={t("Un compte qui sait seulement lire l'annuaire, pas celui d'un administrateur.")}><Input dir="ltr" spellCheck={false} autoComplete="off" placeholder="cn=lecture,dc=mon-entreprise,dc=fr" value={compteDn} onChange={(e) => setCompteDn(e.target.value)} /></Field>
      <Field label={t("Mot de passe du compte de lecture")} hint={r?.secretPose ? t("Un secret est enregistré. Laissez vide pour le garder.") : undefined}><Input type="password" autoComplete="off" value={compteMotDePasse} onChange={(e) => setCompteMotDePasse(e.target.value)} /></Field>
      <QuiEntre valeur={entree} onChange={setEntree} etat={etat} exemple="cn=equipe,ou=groupes,dc=mon-entreprise,dc=fr" />
      <Field label={t("Filtre de recherche")} hint={t("À laisser tel quel dans la plupart des cas.")}><Textarea rows={3} dir="ltr" spellCheck={false} className="font-mono text-xs" value={filtre} onChange={(e) => setFiltre(e.target.value)} /></Field>
      <Autorite valeur={autorite} onChange={setAutorite} />
      {pied({ genre, nom, hote, port, securite, compteDn, compteMotDePasse, base, filtre, autorite, ...entree, duree: Number(entree.duree), correspondances: entree.correspondances.filter((c) => c.distant.trim()) })}
    </>
  );
}

/* ----------------------------- demandes et comptes ---------------------------- */

function Demandes({ etat, surEtat }: { etat: ReglagesEntreprise; surEtat: (e: ReglagesEntreprise) => void }) {
  const [rattacher, setRattacher] = useState<string | null>(null);
  const [compte, setCompte] = useState("");
  const [preuve, setPreuve] = useState(SANS_PREUVE);
  const [occupe, setOccupe] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const relies = new Set(etat.comptes.map((c) => c.id));
  const libres = allAccounts().filter((a) => !relies.has(a.id));
  const traiter = async (corps: Record<string, unknown>) => {
    setOccupe(true);
    setErreur(null);
    try {
      surEtat(await demanderEntreprise<ReglagesEntreprise>("demandes", corps));
      setRattacher(null);
      setPreuve(SANS_PREUVE);
    } catch (err) {
      setErreur(message(err));
    } finally {
      setOccupe(false);
    }
  };
  return (
    <Card>
      <h3 className="text-lg font-semibold text-foreground">{t("Demandes d'accès")}</h3>
      {erreur && <InfoBox tone="warning" className="mt-3">{erreur}</InfoBox>}
      <ul className="mt-3 divide-y divide-border">
        {etat.demandes.map((d) => (
          <li key={d.id} className="space-y-3 py-3">
            <div>
              <p className="text-sm font-medium text-foreground">{d.nom || d.email}</p>
              <p className="text-xs text-muted-foreground">{tf("{0}, le {1}", d.email || t("sans adresse"), formaterDateHeure(new Date(d.le)))}</p>
            </div>
            {rattacher === d.id ? (
              <div className="space-y-4">
                <Field label={t("Compte existant")} hint={t("Cette personne ouvrira ce compte et tout ce qu'il contient : soyez sûr que c'est bien le sien.")}>
                  <Select value={compte} onChange={setCompte} placeholder={t("Choisir")} options={libres.map((a) => ({ value: a.id, label: a.fullName, detail: a.email }))} />
                </Field>
                <Identite preuve={preuve} onChange={setPreuve} />
                <div className="flex gap-2">
                  <Button size="sm" disabled={occupe || !compte || !preuve.motDePasse} onClick={() => void traiter({ id: d.id, accepter: true, compte, ...corpsPreuve(preuve) })}>{t("Relier")}</Button>
                  <Button size="sm" variant="ghost" onClick={() => setRattacher(null)}>{t("Annuler")}</Button>
                </div>
              </div>
            ) : (
              <div className="flex flex-wrap gap-2">
                <Button size="sm" disabled={occupe} onClick={() => void traiter({ id: d.id, accepter: true })}>{t("Créer son compte")}</Button>
                <Button size="sm" variant="secondary" disabled={occupe} onClick={() => { setRattacher(d.id); setCompte(""); }}>{t("Relier à un compte existant")}</Button>
                <Button size="sm" variant="ghost" disabled={occupe} onClick={() => void traiter({ id: d.id, accepter: false })}>{t("Refuser")}</Button>
              </div>
            )}
          </li>
        ))}
      </ul>
    </Card>
  );
}

function Comptes({ etat, surEtat }: { etat: ReglagesEntreprise; surEtat: (e: ReglagesEntreprise) => void }) {
  const [erreur, setErreur] = useState<string | null>(null);
  const regler = async (compte: string, ferme: boolean) => {
    setErreur(null);
    try {
      surEtat(await demanderEntreprise<ReglagesEntreprise>("acces", { compte, ferme }));
    } catch (err) {
      setErreur(message(err));
    }
  };
  return (
    <Card>
      <h3 className="text-lg font-semibold text-foreground">{t("Comptes reliés")}</h3>
      <p className="mt-1 text-sm text-muted-foreground">{t("Fermer un accès déconnecte la personne partout, tout de suite. Ses données restent.")}</p>
      {erreur && <InfoBox tone="warning" className="mt-3">{erreur}</InfoBox>}
      <ul className="mt-3 divide-y divide-border">
        {etat.comptes.map((c) => (
          <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
            <div className="min-w-0">
              <p className="truncate text-sm font-medium text-foreground">{c.nom}</p>
              <p className="truncate text-xs text-muted-foreground">
                {c.ferme === "annuaire" ? t("Accès fermé : absent de l'annuaire.") : c.ferme ? t("Accès fermé.") : tf("{0}, confirmé le {1}", c.email, formaterDateHeure(new Date(c.verifieLe)))}
              </p>
            </div>
            <Button size="sm" variant="secondary" onClick={() => void regler(c.id, !c.ferme)}>{c.ferme ? t("Rouvrir l'accès") : t("Fermer l'accès")}</Button>
          </li>
        ))}
      </ul>
    </Card>
  );
}

/* ------------------------- Réglages, Sécurité : mon compte ------------------------- */

/** `undefined` : pas encore lu ; `null` : rien de réglé sur l'instance, donc rien à montrer. */
export function useMonLien(): { moi: MonLien | null | undefined; charger: () => Promise<void> } {
  const [moi, setMoi] = useState<MonLien | null | undefined>(undefined);
  const charger = useCallback(async () => {
    const m = await demanderEntreprise<MonLien>("moi").catch(() => null);
    setMoi(m && (m.lien || m.oidc || m.annuaire) ? m : null);
  }, []);
  useEffect(() => void charger(), [charger]);
  return { moi, charger };
}

export function MonCompteEntreprise({ moi, charger }: { moi: MonLien; charger: () => Promise<void> }) {
  const [preuve, setPreuve] = useState(SANS_PREUVE);
  const [ouvert, setOuvert] = useState(false);
  const [code, setCode] = useState<{ code: string; expire: string } | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const relie = (r: ReponseEntreprise) => {
    if (!r.ok) return;
    setPreuve(SANS_PREUVE);
    setOuvert(false);
    void charger();
  };
  const delier = async () => {
    setErreur(null);
    try {
      await demanderEntreprise("delier", corpsPreuve(preuve));
      relie({ ok: true, corps: {} });
    } catch (err) {
      setErreur(message(err));
    }
  };
  if (moi.lien?.seule) {
    return (
      <Card className="space-y-3">
        <p className="text-sm text-foreground">{tf("Vous vous connectez avec {0}. La connexion est redemandée au bout de {1} heures.", moi.lien.nom, moi.duree)}</p>
        {moi.lien.mode === "annuaire" ? (
          <p className="text-sm text-muted-foreground">{t("Quand un écran demande votre mot de passe, donnez celui de l'entreprise.")}</p>
        ) : code ? (
          <>
            <ACopier valeur={code.code} libelle={t("le code de confirmation")} />
            <p className="text-xs text-muted-foreground">{t("Il sert une fois, pendant cinq minutes, partout où un écran demande votre mot de passe.")}</p>
          </>
        ) : (
          <>
            <p className="text-sm text-muted-foreground">{t("Quand un écran demande votre mot de passe, prenez un code ici et collez-le à la place.")}</p>
            <TourEntreprise chemin="confirmer" libelle={t("Obtenir un code de confirmation")} surReponse={(r) => { if (r.ok) setCode(r.corps as unknown as { code: string; expire: string }); }} />
          </>
        )}
      </Card>
    );
  }
  return (
    <Card className="space-y-4">
      <p className="text-sm text-foreground">{moi.lien ? tf("Relié à {0}. Votre mot de passe d'ici marche toujours.", moi.lien.nom) : t("Reliez ce compte à celui de l'entreprise pour ne plus taper de mot de passe ici.")}</p>
      {erreur && <InfoBox tone="warning">{erreur}</InfoBox>}
      {!ouvert ? (
        <Button variant="secondary" onClick={() => setOuvert(true)}>{moi.lien ? t("Ne plus relier") : t("Relier mon compte d'entreprise")}</Button>
      ) : (
        <>
          <Identite preuve={preuve} onChange={setPreuve} />
          {moi.lien ? (
            <Button variant="secondary" disabled={!preuve.motDePasse} onClick={() => void delier()}>{t("Ne plus relier")}</Button>
          ) : (
            <>
              {moi.oidc && <TourEntreprise chemin="relier" corps={{ mode: "oidc", ...corpsPreuve(preuve) }} disabled={!preuve.motDePasse} libelle={tf("Relier à {0}", moi.oidc.nom)} surReponse={relie} />}
              {moi.annuaire && <ChampsAnnuaire chemin="relier" corps={{ mode: "annuaire", ...corpsPreuve(preuve) }} disabled={!preuve.motDePasse} libelle={tf("Relier à {0}", moi.annuaire.nom)} surReponse={relie} />}
            </>
          )}
          <Button variant="ghost" size="sm" onClick={() => setOuvert(false)}>{t("Annuler")}</Button>
        </>
      )}
    </Card>
  );
}
