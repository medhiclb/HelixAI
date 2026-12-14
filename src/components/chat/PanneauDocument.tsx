import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, Check, Code2, Copy, FileText, Loader2, Redo2, TextSelect, Undo2, X } from "lucide-react";
import { IconButton } from "@/components/ui/IconButton";
import { SegmentedTabs } from "@/components/ui/SegmentedTabs";
import { Select } from "@/components/ui/Select";
import { TexteRiche } from "@/components/ui/TexteRiche";
import { BoutonExport } from "./MessageList";
import { exporterDocx, exporterPdf } from "@/lib/pdf";
import { copierTexte } from "@/lib/pressePapiers";
import { ADRESSE_APERCU_HTML, estPageHtml, pageApercuHtml, texteAExporter, type DocumentCote, type OrigineVersion } from "@/lib/documentCote";
import type { DocumentCoteControle } from "@/hooks/useDocumentCote";
import { cn } from "@/lib/cn";
import { t, tf } from "@/lib/i18n";

/**
 * Panneau « Document » à côté du Chat (10/12/2026, hooks/useDocumentCote.ts).
 *
 * Large fenêtre : à droite du Chat, qui reste utilisable à gauche (c'est de
 * sa zone de saisie que partent les demandes de révision). Fenêtre étroite :
 * le panneau prend toute la largeur, avec « Revenir au Chat » ; le bandeau
 * au-dessus de la zone de saisie (`BandeauDocument`) le rouvre.
 *
 * Rien n'y est exécuté : l'aperçu passe par `TexteRiche`, comme les
 * réponses (aucun HTML interprété), et le champ de modification est un
 * `<textarea>`, du texte brut. Le code n'a pas d'aperçu : il reste du texte,
 * de gauche à droite quelle que soit la langue de l'interface.
 *
 * Seule exception, demandée (14/12/2026) : le mode « Rendu » d'une page HTML
 * ou SVG, qui l'affiche en vrai dans un cadre isolé et sans réseau
 * (`RenduHtml` plus bas, SECURITE.md § 73).
 */

const LIBELLE_ORIGINE: Record<OrigineVersion, () => string> = {
  reponse: () => t("depuis une réponse"),
  main: () => t("modifiée à la main"),
  ia: () => t("révisée par le modèle"),
};

/*
 * À partir de 1100 px de fenêtre, le panneau se met à côté du Chat plutôt que
 * par-dessus (`min-[1100px]:`). Écrit en toutes lettres dans chaque classe :
 * Tailwind ne voit pas une classe assemblée.
 */

