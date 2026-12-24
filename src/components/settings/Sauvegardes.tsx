import { useCallback, useEffect, useState, type ReactNode } from "react";
import { CheckCircle2, FolderOpen, Loader2, RotateCcw, Save, ShieldAlert } from "lucide-react";
import { Card } from "@/components/settings/SettingsShell";
import { ACopier } from "@/components/ui/ACopier";
import { Button } from "@/components/ui/Button";
import { Field, Input } from "@/components/ui/Field";
import { InfoBox } from "@/components/ui/InfoBox";
import { Switch } from "@/components/ui/Switch";
import { selecteurDossier } from "@/lib/emplacementModeles";
import { formaterDateHeure } from "@/lib/formats";
import { t, taille, tf } from "@/lib/i18n";
import { suisAdministrateur } from "@/lib/invitations";
import {
  lancerSauvegarde, lireSauvegarde, listerSauvegardes, oublierRestauration, phraseAuHasard, reglerSauvegarde, restaurerSauvegarde,
  type EtatSauvegarde, type SauvegardeTrouvee,
} from "@/lib/sauvegardes";

/**
 * Réglages, Sauvegardes (24/12/2026, gateway/src/sauvegarde.ts).
 *
 * L'écran dit d'abord où l'on en est : la dernière réussite, le dernier échec.
 * Une sauvegarde qui échoue sans bruit pendant des mois est pire que pas de
 * sauvegarde du tout.
 */
const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

