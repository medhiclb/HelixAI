# syntax=docker/dockerfile:1
#
# Installation serveur en une commande (14/12/2026) : la passerelle sert
# l'interface et l'API sur le même port, l'équipe y vient avec un navigateur.
# Voir docs/GUIDE.md, « Installer sur un serveur (Docker) », et SECURITE.md § 76.
#
# Ce que l'image contient : la passerelle construite (dist-gateway) et
# l'interface construite (dist), rien d'autre du dépôt. Aucun modèle, aucun
# secret : le jeton d'instance, la clé de chiffrement et les comptes naissent au
# premier démarrage, dans le volume /data. Les modèles viennent d'un moteur
# compatible OpenAI désigné par HELIX_MOTEUR_URL (Ollama, vLLM, LM Studio...).
#
# Image de base épinglée par empreinte (index multi-architecture de
# node:24.24.0-bookworm-slim, relevée le 14/12/2026) : un tag peut être déplacé,
# une empreinte non. Pour la mettre à jour :
#   docker buildx imagetools inspect node:<version>-bookworm-slim
# puis recopier le « Digest » ici, aux deux étapes.

# ---------------------------------------------------------------- construction
FROM node:24.24.0-bookworm-slim@sha256:115c0283a4266dd3efe6c0cd3841738842d8fd66fb8b4fd2eebbaee2ff7d27b8 AS construction

WORKDIR /src
# Electron n'a rien à faire dans un serveur : son binaire n'est pas téléchargé.
ENV ELECTRON_SKIP_BINARY_DOWNLOAD=1 \
    npm_config_audit=false \
    npm_config_fund=false \
    npm_config_update_notifier=false

COPY package.json package-lock.json ./
# Versions du package-lock.json, sans script d'installation (esbuild prend son
# binaire dans ses dépendances optionnelles, Electron n'est pas lancé).
RUN npm ci --ignore-scripts

COPY . .
# L'interface (vite build) puis la passerelle (esbuild, un seul fichier).
# Le contrôle des types tourne ailleurs (npm run typecheck, intégration continue).
RUN npx vite build && npm run build:gateway

# ---------------------------------------------------------------- exécution
FROM node:24.24.0-bookworm-slim@sha256:115c0283a4266dd3efe6c0cd3841738842d8fd66fb8b4fd2eebbaee2ff7d27b8

# Un compte sans droits, sans shell de connexion. Yarn ne sert pas : retiré.
# npm reste : le serveur MCP « Fichiers » se lance par npx (gateway/src/mcp.ts).
RUN groupadd --system --gid 10001 helix \
 && useradd --system --uid 10001 --gid helix --home-dir /home/helix --create-home --shell /usr/sbin/nologin helix \
 && mkdir -p /data /espace \
 && chown helix:helix /data /espace \
 && chmod 0700 /data \
 && rm -rf /opt/yarn-* /usr/local/bin/yarn /usr/local/bin/yarnpkg

WORKDIR /app
# Fichiers de l'application à root, en lecture seule pour le compte helix :
# l'instance ne peut pas réécrire son propre code.
COPY --from=construction /src/dist /app/dist
COPY --from=construction /src/dist-gateway /app/dist-gateway
COPY docker/sante.mjs /app/sante.mjs
COPY LICENSE THIRD_PARTY_NOTICES.md /app/

ENV NODE_ENV=production \
    HELIX_SERVEUR=1 \
    HELIX_INTERFACE_DIR=/app/dist \
    HELIX_DATA_DIR=/data \
    HELIX_WORKSPACE=/espace \
    HELIX_CODE_DIR=/espace \
    HELIX_GATEWAY_HOST=0.0.0.0 \
    HELIX_GATEWAY_PORT=8787 \
    HELIX_SANS_MISE_A_JOUR=1

USER helix
EXPOSE 8787
VOLUME ["/data", "/espace"]

HEALTHCHECK --interval=30s --timeout=10s --start-period=30s --retries=3 \
  CMD ["node", "/app/sante.mjs"]

CMD ["node", "/app/dist-gateway/index.cjs"]