export function PanneauDocument({
  doc,
  visibleEtroit,
  onRevenirAuChat,
}: {
  doc: DocumentCoteControle;
  /** Fenêtre étroite : le panneau est affiché (sinon le Chat l'est). */
  visibleEtroit: boolean;
  onRevenirAuChat: () => void;
}) {
  const document = doc.document && doc.document !== "illisible" ? (doc.document as DocumentCote) : null;
  const version = doc.version;
  const code = version?.genre === "code";
  const page = version ? estPageHtml({ ...version, texte: doc.texte }) : false;
  const [vue, setVue] = useState<"apercu" | "modifier" | "rendu">("apercu");
  const apercu = useRef<HTMLDivElement>(null);
  const champ = useRef<HTMLTextAreaElement>(null);
  const [copie, setCopie] = useState<"repos" | "fait" | "refus">("repos");
  const [erreurExport, setErreurExport] = useState<string | null>(null);

  // Le code se modifie dans le champ : il n'a pas d'aperçu. Une page HTML se montre aussi rendue.
  const rendu = page && vue === "rendu";
  const modifier = !rendu && (code || vue === "modifier");

  // Le passage choisi est effacé (révision faite, autre version) : la sélection du champ aussi.
  useEffect(() => {
    if (!doc.passage && champ.current && champ.current.selectionStart !== champ.current.selectionEnd) {
      champ.current.setSelectionRange(champ.current.selectionEnd, champ.current.selectionEnd);
    }
  }, [doc.passage]);

  if (!document || !version) return null;
  const total = document.versions.length;
  const rang = document.courante;
  const aExporter = texteAExporter({ ...version, texte: doc.texte });

  const copier = async () => {
    const ok = await copierTexte(doc.texte);
    setCopie(ok ? "fait" : "refus");
    window.setTimeout(() => setCopie("repos"), 2500);
  };

  return (
    <section
      aria-label={t("Document à côté du Chat")}
      className={cn(
        "absolute inset-0 z-20 flex-col bg-background",
        visibleEtroit ? "flex" : "hidden",
        "min-[1100px]:static min-[1100px]:z-auto min-[1100px]:flex min-[1100px]:w-[48%] min-[1100px]:max-w-[820px] min-[1100px]:shrink-0 min-[1100px]:border-s min-[1100px]:border-border",
      )}
    >
      {/* En-tête : retour (étroit), titre, versions, fermeture. */}
      <header className="flex shrink-0 items-center gap-2 border-b border-border px-3 py-2">
        <IconButton
          icon={ArrowLeft}
          label={t("Revenir au Chat")}
          onClick={onRevenirAuChat}
          className="min-[1100px]:hidden rtl:[&>svg]:-scale-x-100"
        />
        {code ? (
          <Code2 size={16} strokeWidth={1.75} className="shrink-0 text-muted-foreground" />
        ) : (
          <FileText size={16} strokeWidth={1.75} className="shrink-0 text-muted-foreground" />
        )}
        <h2 dir="auto" className="min-w-0 flex-1 truncate text-sm font-medium text-foreground" title={doc.titre}>
          {doc.titre}
        </h2>
        <IconButton icon={Undo2} label={t("Version précédente")} disabled={rang <= 0} onClick={() => doc.allerAVersion(rang - 1)} size={30} iconSize={16} className="rtl:[&>svg]:-scale-x-100" />
        <IconButton icon={Redo2} label={t("Version suivante")} disabled={rang >= total - 1} onClick={() => doc.allerAVersion(rang + 1)} size={30} iconSize={16} className="rtl:[&>svg]:-scale-x-100" />
        <IconButton icon={X} label={t("Fermer le document")} onClick={doc.fermer} size={30} iconSize={16} />
      </header>

      {/* Barre d'outils : versions, aperçu ou modification, copie et exports. */}
      <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-border px-3 py-2">
        <Select
          className="w-auto min-w-[11rem] max-w-full"
          value={String(rang)}
          onChange={(v) => doc.allerAVersion(Number(v))}
          options={document.versions.map((v, i) => ({
            value: String(i),
            label: `${tf("Version {0} sur {1}", i + 1, total)} · ${LIBELLE_ORIGINE[v.origine]()}`,
          }))}
        />
        {page && (
          <SegmentedTabs
            size="sm"
            value={rendu ? "rendu" : "modifier"}
            onChange={(v) => {
              if (v === "rendu") doc.validerSaisie();
              setVue(v as "modifier" | "rendu");
            }}
            options={[
              { id: "modifier", label: t("Modifier") },
              { id: "rendu", label: t("Rendu") },
            ]}
          />
        )}
        {!code && (
          <SegmentedTabs
            size="sm"
            value={vue === "modifier" ? "modifier" : "apercu"}
            onChange={(v) => {
              if (v === "apercu") doc.validerSaisie();
              setVue(v as "apercu" | "modifier");
            }}
            options={[
              { id: "apercu", label: t("Aperçu") },
              { id: "modifier", label: t("Modifier") },
            ]}
          />
        )}
        <div className="ms-auto flex flex-wrap items-center gap-1">
          <button
            type="button"
            onClick={() => void copier()}
            className="inline-flex items-center gap-1.5 rounded-md px-1.5 py-1 text-xs text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            title={t("Copier le document")}
          >
            {copie === "fait" ? <Check size={13} strokeWidth={2.25} className="text-success" /> : <Copy size={13} strokeWidth={1.75} />}
            {copie === "fait" ? t("Copié") : copie === "refus" ? t("Copie refusée par le système") : t("Copier")}
          </button>
          <BoutonExport
            libelle={t("PDF")}
            fait={t("PDF enregistré")}
            aide={t("Enregistrer le document en PDF")}
            exporter={() => {
              doc.validerSaisie();
              // L'aperçu affiché sert à l'impression si l'instance ne met pas le PDF en page ; sinon le texte, échappé par le navigateur.
              const html = !modifier && apercu.current ? apercu.current.innerHTML : null;
              const pre = window.document.createElement("pre");
              pre.textContent = aExporter;
              return exporterPdf(aExporter, html ?? pre.outerHTML);
            }}
            onErreur={setErreurExport}
          />
          <BoutonExport
            libelle={t("Word")}
            fait={t("Word enregistré")}
            aide={t("Enregistrer le document en Word")}
            exporter={() => {
              doc.validerSaisie();
              return exporterDocx(aExporter);
            }}
            onErreur={setErreurExport}
          />
        </div>
      </div>

      <div className={cn("min-h-0 flex-1", rendu ? "overflow-hidden" : "overflow-y-auto")}>
        {rendu ? (
          <RenduHtml html={doc.texte} titre={doc.titre} />
        ) : modifier ? (
          <textarea
            ref={champ}
            value={doc.texte}
            onChange={(e) => doc.saisir(e.target.value)}
            onBlur={doc.validerSaisie}
            onSelect={(e) => {
              const c = e.currentTarget;
              doc.choisirPassage(c.selectionStart, c.selectionEnd, c.value);
            }}
            spellCheck={!code}
            dir={code ? "ltr" : "auto"}
            aria-label={code ? t("Code du document") : t("Texte du document")}
            className={cn(
              "block h-full min-h-[16rem] w-full resize-none bg-transparent px-5 py-4 text-foreground outline-none",
              code ? "whitespace-pre font-mono text-[13px] leading-relaxed" : "text-[15px] leading-relaxed",
            )}
            wrap={code ? "off" : "soft"}
          />
        ) : (
          <div ref={apercu} className="px-5 py-4 text-[15px] leading-relaxed text-foreground">
            <TexteRiche texte={doc.texte} />
          </div>
        )}
      </div>

      {/* Ce que la prochaine demande fera, et ce qu'a fait la dernière. */}
      <footer className="shrink-0 space-y-1 border-t border-border px-4 py-2 text-xs text-muted-foreground">
        {doc.enRevision ? (
          <p className="flex items-center gap-1.5">
            <Loader2 size={12} className="shrink-0 animate-spin" />
            {t("Le modèle révise le document : il changera à la fin de sa réponse.")}
          </p>
        ) : doc.passage ? (
          <p className="flex items-center gap-1.5 text-foreground">
            <TextSelect size={12} strokeWidth={1.75} className="shrink-0" />
            <span className="min-w-0 flex-1">
              {tf("Passage sélectionné ({0} caractères) : votre prochaine demande dans le Chat ne modifiera que lui.", doc.passage.texte.length)}
            </span>
          </p>
        ) : rendu ? (
          <p>{t("La page s'exécute dans un cadre isolé, sans accès au réseau ni à vos données. Pour la changer, passez en « Modifier » ou demandez une modification dans le Chat.")}</p>
        ) : (
          <p>
            {modifier
              ? t("Modifiez le texte ici, ou demandez une modification dans le Chat. Sélectionnez un passage pour ne faire modifier que lui.")
              : t("Demandez une modification dans le Chat : le modèle reçoit le document et renvoie sa version révisée.")}
          </p>
        )}
        {doc.note && !doc.enRevision && (
          <p role={doc.note.ton === "erreur" ? "alert" : "status"} className={cn(doc.note.ton === "ok" && "text-success", doc.note.ton === "erreur" && "text-destructive")}>
            {doc.note.texte}
          </p>
        )}
        {erreurExport && (
          <p role="alert" className="text-destructive">
            {erreurExport}
          </p>
        )}
      </footer>
    </section>
  );
}

