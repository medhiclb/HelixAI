/*
 * Le faux serveur IMAP de la démonstration de Gaspard (capturer.mjs, étape
 * `demo-gaspard`, 15/12/2026), repris de scripts/essai-boite-reception.mjs :
 * TLS sur 127.0.0.1, certificat fabriqué par gateway/src/certificat.ts pour un
 * nom en `.example`, lecture seule (EXAMINE, UID SEARCH, UID FETCH), APPEND
 * accepté sans rien garder. La passerelle d'essai y est conduite par son
 * module préalable (prealable.mjs, `HELIX_CAPTURES_IMAP`) : elle croit parler
 * au serveur nommé, sur le port 993.
 *
 * Les messages sont ceux de la scène (scenes/gaspard.fr.mjs), tous fictifs.
 */
import { randomBytes } from "node:crypto";
import tls from "node:tls";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const crlf = (lignes) => lignes.join("\r\n");
/** Date d'en-tête RFC 5322, à l'heure de Paris (le décalage d'hiver suffit pour décembre). */
const dateCourriel = (d) => {
  const jours = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const mois = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const p = new Date(d.getTime() + 3600_000);
  const deux = (n) => String(n).padStart(2, "0");
  return `${jours[p.getUTCDay()]}, ${p.getUTCDate()} ${mois[p.getUTCMonth()]} ${p.getUTCFullYear()} ${deux(p.getUTCHours())}:${deux(p.getUTCMinutes())}:00 +0100`;
};

export async function demarrerFauxImap(racine, { hote, adresse, courriels }) {
  const { fabriquerAutoSigne } = await import(pathToFileURL(join(racine, "gateway", "src", "certificat.ts")).href);
  const certificat = fabriquerAutoSigne(hote, [hote], []);
  const motDePasse = `Demo-${randomBytes(9).toString("hex")}`;
  const maintenant = Date.now();
  // Le plus récent a le plus grand UID : la passerelle les range ainsi, du plus récent au plus ancien.
  const messages = courriels.map((c, i) => ({
    uid: 200 + courriels.length - i,
    // `brut` : un message entier, pièces jointes comprises (scripts/essai-automatisations.mjs).
    brut: c.brut ?? crlf([
      `From: ${c.de}`,
      `To: ${adresse}`,
      `Subject: ${c.objet}`,
      `Date: ${dateCourriel(new Date(maintenant - c.ilYaMinutes * 60_000))}`,
      `Message-ID: <demo-${200 + courriels.length - i}@maple-rye.example>`,
      "MIME-Version: 1.0",
      "Content-Type: text/plain; charset=utf-8",
      "Content-Transfer-Encoding: 8bit",
      "",
      ...c.corps.split("\n"),
    ]),
  }));
  const serveur = tls.createServer({ cert: certificat.cert, key: certificat.key }, (s) => {
    let tampon = Buffer.alloc(0);
    let courant = "";
    let litteraux = [];
    let attendu = 0;
    s.on("error", () => {});
    s.write("* OK [CAPABILITY IMAP4rev1] pret\r\n");
    s.on("data", (b) => {
      tampon = Buffer.concat([tampon, b]);
      for (;;) {
        if (attendu > 0) {
          if (tampon.length < attendu) return;
          litteraux.push(tampon.subarray(0, attendu).toString("latin1"));
          courant += "\u0000";
          tampon = tampon.subarray(attendu);
          attendu = 0;
        }
        const i = tampon.indexOf("\r\n");
        if (i < 0) return;
        const morceau = tampon.subarray(0, i).toString("latin1");
        tampon = tampon.subarray(i + 2);
        const annonce = /\{(\d+)\}$/.exec(morceau);
        if (annonce) {
          courant += morceau.slice(0, annonce.index);
          attendu = Number(annonce[1]);
          s.write("+ vas-y\r\n");
          continue;
        }
        const ligne = courant + morceau;
        const lits = litteraux;
        courant = "";
        litteraux = [];
        const [tag, ...reste] = ligne.split(" ");
        const cmd = reste.join(" ").toUpperCase();
        const verbe = cmd.startsWith("UID ") ? cmd.split(" ").slice(0, 2).join(" ") : cmd.split(" ")[0];
        if (verbe === "CAPABILITY") s.write(`* CAPABILITY IMAP4rev1 AUTH=PLAIN\r\n${tag} OK fait\r\n`);
        else if (verbe === "LOGIN") s.write(lits[0] === adresse && lits[1] === motDePasse ? `${tag} OK bienvenue\r\n` : `${tag} NO [AUTHENTICATIONFAILED] Invalid credentials\r\n`);
        else if (verbe === "EXAMINE" || verbe === "SELECT")
          s.write(`* ${messages.length} EXISTS\r\n* OK [UIDVALIDITY 77] ok\r\n* OK [UIDNEXT ${201 + messages.length}] ok\r\n${tag} OK [READ-ONLY] fait\r\n`);
        else if (verbe === "UID SEARCH") s.write(`* SEARCH ${messages.map((m) => m.uid).join(" ")}\r\n${tag} OK fait\r\n`);
        else if (verbe === "UID FETCH") {
          const voulus = (/UID FETCH ([\d,:*]+)/i.exec(ligne)?.[1] ?? "").split(",").map(Number);
          messages.forEach((m, n) => {
            if (!voulus.includes(m.uid)) return;
            const tout = Buffer.from(m.brut, "utf8");
            const [, debut, longueur] = (/<(\d+)\.(\d+)>/.exec(ligne) ?? []).map(Number);
            const octets = longueur ? tout.subarray(debut, debut + longueur) : tout;
            s.write(`* ${n + 1} FETCH (UID ${m.uid} INTERNALDATE "15-Dec-2026 09:00:00 +0100" RFC822.SIZE ${tout.length} BODY[]<${debut || 0}> {${octets.length}}\r\n`);
            s.write(octets);
            s.write(")\r\n");
          });
          s.write(`${tag} OK fait\r\n`);
        } else if (verbe === "LIST") s.write(`* LIST (\\HasNoChildren) "/" "INBOX"\r\n* LIST (\\HasNoChildren \\Drafts) "/" "Drafts"\r\n${tag} OK fait\r\n`);
        else if (verbe === "APPEND") s.write(`${tag} OK [APPENDUID 77 900] fait\r\n`);
        else if (verbe === "LOGOUT") {
          s.write(`* BYE a bientot\r\n${tag} OK\r\n`);
          s.end();
        } else s.write(`${tag} BAD inconnu\r\n`);
      }
    });
  });
  const port = await new Promise((ok) => serveur.listen(0, "127.0.0.1", () => ok(serveur.address().port)));
  return { serveur, port, ca: certificat.cert, motDePasse, messages };
}
