import { useCallback, useEffect, useState } from "react";
import { Loader2, ShieldAlert, Smartphone } from "lucide-react";
import { Card } from "@/components/settings/SettingsShell";
import { Button } from "@/components/ui/Button";
import { Field, Input } from "@/components/ui/Field";
import { InfoBox } from "@/components/ui/InfoBox";
import { ACopier } from "@/components/ui/ACopier";
import { QrCode } from "@/components/ui/QrCode";
import { branding } from "@/config/branding";
import { apiFetch } from "@/lib/endpoint";
import { formaterDateHeure } from "@/lib/formats";
import { t, tf } from "@/lib/i18n";

/**
 * Relier son téléphone à cet ordinateur (24/12/2026, gateway/src/telephones.ts).
 *
 * Un QR code, bon une fois et dix minutes : le montrer revient à donner sa
 * séance, d'où le mot de passe redemandé. L'écran suit la liste des téléphones
 * pendant que le code est affiché, et le retire dès que l'un d'eux s'est relié :
 * un code qui a servi, laissé à l'écran, ferait croire qu'il sert encore.
 */
interface Telephone {
  id: string;
  poste: string;
  telephone?: "ios" | "android";
  lastSeenAt: string;
}
interface Invitation {
  lien: string;
  expire: string;
  horsDeChezSoi: boolean;
}