/**
 * Mode « Rendu » d'une page HTML ou SVG (14/12/2026, SECURITE.md § 73).
 *
 * Le cadre charge la page de chargement `public/apercu-html.html`, qui a sa
 * propre politique sans réseau, puis reçoit la page par `postMessage` quand
 * elle le demande. `sandbox="allow-scripts"` et rien d'autre : sans
 * `allow-same-origin`, la page n'a ni stockage ni accès à l'application ;
 * sans `allow-top-navigation`, `allow-popups` ni `allow-forms`, elle ne quitte
 * pas son cadre. `srcdoc` n'est pas utilisé : le cadre hériterait de la
 * politique de l'application, qui bloque les scripts en ligne
 * (src/lib/documentCote.ts).
 *
 * Chaque nouveau texte recharge le cadre (`key`) : la page de chargement ne
 * reçoit qu'une page, puis s'efface derrière elle.
 */
export function RenduHtml({ html, titre }: { html: string; titre: string }) {
  const cadre = useRef<HTMLIFrameElement>(null);
  const contenu = useMemo(() => pageApercuHtml(html), [html]);
  const cle = useMemo(() => empreinte(contenu), [contenu]);

  useEffect(() => {
    const ecouter = (e: MessageEvent) => {
      const fenetre = cadre.current?.contentWindow;
      // Seul le cadre parle ici, et seule sa demande « prête » est entendue.
      if (!fenetre || e.source !== fenetre) return;
      const donnees: unknown = e.data;
      if (!donnees || typeof donnees !== "object" || (donnees as { helixApercu?: unknown }).helixApercu !== "pret") return;
      // Origine opaque (« null ») : `*` est la seule cible possible ; le destinataire est ce cadre précis.
      fenetre.postMessage({ helixApercu: "page", html: contenu }, "*");
    };
    window.addEventListener("message", ecouter);
    return () => window.removeEventListener("message", ecouter);
  }, [contenu]);

  return (
    <iframe
      key={cle}
      ref={cadre}
      src={ADRESSE_APERCU_HTML}
      sandbox="allow-scripts"
      referrerPolicy="no-referrer"
      title={tf("Rendu de « {0} »", titre)}
      className="block h-full w-full border-0 bg-white"
    />
  );
}