export function Sauvegardes() {
  const [admin, setAdmin] = useState<boolean | null>(null);
  const [etat, setEtat] = useState<EtatSauvegarde | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);

  const charger = useCallback(async () => {
    try {
      setEtat(await lireSauvegarde());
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

  const enCours = etat?.enCours === true;
  useEffect(() => {
    if (!enCours) return;
    const minuterie = setInterval(() => void charger(), 1500);
    return () => clearInterval(minuterie);
  }, [enCours, charger]);

  if (admin === false) return <InfoBox tone="muted">{t("Seul l'administrateur de l'instance s'occupe des sauvegardes.")}</InfoBox>;
  if (!etat) return erreur ? <InfoBox tone="warning">{erreur}</InfoBox> : <Loader2 size={18} className="animate-spin text-muted-foreground" aria-label={t("Chargement")} />;
  return (
    <div className="space-y-5">
      {etat.restauration && (
        <InfoBox tone={etat.restauration.ok ? "info" : "warning"}>
          <p>
            {etat.restauration.ok
              ? tf("La sauvegarde du {0} est en place. Les données d'avant sont gardées dans « {1} », dans le dossier des données : supprimez-le quand tout vous paraît en ordre.", formaterDateHeure(new Date(etat.restauration.sauvegardeDu)), etat.restauration.avant)
              : t("La sauvegarde n'a pas pu être mise en place : un fichier était tenu par un autre programme. Rien n'a changé. Fermez les autres programmes, puis recommencez.")}
          </p>
          <Button type="button" size="sm" variant="secondary" className="mt-2" onClick={() => void oublierRestauration().then(charger).catch((err: unknown) => setErreur(message(err)))}>{t("Compris")}</Button>
        </InfoBox>
      )}
      {erreur && <InfoBox tone="warning">{erreur}</InfoBox>}
      {etat.configuree && <Situation etat={etat} surChangement={charger} />}
      <Reglage etat={etat} surChangement={charger} />
      {/* `key` : le dossier tout juste réglé est repris dans le champ de la restauration. */}
      <Restaurer key={etat.dossier ?? ""} etat={etat} surChangement={charger} />
    </div>
  );
}

/* ------------------------------ où l'on en est ----------------------------- */

function Situation({ etat, surChangement }: { etat: EtatSauvegarde; surChangement: () => Promise<void> }) {
  const [erreur, setErreur] = useState<string | null>(null);
  const a = etat.avancement;
  const part = a && a.total > 0 ? Math.min(100, Math.round((a.fait / a.total) * 100)) : 0;
  const lancer = async () => {
    setErreur(null);
    try {
      await lancerSauvegarde();
    } catch (err) {
      setErreur(message(err));
    }
    await surChangement();
  };
  return (
    <Card>
      <h3 className="text-lg font-semibold text-foreground">{t("Dernière sauvegarde")}</h3>
      {etat.reussie ? (
        <p className="mt-1 flex items-start gap-2 text-sm text-foreground">
          <CheckCircle2 size={16} strokeWidth={1.75} className="mt-0.5 shrink-0 text-success" />
          <span>{tf("{0}, {1} fichiers, {2}. Relue en entier après l'écriture.", formaterDateHeure(new Date(etat.reussie.le)), etat.reussie.fichiers, taille(etat.reussie.octets))}</span>
        </p>
      ) : (
        <p className="mt-1 text-sm text-muted-foreground">{t("Aucune pour l'instant.")}</p>
      )}
      {etat.echec && (
        <InfoBox tone="warning" className="mt-3">{tf("La sauvegarde du {0} a échoué. {1}", formaterDateHeure(new Date(etat.echec.le)), etat.echec.message)}</InfoBox>
      )}
      {(etat.reussie?.nonLus.length ?? 0) > 0 && (
        <InfoBox tone="warning" className="mt-3">{tf("Fichiers illisibles, absents de cette sauvegarde : {0}", etat.reussie!.nonLus.join(", "))}</InfoBox>
      )}
      {erreur && <InfoBox tone="warning" className="mt-3">{erreur}</InfoBox>}
      {a && (
        <div className="mt-3">
          <p className="text-sm text-muted-foreground">
            {a.quoi === "sauvegarde" ? tf("Copie en cours, {0} %", part) : a.quoi === "verification" ? tf("Relecture, {0} %", part) : tf("Lecture de la sauvegarde, {0} %", part)}
          </p>
          <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-primary transition-[width]" style={{ width: `${part}%` }} /></div>
        </div>
      )}
      <Button type="button" className="mt-4" disabled={etat.enCours} onClick={() => void lancer()}>
        {etat.enCours ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} strokeWidth={1.75} />} {t("Sauvegarder maintenant")}
      </Button>
    </Card>
  );
}

/* --------------------------------- réglage -------------------------------- */

function ChampDossier({ valeur, onChange, titre }: { valeur: string; onChange: (d: string) => void; titre: string }) {
  const ouvrir = selecteurDossier();
  return (
    <div className="flex gap-2">
      <Input dir="ltr" value={valeur} aria-label={titre} placeholder={ouvrir ? "" : "/mnt/sauvegardes"} onChange={(e) => onChange(e.target.value)} />
      {ouvrir && (
        <Button
          type="button"
          variant="secondary"
          onClick={() => void ouvrir({ titre, message: titre, bouton: t("Choisir ce dossier") }).then((d) => { if (d) onChange(d); })}
        >
          <FolderOpen size={14} strokeWidth={1.75} /> {t("Choisir")}
        </Button>
      )}
    </div>
  );
}

function Identite({ motDePasse, code, surMotDePasse, surCode }: { motDePasse: string; code: string; surMotDePasse: (v: string) => void; surCode: (v: string) => void }) {
  return (
    <>
      <Field label={t("Votre mot de passe")}>
        <Input type="password" autoComplete="current-password" value={motDePasse} onChange={(e) => surMotDePasse(e.target.value)} />
      </Field>
      <Field label={t("Code de vérification (si la double authentification est active)")}>
        <Input inputMode="numeric" autoComplete="one-time-code" value={code} onChange={(e) => surCode(e.target.value)} />
      </Field>
    </>
  );
}

function Reglage({ etat, surChangement }: { etat: EtatSauvegarde; surChangement: () => Promise<void> }) {
  const [ouvert, setOuvert] = useState(!etat.configuree);
  const [active, setActive] = useState(etat.active ?? true);
  const [dossier, setDossier] = useState(etat.dossier ?? "");
  const [heure, setHeure] = useState(etat.heure ?? "02:30");
  const [garder, setGarder] = useState(String(etat.garder ?? 7));
  const [phrase, setPhrase] = useState("");
  const [tiree, setTiree] = useState(false);
  const [changerPhrase, setChangerPhrase] = useState(!etat.configuree);
  const [notee, setNotee] = useState(false);
  const [motDePasse, setMotDePasse] = useState("");
  const [code, setCode] = useState("");
  const [occupe, setOccupe] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);

  const enregistrer = async () => {
    setOccupe(true);
    setErreur(null);
    try {
      await reglerSauvegarde({ active, dossier: dossier.trim(), heure, garder: Number(garder), phrase: changerPhrase ? phrase : undefined, motDePasse, code: code.trim() || undefined });
      setMotDePasse("");
      setCode("");
      setPhrase("");
      setTiree(false);
      setNotee(false);
      setChangerPhrase(false);
      setOuvert(false);
      await surChangement();
    } catch (err) {
      setErreur(message(err));
    } finally {
      setOccupe(false);
    }
  };

  return (
    <Card>
      <h3 className="text-lg font-semibold text-foreground">{t("Chaque nuit")}</h3>
      <p className="mt-1 text-sm text-muted-foreground">
        {t("Comptes, Chats, documents, bases de connaissances, employés, réglages et journal d'audit. Les modèles et les moteurs n'y sont pas : ils se retéléchargent. Les dossiers de Code et de Cowork restent où vous les avez mis.")}
      </p>
      {!ouvert ? (
        <>
          <p className="mt-3 text-sm text-foreground">
            {etat.active
              ? tf("À {0}, dans {1}. Les {2} dernières sont gardées. Un ordinateur éteint à cette heure rattrape au réveil.", etat.heure ?? "", etat.dossier ?? "", etat.garder ?? "")
              : tf("À l'arrêt. Dossier : {0}", etat.dossier ?? "")}
          </p>
          <Button type="button" variant="secondary" className="mt-4" onClick={() => setOuvert(true)}>{t("Modifier")}</Button>
        </>
      ) : (
        <form className="mt-4 space-y-4" onSubmit={(e) => { e.preventDefault(); void enregistrer(); }}>
          <div className="flex items-center gap-3 text-sm text-foreground">
            <Switch checked={active} onChange={setActive} label={t("Sauvegarder chaque nuit")} /> {t("Sauvegarder chaque nuit")}
          </div>
          <Field label={t("Dossier de sauvegarde")} hint={t("Sur un autre disque que celui de l'ordinateur : disque externe, clé, partage de votre serveur de fichiers.")}>
            <ChampDossier valeur={dossier} onChange={setDossier} titre={t("Dossier de sauvegarde")} />
          </Field>
          <div className="flex flex-wrap gap-4">
            <Field label={t("Heure")} className="w-36"><Input type="time" value={heure} onChange={(e) => setHeure(e.target.value)} /></Field>
            <Field label={t("Sauvegardes gardées")} className="w-44"><Input type="number" min={1} max={365} value={garder} onChange={(e) => setGarder(e.target.value)} /></Field>
          </div>
          {changerPhrase ? (
            <div className="space-y-3 rounded-xl border border-border p-3">
              {tiree ? (
                <div>
                  <p className="mb-1.5 text-sm font-medium text-foreground">{t("Phrase de sauvegarde")}</p>
                  <ACopier valeur={phrase} libelle={t("la phrase de sauvegarde")} />
                </div>
              ) : (
                <Field label={t("Phrase de sauvegarde")} hint={t("Douze caractères au moins. Elle ouvre toutes les sauvegardes faites avec elle.")}>
                  <Input type="password" autoComplete="new-password" dir="ltr" value={phrase} onChange={(e) => setPhrase(e.target.value)} />
                </Field>
              )}
              <Button type="button" size="sm" variant="secondary" onClick={() => { setPhrase(tiree ? "" : phraseAuHasard()); setTiree(!tiree); setNotee(false); }}>
                {tiree ? t("Écrire la mienne") : t("En tirer une au hasard")}
              </Button>
              <InfoBox tone="warning" leading={<ShieldAlert size={15} strokeWidth={1.75} />}>
                {t("Notez-la ailleurs que sur cet ordinateur : sans elle, personne ne peut rouvrir une sauvegarde, vous non plus.")}
              </InfoBox>
              <label className="flex items-center gap-2 text-sm text-foreground">
                <input type="checkbox" checked={notee} onChange={(e) => setNotee(e.target.checked)} /> {t("Je l'ai notée à l'abri")}
              </label>
            </div>
          ) : (
            <Button type="button" size="sm" variant="secondary" onClick={() => setChangerPhrase(true)}>{t("Changer la phrase de sauvegarde")}</Button>
          )}
          <Identite motDePasse={motDePasse} code={code} surMotDePasse={setMotDePasse} surCode={setCode} />
          {erreur && <InfoBox tone="warning">{erreur}</InfoBox>}
          <div className="flex justify-end gap-2">
            {etat.configuree && <Button type="button" variant="secondary" onClick={() => setOuvert(false)}>{t("Annuler")}</Button>}
            <Button type="submit" disabled={occupe || !dossier.trim() || !motDePasse || (changerPhrase && (phrase.trim().length < 12 || !notee))}>
              {occupe && <Loader2 size={14} className="animate-spin" />} {t("Enregistrer")}
            </Button>
          </div>
        </form>
      )}
    </Card>
  );
}

