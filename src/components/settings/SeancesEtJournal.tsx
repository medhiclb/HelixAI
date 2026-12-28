import { useCallback, useEffect, useState } from "react";
import { Laptop, ShieldCheck, ShieldAlert, X, ScrollText } from "lucide-react";
import { apiFetch } from "@/lib/endpoint";
import { Button } from "@/components/ui/Button";
import { InfoBox } from "@/components/ui/InfoBox";
import { Card } from "@/components/settings/SettingsShell";
import { formaterDateHeure } from "@/lib/formats";
import { t, tf } from "@/lib/i18n";

/**
 * Séances ouvertes et journal d'audit.
 *
 * Deux questions qu'un utilisateur doit pouvoir se poser seul : « où suis-je
 * connecté ? » et « que s'est-il passé sur mon compte ? ». Sans écran, ces
 * garanties existent dans le code mais restent invisibles.
 */

interface Seance {
  id: string;
  poste: string;
  createdAt: string;
  lastSeenAt: string;
  courante?: boolean;
  /** Ouverte avec « Rester connecté » : elle dure trente jours, il faut le dire. */
  longue?: boolean;
}

interface Entree {
  quand: string;
  action: string;
  qui: string;
  detail: Record<string, unknown>;
}

interface Integrite {
  entrees: number;
  intact: boolean;
  anomalie?: { ligne: number; raison: string };
}

