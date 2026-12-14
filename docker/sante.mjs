// Contrôle de santé de l'image Docker (HEALTHCHECK du Dockerfile, 14/12/2026).
//
// Interroge /health sur la boucle locale du conteneur : en https d'abord (une
// instance ouverte au réseau chiffre, avec un certificat auto-signé par défaut,
// d'où `rejectUnauthorized: false`, sans conséquence sur 127.0.0.1), puis en
// http (profil `tls: false`, derrière un reverse proxy). Seul le code 200 compte :
// `ok: false` veut dire « aucun moteur joignable », pas « instance en panne ».
import http from "node:http";
import https from "node:https";

const port = Number(process.env.HELIX_GATEWAY_PORT ?? 8787);

const essai = (module, options) =>
  new Promise((fin) => {
    const req = module.get({ host: "127.0.0.1", port, path: "/health", timeout: 8000, ...options }, (res) => {
      res.resume();
      fin(res.statusCode === 200);
    });
    req.on("timeout", () => req.destroy());
    req.on("error", () => fin(false));
  });

const ok = (await essai(https, { rejectUnauthorized: false })) || (await essai(http, {}));
process.exit(ok ? 0 : 1);