/* -------------------------------- restaurer -------------------------------- */

function Etape({ children }: { children: ReactNode }) {
  return <div className="mt-4 space-y-3 rounded-xl border border-border p-3">{children}</div>;
}

function Restaurer({ etat, surChangement }: { etat: EtatSauvegarde; surChangement: () => Promise<void> }) {
  const [ouvert, setOuvert] = useState(false);
  const [dossier, setDossier] = useState(etat.dossier ?? "");
  const [liste, setListe] = useState<SauvegardeTrouvee[] | null>(null);
  const [choix, setChoix] = useState("");
  const [phrase, setPhrase] = useState("");
  const [motDePasse, setMotDePasse] = useState("");
  const [code, setCode] = useState("");
  const [occupe, setOccupe] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [fin, setFin] = useState<"relance" | "a-relancer" | null>(null);

  const chercher = async () => {
    setErreur(null);
    setListe(null);
    try {
      const l = await listerSauvegardes(dossier.trim());
      setListe(l);
      setChoix(l[0]?.nom ?? "");
    } catch (err) {
      setErreur(message(err));
    }
  };

  // L'instance s'arrête puis revient avec les données restaurées : la page se recharge, et la personne se reconnecte.
  useEffect(() => {
    if (fin !== "relance") return;
    const depart = Date.now();
    const minuterie = setInterval(() => {
      if (Date.now() - depart < 4000) return;
      void lireSauvegarde().then(() => true, () => false).then(async (la) => {
        // Séance fermée par la restauration : l'instance répond quand même.
        if (la || (await fetch(window.location.href, { method: "HEAD" }).then(() => true, () => false))) window.location.reload();
      });
    }, 2000);
    return () => clearInterval(minuterie);
  }, [fin]);

  const restaurer = async () => {
    setOccupe(true);
    setErreur(null);
    const suivi = setTimeout(() => void surChangement(), 500);
    try {
      const r = await restaurerSauvegarde({ dossier: dossier.trim(), nom: choix, phrase, motDePasse, code: code.trim() || undefined });
      setFin(r.relance ? "relance" : "a-relancer");
    } catch (err) {
      setErreur(message(err));
      await surChangement();
    } finally {
      clearTimeout(suivi);
      setOccupe(false);
    }
  };

  return (
    <Card>
      <h3 className="text-lg font-semibold text-foreground">{t("Restaurer une sauvegarde")}</h3>
      <p className="mt-1 text-sm text-muted-foreground">
        {t("Sur cet ordinateur ou sur un neuf : l'instance entière revient à l'état de la sauvegarde. Ce qui s'y trouve maintenant est mis de côté, pas effacé.")}
      </p>
      {fin ? (
        <InfoBox className="mt-4">
          {fin === "relance"
            ? t("La sauvegarde est prête. L'instance redémarre pour la mettre en place : cette page se rechargera seule.")
            : t("La sauvegarde est prête. Redémarrez l'instance pour la mettre en place.")}
        </InfoBox>
      ) : !ouvert ? (
        <Button type="button" variant="secondary" className="mt-4" disabled={etat.enCours} onClick={() => setOuvert(true)}>
          <RotateCcw size={14} strokeWidth={1.75} /> {t("Restaurer")}
        </Button>
      ) : (
        <Etape>
          <Field label={t("Dossier où sont les sauvegardes")}>
            <ChampDossier valeur={dossier} onChange={(d) => { setDossier(d); setListe(null); }} titre={t("Dossier où sont les sauvegardes")} />
          </Field>
          {!liste && (
            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={() => setOuvert(false)}>{t("Annuler")}</Button>
              <Button type="button" disabled={!dossier.trim()} onClick={() => void chercher()}>{t("Chercher les sauvegardes")}</Button>
            </div>
          )}
          {liste?.length === 0 && <InfoBox tone="muted">{t("Aucune sauvegarde dans ce dossier.")}</InfoBox>}
          {liste && liste.length > 0 && (
            <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); void restaurer(); }}>
              <div role="radiogroup" aria-label={t("Sauvegarde à restaurer")} className="max-h-52 space-y-1 overflow-y-auto">
                {liste.map((s) => (
                  <label key={s.nom} className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm text-foreground hover:bg-muted/60">
                    <input type="radio" name="sauvegarde" checked={choix === s.nom} onChange={() => setChoix(s.nom)} />
                    <span className="flex-1">{formaterDateHeure(new Date(s.le))}</span>
                    <span className="text-xs text-muted-foreground">{taille(s.octets)}</span>
                  </label>
                ))}
              </div>
              <Field label={t("Phrase de sauvegarde")}><Input type="password" autoComplete="off" dir="ltr" value={phrase} onChange={(e) => setPhrase(e.target.value)} /></Field>
              <Identite motDePasse={motDePasse} code={code} surMotDePasse={setMotDePasse} surCode={setCode} />
              <InfoBox tone="warning" leading={<ShieldAlert size={15} strokeWidth={1.75} />}>
                {t("Tout ce qui a été fait depuis cette sauvegarde sort de l'instance, pour tout le monde. Chacun devra peut-être se reconnecter, avec le mot de passe de l'époque.")}
              </InfoBox>
              <div className="flex justify-end gap-2">
                <Button type="button" variant="secondary" disabled={occupe} onClick={() => setOuvert(false)}>{t("Annuler")}</Button>
                <Button type="submit" variant="destructive" disabled={occupe || !choix || !phrase || !motDePasse}>
                  {occupe && <Loader2 size={14} className="animate-spin" />} {t("Restaurer cette sauvegarde")}
                </Button>
              </div>
            </form>
          )}
          {erreur && <InfoBox tone="warning">{erreur}</InfoBox>}
        </Etape>
      )}
    </Card>
  );
}
