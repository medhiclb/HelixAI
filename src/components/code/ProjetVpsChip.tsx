import { useState } from "react";
import { Server, Plus, Trash2, Plug, Laptop } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";
import { Modal } from "@/components/ui/Modal";
import { Field, Input } from "@/components/ui/Field";
import { apiFetch } from "@/lib/endpoint";
import { t, tf } from "@/lib/i18n";

export interface ProjetVps {
  id: string;
  nom: string;
  hote: string;
  port: number;
  dossier: string;
}

export function ProjetVpsChip({
  valeur,
  onChange,
  disabled,
}: {
  valeur: ProjetVps | null;
  onChange: (p: ProjetVps | null) => void;
  disabled?: boolean;
}) {
  const [ouvert, setOuvert] = useState(false);
  const [projets, setProjets] = useState<ProjetVps[]>([]);
  const [erreur, setErreur] = useState("");
  const [message, setMessage] = useState("");
  const [occupe, setOccupe] = useState(false);
  const [nom, setNom] = useState("");
  const [hote, setHote] = useState("");
  const [port, setPort] = useState("22");
  const [dossier, setDossier] = useState("");

  /*
   * Le statut d'abord, le corps ensuite, lu sans échouer (08/12/2026) : une
   * réponse d'erreur qui n'était pas du JSON (relais, page de proxy) levait
   * une erreur de syntaxe à la place du vrai motif.
   */
  const requete = async (corps?: object) => {
    const r = await apiFetch(
      "/helix/code/vps",
      corps
        ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corps) }
        : undefined,
    );
    const d = (await r.json().catch(() => ({}))) as { error?: { message?: string } } & Record<string, unknown>;
    if (!r.ok) throw Error(d.error?.message ?? tf("Demande refusée ({0}).", r.status));
    return d;
  };

  const charger = async () => {
    try {
      setProjets(((await requete()).projets as ProjetVps[] | undefined) ?? []);
    } catch (e) {
      setErreur(String(e instanceof Error ? e.message : e));
    }
  };

  const agir = async (fn: () => Promise<void>) => {
    setOccupe(true);
    setErreur("");
    setMessage("");
    try {
      await fn();
    } catch (e) {
      setErreur(e instanceof Error ? e.message : String(e));
    } finally {
      setOccupe(false);
    }
  };

  return (
    <>
      {/* Une puce comme ses voisines, sur une seule ligne (15/12/2026 : « Local ou VPS » passait sur deux lignes). */}
      <Chip
        leading={valeur ? <Server size={15} strokeWidth={1.75} /> : <Laptop size={15} strokeWidth={1.75} />}
        iconeSeule
        chevron={false}
        title={valeur ? `${valeur.hote} · ${valeur.dossier}` : undefined}
        disabled={disabled}
        onClick={() => {
          // L'erreur et le résultat d'une ouverture précédente ne restent pas affichés (08/12/2026).
          setErreur("");
          setMessage("");
          setOuvert(true);
          void charger();
        }}
      >
        {valeur?.nom ?? t("Local ou VPS")}
      </Chip>
      <Modal
        open={ouvert}
        onClose={() => {
          if (!occupe) setOuvert(false);
        }}
        size="lg"
      >
        <div className="space-y-5">
          <h2 className="text-xl font-semibold">{t("Coder sur un VPS")}</h2>
          <p className="text-sm text-muted-foreground">
            {t("Le modèle reste celui choisi dans Code. Les commandes du projet distant passent par SSH, avec les droits du compte connecté.")}
          </p>
          <Button
            variant="secondary"
            icon={Laptop}
            disabled={occupe}
            onClick={() => {
              onChange(null);
              setOuvert(false);
            }}
          >
            {t("Travailler sur cet ordinateur")}
          </Button>
          {erreur && (
            <p role="alert" className="text-sm text-destructive">
              {erreur}
            </p>
          )}
          {message && (
            <pre role="status" className="max-h-40 overflow-auto whitespace-pre-wrap rounded-xl bg-muted p-3 text-xs">
              {message}
            </pre>
          )}
          {projets.map((p) => (
            <section key={p.id} className="space-y-3 rounded-xl border border-border p-4">
              <h3 className="font-medium">{p.nom}</h3>
              <p className="break-all text-xs text-muted-foreground">
                {p.hote}:{p.port} · {p.dossier}
              </p>
              <div className="flex flex-wrap gap-2">
                <Button
                  disabled={occupe}
                  onClick={() => {
                    onChange(p);
                    setOuvert(false);
                  }}
                >
                  {t("Utiliser ce projet")}
                </Button>
                <Button
                  variant="secondary"
                  icon={Plug}
                  disabled={occupe}
                  onClick={() =>
                    void agir(async () => {
                      const r = await requete({ action: "tester", id: p.id });
                      if (!r.ok) throw Error(String(r.content));
                      setMessage(String(r.content));
                    })
                  }
                >
                  {t("Tester la connexion")}
                </Button>
                <Button
                  variant="ghost"
                  icon={Trash2}
                  aria-label={t("Retirer")}
                  disabled={occupe}
                  onClick={() =>
                    void agir(async () => {
                      await requete({ action: "retirer", id: p.id });
                      if (valeur?.id === p.id) onChange(null);
                      await charger();
                    })
                  }
                />
              </div>
            </section>
          ))}
          <form
            className="space-y-3 border-t border-border pt-5"
            onSubmit={(e) => {
              e.preventDefault();
              void agir(async () => {
                await requete({ nom, hote, port: Number(port), dossier });
                setNom("");
                setHote("");
                setDossier("");
                await charger();
              });
            }}
          >
            <h3 className="font-medium">{t("Ajouter un projet distant")}</h3>
            <Field label={t("Nom du projet")}>
              <Input aria-label={t("Nom du projet")} required maxLength={80} value={nom} onChange={(e) => setNom(e.target.value)} />
            </Field>
            <div className="grid gap-3 sm:grid-cols-[1fr_7rem]">
              <Field label={t("Hôte SSH ou alias")}>
                <Input
                  aria-label={t("Hôte SSH ou alias")}
                  required
                  placeholder="dev@mon-serveur"
                  value={hote}
                  onChange={(e) => setHote(e.target.value)}
                />
              </Field>
              <Field label={t("Port")}>
                <Input
                  aria-label={t("Port")}
                  required
                  type="number"
                  min={1}
                  max={65535}
                  value={port}
                  onChange={(e) => setPort(e.target.value)}
                />
              </Field>
            </div>
            <Field label={t("Dossier sur le VPS")}>
              <Input
                aria-label={t("Dossier sur le VPS")}
                required
                placeholder="/srv/mon-projet"
                value={dossier}
                onChange={(e) => setDossier(e.target.value)}
              />
            </Field>
            <p className="text-xs leading-relaxed text-muted-foreground">
              {t("Utilisez une connexion SSH par clé déjà configurée sur cette machine. Connectez-vous une première fois avec votre terminal pour reconnaître le serveur. Aucun mot de passe ni clé privée n'est demandé ici.")}
            </p>
            <Button type="submit" icon={Plus} disabled={occupe}>
              {t("Ajouter")}
            </Button>
          </form>
        </div>
      </Modal>
    </>
  );
}