/** Empreinte courte d'un texte (FNV-1a), pour recharger le cadre quand la page change. */
function empreinte(texte: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < texte.length; i++) {
    h ^= texte.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return `${texte.length}-${(h >>> 0).toString(36)}`;
}

/**
 * Bandeau au-dessus de la zone de saisie tant que le document est ouvert :
 * il dit que les messages vont au document, rouvre le panneau sur une fenêtre
 * étroite, et ferme le document.
 */
export function BandeauDocument({
  doc,
  onAfficher,
  erreur,
}: {
  doc: DocumentCoteControle;
  onAfficher: () => void;
  erreur: string | null;
}) {
  return (
    <div className="mb-2 space-y-1">
      <div className="flex min-w-0 items-center gap-2 rounded-xl border border-primary/25 bg-primary/[0.06] px-3 py-1.5 text-sm text-foreground">
        <FileText size={14} strokeWidth={1.75} className="shrink-0 text-primary" />
        <span className="min-w-0 flex-1 truncate">
          {doc.passage
            ? t("Vos messages modifient le passage sélectionné du document.")
            : tf("Vos messages modifient le document « {0} ».", doc.titre)}
        </span>
        <button
          type="button"
          onClick={onAfficher}
          className="shrink-0 rounded-md px-2 py-0.5 text-xs font-medium text-primary hover:bg-primary/10 min-[1100px]:hidden"
        >
          {t("Afficher")}
        </button>
        <button
          type="button"
          onClick={doc.fermer}
          className="shrink-0 rounded-md px-2 py-0.5 text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
        >
          {t("Fermer le document")}
        </button>
      </div>
      {erreur && (
        <p role="alert" className="px-1 text-xs text-destructive">
          {erreur}
        </p>
      )}
    </div>
  );
}

export default PanneauDocument;
