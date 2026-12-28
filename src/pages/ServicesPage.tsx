import { useState } from "react";
import { Link } from "react-router-dom";
import { ArrowUpRight, Boxes, EyeOff, FileDiff, FileText, Inbox, Film, Languages, Mic, Receipt, ScanText, Search, Grid2X2, Calendar, FolderOpen, GraduationCap, Workflow } from "lucide-react";
import { features } from "@/config/branding";
import { Input } from "@/components/ui/Field";
import { t } from "@/lib/i18n";

/** Chaque service ouvre son propre atelier ; pas de carte annonçant un outil inexistant. */
export function ServicesPage(){
 const [recherche,setRecherche]=useState('');
 const services=[
  // Outils métier (14/12/2026) : un agent, des compétences et des consignes posés d'un coup.
  {id:'outils-metier',titre:t("Outils métier"),description:t("Devis, e-mails clients, RH, relances, comptes rendus : des outils prêts à installer en un clic, puis à adapter."),categorie:t("Travail"),chemin:'/services/outils-metier',icone:Boxes},
  // Documents types remplis (15/12/2026) : un modèle Word et ses champs, remplis puis relus.
  {id:'documents-types',titre:t("Documents types"),description:t("Déposez vos modèles Word : les champs sont remplis depuis un Chat, une fiche ou vos réponses, puis relus avant d'écrire le document."),categorie:t("Travail"),chemin:'/services/documents-types',icone:FileText},
  // Traduire un document (24/12/2026) : le même fichier Word ou PowerPoint, dans une autre langue.
  {id:'traduction',titre:t("Traduire un document"),description:t("Le même document Word ou PowerPoint dans une autre langue, mise en page gardée, par un modèle de cette machine."),categorie:t("Travail"),chemin:'/services/traduction',icone:Languages},
  // Caviarder un document (28/12/2026) : un PDF neuf où ce qui est masqué n'existe plus.
  {id:'caviardage',titre:t("Caviarder un document"),description:t("Masquez noms, coordonnées et numéros dans un PDF avant de l'envoyer. Vous relisez, puis un nouveau PDF est créé."),categorie:t("Travail"),chemin:'/services/caviardage',icone:EyeOff},
  // Devis et factures (28/12/2026) : brouillons préparés à la main ou depuis un Chat, montants calculés, numéro à la validation.
  {id:'factures',titre:t("Devis et factures"),description:t("Préparez vos devis et factures, à la main ou depuis un Chat. Les totaux sont calculés, vous relisez et validez."),categorie:t("Travail"),chemin:'/services/factures',icone:Receipt},
  // Notes de frais (28/12/2026) : une photo de ticket, lue sur l'instance, relue à côté de l'image.
  {id:'frais',titre:t("Notes de frais"),description:t("Prenez vos tickets en photo : ils sont lus sur votre instance, vous relisez, et la note est prête pour votre comptable."),categorie:t("Travail"),chemin:'/services/frais',icone:ScanText},
  // Comparer deux documents (28/12/2026) : les différences calculées, puis expliquées.
  {id:'comparer',titre:t("Comparer deux documents"),description:t("Deux versions d'un contrat ou d'un devis : ce qui a été ajouté, retiré ou modifié, et ce que cela implique."),categorie:t("Travail"),chemin:'/services/comparer',icone:FileDiff},
  // Boîte de réception (15/12/2026) : tri, résumé et brouillons par un modèle de la machine.
  {id:'boite-reception',titre:t("Boîte de réception"),description:t("Vos derniers e-mails triés et résumés par un modèle de cette machine, avec des brouillons de réponse à relire. Rien ne part sans vous."),categorie:t("Travail"),chemin:'/services/boite-reception',icone:Inbox},
  // Automatisations (24/12/2026) : un mail ou un document arrive, l'instance le lit, le range et remplit un tableau.
  {id:'automatisations',titre:t("Automatisations"),description:t("Quand une facture arrive par e-mail, elle est lue, rangée et inscrite dans un tableau, sans vous."),categorie:t("Travail"),chemin:'/services/automatisations',icone:Workflow},
  {id:'video',titre:t("Studio vidéo"),description:t("De l'idée au montage : scènes, images, clips, titres et bande sonore."),categorie:t("Création"),chemin:'/videos',icone:Film},
  {id:'cours',titre:t("Prof particulier"),description:t("Vos cours, un prof à votre rythme et des exercices corrigés pour progresser."),categorie:t("Apprentissage"),chemin:'/services/cours',icone:GraduationCap},
  {id:'entretien',titre:t("Simulations d'entretien"),description:t("Préparez votre poste, entraînez vos réponses à l'oral et recevez un bilan personnalisé."),categorie:t("Entraînement"),chemin:'/services/entretiens',icone:Mic},
  ...(features.reunions?[{id:'reunions',titre:t("Réunions"),description:t("Retrouvez les enregistrements, transcriptions et comptes rendus de votre équipe."),categorie:t("Travail"),chemin:'/reunions',icone:Calendar}]:[]),
  ...(features.bibliotheque?[{id:'documents',titre:t("Fichiers"),description:t("Rassemblez vos documents et retrouvez les informations utiles à vos projets."),categorie:t("Travail"),chemin:'/bibliotheque',icone:FolderOpen}]:[]),
 ];
 return <div className="min-h-0 flex-1 overflow-y-auto"><div className="mx-auto max-w-6xl space-y-8 p-5 pb-12 sm:p-8 lg:p-10"><header className="space-y-4"><div className="flex items-center gap-2 text-sm font-medium text-muted-foreground"><Grid2X2 size={18} aria-hidden="true"/>{t("Services")}</div><h1 className="max-w-2xl text-3xl font-semibold leading-tight sm:text-4xl">{t("Un espace pour chaque projet.")}</h1><p className="max-w-2xl text-muted-foreground">{t("Choisissez votre outil, puis retrouvez vos créations et vos sessions dans son espace dédié.")}</p></header>
 <div className="relative max-w-md"><Search size={18} aria-hidden="true" className="pointer-events-none absolute start-3 top-3 text-muted-foreground"/><Input className="ps-10" aria-label={t("Rechercher un service")} placeholder={t("Rechercher un service")} value={recherche} onChange={e=>setRecherche(e.target.value)}/></div>
 <div className="grid gap-5 md:grid-cols-2">{services.filter(s=>(s.titre+' '+s.description+' '+s.categorie).toLocaleLowerCase().includes(recherche.toLocaleLowerCase())).map(s=><Link key={s.id} to={s.chemin} className="group flex min-h-60 flex-col rounded-3xl border border-border bg-card p-6 transition-colors hover:border-accent/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"><div className="mb-6 flex items-center justify-between"><span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-accent/10 text-accent"><s.icone size={27} strokeWidth={1.5} aria-hidden="true"/></span><span className="text-xs font-medium text-muted-foreground">{s.categorie}</span></div><h2 className="text-xl font-semibold">{s.titre}</h2><p className="mb-6 mt-2 max-w-md text-sm leading-relaxed text-muted-foreground">{s.description}</p><span className="mt-auto inline-flex items-center gap-2 text-sm font-medium">{t("Ouvrir")}<ArrowUpRight size={17} aria-hidden="true"/></span></Link>)}</div>
 </div></div>;
}
