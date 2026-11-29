import assert from "node:assert/strict";
import { test } from "node:test";
import { normaliserUfolep, ufolepChange } from "./ufolep.mjs";

const avant = { phase: "Phase 1", releve: "2026-11-01", poules: { A: [{ nom: "BVB1" }, { nom: "BVB2" }, { nom: "VSD" }] }, matchs: [] };
const date = "2026-11-05T20:00:00+01:00";
const derby = { id: "derby", home_name: "BVB1", away_name: "BVB2", scheduled_at: date, status: "finished", home_score: 2, away_score: 3, result: { segments: [{home: 13, away: 15}] } };
const prochain = { id: "ext", home_name: "VSD", away_name: "BVB2", scheduled_at: "2026-11-26T21:00:00+01:00", status: "scheduled", venue: "Gymnase de test" };
const controle = new Date("2026-11-06T01:00:00Z");

test("UFOLEP attribue le derby aux deux équipes et conserve le lieu du prochain match", () => {
  const donnees = normaliserUfolep(avant, [prochain, derby, derby], controle);
  assert.equal(donnees.matchs.length, 3);
  const [local, visiteur, futur] = donnees.matchs;
  assert.equal(local.sourceId, visiteur.sourceId);
  assert.deepEqual([local.equipe, local.scoreNous, local.scoreEux, local.sets], ["BVB1", 2, 3, "13-15"]);
  assert.deepEqual([visiteur.equipe, visiteur.scoreNous, visiteur.scoreEux], ["BVB2", 3, 2]);
  assert.equal(futur.lieu, "Gymnase de test");
  assert.equal(futur.scoreNous, undefined);
  assert.deepEqual(donnees.poules.A.map(l => [l.nom, l.points]), [["BVB2", 2], ["BVB1", 1], ["VSD", 0]]);
});

test("UFOLEP détecte un changement sportif et ignore la seule date de récupération", () => {
  const a = normaliserUfolep(avant, [prochain, derby], controle);
  const b = normaliserUfolep(a, [derby, prochain], new Date("2026-11-07"));
  assert.equal(ufolepChange(a, b), false);
  const c = normaliserUfolep(a, [derby, { ...prochain, venue: "Nouvelle salle" }], controle);
  assert.equal(ufolepChange(a, c), true);
  assert.throws(() => normaliserUfolep(a, [], controle), /vide/);
});
