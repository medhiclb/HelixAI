import { Fragment, memo, useMemo, useState, type ReactNode } from "react";
import { Check, Copy, TriangleAlert } from "lucide-react";
import { cn } from "@/lib/cn";
import { t } from "@/lib/i18n";
import { copierTexte } from "@/lib/pressePapiers";

/**
 * Texte d'un modèle, mis en forme.
 *
 * Les modèles écrivent en Markdown même quand on leur demande de ne pas le
 * faire : affiché tel quel, « **facture.txt** » garde ses astérisques. Ce
 * composant en rend le sous-ensemble courant (paragraphes, titres, listes,
 * citations, tableaux, blocs de code, gras, italique, code en ligne) en
 * éléments React.
 *
 * Aucun HTML n'est interprété : tout passe par des nœuds texte, un modèle ne
 * peut donc rien injecter dans la page. Les liens restent du texte : un lien
 * cliquable écrit par un modèle est une invitation à l'hameçonnage.
 *
 * Sauf `liens` (23/10/2026, nouveautés d'une version) : le texte vient alors
 * des notes de publication de l'éditeur, et `[texte](https://…)` devient un
 * lien, en https seulement, ouvert hors de l'application (`target="_blank"`,
 * que la fenêtre principale remet au navigateur du système, main.cjs). Tout
 * autre schéma (`javascript:`, `file:`, `data:`…) reste du texte.
 *
 * Sens d'écriture (30/09/2026) : chaque bloc porte `dir="auto"`. Une réponse en
 * arabe dans une interface française s'aligne à droite, une réponse en français
 * dans une interface arabe à gauche, paragraphe par paragraphe. Le code, lui,
 * reste de gauche à droite (`dir="ltr"`), quelle que soit la langue autour.
 */

type Bloc =
  | { type: "paragraphe"; lignes: string[] }
  | { type: "titre"; niveau: number; texte: string }
  /** `debut` : numéro du premier élément d'une liste numérotée (« 4. » après un paragraphe). */
  | { type: "liste"; ordonnee: boolean; elements: string[]; debut?: number }
  | { type: "citation"; lignes: string[] }
  | { type: "code"; texte: string; langage?: string }
  /** `alignements` : un par colonne, tiré de la ligne de tirets (« :---: »). */
  | { type: "tableau"; entete: string[]; alignements: Alignement[]; rangees: string[][] }
  | { type: "filet" };

type Alignement = "start" | "center" | "end";

const PUCE = /^\s*[-*•]\s+(.*)$/;
const NUMERO = /^\s*\d+[.)]\s+(.*)$/;

/** Une ligne de trois tirets ou plus, seule : une séparation. */
const FILET = /^\s*(?:-\s*){3,}$|^\s*(?:\*\s*){3,}$/;
/** La ligne de tirets qui fait d'une ligne à barres l'en-tête d'un tableau. */
const TIRETS = /^\s*\|?\s*:?-+:?\s*(?:\|\s*:?-+:?\s*)*\|?\s*$/;

