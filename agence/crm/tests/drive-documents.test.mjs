import assert from "node:assert/strict";
import test from "node:test";
import { driveLinks } from "../src/drive-documents.mjs";

const lien = "https://drive.google.com/file/d/1_eDp2wNgQJhMk2IFloiVgeHxN60RuReq/view";

test("liens Drive : fiche de l'équipe montrée, demande du site ignorée", () => {
  assert.equal(driveLinks([{ name: "AMS", description: `Accord : ${lien}` }]).length, 1);
  assert.equal(driveLinks([{ name: "Demande site", site_delivery_id: "d1", description: `Voir ${lien}` }]).length, 0);
});
