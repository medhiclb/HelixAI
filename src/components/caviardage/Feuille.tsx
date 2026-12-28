import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { Loader2 } from "lucide-react";
import { InfoBox } from "@/components/ui/InfoBox";
import { cn } from "@/lib/cn";
import { t, tf } from "@/lib/i18n";
import { dessiner, type DocumentOuvert, type PageLue, type Zone } from "@/lib/caviardage/document";
import type { Quad } from "@/lib/caviardage/lecture";

/**
 * Une page du document et ses caches (28/12/2026). Un clic sur un cache le
 * retire ou le remet ; la souris trace un rectangle sur le reste de la page.
 * Au clavier, la liste d'à côté commande les caches, et un rectangle se
 * déplace et se redimensionne avec les flèches. La page garde son sens, de
 * gauche à droite, même quand l'interface est en arabe.
 */

type Boite = [number, number, number, number];
export const enQuad = ([x0, y0, x1, y1]: Boite): Quad => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
const enBoite = (q: Quad): Boite => [q[0][0], q[0][1], q[2][0], q[2][1]];
/** Plus petit, un rectangle ne se voit plus : c'était un clic, pas un tracé. */
const COTE_MIN = 4;

/** `sur` : le cache sous le pointeur. Relâché sans avoir bougé, c'est un clic sur lui ; sinon, un tracé qui commence là. */
type Geste = { genre: "tracer"; x: number; y: number; sur?: string } | { genre: "toucher"; sur: string } | { genre: "deplacer" | "etirer"; id: string; x: number; y: number; depart: Boite };

