/**
 * Un PDF neuf, fait seulement d'images JPEG, une par page (28/12/2026).
 *
 * Rien d'un autre fichier n'y entre : pas de texte, de titre, d'auteur, de
 * date, d'annotation, de pièce jointe ni d'identifiant. C'est ce qui rend le
 * caviardage définitif ; ne rien ajouter ici sans relire SECURITE.md.
 */

export interface PageImage {
  jpeg: Blob;
  /** Taille de l'image, en pixels. */
  pixels: { largeur: number; hauteur: number };
  /** Taille de la page, en points (1/72 de pouce). */
  points: { largeur: number; hauteur: number };
}

const nombre = (n: number) => String(Math.round(n * 100) / 100);

export function ecrirePdf(pages: PageImage[]): Blob {
  const morceaux: (string | Blob)[] = [];
  const places: number[] = [];
  let position = 0;
  // Tout ce qui est écrit en clair ici est en ASCII : un caractère, un octet.
  const ecrire = (m: string | Blob) => {
    morceaux.push(m);
    position += typeof m === "string" ? m.length : m.size;
  };
  const objet = (n: number, corps: () => void) => {
    places[n] = position;
    ecrire(`${n} 0 obj\n`);
    corps();
    ecrire("\nendobj\n");
  };
  ecrire("%PDF-1.4\n");
  objet(1, () => ecrire("<< /Type /Catalog /Pages 2 0 R >>"));
  objet(2, () => ecrire(`<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${3 + i * 3} 0 R`).join(" ")}] >>`));
  pages.forEach((p, i) => {
    const n = 3 + i * 3;
    const l = nombre(p.points.largeur);
    const h = nombre(p.points.hauteur);
    const dessin = `q ${l} 0 0 ${h} 0 0 cm /I Do Q`;
    objet(n, () => ecrire(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${l} ${h}] /Resources << /XObject << /I ${n + 2} 0 R >> >> /Contents ${n + 1} 0 R >>`));
    objet(n + 1, () => ecrire(`<< /Length ${dessin.length} >>\nstream\n${dessin}\nendstream`));
    objet(n + 2, () => {
      ecrire(`<< /Type /XObject /Subtype /Image /Width ${p.pixels.largeur} /Height ${p.pixels.hauteur} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.jpeg.size} >>\nstream\n`);
      ecrire(p.jpeg);
      ecrire("\nendstream");
    });
  });
  const table = position;
  const total = 3 + pages.length * 3;
  ecrire(`xref\n0 ${total}\n0000000000 65535 f \n`);
  for (let n = 1; n < total; n++) ecrire(`${String(places[n]).padStart(10, "0")} 00000 n \n`);
  ecrire(`trailer\n<< /Size ${total} /Root 1 0 R >>\nstartxref\n${table}\n%%EOF\n`);
  return new Blob(morceaux, { type: "application/pdf" });
}
