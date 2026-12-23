import "./styles/index.css";
import { chargerCatalogue } from "./lib/i18n";

/*
 * La langue d'abord, le reste ensuite (23/12/2026) : un seul catalogue est lu,
 * au lieu des huit, et aucun module ne s'évalue avant lui (lib/i18n.ts).
 */
void chargerCatalogue().then(() => import("./demarrage"));
