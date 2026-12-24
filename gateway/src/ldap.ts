import net from "node:net";
import tls from "node:tls";
import { autorites, ErreurEntreprise, erreurLisible, resoudre } from "./reseauEntreprise.ts";
import { rechercheFixee } from "./sortieReseau.ts";
import { t, tf } from "./langue.ts";

/**
 * Client d'annuaire LDAP / Active Directory, réduit à ce que demande une
 * connexion (24/12/2026) : se présenter, chercher une personne, vérifier son
 * mot de passe, lire ses groupes. RFC 4511, sans dépendance.
 *
 * Trois règles :
 *  - **jamais en clair** : LDAPS, ou StartTLS avant le premier mot de passe.
 *    Un annuaire qui refuse StartTLS arrête tout, il n'y a pas de repli ;
 *  - **un mot de passe vide n'est jamais envoyé** : pour LDAP, c'est une
 *    demande anonyme, que beaucoup d'annuaires acceptent. Le lire comme un
 *    succès ouvrirait tous les comptes ;
 *  - **l'annuaire n'est pas cru sur parole** : longueurs, profondeur, nombre de
 *    réponses et durée sont bornés avant toute allocation.
 */

export interface ServeurLdap {
  hote: string;
  port: number;
  securite: "ldaps" | "starttls";
  autorite?: string;
}

const DELAI_MS = 8000;
const MESSAGE_MAX = 1024 * 1024;
const TOTAL_MAX = 8 * 1024 * 1024;
export const MOT_DE_PASSE_MAX = 1024;

/* ----------------------------------- BER ------------------------------------ */

function tlv(etiquette: number, ...contenus: Buffer[]): Buffer {
  const corps = Buffer.concat(contenus);
  const n = corps.length;
  const longueur = n < 0x80 ? [n] : n < 0x100 ? [0x81, n] : n < 0x10000 ? [0x82, n >> 8, n & 255] : [0x83, (n >> 16) & 255, (n >> 8) & 255, n & 255];
  return Buffer.concat([Buffer.from([etiquette, ...longueur]), corps]);
}
const octets = (v: string | Buffer, etiquette = 0x04) => tlv(etiquette, Buffer.isBuffer(v) ? v : Buffer.from(v, "utf8"));
const booleen = (v: boolean) => tlv(0x01, Buffer.from([v ? 0xff : 0]));
function entier(n: number, etiquette = 0x02): Buffer {
  const b: number[] = [];
  let reste = n;
  do {
    b.unshift(reste & 255);
    reste = Math.floor(reste / 256);
  } while (reste > 0);
  if (b[0]! & 0x80) b.unshift(0);
  return tlv(etiquette, Buffer.from(b));
}

const illisible = () => new ErreurEntreprise(t("La réponse de l'annuaire est illisible."));

/** L'en-tête d'un élément : son étiquette, où commence et finit son contenu. `null` : pas encore assez d'octets. */
export function enteteBer(b: Buffer, i: number, max: number): { etiquette: number; debut: number; fin: number } | null {
  if (b.length < i + 2) return null;
  const etiquette = b[i]!;
  if ((etiquette & 0x1f) === 0x1f) throw illisible();
  let n = b[i + 1]!;
  let debut = i + 2;
  if (n & 0x80) {
    const taille = n & 0x7f;
    // 0x80 : longueur « indéfinie », interdite en LDAP. Au-delà de quatre octets : plus de 4 Go annoncés.
    if (taille === 0 || taille > 4) throw illisible();
    if (b.length < debut + taille) return null;
    n = b.readUIntBE(debut, taille);
    debut += taille;
  }
  if (n > max) throw illisible();
  return { etiquette, debut, fin: debut + n };
}

/** Lit les éléments d'un contenu, l'un après l'autre, sans jamais en sortir. Aucune récursion : la profondeur est celle du code. */
class Lecteur {
  private b: Buffer;
  private i = 0;
  constructor(b: Buffer) {
    this.b = b;
  }
  get fini(): boolean {
    return this.i >= this.b.length;
  }
  suivant(attendue?: number): { etiquette: number; valeur: Buffer } {
    const e = enteteBer(this.b, this.i, this.b.length);
    if (!e || e.fin > this.b.length || (attendue !== undefined && e.etiquette !== attendue)) throw illisible();
    this.i = e.fin;
    return { etiquette: e.etiquette, valeur: this.b.subarray(e.debut, e.fin) };
  }
  nombre(attendue: number): number {
    const v = this.suivant(attendue).valeur;
    if (v.length === 0 || v.length > 4 || v[0]! & 0x80) throw illisible();
    return v.readUIntBE(0, v.length);
  }
}

/* --------------------------------- écriture --------------------------------- */