export function RelierTelephone() {
  const [telephones, setTelephones] = useState<Telephone[] | null>(null);
  const [saisie, setSaisie] = useState(false);
  const [motDePasse, setMotDePasse] = useState("");
  const [code, setCode] = useState("");
  const [occupe, setOccupe] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [invitation, setInvitation] = useState<(Invitation & { connus: string[] }) | null>(null);
  const [relie, setRelie] = useState<string | null>(null);

  const charger = useCallback(async (): Promise<Telephone[] | null> => {
    try {
      const r = await apiFetch("/helix/auth/sessions");
      if (!r.ok) return null;
      const liste = ((await r.json()) as { sessions?: Telephone[] }).sessions?.filter((s) => s.telephone) ?? [];
      setTelephones(liste);
      return liste;
    } catch {
      return null;
    }
  }, []);
  useEffect(() => void charger(), [charger]);

  // Tant que le code est affiché : un téléphone de plus, ou l'heure passée, et il disparaît.
  useEffect(() => {
    if (!invitation) return;
    const minuterie = setInterval(() => {
      if (Date.parse(invitation.expire) <= Date.now()) return setInvitation(null);
      void charger().then((liste) => {
        const nouveau = liste?.find((s) => !invitation.connus.includes(s.id));
        if (!nouveau) return;
        setRelie(nouveau.poste);
        setInvitation(null);
      });
    }, 2500);
    return () => clearInterval(minuterie);
  }, [invitation, charger]);

  const afficher = async () => {
    setOccupe(true);
    setErreur(null);
    setRelie(null);
    try {
      const connus = ((await charger()) ?? telephones ?? []).map((s) => s.id);
      const r = await apiFetch("/helix/telephones/inviter", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ motDePasse, code: code.trim() || undefined }),
      });
      const corps = (await r.json().catch(() => ({}))) as Partial<Invitation> & { error?: { message?: string } };
      if (!r.ok || !corps.lien || !corps.expire) {
        setErreur(corps.error?.message ?? t("Le code n'a pas pu être préparé."));
        return;
      }
      setInvitation({ lien: corps.lien, expire: corps.expire, horsDeChezSoi: corps.horsDeChezSoi === true, connus });
      setSaisie(false);
      setMotDePasse("");
      setCode("");
    } catch {
      setErreur(t("L'instance n'a pas répondu."));
    } finally {
      setOccupe(false);
    }
  };

  const retirer = async (id: string) => {
    setErreur(null);
    try {
      const r = await apiFetch("/helix/auth/revoke", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id }),
      });
      if (!r.ok) setErreur(t("Ce téléphone n'a pas pu être retiré."));
    } catch {
      setErreur(t("L'instance n'a pas répondu."));
    }
    void charger();
  };

  return (
    <Card>
      <h3 className="flex items-center gap-2 text-lg font-semibold text-foreground">
        <Smartphone size={18} strokeWidth={1.75} /> {t("Relier un téléphone")}
      </h3>
      <p className="mt-1 text-sm text-muted-foreground">
        {tf("L'application {0} du téléphone parle directement à cet ordinateur, sans passer par un service en ligne. L'ordinateur doit être allumé.", branding.name)}
      </p>
      <p className="mt-1 text-sm">
        <a className="underline" href={branding.urls.applicationTelephone} target="_blank" rel="noreferrer noopener">
          {t("Télécharger l'application Android (version d'essai)")}
        </a>
      </p>

      {(telephones ?? []).map((s) => (
        <div key={s.id} className="mt-3 flex items-center justify-between gap-3 rounded-xl border border-border px-3 py-2">
          <div className="min-w-0">
            <p dir="auto" className="truncate text-sm font-medium text-foreground">{s.poste}</p>
            <p className="text-xs text-muted-foreground">{tf("Dernière activité : {0}", formaterDateHeure(new Date(s.lastSeenAt)))}</p>
          </div>
          <Button type="button" variant="secondary" onClick={() => void retirer(s.id)}>{t("Retirer")}</Button>
        </div>
      ))}

      {relie && <InfoBox className="mt-4">{tf("{0} est relié.", relie)}</InfoBox>}
      {erreur && <InfoBox tone="warning" className="mt-4">{erreur}</InfoBox>}

      {invitation ? (
        <div className="mt-4 space-y-3 rounded-xl border border-border p-4">
          <QrCode valeur={invitation.lien} taille={240} titre={t("QR code pour relier un téléphone")} className="mx-auto" />
          <p className="text-sm text-foreground">
            {tf("Sur le téléphone, ouvrez {0}, puis « Mon ordinateur », et scannez ce code. Il sert une seule fois, pendant dix minutes.", branding.name)}
          </p>
          <InfoBox tone="warning" leading={<ShieldAlert size={15} strokeWidth={1.75} />}>
            {t("Ne le montrez à personne : qui le scanne agit en votre nom.")}
          </InfoBox>
          <p className="text-xs text-muted-foreground">
            {invitation.horsDeChezSoi
              ? t("Le téléphone fonctionnera sur le même Wi-Fi, et partout ailleurs s'il est sur le même réseau privé que cet ordinateur.")
              : t("Le téléphone doit être sur le même Wi-Fi que cet ordinateur. Pour l'utiliser ailleurs, installez un réseau privé (Tailscale, WireGuard) sur les deux appareils, puis reliez-le de nouveau.")}
          </p>
          <ACopier valeur={invitation.lien} libelle={t("le lien pour relier un téléphone")} />
          <Button type="button" variant="secondary" onClick={() => setInvitation(null)}>{t("Fermer")}</Button>
        </div>
      ) : saisie ? (
        <form
          className="mt-4 space-y-3 rounded-xl border border-border p-3"
          onSubmit={(e) => {
            e.preventDefault();
            void afficher();
          }}
        >
          <Field label={t("Votre mot de passe")}>
            <Input type="password" autoComplete="current-password" value={motDePasse} onChange={(e) => setMotDePasse(e.target.value)} />
          </Field>
          <Field label={t("Code de vérification (si la double authentification est active)")}>
            <Input inputMode="numeric" autoComplete="one-time-code" value={code} onChange={(e) => setCode(e.target.value)} />
          </Field>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setSaisie(false)}>{t("Annuler")}</Button>
            <Button type="submit" disabled={occupe || !motDePasse}>
              {occupe && <Loader2 size={14} className="animate-spin" />} {t("Afficher le QR code")}
            </Button>
          </div>
        </form>
      ) : (
        <Button type="button" className="mt-4" onClick={() => { setSaisie(true); setErreur(null); setRelie(null); }}>
          {t("Relier un téléphone")}
        </Button>
      )}
    </Card>
  );
}

export default RelierTelephone;
