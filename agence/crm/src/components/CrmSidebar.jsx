import React, { useRef } from "react";
import { LogOut, Menu, PanelLeft, Plus, X } from "lucide-react";
import Brand from "./Brand";

const primaryPages = ["dashboard", "opportunities", "planning"];
const groups = [
  ["Commercial", ["cabinets", "contacts", "tasks", "proposals"]],
  ["Échanges", ["mailbox", "meetings", "events", "notes", "documents"]],
  ["Produit Helix AI", ["product", "ai"]],
  ["Gestion", ["history", "team", "settings"]],
];
const labels = { dashboard: "Accueil", opportunities: "Pipeline", planning: "Agenda" };

export function CrmSidebar({ pages, page, collapsed, onToggle, onNavigate, onCreate, pending, email, onLogout }) {
  const mobileMenu = useRef(null);
  function navigate(id) {
    mobileMenu.current?.close();
    onNavigate(id);
  }
  function create() {
    mobileMenu.current?.close();
    onCreate();
  }
  function navigationItem([id, title, Icon], primary = false) {
    return (
      <button key={id} type="button" title={title} aria-label={title}
        aria-current={page === id ? "page" : undefined}
        className={page === id ? "active" : ""} onClick={() => navigate(id)}>
        <Icon size={primary ? 15 : 18} strokeWidth={1.75} aria-hidden="true" />
        <span className="crm-nav-label">{primary ? labels[id] : title}</span>
        {id === "tasks" && pending > 0 && <span className="count">{pending}</span>}
      </button>
    );
  }

  const navigation = <>
      <div className="crm-sidebar-scroll">
        <nav className="crm-primary-nav" aria-label="Raccourcis">
          {primaryPages.map(id => navigationItem(pages.find(item => item[0] === id), true))}
        </nav>
        <button type="button" className="crm-create" aria-label="Nouvelle entreprise" title="Nouvelle entreprise" onClick={create}>
          <Plus size={18} strokeWidth={1.75} aria-hidden="true" />
          <span className="crm-nav-label">Nouvelle entreprise</span>
        </button>
        <nav className="crm-secondary-nav" aria-label="Espaces">
          {groups.map(([label, ids]) => <div key={label} className="crm-nav-group">
            <span className="crm-nav-label crm-nav-group-title">{label}</span>
            {ids.map(id => navigationItem(pages.find(item => item[0] === id)))}
          </div>)}
        </nav>
      </div>
      <div className="crm-profile">
        <div className="avatar" aria-hidden="true">{(email || "Helix").slice(0, 2).toUpperCase()}</div>
        <div className="crm-profile-label">
          <strong title={email || "Espace local"}>{email || "Espace local"}</strong>
          <small>{email ? "Espace partagé" : "Données sur cet appareil"}</small>
        </div>
        {onLogout && <button type="button" className="crm-icon-button" aria-label="Déconnexion" title="Déconnexion" onClick={() => { mobileMenu.current?.close(); onLogout(); }}><LogOut size={16} /></button>}
      </div>
  </>;
  return (
    <><aside className="crm-sidebar" aria-label="Navigation CRM">
      <div className="crm-sidebar-top">
        <Brand onClick={() => onNavigate("dashboard")} />
        <button type="button" className="crm-icon-button crm-sidebar-toggle"
          aria-label={collapsed ? "Déplier le panneau" : "Replier le panneau"}
          title={collapsed ? "Déplier le panneau" : "Replier le panneau"}
          aria-expanded={!collapsed} onClick={onToggle}>
          <PanelLeft size={18} strokeWidth={1.75} />
        </button>
      </div>
      {navigation}
    </aside>
    <button type="button" className="crm-mobile-trigger" aria-label="Ouvrir le menu"
      aria-haspopup="dialog" onClick={() => mobileMenu.current?.showModal()}><Menu size={22} /></button>
    <dialog className="crm-mobile-menu" ref={mobileMenu} aria-label="Navigation CRM"
      onClick={event => { if (event.target === event.currentTarget) mobileMenu.current.close(); }}>
      <div className="crm-mobile-menu-content">
        <div className="crm-sidebar-top">
          <Brand onClick={() => navigate("dashboard")} />
          <button type="button" className="crm-icon-button" aria-label="Fermer le menu"
            onClick={() => mobileMenu.current.close()}><X size={22} /></button>
        </div>
        {navigation}
      </div>
    </dialog>
    </>
  );
}