export function Feuille({ doc, page, zones, resultat, agrandi, choisi, onVue, onBasculer, onTracer, onModifier, onRetirer }: {
  doc: DocumentOuvert;
  page: PageLue;
  zones: Zone[];
  /** Montrer le résultat : caches pleins, éléments gardés sans repère. */
  resultat: boolean;
  agrandi: number;
  /** Le rectangle qui vient d'être ajouté : il prend le clavier. */
  choisi: string | null;
  onVue: () => void;
  onBasculer: (id: string) => void;
  onTracer: (q: Quad) => void;
  onModifier: (id: string, q: Quad) => void;
  onRetirer: (id: string) => void;
}) {
  const place = useRef<HTMLDivElement>(null);
  const dessin = useRef<SVGSVGElement>(null);
  const [etat, setEtat] = useState<"encours" | "prete" | "echec">("encours");
  const [trace, setTrace] = useState<Boite | null>(null);
  const geste = useRef<Geste | null>(null);
  const vue = useRef(onVue);
  vue.current = onVue;

  useEffect(() => {
    const arret = new AbortController();
    setEtat("encours");
    dessiner(doc, page.numero, (1300 * agrandi) / page.largeur, arret.signal).then(
      ({ canvas }) => {
        if (arret.signal.aborted) return;
        canvas.className = "block h-auto w-full";
        canvas.setAttribute("role", "img");
        canvas.setAttribute("aria-label", tf("Page {0}", page.numero));
        place.current?.replaceChildren(canvas);
        setEtat("prete");
        vue.current();
      },
      () => {
        if (!arret.signal.aborted) setEtat("echec");
      },
    );
    return () => arret.abort();
  }, [doc, page.numero, page.largeur, agrandi]);

  useEffect(() => {
    if (choisi) dessin.current?.querySelector<SVGElement>(`[data-zone="${choisi}"]`)?.focus();
  }, [choisi]);

  const point = (e: PointerEvent): [number, number] => {
    const b = dessin.current!.getBoundingClientRect();
    const borner = (v: number, max: number) => Math.max(0, Math.min(max, v));
    return [borner(((e.clientX - b.left) / b.width) * page.largeur, page.largeur), borner(((e.clientY - b.top) / b.height) * page.hauteur, page.hauteur)];
  };
  const dansLaPage = ([x0, y0, x1, y1]: Boite): Boite => {
    const l = Math.max(COTE_MIN, Math.min(page.largeur, x1 - x0));
    const h = Math.max(COTE_MIN, Math.min(page.hauteur, y1 - y0));
    const x = Math.max(0, Math.min(page.largeur - l, x0));
    const y = Math.max(0, Math.min(page.hauteur - h, y0));
    return [x, y, x + l, y + h];
  };
  const commencer = (e: PointerEvent<SVGSVGElement>) => {
    if (e.button !== 0 || etat !== "prete" || resultat) return;
    const cible = (e.target as Element).closest("[data-zone]");
    const zone = zones.find((z) => z.id === cible?.getAttribute("data-zone"));
    const [x, y] = point(e);
    if (zone?.categorie !== "RECTANGLE") {
      // Au doigt, glisser fait défiler la page : le bouton « Ajouter un rectangle » en pose un, qu'on déplace ensuite.
      if (e.pointerType === "touch") {
        geste.current = zone ? { genre: "toucher", sur: zone.id } : null;
        return;
      }
      geste.current = { genre: "tracer", x, y, sur: zone?.id };
    } else geste.current = { genre: (e.target as Element).hasAttribute("data-coin") ? "etirer" : "deplacer", id: zone.id, x, y, depart: enBoite(zone.quads[0]!) };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const suivre = (e: PointerEvent<SVGSVGElement>) => {
    const g = geste.current;
    if (!g || g.genre === "toucher") return;
    const [x, y] = point(e);
    if (g.genre === "tracer") return setTrace([Math.min(g.x, x), Math.min(g.y, y), Math.max(g.x, x), Math.max(g.y, y)]);
    const [a, b, c, d] = g.depart;
    const [dx, dy] = [x - g.x, y - g.y];
    onModifier(g.id, enQuad(dansLaPage(g.genre === "etirer" ? [a, b, Math.max(a + COTE_MIN, c + dx), Math.max(b + COTE_MIN, d + dy)] : [a + dx, b + dy, c + dx, d + dy])));
  };
  const finir = (garder: boolean) => {
    const g = geste.current;
    if (garder && g && "sur" in g) {
      if (trace && trace[2] - trace[0] >= COTE_MIN && trace[3] - trace[1] >= COTE_MIN) onTracer(enQuad(trace));
      else if (g.sur && !(trace && Math.max(trace[2] - trace[0], trace[3] - trace[1]) >= COTE_MIN)) onBasculer(g.sur);
    }
    geste.current = null;
    setTrace(null);
  };
  const auClavier = (e: KeyboardEvent, z: Zone) => {
    if (e.key === "Delete" || e.key === "Backspace") {
      e.preventDefault();
      return onRetirer(z.id);
    }
    const sens = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (!sens) return;
    e.preventDefault();
    const pas = e.altKey ? 1 : 8;
    const [a, b, c, d] = enBoite(z.quads[0]!);
    const [dx, dy] = [sens[0]! * pas, sens[1]! * pas];
    onModifier(z.id, enQuad(dansLaPage(e.shiftKey ? [a, b, Math.max(a + COTE_MIN, c + dx), Math.max(b + COTE_MIN, d + dy)] : [a + dx, b + dy, c + dx, d + dy])));
  };

  const points = (q: Quad) => q.map((p) => p.join(",")).join(" ");
  return (
    <div className="overflow-auto rounded-xl border border-border bg-muted p-2 sm:p-4">
      <div dir="ltr" className="relative mx-auto shadow-md" style={{ width: `${agrandi * 100}%`, maxWidth: agrandi === 1 ? 900 : undefined, aspectRatio: `${page.largeur} / ${page.hauteur}` }}>
        <div ref={place} className="absolute inset-0 overflow-hidden bg-[hsl(var(--pastille-marque))]" />
        <svg
          ref={dessin}
          viewBox={`0 0 ${page.largeur} ${page.hauteur}`}
          preserveAspectRatio="none"
          className={cn("absolute inset-0 h-full w-full", !resultat && "cursor-crosshair")}
          onPointerDown={commencer}
          onPointerMove={suivre}
          onPointerUp={() => finir(true)}
          onPointerCancel={() => finir(false)}
        >
          {zones.map((z, i) => {
            const rectangle = z.categorie === "RECTANGLE";
            if (resultat && !z.actif) return null;
            const boite = enBoite(z.quads[0]!);
            return (
              <g
                key={z.id}
                data-zone={z.id}
                className={cn(!resultat && "cursor-pointer", rectangle && "touch-none", "group/zone outline-none")}
                {...(rectangle && !resultat
                  ? {
                      tabIndex: 0,
                      role: "button",
                      "aria-label": tf("Rectangle {0}. Flèches pour le déplacer, Maj et flèches pour changer sa taille, Suppr pour le retirer.", i + 1),
                      onKeyDown: (e: KeyboardEvent) => auClavier(e, z),
                    }
                  : { "aria-hidden": true })}
              >
                {!rectangle && !resultat && <title>{z.actif ? t("Masqué. Cliquez pour le garder.") : t("Gardé. Cliquez pour le masquer.")}</title>}
                {z.quads.map((q, k) => (
                  <polygon
                    key={k}
                    points={points(q)}
                    vectorEffect="non-scaling-stroke"
                    className={cn(
                      resultat ? "fill-overlay" : z.actif ? "fill-overlay/75 hover:fill-overlay/60" : "fill-info/5 stroke-info hover:fill-info/20",
                      "group-focus-visible/zone:stroke-info",
                    )}
                    strokeWidth={z.actif ? 3 : 1.5}
                    strokeDasharray={z.actif ? undefined : "4 3"}
                  />
                ))}
                {rectangle && !resultat && (
                  <circle data-coin="" cx={boite[2]} cy={boite[3]} r={page.largeur / 90} className={cn("touch-none fill-info", !z.actif && "opacity-50")} style={{ cursor: "nwse-resize" }} />
                )}
              </g>
            );
          })}
          {trace && <polygon points={points(enQuad(trace))} className="fill-overlay/50" />}
        </svg>
        {etat === "encours" && (
          <div className="absolute inset-0 flex items-center justify-center" role="status" aria-label={t("Chargement")}>
            <Loader2 size={24} className="animate-spin text-info" aria-hidden="true" />
          </div>
        )}
        {etat === "echec" && <InfoBox tone="warning" className="absolute inset-x-4 top-4 bg-card">{t("Cette page n'a pas pu être dessinée.")}</InfoBox>}
      </div>
    </div>
  );
}
