/**
 * Lire un modèle en partie depuis le disque (14/12/2026, gateway/src/moteurDisque.ts,
 * SECURITE.md § 82), sans gros modèle ni moteur : des fichiers GGUF factices (creux :
 * 15 à 24 Go annoncés, quelques Ko écrits), la détection des modèles à experts, le calcul du
 * cache, la ligne de `llama-server`, et le refus quand le réglage est coupé.
 * Lancé par la batterie (scripts/securite.mjs, section 55) ; seul : `node scripts/essai-moteur-disque.mjs`.
 */
import assert from "node:assert/strict";
import { closeSync, mkdirSync, mkdtempSync, openSync, rmSync, statSync, writeFileSync, writeSync, ftruncateSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";

const dossier = mkdtempSync(join(tmpdir(), "helix-disque-"));
Object.assign(process.env, {
  HELIX_DATA_DIR: join(dossier, "data"),
  HELIX_WORKSPACE: join(dossier, "travail"),
  HELIX_CONFIG: join(dossier, "config.json"),
  // Jamais le moteur ouvert ici : le réglage n'existe qu'à côté de LM Studio.
  HELIX_MOTEUR: "",
});
writeFileSync(process.env.HELIX_CONFIG, JSON.stringify({ chiffrement: "fichier" }));
const Gio = 1024 ** 3;
let n = 0;
const ok = (nom) => {
  n += 1;
  console.log(`  ok  ${nom}`);
};

/* ── Un écrivain GGUF minimal (format de ggml/include/gguf.h, version 3) ── */
function u32(v) { const b = Buffer.alloc(4); b.writeUInt32LE(v); return b; }
function u64(v) { const b = Buffer.alloc(8); b.writeBigUInt64LE(BigInt(v)); return b; }
function chaine(s) { const t = Buffer.from(s, "utf8"); return Buffer.concat([u64(t.length), t]); }
function valeur(v) {
  if (typeof v === "string") return Buffer.concat([u32(8), chaine(v)]);
  if (Array.isArray(v) && typeof v[0] === "string") return Buffer.concat([u32(9), u32(8), u64(v.length), ...v.map(chaine)]);
  if (Array.isArray(v)) return Buffer.concat([u32(9), u32(4), u64(v.length), ...v.map(u32)]);
  return Buffer.concat([u32(4), u32(v)]);
}
/**
 * Écrit un GGUF dont les tenseurs ont les tailles données, puis l'étend (creux) à
 * `taille` octets : le dernier tenseur va jusqu'à la fin, comme dans un vrai fichier.
 */
function ecrireGguf(chemin, { meta, tenseurs, taille, version = 3, magie = 0x46554747 }) {
  const kv = Object.entries(meta).map(([k, v]) => Buffer.concat([chaine(k), valeur(v)]));
  let decalage = 0;
  const infos = tenseurs.map(([nom, octets]) => {
    const b = Buffer.concat([chaine(nom), u32(1), u64(16), u32(0), u64(decalage)]);
    decalage += octets;
    return b;
  });
  const entete = Buffer.concat([u32(magie), u32(version), u64(tenseurs.length), u64(kv.length), ...kv, ...infos]);
  const donnees = Math.ceil(entete.length / 32) * 32;
  const fd = openSync(chemin, "w");
  writeSync(fd, entete);
  ftruncateSync(fd, taille ?? donnees + decalage);
  closeSync(fd);
  return donnees;
}

/* Un modèle à experts comme gpt-oss 20B : 24 couches, 32 experts dont 4 par jeton. */
function moe(chemin, { taille = 15 * Gio, experts = 32, utilises = 4, couches = 24, nom = "gpt-oss" } = {}) {
  const tenseurs = [["token_embd.weight", 500 * 1024 ** 2]];
  for (let i = 0; i < couches; i++) {
    tenseurs.push([`blk.${i}.attn_q.weight`, 8 * 1024 ** 2]);
    tenseurs.push([`blk.${i}.ffn_gate_exps.weight`, 200 * 1024 ** 2]);
    tenseurs.push([`blk.${i}.ffn_up_exps.weight`, 200 * 1024 ** 2]);
    tenseurs.push([`blk.${i}.ffn_down_exps.weight`, 200 * 1024 ** 2]);
  }
  tenseurs.push(["output.weight", 1]); // le dernier, étendu jusqu'à la fin du fichier
  const donnees = ecrireGguf(chemin, {
    meta: {
      "general.architecture": nom,
      "general.name": "Essai MoE",
      "general.size_label": "20B",
      [`${nom}.block_count`]: couches,
      [`${nom}.expert_count`]: experts,
      [`${nom}.expert_used_count`]: utilises,
      [`${nom}.attention.head_count`]: 64,
      [`${nom}.attention.head_count_kv`]: 8,
      [`${nom}.attention.key_length`]: 64,
      [`${nom}.attention.value_length`]: 64,
      "tokenizer.ggml.tokens": ["<a>", "<b>", "<c>"],
    },
    tenseurs,
    taille,
  });
  return { donnees, experts: couches * 3 * 200 * 1024 ** 2 };
}

try {
  const md = await import("../gateway/src/moteurDisque.ts");
  const base = await import("../gateway/src/llamaCppBase.ts");
  const prov = await import("../gateway/src/provision.ts");

  console.log("En-tête GGUF");
  const modeles = join(dossier, "modeles");
  mkdirSync(join(modeles, "editeur", "Essai-GGUF"), { recursive: true });
  const cheminMoe = join(modeles, "editeur", "Essai-GGUF", "Essai-MoE-20B.gguf");
  const { experts: attenduExperts } = moe(cheminMoe);
  assert.ok(statSync(cheminMoe).blocks * 512 < 64 * 1024 ** 2, "le fichier d'essai doit rester creux");
  const info = md.lireGguf(cheminMoe);
  assert.ok(info);
  assert.equal(info.architecture, "gpt-oss");
  assert.equal(info.experts, 32);
  assert.equal(info.expertsUtilises, 4);
  assert.equal(info.octets, 15 * Gio);
  assert.equal(info.octetsExperts, attenduExperts);
  assert.equal(info.kvParJeton, 24 * 8 * (64 + 64) * 2);
  assert.equal(info.etiquette, "20B");
  assert.ok(md.estMoe(info));
  ok("modèle à experts reconnu : nombre d'experts, experts servis, octets des experts (tenseurs ffn_*_exps), conversation par jeton");

  const cheminDense = join(modeles, "Dense-20B.gguf");
  ecrireGguf(cheminDense, {
    meta: { "general.architecture": "qwen3", "qwen3.block_count": 36, "qwen3.attention.head_count": 32, "qwen3.attention.head_count_kv": 8, "qwen3.embedding_length": 4096 },
    tenseurs: [["token_embd.weight", 1000], ["blk.0.ffn_up.weight", 1000], ["output.weight", 1]],
    taille: 20 * Gio,
  });
  const dense = md.lireGguf(cheminDense);
  assert.ok(dense && dense.experts === 0 && dense.octetsExperts === 0 && !md.estMoe(dense));
  assert.equal(dense.kvParJeton, 36 * 8 * (128 + 128) * 2, "dimension des têtes déduite de embedding_length / head_count");
  ok("modèle dense : pas d'experts, pas proposé");

  // Fichiers abîmés ou fabriqués : jamais d'exception, jamais de lecture démesurée.
  const abime = join(dossier, "abimes");
  mkdirSync(abime);
  ecrireGguf(join(abime, "magie.gguf"), { meta: {}, tenseurs: [], magie: 0x12345678 });
  ecrireGguf(join(abime, "version.gguf"), { meta: {}, tenseurs: [], version: 99 });
  writeFileSync(join(abime, "court.gguf"), Buffer.from("GGUF"));
  writeFileSync(join(abime, "vide.gguf"), "");
  writeFileSync(join(abime, "cles.gguf"), Buffer.concat([u32(0x46554747), u32(3), u64(0), u64(2 ** 40)]));
  writeFileSync(join(abime, "chaine.gguf"), Buffer.concat([u32(0x46554747), u32(3), u64(0), u64(1), u64(2 ** 50)]));
  writeFileSync(join(abime, "tableau.gguf"), Buffer.concat([u32(0x46554747), u32(3), u64(0), u64(1), chaine("x"), u32(9), u32(4), u64(2 ** 40)]));
  writeFileSync(join(abime, "imbrique.gguf"), Buffer.concat([u32(0x46554747), u32(3), u64(0), u64(1), chaine("x"), u32(9), u32(9), u64(1), u32(9), u64(1), u32(9), u64(1), u32(9), u64(1), u32(4), u64(0)]));
  writeFileSync(join(abime, "type.gguf"), Buffer.concat([u32(0x46554747), u32(3), u64(0), u64(1), chaine("x"), u32(77)]));
  ecrireGguf(join(abime, "decalage.gguf"), { meta: { "general.architecture": "gpt-oss" }, tenseurs: [["blk.0.ffn_up_exps.weight", 10 * Gio], ["a", 10]], taille: 1024 });
  for (const f of ["magie", "version", "court", "vide", "cles", "chaine", "tableau", "imbrique", "type", "decalage"]) {
    assert.equal(md.lireGguf(join(abime, `${f}.gguf`)), null, f);
  }
  assert.equal(md.lireGguf(join(abime, "absent.gguf")), null);
  ok("fichiers abîmés ou fabriqués (magie, version, coupé, vide, en-tête démesuré, chaîne ou tableau géants, tableaux imbriqués, type inconnu, tenseurs hors du fichier) : null, sans exception");

  // Un modèle en trois parties : tailles et experts additionnés ; une partie manquante, rien.
  const parties = join(modeles, "parties");
  mkdirSync(parties);
  let partExperts = 0;
  for (let i = 1; i <= 3; i++) partExperts = moe(join(parties, `Gros-MoE-0000${i}-of-00003.gguf`), { taille: 8 * Gio, couches: 8 }).experts;
  const decoupe = md.lireGguf(join(parties, "Gros-MoE-00001-of-00003.gguf"));
  assert.ok(decoupe && decoupe.parties === 3 && decoupe.octets === 24 * Gio && decoupe.octetsExperts === 3 * partExperts, JSON.stringify(decoupe));
  const manque = join(dossier, "manque");
  mkdirSync(manque);
  moe(join(manque, "M-00001-of-00002.gguf"), { taille: 8 * Gio, couches: 8 });
  assert.equal(md.lireGguf(join(manque, "M-00001-of-00002.gguf")), null);
  ok("modèle découpé en parties : additionné ; une partie absente, pas proposé");

  console.log("Mémoire");
  for (const go of [8, 16, 18, 24, 32, 36, 48, 64, 128]) {
    for (const taille of [2, 5, 8, 9, 12, 13, 18.6, 20, 30, 60, 120]) {
      const hw = { platform: "darwin", arch: "arm64", totalMemoryGb: go, cpuCount: 10, appleSilicon: true };
      assert.equal(md.tropGrosPourLaMemoire(taille * 1e9, go * Gio), !prov.tientSur(hw, { downloadGb: taille, moe: true }), `${taille} Go sur ${go} Go`);
    }
  }
  assert.ok(md.tropGrosPourLaMemoire(12.11e9, 16 * Gio), "gpt-oss 20B ne tient pas sur 16 Go");
  assert.ok(!md.tropGrosPourLaMemoire(5e9, 16 * Gio), "Qwen3 8B tient sur 16 Go");
  ok("« plus gros que la mémoire » : la même règle que tientSur (provision.ts) sur un Mac à puce Apple, 99 cas");

  const p = md.planDisque(info, { totale: 16 * Gio, disponible: 12 * Gio });
  assert.ok(p.ok && p.cacheMio > 0, JSON.stringify(p));
  const d = p.detail;
  assert.equal(d.reserve, Math.max(3 * Gio, 0.35 * 16 * Gio));
  assert.equal(d.horsExperts, info.octets - info.octetsExperts);
  assert.equal(d.conversation, info.kvParJeton * md.CONTEXTE_DISQUE);
  const attendu = Math.floor(Math.min(12 * Gio - d.reserve - d.horsExperts - d.conversation - d.tampons, (16 * Gio * 2) / 3 - d.horsExperts - d.conversation - d.tampons, info.octetsExperts) / 1024 ** 2 / 256) * 256;
  assert.equal(p.cacheMio, Math.max(0, attendu));
  assert.equal(p.cacheMio % 256, 0);
  assert.equal(p.contexte, 16_384);
  // Le cache ne dépasse jamais les experts eux-mêmes, ni la part de la puce graphique.
  const large = md.planDisque({ ...info, octets: 6 * Gio, octetsExperts: 4 * Gio }, { totale: 128 * Gio, disponible: 120 * Gio });
  assert.equal(large.cacheMio, 4096);
  const plafond = md.planDisque({ ...info, octets: 200 * Gio, octetsExperts: 190 * Gio }, { totale: 64 * Gio, disponible: 60 * Gio });
  assert.ok(plafond.cacheMio * 1024 ** 2 <= (64 * Gio * 2) / 3 - plafond.detail.horsExperts - plafond.detail.conversation - plafond.detail.tampons);
  // Mémoire trop chargée : refus (sous 512 Mio), et jamais un cache négatif.
  const charge = md.planDisque(info, { totale: 16 * Gio, disponible: 7 * Gio });
  assert.equal(charge.ok, false);
  assert.ok(charge.cacheMio >= 0 && charge.cacheMio < md.CACHE_MIN_MIO);
  ok("taille du cache : disponible moins réserve et parts fixes, bornée par les experts et la part graphique, par 256 Mio ; refus sous 512 Mio");

  console.log("Ligne de llama-server");
  const args = md.argumentsDisque({ modele: cheminMoe, alias: "disque/essai-moe-20b", cacheMio: 2048, contexte: 16_384, port: 8795, fichierCle: "/donnees/llamacpp/cle" });
  const valeurDe = (o) => args[args.indexOf(o) + 1];
  assert.equal(valeurDe("-m"), cheminMoe);
  assert.equal(valeurDe("--alias"), "disque/essai-moe-20b");
  assert.equal(valeurDe("--moe-cache-mib"), "2048");
  assert.equal(valeurDe("-lm"), "mmap");
  assert.equal(valeurDe("-c"), "16384");
  assert.equal(valeurDe("--host"), "127.0.0.1");
  assert.equal(valeurDe("--api-key-file"), "/donnees/llamacpp/cle");
  for (const o of ["-cmoe", "--no-repack", "--no-warmup", "--no-webui", "--offline", "--jinja"]) assert.ok(args.includes(o), o);
  assert.equal(valeurDe("--fit"), "off");
  assert.ok(!args.includes("--api-key") && !args.some((a) => /0\.0\.0\.0/.test(a)));
  ok("experts dans le fichier (-cmoe, -lm mmap, --no-repack), cache, 127.0.0.1, clé par fichier, ni interface ni réseau");

  console.log("Modèles de la machine");
  assert.equal(md.idDisque("/x/Essai-MoE-20B.gguf"), "disque/essai-moe-20b");
  assert.equal(md.idDisque("/x/Gros-MoE-00001-of-00003.gguf"), "disque/gros-moe");
  assert.equal(md.idDisque("/x/../a b;$(rm -rf).gguf"), "disque/a-b-rm--rf-");
  assert.equal(md.idDisque("/x/....gguf"), "disque/modele");
  assert.match(md.idDisque(`/x/${"a".repeat(400)}.gguf`), /^disque\/a{120}$/);
  for (const id of ["disque/essai-moe-20b", md.idDisque("/x/-option.gguf")]) assert.match(id, /^[A-Za-z0-9@_./:+-]{1,300}$/);
  ok("nom servi tiré du nom de fichier, caractères sûrs, borné (accepté par la validation des noms de modèle)");

  // Petits fichiers et projections d'images à côté : écartés.
  moe(join(modeles, "Petit-MoE.gguf"), { taille: 4 * Gio });
  moe(join(modeles, "mmproj-Essai-MoE.gguf"), { taille: 20 * Gio });
  writeFileSync(join(modeles, "notes.txt"), "pas un modèle");
  const autre = join(dossier, "autre-dossier");
  mkdirSync(autre);
  moe(join(autre, "Essai-MoE-20B.gguf"));
  const trouves = md.modelesSurLeDisque([modeles, autre], 16 * Gio);
  assert.deepEqual(
    trouves.map((m) => m.id),
    ["disque/essai-moe-20b", "disque/essai-moe-20b-2", "disque/gros-moe"],
    JSON.stringify(trouves.map((m) => [m.id, m.chemin])),
  );
  assert.ok(trouves.every((m) => !/mmproj|Petit|Dense|abimes|-0000[23]-of/.test(m.chemin)));
  assert.equal(md.modelesSurLeDisque([modeles], 192 * Gio).length, 0, "tout tient sur 192 Go");
  assert.equal(md.modelesSurLeDisque([join(dossier, "absent")], 16 * Gio).length, 0);
  ok("seuls les modèles à experts plus gros que la mémoire (ni dense, ni petit, ni projection d'images, ni seconde partie) ; deux noms égaux départagés");

  console.log("Réglage");
  const possible = process.platform === "darwin" && process.arch === "arm64";
  assert.equal(base.moteurDisquePossible(), possible);
  assert.equal(base.moteurDisqueActif(), false, "désactivé par défaut");
  const llama = await import("../gateway/src/llamaCpp.ts");
  const config = await import("../gateway/src/config.ts");
  llama.brancherDossiersDisque(() => [modeles]);
  assert.deepEqual(llama.modelesDisque(), []);
  assert.equal(llama.estModeleDisque("disque/essai-moe-20b"), false);
  assert.ok(!config.tousLesBackends().some((b) => b.id === base.BACKEND_DISQUE));
  const { dansLaLangue } = await import("../gateway/src/langue.ts");
  const refus = await dansLaLangue("fr", () =>
    llama.chargerModeleDisque("disque/essai-moe-20b", async () => {
      throw new Error("la place ne doit pas être faite quand le réglage est coupé");
    }),
  );
  assert.equal(refus.ok, false);
  assert.match(refus.message, /désactivée/);
  assert.equal(llama.modeleDisqueServi(), null);
  assert.ok(!existsSync(join(process.env.HELIX_DATA_DIR, "llamacpp", "b13267")), "rien de posé");
  ok("coupé (par défaut) : aucune source de modèles, aucun modèle listé, chargement refusé sans rien poser ni décharger");

  // Un fichier du réglage illisible, lu par un processus neuf (le réglage est gardé en mémoire une fois lu).
  const autreDonnees = join(dossier, "data-illisible");
  mkdirSync(join(autreDonnees, "llamacpp"), { recursive: true });
  writeFileSync(join(autreDonnees, "llamacpp", "disque.json"), "{ illisible");
  const lu = spawnSync(process.execPath, ["--input-type=module", "-e", `const b = await import(${JSON.stringify(new URL("../gateway/src/llamaCppBase.ts", import.meta.url).href)}); console.log(b.moteurDisqueActif());`], {
    encoding: "utf8",
    env: { ...process.env, HELIX_DATA_DIR: autreDonnees },
    timeout: 60_000,
  });
  assert.equal(lu.stdout.trim(), "false", lu.stderr);
  writeFileSync(join(autreDonnees, "llamacpp", "disque.json"), JSON.stringify({ actif: "oui" }));
  const lu2 = spawnSync(process.execPath, ["--input-type=module", "-e", `const b = await import(${JSON.stringify(new URL("../gateway/src/llamaCppBase.ts", import.meta.url).href)}); console.log(b.moteurDisqueActif());`], {
    encoding: "utf8",
    env: { ...process.env, HELIX_DATA_DIR: autreDonnees },
    timeout: 60_000,
  });
  assert.equal(lu2.stdout.trim(), "false", lu2.stderr);
  ok("fichier du réglage illisible, ou `actif` autre que vrai : reste coupé");

  if (possible) {
    base.ecrireMoteurDisque(true);
    assert.equal(base.moteurDisqueActif(), true);
    const source = config.tousLesBackends().find((b) => b.id === base.BACKEND_DISQUE);
    assert.ok(source && source.kind === "llamacpp" && source.baseUrl === "http://127.0.0.1:8795/v1" && source.contexte === 16_384 && /^[a-f0-9]{64}$/.test(source.apiKey));
    assert.equal((statSync(join(process.env.HELIX_DATA_DIR, "llamacpp", "disque.json")).mode & 0o777).toString(8), "600");
    // Les vrais modèles de la machine selon sa mémoire : ici, la liste lue avec 16 Go pour rester stable.
    assert.ok(md.modelesSurLeDisque([modeles], 16 * Gio).some((m) => m.id === "disque/essai-moe-20b"));
    assert.equal(llama.infoGguf("disque/inconnu"), null);
    const inconnu = await dansLaLangue("fr", () =>
      llama.chargerModeleDisque("disque/inconnu", async () => {
        throw new Error("la place ne doit pas être faite pour un modèle inconnu");
      }),
    );
    assert.equal(inconnu.ok, false);
    assert.match(inconnu.message, /n'est plus sur le disque/);
    assert.ok(!existsSync(join(process.env.HELIX_DATA_DIR, "llamacpp", "b13267")), "rien de posé pour un modèle inconnu");
    base.ecrireMoteurDisque(false);
    assert.ok(!config.tousLesBackends().some((b) => b.id === base.BACKEND_DISQUE));
    ok("activé : la source apparaît (127.0.0.1:8795, clé de la machine, 16 384 jetons), réglage en 0600 ; un modèle inconnu refusé sans rien poser ; coupé, elle disparaît");
  }
  console.log(`Lire un modèle depuis le disque : ${n} vérification(s) réussie(s).`);
} finally {
  rmSync(dossier, { recursive: true, force: true });
}
