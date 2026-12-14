/*
 * Service de fond de l'extension de navigateur (14/12/2026).
 *
 * Il ne lit aucune page et n'appelle aucune adresse. Il pose deux entrées de
 * menu contextuel, ouvre le panneau quand on clique sur l'icône ou sur une
 * entrée, et dépose la sélection dans `storage.session` (en mémoire, jamais
 * sur le disque) pour que le panneau la reprenne.
 *
 * Pourquoi l'icône ouvre le panneau par `action.onClicked` plutôt que par
 * `openPanelOnActionClick` : le clic sur l'icône accorde alors `activeTab`
 * pour l'onglet affiché, et c'est cette permission, donnée par un geste, qui
 * permet au panneau de lire la page. L'extension ne demande aucun accès
 * permanent aux sites.
 *
 * Même fichier pour Chrome, Edge, Brave (panneau latéral, `chrome.sidePanel`)
 * et Firefox (barre latérale, `browser.sidebarAction`).
 */

/* global browser */
const B = typeof browser !== "undefined" ? browser : chrome;
const SELECTION_MAX = 12_000;

/**
 * Ouvre le panneau, sans rien attendre avant : le navigateur n'accepte de
 * l'ouvrir que pendant le geste de la personne.
 * @param {{ id?: number, windowId?: number } | undefined} onglet
 */
function ouvrirPanneau(onglet) {
  if (B.sidePanel?.open) {
    const cible = onglet?.id !== undefined ? { tabId: onglet.id } : { windowId: onglet?.windowId ?? B.windows.WINDOW_ID_CURRENT };
    return B.sidePanel.open(cible).catch(() => undefined);
  }
  if (B.sidebarAction?.open) return B.sidebarAction.open().catch(() => undefined);
  return Promise.resolve();
}

/** Adresse de l'onglet sans paramètres ni ancre (même règle que logique.js, `adresseSansParametres`). */
function adresseSansParametres(brut) {
  try {
    const u = new URL(String(brut ?? ""));
    if (u.protocol !== "http:" && u.protocol !== "https:") return "";
    u.search = "";
    u.hash = "";
    u.username = "";
    u.password = "";
    return u.href;
  } catch {
    return "";
  }
}

B.runtime.onInstalled.addListener(() => {
  B.contextMenus.removeAll(() => {
    B.contextMenus.create({ id: "helix-selection", title: B.i18n.getMessage("menuSelection"), contexts: ["selection"] });
    B.contextMenus.create({ id: "helix-resumer", title: B.i18n.getMessage("menuResumer"), contexts: ["page"] });
  });
});

B.action.onClicked.addListener((onglet) => {
  void ouvrirPanneau(onglet);
});

B.contextMenus.onClicked.addListener((info, onglet) => {
  void ouvrirPanneau(onglet);
  const le = Date.now();
  if (info.menuItemId === "helix-selection") {
    const texte = String(info.selectionText ?? "").slice(0, SELECTION_MAX);
    if (!texte.trim()) return;
    void B.storage.session.set({
      demande: { genre: "selection", texte, titre: String(onglet?.title ?? "").slice(0, 300), adresse: adresseSansParametres(onglet?.url), le },
    });
  } else if (info.menuItemId === "helix-resumer") {
    void B.storage.session.set({ demande: { genre: "resumer", le } });
  }
});