const LIBELLES: Record<string, string> = {
  "connexion.reussie": t("Connexion"),
  "connexion.refusee": t("Connexion refusée"),
  "connexion.bloquee": t("Compte temporairement bloqué"),
  "compte.cree": t("Compte créé"),
  "compte.invite": t("Collègue invité"),
  "seance.ouverte": t("Séance ouverte"),
  "seance.fermee": t("Séance fermée"),
  "donnees.ecrites": t("Données enregistrées"),
  "ecran.demande": t("Action d'écran demandée"),
  "ecran.approuve": t("Action d'écran autorisée"),
  "ecran.refuse": t("Action d'écran refusée"),
  "ecran.execute": t("Action d'écran exécutée"),
  "outil.appele": t("Outil utilisé"),
  "outil.demande": t("Autorisation d'outil demandée"),
  "outil.approuve": t("Outil autorisé"),
  "outil.refuse": t("Outil refusé"),
  "reglage.refuse": t("Réglage de l'instance refusé (réservé à l'administrateur)"),
  "approbation.niveau": t("Niveau d'approbation modifié"),
  "connecteur.ajoute": t("Connecteur ajouté"),
  "connecteur.retire": t("Connecteur retiré"),
  "dictee.installee": t("Dictée installée"),
  "voix.installee": t("Séparation des voix installée"),
  "dictee.transcrite": t("Dictée transcrite"),
  "sous-titres.demarres": t("Sous-titres en direct démarrés"),
  "tarif.modifie": t("Tarif de modèle modifié"),
  "compte.nom_modifie": t("Nom modifié"),
  "compte.adresse_modifiee": t("Adresse modifiée"),
  "compte.adresse_refusee": t("Changement d'adresse refusé"),
  "compte.supprime": t("Compte supprimé"),
  "motdepasse.defini": t("Mot de passe choisi"),
  "motdepasse.redefini": t("Mot de passe redéfini (mot de passe oublié)"),
  "motdepasse.reinitialise": t("Mot de passe réinitialisé par un administrateur"),
  "motdepasse.reinitialisation_refusee": t("Réinitialisation de mot de passe refusée"),
  "recuperation.codes_crees": t("Codes de récupération créés"),
  "connexion.second_facteur_demande": t("Code de vérification demandé"),
  "deuxfacteurs.active": t("Double authentification activée"),
  "deuxfacteurs.desactive": t("Double authentification désactivée"),
  "deuxfacteurs.codes_regeneres": t("Nouveaux codes de secours"),
  "connexion.second_facteur_a_activer": t("Double authentification à activer"),
  "moteur.conditions_acceptees": t("Conditions de LM Studio acceptées"),
  "moteur.llamacpp_installation": t("Installation du moteur llama.cpp"),
  "moteur.emplacement": t("Emplacement des modèles changé"),
  "moteur.disque": t("Lecture des modèles depuis le disque réglée"),
  "moteur.choix_lmstudio": t("Moteur des modèles locaux choisi"),
  "moteur.optimisation": t("Réglages du moteur modifiés"),
  "moteur.contexte": t("Taille du contexte modifiée"),
  "code.opencode_installe": t("OpenCode installé (écran Code)"),
  "code.moteur_verifie": t("Moteur de l'écran Code vérifié"),
  "donnees.exportees": t("Données exportées"),
  "mode_expert.modifie": t("Mode expert modifié"),
  "ecran.mode_modifie": t("Contrôle de l'écran activé ou désactivé"),
  "drive.branche": t("Google Drive connecté"),
  "drive.debranche": t("Google Drive déconnecté"),
  "drive.acces_perdu": t("Accès à Google Drive perdu"),
  "google.client_enregistre": t("Application Google enregistrée"),
  "google.client_efface": t("Application Google retirée"),
  "agenda_google.branche": t("Google Agenda connecté"),
  "agenda_google.debranche": t("Google Agenda déconnecté"),
  "agenda_google.acces_perdu": t("Accès à Google Agenda perdu"),
  "tache_programmee.creee": t("Tâche programmée créée"),
  "tache_programmee.supprimee": t("Tâche programmée supprimée"),
  "tache_programmee.executee": t("Tâche programmée exécutée"),
  "tache_programmee.pdf": t("Rapport PDF d'une tâche programmée enregistré"),
  "slack.branche": t("Slack connecté"),
  "slack.debranche": t("Slack déconnecté"),
  "slack.acces_perdu": t("Accès à Slack perdu"),
  // Sheets, Slides, YouTube, réseaux sociaux (oauthNatif.ts) : le service est dans le détail de l'entrée.
  "natif.application_enregistree": t("Application d'un service enregistrée"),
  "natif.application_effacee": t("Application d'un service retirée"),
  "natif.branche": t("Service connecté"),
  "natif.debranche": t("Service déconnecté"),
  "natif.acces_perdu": t("Accès à un service perdu"),
  "natif.publie": t("Écriture ou publication par un agent"),
  "employe.deploye": t("Agent mis en service"),
  "employe.modifie": t("Agent modifié"),
  "employe.supprime": t("Agent retiré"),
  "memoire.chat_effacee": t("Mémoire d'un Chat effacée"),
  "employe.message": t("Message traité par un agent"),
  "employe.mission_lancee": t("Mission lancée à la main"),
  "employe.mission_courrier": t("Mail reçu confié à un agent"),
  "courrier.envoye": t("Mail envoyé par l'assistant"),
  "employe.liberte": t("Liberté d'action d'un agent changée"),
  "employe.canal_branche": t("Messagerie branchée sur un agent"),
  "employe.canal_retire": t("Messagerie retirée d'un agent"),
  "employe.whatsapp_lie": t("Téléphone WhatsApp lié à un agent"),
  "employe.acces_accepte": t("Personne acceptée sur un canal"),
  "employe.outil_openclaw": t("Outil utilisé par un agent"),
  "employe.document_ajoute": t("Document confié à un agent"),
  "employe.document_retire": t("Document retiré d'un agent"),
  "openclaw.installe": t("OpenClaw installé"),
  "openclaw.mis_a_jour": t("OpenClaw mis à jour"),
  "openclaw.installation_echouee": t("Installation d'OpenClaw échouée"),
  "visual_cpp.installe": t("Bibliothèques Visual C++ de Microsoft installées"),
  "visual_cpp.echec": t("Installation des bibliothèques Visual C++ échouée"),
  "compte.photo_modifiee": t("Photo de profil modifiée"),
  "fournisseur.ajoute": t("Clé de modèle cloud branchée"),
  "fournisseur.modifie": t("Clé de modèle cloud modifiée"),
  "fournisseur.retire": t("Clé de modèle cloud retirée"),
  "cleapi.creee": t("Clé d'API créée"),
  "cleapi.renommee": t("Clé d'API renommée"),
  "cleapi.revoquee": t("Clé d'API révoquée"),
  "api.appel": t("Appel à l'API par une clé"),
  // Ajoutés le 27/09/2026 : sans libellé, le journal montrait la clé technique (« code.codex_connexion »).
  "machine.demarree": t("Machine virtuelle démarrée"),
  "machine.arretee": t("Machine virtuelle arrêtée"),
  "machine.effacee": t("Machine virtuelle effacée"),
  "images.installees": t("Création d'images installée"),
  "images.desinstallees": t("Création d'images désinstallée"),
  "images.creee": t("Image ou vidéo créée"),
  "entrainement.installe": t("Outils d'entraînement installés"),
  "entrainement.desinstalle": t("Outils d'entraînement désinstallés"),
  "entrainement.projet_cree": t("Projet d'entraînement créé"),
  "entrainement.projet_supprime": t("Projet d'entraînement supprimé"),
  "entrainement.paires_generees": t("Exemples d'entraînement préparés"),
  "entrainement.termine": t("Entraînement terminé"),
  "entrainement.publie": t("Modèle entraîné publié"),
  "entrainement.retire": t("Modèle entraîné retiré"),
  "import.logiciel": t("Chats importés d'une autre IA"),
  "code.codex_connexion": t("Connexion de Codex lancée"),
  "code.codex_tache": t("Tâche confiée à Codex"),
  "code.sous_agent_cree": t("Sous-agent de Code créé"),
  "code.sous_agent_modifie": t("Sous-agent de Code modifié"),
  "code.sous_agent_supprime": t("Sous-agent de Code supprimé"),
  "navigateur.rattache": t("Navigateur autorisé sur l'instance par e-mail et mot de passe"),
  "telephone.relie": t("Téléphone relié par QR code"),
  "sauvegarde.reglee": t("Réglage des sauvegardes modifié"),
  "sauvegarde.faite": t("Sauvegarde faite"),
  "sauvegarde.echouee": t("Sauvegarde échouée"),
  "sauvegarde.restauration": t("Restauration d'une sauvegarde demandée"),
  "sauvegarde.restauree": t("Sauvegarde restaurée"),
  "automatisation.creee": t("Automatisation créée"),
  "automatisation.modifiee": t("Automatisation modifiée"),
  "automatisation.supprimee": t("Automatisation supprimée"),
  "automatisation.passage": t("Automatisation passée sur un message ou un document"),
  "automatisation.rangement_annule": t("Rangement d'une automatisation annulé"),
  "entreprise.reglee": t("Réglage de la connexion d'entreprise modifié"),
  "entreprise.activee": t("Connexion d'entreprise ouverte"),
  "entreprise.eteinte": t("Connexion d'entreprise fermée"),
  "entreprise.essayee": t("Connexion d'entreprise essayée"),
  "entreprise.refusee": t("Connexion d'entreprise refusée"),
  "entreprise.demande": t("Demande d'accès reçue"),
  "entreprise.demande_refusee": t("Demande d'accès refusée"),
  "entreprise.reliee": t("Compte d'entreprise relié"),
  "entreprise.deliee": t("Compte d'entreprise délié"),
  "entreprise.acces_ferme": t("Accès d'un compte fermé"),
  "entreprise.acces_rouvert": t("Accès d'un compte rouvert"),
  "employe.memoire_videe": t("Mémoire d'un agent vidée"),
  "employe.memoire_non_videe": t("Mémoire d'un agent non vidée (échec)"),
  "employe.memoire_restauree": t("Mémoire d'un agent restaurée"),
  "employe.memoire_copie_supprimee": t("Copie de la mémoire d'un agent supprimée"),
  "groupe.cree": t("Groupe créé"),
  "groupe.modifie": t("Groupe modifié"),
  "groupe.quitte": t("Groupe quitté"),
  "groupe.supprime": t("Groupe supprimé"),
  "consigne.creee": t("Consigne enregistrée"),
  "consigne.modifiee": t("Consigne modifiée"),
  "consigne.supprimee": t("Consigne supprimée"),
  "modele_metier.installe": t("Outil métier installé"),
  "modele_metier.desinstalle": t("Outil métier désinstallé"),
  "modele_metier.metier": t("Métier choisi au démarrage"),
  "document_type.depose": t("Document type déposé"),
  "document_type.supprime": t("Document type supprimé"),
  "document_type.propose": t("Valeurs proposées pour un document type"),
  "document_type.rempli": t("Document type rempli"),
  "caviardage.repere": t("Document relu pour être caviardé"),
  "traduction.lancee": t("Traduction d'un document lancée"),
  "traduction.terminee": t("Document traduit"),
  "traduction.echouee": t("Traduction d'un document échouée"),
  "traduction.arretee": t("Traduction d'un document arrêtée"),
  "traduction.supprimee": t("Traduction supprimée"),
  "banc.lance": t("Banc d'essai de modèles lancé"),
  "banc.termine": t("Banc d'essai de modèles terminé"),
  "banc.arrete": t("Banc d'essai de modèles arrêté"),
  "boite_reception.branchee": t("Boîte de réception branchée"),
  "boite_reception.retiree": t("Boîte de réception retirée"),
  "boite_reception.relevee": t("Boîte de réception relevée"),
  "boite_reception.reglee": t("Boîte de réception réglée"),
  "boite_reception.brouillon": t("Brouillon déposé dans la messagerie"),
  "anonymisation.reglage_instance": t("Masquage avant l'envoi réglé pour l'instance"),
  "anonymisation.noms_modifies": t("Liste des noms à masquer modifiée"),
  "bibliotheque.dossier_cree": t("Dossier créé dans Fichiers"),
  "bibliotheque.importe": t("Document ajouté à Fichiers"),
  "bibliotheque.modifie": t("Document de Fichiers modifié"),
  "bibliotheque.supprime": t("Document retiré de Fichiers"),
  "bibliotheque.consulte": t("Document d'une autre personne consulté"),
  "connaissances.base_creee": t("Base de connaissances créée"),
  "connaissances.base_modifiee": t("Base de connaissances modifiée"),
  "connaissances.base_supprimee": t("Base de connaissances supprimée"),
  "connaissances.documents_ajoutes": t("Documents ajoutés à une base"),
  "connaissances.document_retire": t("Document retiré d'une base"),
  "reunion.creee": t("Réunion enregistrée"),
  "reunion.bot_envoye": t("Bot envoyé en réunion"),
  "reunion.bot_echec": t("Bot de réunion en échec"),
  "reunion.bot_auto": t("Bot envoyé seul en réunion"),
  "reunion.transcrite": t("Réunion transcrite"),
  "reunion.reprise": t("Enregistrement de réunion repris"),
  "reunion.audio_efface": t("Audio de réunion effacé"),
  "reunion.partagee": t("Réunion partagée"),
  "reunion.consultee": t("Réunion d'une autre personne consultée"),
  "reunion.supprimee": t("Réunion supprimée"),
  "facture.entreprise": t("Entreprise émettrice enregistrée"),
  "facture.client": t("Client de facturation enregistré"),
  "facture.fiche_supprimee": t("Fiche de facturation supprimée"),
  "facture.brouillon": t("Brouillon de devis ou de facture créé"),
  "facture.brouillon_supprime": t("Brouillon de devis ou de facture supprimé"),
  "facture.validee": t("Devis, facture ou avoir émis"),
  "facture.devis_reponse": t("Réponse à un devis notée"),
  "facture.paiement": t("Paiement d'une facture noté"),
  "facture.imprimee": t("Devis ou facture mis en PDF"),
  "facture.exportees": t("Factures exportées"),
  "frais.depot": t("Ticket déposé dans les notes de frais"),
  "frais.depense": t("Dépense relue ou saisie"),
  "frais.depense_supprimee": t("Dépense supprimée"),
  "frais.note": t("Note de frais enregistrée"),
  "frais.note_supprimee": t("Note de frais supprimée"),
  "frais.exportee": t("Note de frais exportée"),
  "rendez_vous.cree": t("Rendez-vous créé"),
  "rendez_vous.prepare": t("Fiche de rendez-vous préparée"),
  "rendez_vous.compte_rendu": t("Compte rendu de rendez-vous rédigé"),
  "rendez_vous.taches_creees": t("Tâches de suivi créées"),
  "rendez_vous.courriel_envoye": t("Courriel de suite envoyé"),
  "rendez_vous.supprime": t("Rendez-vous supprimé"),
  "rendez_vous.preparation_veille": t("Préparation de la veille réglée"),
};