/** Les cellules d'une ligne : coupées aux barres, sauf « \\| » et celles d'un code en ligne. */
function cellules(ligne: string): string[] {
  const brut = ligne.trim().replace(/^\|/, "").replace(/(^|[^\\])\|$/, "$1");
  return (brut.match(/(?:\\\||`[^`]*`|[^|])+|(?<=\|)(?=\||$)|^(?=\|)/g) ?? []).map((c) => c.replace(/\\\|/g, "|").trim());
}

/** Un tableau commence-t-il à cette ligne ? Il faut autant de colonnes dans l'en-tête que de tirets dessous. */
function debutTableau(lignes: string[], i: number): boolean {
  const dessous = lignes[i + 1];
  return Boolean(
    lignes[i]?.includes("|") && dessous?.includes("|") && TIRETS.test(dessous) && cellules(lignes[i] ?? "").length === cellules(dessous).length,
  );
}

function decouper(texte: string): Bloc[] {
  const blocs: Bloc[] = [];
  const lignes = texte.replace(/\r\n?/g, "\n").split("\n");
  for (let i = 0; i < lignes.length; i++) {
    const ligne = lignes[i] ?? "";
    if (/^\s*```/.test(ligne)) {
      const corps: string[] = [];
      for (i++; i < lignes.length && !/^\s*```/.test(lignes[i] ?? ""); i++) corps.push(lignes[i] ?? "");
      const langage = /^\s*```+\s*([\w+#.-]{1,20})/.exec(ligne)?.[1];
      blocs.push({ type: "code", texte: corps.join("\n"), ...(langage ? { langage } : {}) });
      continue;
    }
    if (!ligne.trim()) continue;
    const titre = /^(#{1,4})\s+(.*)$/.exec(ligne);
    if (titre) {
      blocs.push({ type: "titre", niveau: titre[1]?.length ?? 1, texte: titre[2] ?? "" });
      continue;
    }
    if (FILET.test(ligne)) {
      blocs.push({ type: "filet" });
      continue;
    }
    if (debutTableau(lignes, i)) {
      const entete = cellules(ligne);
      const alignements = cellules(lignes[i + 1] ?? "").map((c): Alignement => (/^:-+:$/.test(c) ? "center" : c.endsWith(":") ? "end" : "start"));
      const rangees: string[][] = [];
      for (i += 2; i < lignes.length && (lignes[i] ?? "").includes("|") && (lignes[i] ?? "").trim(); i++) {
        const c = cellules(lignes[i] ?? "");
        // Autant de cellules que l'en-tête : une ligne trop courte, ou encore en train de s'écrire, ne décale rien.
        rangees.push(entete.map((_, j) => c[j] ?? ""));
      }
      i--;
      blocs.push({ type: "tableau", entete, alignements, rangees });
      continue;
    }
    if (/^\s*>/.test(ligne)) {
      const corps: string[] = [];
      for (; i < lignes.length && /^\s*>/.test(lignes[i] ?? ""); i++) corps.push((lignes[i] ?? "").replace(/^\s*>\s?/, ""));
      i--;
      blocs.push({ type: "citation", lignes: corps });
      continue;
    }
    if (PUCE.test(ligne) || NUMERO.test(ligne)) {
      const ordonnee = !PUCE.test(ligne);
      const motif = ordonnee ? NUMERO : PUCE;
      const elements: string[] = [];
      for (; i < lignes.length && motif.test(lignes[i] ?? ""); i++) elements.push(motif.exec(lignes[i] ?? "")?.[1] ?? "");
      i--;
      /*
       * Une liste numérotée coupée par un paragraphe reprend à son numéro
       * (08/12/2026) : « 3. » après une explication s'affichait « 1. ».
       */
      const debut = ordonnee ? Number(/^\s*(\d+)/.exec(ligne)?.[1] ?? 1) : undefined;
      blocs.push({ type: "liste", ordonnee, elements, ...(debut !== undefined && debut !== 1 ? { debut } : {}) });
      continue;
    }
    const corps: string[] = [];
    for (; i < lignes.length; i++) {
      const l = lignes[i] ?? "";
      if (!l.trim() || /^\s*```/.test(l) || /^#{1,4}\s/.test(l) || /^\s*>/.test(l) || PUCE.test(l) || NUMERO.test(l) || FILET.test(l) || (corps.length > 0 && debutTableau(lignes, i))) break;
      corps.push(l);
    }
    i--;
    blocs.push({ type: "paragraphe", lignes: corps });
  }
  return blocs;
}

/** Un lien `[texte](https://…)` ; l'adresse s'arrête au premier blanc, et admet un niveau de parenthèses (une page de Wikipédia). */
const LIEN = /\[([^\]\n]+)\]\((https:\/\/(?:[^()\s]|\([^()\s]*\))+)\)/g;

/** Gras, italique, code en ligne, et liens https quand `liens` est demandé. */
function enLigne(texte: string, liens = false): ReactNode[] {
  if (!liens) return formater(texte, 0);
  const morceaux: ReactNode[] = [];
  let dernier = 0;
  let n = 1;
  let m: RegExpExecArray | null;
  LIEN.lastIndex = 0;
  while ((m = LIEN.exec(texte))) {
    if (m.index > dernier) morceaux.push(...formater(texte.slice(dernier, m.index), n++ * 1000));
    let adresse: URL | null = null;
    try {
      adresse = new URL(m[2] ?? "");
    } catch {
      adresse = null;
    }
    morceaux.push(
      adresse && adresse.protocol === "https:" ? (
        <a
          key={`l${n++}`}
          href={adresse.href}
          target="_blank"
          rel="noreferrer noopener"
          className="text-foreground underline underline-offset-4 hover:no-underline"
        >
          {m[1]}
        </a>
      ) : (
        m[1]
      ),
    );
    dernier = m.index + m[0].length;
  }
  if (dernier < texte.length) morceaux.push(...formater(texte.slice(dernier), n * 1000));
  return morceaux;
}

function formater(texte: string, base: number): ReactNode[] {
  const morceaux: ReactNode[] = [];
  const motif = /(`[^`\n]+`)|(\*\*[^*\n]+\*\*)|(__[^_\n]+__)|(\*[^*\s][^*\n]*\*)/g;
  let dernier = 0;
  let m: RegExpExecArray | null;
  let n = base;
  while ((m = motif.exec(texte))) {
    if (m.index > dernier) morceaux.push(texte.slice(dernier, m.index));
    const brut = m[0];
    if (m[1]) morceaux.push(<code key={n++} dir="ltr" className="rounded bg-muted px-1 py-0.5 text-[0.9em]">{brut.slice(1, -1)}</code>);
    else if (m[2] || m[3]) morceaux.push(<strong key={n++} className="font-semibold text-foreground">{brut.slice(2, -2)}</strong>);
    else morceaux.push(<em key={n++}>{brut.slice(1, -1)}</em>);
    dernier = m.index + brut.length;
  }
  if (dernier < texte.length) morceaux.push(texte.slice(dernier));
  return morceaux;
}

/** Le même bloc que la fois d'avant ? Comparé par son contenu : le découpage en refait des neufs à chaque fois. */
function memeBloc(a: Bloc, b: Bloc): boolean {
  return a.type === b.type && JSON.stringify(a) === JSON.stringify(b);
}

export function TexteRiche({ texte, className, liens = false }: { texte: string; className?: string; liens?: boolean }) {
  /*
   * Découpé une fois par texte (08/12/2026), et chaque bloc redessiné seulement
   * s'il a changé (23/12/2026) : pendant qu'une longue réponse s'écrit, seul
   * son dernier bloc bouge, et tout était remis en forme à chaque morceau.
   */
  const blocs = useMemo(() => decouper(texte), [texte]);
  return (
    <div className={cn("space-y-2 break-words", className)}>
      {blocs.map((b, i) => (
        <BlocRiche key={i} bloc={b} liens={liens} />
      ))}
    </div>
  );
}

/** Un bloc de code, son langage quand le modèle le dit, et « Copier » (23/12/2026). */
function BlocCode({ texte, langage }: { texte: string; langage?: string }) {
  const [etat, setEtat] = useState<"copie" | "echec" | null>(null);
  const copier = async () => {
    setEtat((await copierTexte(texte)) ? "copie" : "echec");
    setTimeout(() => setEtat(null), 2000);
  };
  const Icone = etat === "copie" ? Check : etat === "echec" ? TriangleAlert : Copy;
  return (
    <div className="overflow-hidden rounded-lg bg-muted">
      {/* Hors du `pre` : l'export en PDF ou Word et la sélection à la souris ne prennent que le code. */}
      <div data-hors-export className="flex select-none items-center justify-between gap-2 ps-3 pe-1.5 pt-1 text-xs text-muted-foreground">
        <span dir="ltr">{langage}</span>
        <button type="button" onClick={() => void copier()} className="inline-flex items-center gap-1 rounded-md px-1.5 py-1 hover:bg-background hover:text-foreground">
          <Icone size={12} strokeWidth={1.75} className={cn("shrink-0", etat === "echec" && "text-destructive")} />
          {etat === "copie" ? t("Copié") : etat === "echec" ? t("Copie impossible") : t("Copier")}
        </button>
      </div>
      <pre dir="ltr" className="overflow-x-auto px-3 pb-2 pt-1 text-[0.85em] leading-relaxed">
        {texte}
      </pre>
    </div>
  );
}

const ALIGNE: Record<Alignement, string> = { start: "text-start", center: "text-center", end: "text-end" };

const BlocRiche = memo(
  function BlocRiche({ bloc: b, liens }: { bloc: Bloc; liens: boolean }) {
    switch (b.type) {
      case "titre":
        return (
          <p dir="auto" className="font-semibold text-foreground">
            {enLigne(b.texte, liens)}
          </p>
        );
      case "liste": {
        const Liste = b.ordonnee ? "ol" : "ul";
        return (
          <Liste dir="auto" start={b.debut} className={cn("space-y-0.5 ps-5", b.ordonnee ? "list-decimal" : "list-disc")}>
            {b.elements.map((e, j) => (
              <li key={j}>{enLigne(e, liens)}</li>
            ))}
          </Liste>
        );
      }
      case "citation":
        return (
          <blockquote dir="auto" className="border-s-2 border-border ps-3 text-muted-foreground">
            <Lignes lignes={b.lignes} liens={liens} />
          </blockquote>
        );
      case "code":
        return <BlocCode texte={b.texte} langage={b.langage} />;
      case "filet":
        return <hr className="border-border" />;
      case "tableau":
        // Un tableau plus large que le Chat défile dans son cadre, pas la page.
        return (
          <div className="overflow-x-auto rounded-lg border border-border">
            <table dir="auto" className="w-full border-collapse text-[0.92em]">
              <thead className="bg-muted">
                <tr>
                  {b.entete.map((c, j) => (
                    <th key={j} className={cn("px-3 py-1.5 font-semibold text-foreground", ALIGNE[b.alignements[j] ?? "start"])}>
                      {enLigne(c, liens)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {b.rangees.map((r, i) => (
                  <tr key={i} className="border-t border-border">
                    {r.map((c, j) => (
                      <td key={j} className={cn("px-3 py-1.5 align-top", ALIGNE[b.alignements[j] ?? "start"])}>
                        {enLigne(c, liens)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
      default:
        return (
          <p dir="auto">
            <Lignes lignes={b.lignes} liens={liens} />
          </p>
        );
    }
  },
  (avant, apres) => avant.liens === apres.liens && memeBloc(avant.bloc, apres.bloc),
);

function Lignes({ lignes, liens }: { lignes: string[]; liens: boolean }) {
  return lignes.map((l, j) => (
    <Fragment key={j}>
      {j > 0 && <br />}
      {enLigne(l, liens)}
    </Fragment>
  ));
}

export default TexteRiche;