/** RFC 4515 : une valeur dans un filtre. Rien de ce que tape la personne n'y devient de la syntaxe. */
export function echapperFiltre(v: string): string {
  // eslint-disable-next-line no-control-regex
  return v.replace(/[\\*()\u0000-\u001f\u007f]/g, (c) => `\\${c.charCodeAt(0).toString(16).padStart(2, "0")}`);
}

/** RFC 4514 : une valeur dans un nom distinctif (DN). */
export function echapperDn(v: string): string {
  return v
    // eslint-disable-next-line no-control-regex
    .replace(/[\\"+,;<>=#\u0000-\u001f\u007f]/g, (c) => `\\${c.charCodeAt(0).toString(16).padStart(2, "0")}`)
    .replace(/^ | $/g, "\\20");
}

/** Des octets (objectGUID) dans un filtre. */
export const octetsFiltre = (b: Buffer): string => [...b].map((o) => `\\${o.toString(16).padStart(2, "0")}`).join("");

const filtreInvalide = () => new ErreurEntreprise(t("Le filtre de recherche n'est pas valide."), 400);

function valeurFiltre(brut: string): Buffer {
  const morceaux: Buffer[] = [];
  for (let i = 0; i < brut.length; ) {
    const c = brut[i]!;
    if (c === "\\") {
      const hexa = brut.slice(i + 1, i + 3);
      if (!/^[0-9a-f]{2}$/i.test(hexa)) throw filtreInvalide();
      morceaux.push(Buffer.from(hexa, "hex"));
      i += 3;
      continue;
    }
    let j = i;
    while (j < brut.length && brut[j] !== "\\") j++;
    morceaux.push(Buffer.from(brut.slice(i, j), "utf8"));
    i = j;
  }
  return Buffer.concat(morceaux);
}

/** Traduit un filtre écrit (RFC 4515) dans sa forme transmise. Bornes : 4 000 caractères, dix niveaux. */
export function encoderFiltre(texte: string): Buffer {
  if (texte.length > 4000) throw filtreInvalide();
  let i = 0;
  const lire = (niveau: number): Buffer => {
    if (niveau > 10 || texte[i] !== "(") throw filtreInvalide();
    i++;
    const c = texte[i];
    let sortie: Buffer;
    if (c === "&" || c === "|" || c === "!") {
      i++;
      const enfants: Buffer[] = [];
      while (texte[i] === "(") enfants.push(lire(niveau + 1));
      if (enfants.length === 0 || (c === "!" && enfants.length !== 1)) throw filtreInvalide();
      sortie = tlv(c === "&" ? 0xa0 : c === "|" ? 0xa1 : 0xa2, ...enfants);
    } else {
      const fin = texte.indexOf(")", i);
      if (fin < 0) throw filtreInvalide();
      const m = /^([A-Za-z][A-Za-z0-9;.-]*|[0-9]+(?:\.[0-9]+)*)(?::([0-9]+(?:\.[0-9]+)+):)?(~=|>=|<=|=)([^(]*)$/s.exec(texte.slice(i, fin));
      if (!m) throw filtreInvalide();
      i = fin;
      const [, attribut, regle, operateur, valeur] = m as unknown as [string, string, string | undefined, string, string];
      if (regle) {
        if (operateur !== "=" || valeur.includes("*")) throw filtreInvalide();
        sortie = tlv(0xa9, octets(regle, 0x81), octets(attribut, 0x82), octets(valeurFiltre(valeur), 0x83));
      } else if (operateur === "=" && valeur === "*") sortie = octets(attribut, 0x87);
      else if (operateur === "=" && valeur.includes("*")) {
        const parts = valeur.split("*");
        sortie = tlv(0xa4, octets(attribut), tlv(0x30, ...parts.flatMap((p, n) => (p === "" ? [] : [octets(valeurFiltre(p), n === 0 ? 0x80 : n === parts.length - 1 ? 0x82 : 0x81)]))));
      } else {
        if (valeur.includes("*")) throw filtreInvalide();
        sortie = tlv(operateur === "=" ? 0xa3 : operateur === ">=" ? 0xa5 : operateur === "<=" ? 0xa6 : 0xa8, octets(attribut), octets(valeurFiltre(valeur)));
      }
    }
    if (texte[i] !== ")") throw filtreInvalide();
    i++;
    return sortie;
  };
  const f = lire(0);
  if (i !== texte.length) throw filtreInvalide();
  return f;
}

/* --------------------------------- liaison ---------------------------------- */

export interface EntreeLdap {
  dn: string;
  /** Noms d'attributs en minuscules. */
  attributs: Map<string, Buffer[]>;
}

const STARTTLS = "1.3.6.1.4.1.1466.20037";

export class LiaisonLdap {
  private socket: net.Socket;
  private hote: string;
  private morceaux: Buffer[] = [];
  private recu = 0;
  private total = 0;
  private numero = 0;
  private reveil: (() => void) | null = null;
  private echec: ErreurEntreprise | null = null;
  private minuterie: ReturnType<typeof setTimeout>;

  private constructor(socket: net.Socket, hote: string) {
    this.socket = socket;
    this.hote = hote;
    // Une seule échéance pour toute la liaison : un serveur qui répond goutte à goutte ne la repousse pas.
    this.minuterie = setTimeout(() => this.rompre(new ErreurEntreprise(tf("{0} ne répond pas.", hote))), DELAI_MS);
    this.ecouter(socket);
  }

  private ecouter(s: net.Socket): void {
    s.on("data", (b: Buffer) => {
      this.total += b.length;
      if (this.total > TOTAL_MAX) return this.rompre(illisible());
      this.morceaux.push(b);
      this.recu += b.length;
      this.reveil?.();
    });
    s.on("error", (e) => this.rompre(erreurLisible(e, this.hote)));
    s.on("close", () => this.rompre(new ErreurEntreprise(tf("{0} a coupé la connexion.", this.hote))));
  }

  private rompre(e: ErreurEntreprise): void {
    this.echec ??= e;
    clearTimeout(this.minuterie);
    this.socket.destroy();
    this.reveil?.();
  }

  static async ouvrir(s: ServeurLdap): Promise<LiaisonLdap> {
    const cible = await resoudre(s.hote);
    const chiffrer = (options: tls.ConnectionOptions) =>
      tls.connect({
        ...options,
        // Le certificat est jugé sur le nom réglé, jamais sur l'adresse trouvée.
        host: cible.hote,
        ...(net.isIP(cible.hote) ? {} : { servername: cible.hote }),
        rejectUnauthorized: true,
        minVersion: "TLSv1.2",
        ...autorites(s.autorite),
      });
    // Toutes les adresses jugées, essayées l'une après l'autre : un nom qui répond d'abord en IPv6 ne ferme pas la porte.
    const lookup = rechercheFixee(cible.adresses);
    const direct = s.securite === "ldaps";
    const socket = direct ? chiffrer({ port: s.port, lookup }) : net.connect({ host: cible.hote, port: s.port, lookup });
    const l = new LiaisonLdap(socket, cible.hote);
    await l.attendreEvenement(socket, direct ? "secureConnect" : "connect");
    if (!direct) await l.passerEnTls(chiffrer);
    return l;
  }

  private attendreEvenement(s: net.Socket, nom: string): Promise<void> {
    return new Promise((ok, ko) => {
      this.reveil = () => { if (this.echec) { this.reveil = null; ko(this.echec); } };
      s.once(nom, () => { this.reveil = null; ok(); });
      this.reveil();
    });
  }

  private async passerEnTls(chiffrer: (o: tls.ConnectionOptions) => tls.TLSSocket): Promise<void> {
    const r = await this.demander(tlv(0x77, octets(STARTTLS, 0x80)), 0x78);
    if (r.code !== 0) {
      this.fermer();
      throw new ErreurEntreprise(t("Cet annuaire refuse le chiffrement (StartTLS). Aucun mot de passe ne lui est envoyé."));
    }
    // Des octets déjà là avant le chiffrement ont pu être glissés par quelqu'un sur le chemin : on n'en lit aucun.
    if (this.recu > 0) {
      this.fermer();
      throw illisible();
    }
    const nu = this.socket;
    nu.removeAllListeners("data");
    nu.removeAllListeners("close");
    const s = chiffrer({ socket: nu });
    this.socket = s;
    this.ecouter(s);
    await this.attendreEvenement(s, "secureConnect");
  }

  private async lire(): Promise<Buffer> {
    for (;;) {
      if (this.recu >= 2) {
        const debut = this.morceaux[0]!.length >= 6 || this.morceaux.length === 1 ? this.morceaux[0]! : (this.morceaux = [Buffer.concat(this.morceaux)])[0]!;
        let e: ReturnType<typeof enteteBer>;
        try {
          e = enteteBer(debut, 0, MESSAGE_MAX);
          if (e && e.etiquette !== 0x30) throw illisible();
        } catch (err) {
          this.rompre(err as ErreurEntreprise);
          throw err;
        }
        // Rassemblé seulement quand le message entier est là.
        if (e && this.recu >= e.fin) {
          const tout = this.morceaux.length === 1 ? debut : Buffer.concat(this.morceaux);
          const reste = tout.subarray(e.fin);
          this.morceaux = reste.length ? [reste] : [];
          this.recu = reste.length;
          return tout.subarray(e.debut, e.fin);
        }
      }
      if (this.echec) throw this.echec;
      await new Promise<void>((ok) => { this.reveil = ok; });
      this.reveil = null;
    }
  }

  private envoyer(operation: Buffer): number {
    if (this.echec) throw this.echec;
    const id = ++this.numero;
    this.socket.write(tlv(0x30, entier(id), operation));
    return id;
  }

  /** La suite des réponses à une demande. Une réponse à une autre demande n'a rien à faire là : tout s'arrête. */
  private async recevoir(id: number): Promise<{ etiquette: number; valeur: Buffer }> {
    const m = new Lecteur(await this.lire());
    try {
      if (m.nombre(0x02) !== id) throw illisible();
      return m.suivant();
    } catch (e) {
      this.rompre(illisible());
      throw e;
    }
  }

  private resultat(valeur: Buffer): { code: number; detail: string } {
    const r = new Lecteur(valeur);
    const code = r.nombre(0x0a);
    r.suivant(0x04);
    return { code, detail: r.suivant(0x04).valeur.subarray(0, 500).toString("utf8") };
  }

  private async demander(operation: Buffer, attendue: number): Promise<{ code: number; detail: string }> {
    const r = await this.recevoir(this.envoyer(operation));
    if (r.etiquette !== attendue) {
      this.rompre(illisible());
      throw illisible();
    }
    return this.resultat(r.valeur);
  }

  /** Se présente avec un DN et un mot de passe. Vrai si l'annuaire les reconnaît. */
  async sePresenter(dn: string, motDePasse: string): Promise<{ ok: boolean; code: number; detail: string }> {
    // Le dernier rempart contre la demande anonyme : quel que soit l'appelant, rien de vide ne part.
    if (!dn || !motDePasse || Buffer.byteLength(motDePasse) > MOT_DE_PASSE_MAX) return { ok: false, code: 49, detail: "" };
    const r = await this.demander(tlv(0x60, entier(3), octets(dn), octets(motDePasse, 0x80)), 0x61);
    return { ok: r.code === 0, ...r };
  }

  /** Cherche sous une base. `max` entrées au plus ; au-delà, ou sur une erreur de l'annuaire, l'appel échoue. */
  async chercher(base: string, filtre: string, attributs: string[], max: number): Promise<EntreeLdap[]> {
    const id = this.envoyer(
      tlv(
        0x63,
        octets(base),
        entier(2, 0x0a), // toute l'arborescence
        entier(0, 0x0a), // alias jamais suivis
        entier(max),
        entier(Math.floor(DELAI_MS / 1000)),
        booleen(false),
        encoderFiltre(filtre),
        tlv(0x30, ...attributs.map((a) => octets(a))),
      ),
    );
    const entrees: EntreeLdap[] = [];
    for (;;) {
      const { etiquette, valeur } = await this.recevoir(id);
      // Renvoi vers un autre annuaire : jamais suivi (on y porterait le mot de passe du compte de service).
      if (etiquette === 0x73) continue;
      if (etiquette === 0x65) {
        const { code } = this.resultat(valeur);
        if (code === 4) throw new ErreurEntreprise(t("Plusieurs personnes correspondent : précisez le filtre de recherche."));
        if (code === 32) throw new ErreurEntreprise(t("L'annuaire ne connaît pas cette base de recherche."), 404);
        if (code !== 0) throw new ErreurEntreprise(tf("L'annuaire a refusé la recherche (code {0}).", code));
        return entrees;
      }
      try {
        if (etiquette !== 0x64 || entrees.length >= max) throw illisible();
        entrees.push(this.entree(valeur));
      } catch (e) {
        this.rompre(illisible());
        throw e;
      }
    }
  }

  private entree(valeur: Buffer): EntreeLdap {
    const e = new Lecteur(valeur);
    const dn = e.suivant(0x04).valeur.toString("utf8");
    const attributs = new Map<string, Buffer[]>();
    const liste = new Lecteur(e.suivant(0x30).valeur);
    while (!liste.fini) {
      const a = new Lecteur(liste.suivant(0x30).valeur);
      const nom = a.suivant(0x04).valeur.toString("latin1").toLowerCase();
      const valeurs = new Lecteur(a.suivant(0x31).valeur);
      const lues: Buffer[] = [];
      while (!valeurs.fini && lues.length < 5000) lues.push(valeurs.suivant(0x04).valeur);
      attributs.set(nom, lues);
    }
    return { dn, attributs };
  }

  fermer(): void {
    if (!this.echec) {
      try {
        this.socket.write(tlv(0x30, entier(++this.numero), Buffer.from([0x42, 0])));
      } catch {
        /* déjà coupée */
      }
    }
    this.echec ??= new ErreurEntreprise(tf("{0} a coupé la connexion.", this.hote));
    clearTimeout(this.minuterie);
    this.socket.destroy();
  }
}