/** Les évènements qui méritent l'œil : refus, blocages, actions sur l'écran. */
const NOTABLE = new Set([
  "ecran.mode_modifie",
  "mode_expert.modifie",
  "employe.liberte",
  "employe.canal_branche",
  "fournisseur.ajoute",
  "connexion.refusee",
  "connexion.bloquee",
  "deuxfacteurs.desactive",
  "motdepasse.redefini",
  "motdepasse.reinitialise",
  "motdepasse.reinitialisation_refusee",
  "compte.adresse_refusee",
  "ecran.refuse",
  "ecran.execute",
]);

// Suit le format choisi dans Préférences, comme toute date de l'application.
const heure = (iso: string) => formaterDateHeure(iso);

export function SeancesEtJournal() {
  /*
   * `null` : pas encore lues. Une lecture qui échoue garde ce qui était
   * affiché et le dit (08/12/2026) : elle s'affichait « Aucune séance
   * ouverte. » ou « Aucune activité enregistrée. », ce qui est faux.
   */
  const [seances, setSeances] = useState<Seance[] | null>(null);
  const [entrees, setEntrees] = useState<Entree[] | null>(null);
  const [erreurSeances, setErreurSeances] = useState(false);
  const [erreurJournal, setErreurJournal] = useState(false);
  const [erreurFermeture, setErreurFermeture] = useState<string | null>(null);
  const [integrite, setIntegrite] = useState<Integrite | null>(null);
  /*
   * Qui regarde quoi. Chacun voit ses propres traces ; l'administrateur de
   * l'instance voit celles de tout le monde, parce que quelqu'un doit pouvoir
   * constater ce qui s'y passe. L'écran le dit, plutôt que de laisser croire
   * que le journal est complet quand il ne l'est pas.
   */
  const [administrateur, setAdministrateur] = useState<"profil" | "premier" | null>(null);
  const [conservation, setConservation] = useState<number | null>(null);

  const charger = useCallback(() => {
    void apiFetch("/helix/auth/sessions")
      .then((r) => {
        if (!r.ok) throw new Error(String(r.status));
        return r.json();
      })
      .then((d: { sessions?: Seance[] }) => {
        setSeances(d?.sessions ?? []);
        setErreurSeances(false);
      })
      .catch(() => setErreurSeances(true));

    void apiFetch("/helix/audit?limite=50")
      .then((r) => {
        if (!r.ok) throw new Error(String(r.status));
        return r.json();
      })
      .then(
        (
          d: {
            entrees?: Entree[];
            integrite?: Integrite;
            conservationJours?: number;
            administrateur?: "profil" | "premier" | null;
          },
        ) => {
        setEntrees(d?.entrees ?? []);
        setErreurJournal(false);
        setIntegrite(d?.integrite ?? null);
        setConservation(d?.conservationJours ?? null);
        setAdministrateur(d?.administrateur ?? null);
      })
      .catch(() => setErreurJournal(true));
  }, []);

  useEffect(charger, [charger]);

  /*
   * Le refus de l'instance se dit (08/12/2026) : la réponse n'était pas lue,
   * le poste restait dans la liste sans explication, et une instance
   * injoignable laissait une promesse rejetée sans suite.
   */
  const fermer = async (id: string) => {
    setErreurFermeture(null);
    try {
      const r = await apiFetch("/helix/auth/revoke", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id }),
      });
      if (!r.ok) {
        const corps = (await r.json().catch(() => ({}))) as { error?: { message?: string } };
        setErreurFermeture(corps.error?.message ?? t("La séance n'a pas pu être fermée."));
      }
    } catch {
      setErreurFermeture(t("L'instance n'a pas répondu."));
    }
    charger();
  };

  return (
    <>
      <Card className="mb-4">
        <h3 className="mb-1 text-lg font-semibold text-foreground">{t("Postes connectés")}</h3>
        <p className="mb-4 text-sm text-muted-foreground">
          {t("Fermez une séance et le poste concerné perd immédiatement l'accès, sans toucher aux autres.")}
        </p>

        {erreurFermeture && (
          <InfoBox tone="warning" className="mb-3">
            {erreurFermeture}
          </InfoBox>
        )}
        {erreurSeances && (
          <InfoBox tone="warning" className="mb-3">
            {t("Les séances ouvertes n'ont pas pu être lues.")}
          </InfoBox>
        )}
        {seances === null ? null : seances.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("Aucune séance ouverte.")}</p>
        ) : (
          <ul className="space-y-1.5">
            {seances.map((s) => (
              <li
                key={s.id}
                /*
                 * « Fermer » passe à la ligne quand la place manque, et le nom du
                 * poste n'est plus coupé (tournée à l'écran du 28/09/2026 : à
                 * 375 px, il tenait en 30 px, « Mac · Ch… »).
                 */
                className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-border px-3 py-2.5"
              >
                <Laptop size={16} strokeWidth={1.75} className="shrink-0 text-muted-foreground" />
                <span className="min-w-0 flex-1 basis-32">
                  <span className="block text-sm font-medium text-foreground [overflow-wrap:anywhere]">
                    {s.poste}
                    {s.courante && (
                      <span className="ms-2 rounded-full bg-muted px-2 py-0.5 text-xs font-normal text-muted-foreground">
                        {t("ce poste")}
                      </span>
                    )}
                    {s.longue && (
                      <span className="ms-2 rounded-full bg-muted px-2 py-0.5 text-xs font-normal text-muted-foreground">
                        {t("reste connecté")}
                      </span>
                    )}
                  </span>
                  <span className="block text-xs text-muted-foreground">
                    {t("Dernière activité")}{" "}{heure(s.lastSeenAt)}
                  </span>
                </span>
                {!s.courante && (
                  <Button variant="secondary" size="sm" icon={X} onClick={() => void fermer(s.id)}>
                    {t("Fermer")}
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card>
        <h3 className="mb-1 flex items-center gap-2 text-lg font-semibold text-foreground">
          <ScrollText size={18} strokeWidth={1.75} />
          {t("Journal d'activité")}
        </h3>
        <p className="mb-3 text-sm text-muted-foreground">
          {t("Chaque entrée est liée à la précédente : retirer ou modifier une ligne se voit.")}
          {conservation ? tf(" Conservé {0} jours, puis effacé.", conservation) : ""}
        </p>
        <p className="mb-3 text-sm text-muted-foreground">
          {administrateur
            ? tf("Vous administrez cette instance {0} : vous voyez l'activité de tout le monde.", administrateur === "profil"
                  ? t("(désigné dans le profil de déploiement)")
                  : t("(premier compte créé)"))
            : t("Vous voyez vos propres actions, et celles de l'instance elle-même. Celles de vos collègues ne vous regardent pas.")}
        </p>

        {integrite && (
          <InfoBox
            tone={integrite.intact ? "muted" : "warning"}
            className="mb-3"
            leading={
              integrite.intact ? (
                <ShieldCheck size={15} strokeWidth={1.75} className="text-success" />
              ) : (
                <ShieldAlert size={15} strokeWidth={1.75} />
              )
            }
          >
            {integrite.intact ? (
              tf("Journal intact : {0} entrée(s) vérifiée(s).", integrite.entrees)
            ) : (
              // Une phrase entière (08/12/2026) : les morceaux ne se traduisaient pas dans le bon ordre.
              <strong className="font-semibold">
                {tf("Journal altéré à la ligne {0} : {1}.", integrite.anomalie?.ligne ?? "?", integrite.anomalie?.raison ?? "")}
              </strong>
            )}
          </InfoBox>
        )}

        {erreurJournal && (
          <InfoBox tone="warning" className="mb-3">
            {t("Le journal d'activité n'a pas pu être lu.")}
          </InfoBox>
        )}
        {entrees === null ? null : entrees.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("Aucune activité enregistrée.")}</p>
        ) : (
          <ul className="max-h-80 space-y-0.5 overflow-y-auto">
            {entrees.map((e, i) => (
              <li key={i} className="flex items-baseline gap-3 py-1 text-sm">
                <span className="w-24 shrink-0 text-xs tabular-nums text-muted-foreground">
                  {heure(e.quand)}
                </span>
                <span
                  className={
                    NOTABLE.has(e.action) ? "font-medium text-foreground" : "text-muted-foreground"
                  }
                >
                  {LIBELLES[e.action] ?? e.action}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}

export default SeancesEtJournal;
