import { branding } from "@/config/branding";
import { fourchette, type Banc, type ModeleBanc, type Note } from "@/lib/banc";
import { langue, locale, t, tf } from "@/lib/i18n";

/**
 * L'image d'un banc d'essai, à partager soi-même (28/12/2026). Dessinée ici,
 * dans la fenêtre : rien ne part tant que la personne ne la publie pas. Elle
 * porte les modèles, les chiffres et la machine ; ni nom, ni question, ni
 * réponse. La fourchette y est, comme à l'écran : une note sur 24 questions
 * sans elle ferait dire à l'image plus qu'on n'a mesuré.
 */

const JEUX = ["gsm8k", "mmlu", "miennes"];
const MAX = 6;

export interface LigneImage {
  nom: string;
  /** Justes et posées, questions intégrées. */
  compte: Note | null;
  debit: number | null;
}

/** Pur : les lignes de l'image, du mieux noté au moins bien noté. */
export function lignesImage(modeles: ModeleBanc[]): LigneImage[] {
  return modeles
    .filter((m) => m.statut === "termine")
    .map((m) => {
      const n = Object.entries(m.notes).filter(([g]) => !JEUX.includes(g)).reduce<Note>((s, [, x]) => [s[0] + x[0], s[1] + x[1]], [0, 0]);
      return { nom: m.nom, compte: n[1] > 0 ? n : null, debit: m.vitesse?.debit ?? null };
    })
    .filter((l) => l.compte || l.debit !== null)
    .sort((a, b) => (b.compte ? b.compte[0] / b.compte[1] : -1) - (a.compte ? a.compte[0] / a.compte[1] : -1) || (b.debit ?? 0) - (a.debit ?? 0))
    .slice(0, MAX);
}

export async function dessinerImage(b: Banc): Promise<Blob> {
  await document.fonts.ready;
  const lignes = lignesImage(b.modeles);
  const L = 1200;
  const H = 250 + lignes.length * 86 + 70;
  const toile = document.createElement("canvas");
  toile.width = L * 2;
  toile.height = H * 2;
  const c = toile.getContext("2d");
  if (!c) throw new Error(t("L'image n'a pas pu être créée."));
  c.scale(2, 2);
  const style = getComputedStyle(document.documentElement);
  const teinte = (nom: string) => `hsl(${style.getPropertyValue(`--${nom}`).trim()})`;
  const police = getComputedStyle(document.body).fontFamily;
  const droite = langue() === "ar";
  c.direction = droite ? "rtl" : "ltr";
  /** Les abscisses se comptent depuis le début de la ligne, quel que soit le sens d'écriture. */
  const x = (v: number) => (droite ? L - v : v);
  const ecrire = (texte: string, a: number, y: number, taille: number, couleur: string, gras = 400, bout: "start" | "end" = "start", large?: number) => {
    c.font = `${gras} ${taille}px ${police}`;
    c.fillStyle = teinte(couleur);
    c.textAlign = bout;
    let s = texte;
    // Un nom trop long est coupé : `maxWidth` de la toile écraserait les lettres.
    while (large && s.length > 1 && c.measureText(s).width > large) s = `${s.slice(0, s.endsWith("…") ? -2 : -1)}…`;
    c.fillText(s, x(a), y);
  };
  const barre = (a: number, y: number, large: number, couleur: string) => {
    c.fillStyle = teinte(couleur);
    c.beginPath();
    c.roundRect(droite ? L - a - large : a, y, large, 14, 7);
    c.fill();
  };
  const nombre = (v: number, d = 0) => v.toLocaleString(locale(), { maximumFractionDigits: d });
  const pourcent = (v: number) => v.toLocaleString(locale(), { style: "percent", maximumFractionDigits: 0 });

  // Chaque morceau est isolé : en arabe, le chiffre d'une date passait devant le nom qui la précède.
  const joindre = (...morceaux: (string | undefined)[]) => morceaux.filter(Boolean).map((v) => `\u2068${v}\u2069`).join(" · ");

  c.fillStyle = teinte("background");
  c.fillRect(0, 0, L, H);
  ecrire(t("Banc d'essai des modèles"), 64, 92, 40, "foreground", 600);
  const m = b.machine;
  ecrire(joindre(m.processeur, tf("{0} Go", nombre(m.memoireGo)), m.carte), 64, 134, 22, "muted-foreground", 400, "start", L - 128);
  ecrire(t("Bonnes réponses"), 470, 196, 18, "muted-foreground");
  ecrire(t("Jetons/s"), L - 64, 196, 18, "muted-foreground", 400, "end");
  lignes.forEach((l, i) => {
    const y = 250 + i * 86;
    ecrire(l.nom, 64, y, 26, "foreground", 500, "start", 380);
    if (l.compte) {
      const [justes, posees] = l.compte;
      const [bas, haut] = fourchette(justes, posees);
      barre(470, y - 16, 240, "muted");
      barre(470, y - 16, Math.max(14, (240 * justes) / posees), "accent");
      ecrire(`${nombre(justes)}/${nombre(posees)}`, 734, y, 26, "foreground", 600);
      ecrire(tf("{0} à {1}", pourcent(bas), pourcent(haut)), 850, y, 18, "muted-foreground");
    }
    if (l.debit !== null) ecrire(nombre(l.debit, 1), L - 64, y, 26, "foreground", 600, "end");
  });
  ecrire(joindre(branding.name, new Date(b.createdAt).toLocaleDateString(locale())), 64, H - 40, 18, "muted-foreground");
  return new Promise((bon, rate) => toile.toBlob((x) => (x ? bon(x) : rate(new Error(t("L'image n'a pas pu être créée.")))), "image/png"));
}
