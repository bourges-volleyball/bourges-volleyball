import assert from "node:assert/strict";
import { test } from "node:test";
import { gestionMinibus } from "./minibus.mjs";
import { decalerJourMinibus, finHorizonMinibus } from "../../src/lib/dates-minibus.mjs";

function service() {
  let blob = null;
  let version = 0;
  const traiter = gestionMinibus({
    aujourdHui: () => "2026-12-11",
    connecte: (req) => req.headers.get("authorization") === "Bearer essai",
    ouvrir: () => ({
      getWithMetadata: async () => blob,
      setJSON: async (_cle, data, condition) => {
        assert.ok(Object.hasOwn(condition, "onlyIfNew") || Object.hasOwn(condition, "onlyIfMatch"));
        if (condition.onlyIfNew ? blob !== null : blob?.etag !== condition.onlyIfMatch) {
          return { modified: false };
        }
        blob = { data, etag: `"${++version}"` };
        return { modified: true, etag: blob.etag };
      },
    }),
  });
  return (admin, action, connecte = admin) => traiter(new Request(
    `https://test.example/.netlify/functions/minibus${admin ? "?admin=1" : ""}`,
    {
      method: action ? "POST" : "GET",
      headers: connecte ? { authorization: "Bearer essai" } : {},
      body: action ? JSON.stringify(action) : undefined,
    },
  ));
}

const location = (debut, fin, revision, options = {}) => ({
  operation: "reserver", debut, fin, revision, type: "location",
  libelle: "Association de test", ...options,
});

test("les neuf jours Excel sont prioritaires en admin, et les détails restent privés", async () => {
  const appel = service();
  assert.equal((await appel(true, null, false)).status, 401);
  assert.equal((await appel(false, location("2026-12-14", "2026-12-15", null))).status, 401);
  let planning = await (await appel(true)).json();
  assert.deepEqual(planning.reservations.map((r) => [r.debut, r.fin, r.type, r.journee]), [
    "2026-12-16", "2026-12-17", "2027-01-04", "2027-01-09", "2027-01-16",
    "2027-01-30", "2027-01-31", "2027-02-13", "2027-04-10",
  ].map((jour) => [`${jour}T00:00`, `${decalerJourMinibus(jour, 1)}T00:00`, "bvb", true]));

  const ajout = await appel(true, location("2026-12-14T08:30", "2026-12-15T17:00", planning.revision));
  assert.equal(ajout.status, 200);
  assert.equal(ajout.headers.get("cache-control"), "no-store");
  planning = await ajout.json();
  assert.equal(planning.reservations[0].libelle, "Association de test");
  const publicInfo = await (await appel(false)).json();
  assert.deepEqual(Object.keys(publicInfo).sort(), ["depuis", "jusquau", "occupations"]);
  assert.deepEqual(publicInfo.occupations[0], { debut: "2026-12-14T08:30", fin: "2026-12-15T17:00" });
  assert.deepEqual(publicInfo.occupations[1], { debut: "2026-12-16T00:00", fin: "2026-12-18T00:00" });
  assert.ok(publicInfo.occupations.every((r) => Object.keys(r).length === 2));
  assert.ok(!JSON.stringify(publicInfo).includes("Association de test"));
});

test("les vrais chevauchements sont bloqués, deux créneaux contigus sont permis", async () => {
  const appel = service();
  const conflit = await appel(true, location("2026-12-15T09:00", "2026-12-16T09:00", null));
  assert.equal(conflit.status, 409);
  assert.match((await conflit.json()).erreur, /prioritaire du BVB/);
  assert.equal((await appel(true, location("2027-02-29T08:00", "2027-03-01T10:00", null))).status, 400);
  assert.equal((await appel(true, location("2027-03-28T02:15", "2027-03-28T10:00", null))).status, 400);
  assert.equal((await appel(true, location("2027-10-31T02:15", "2027-10-31T10:00", null))).status, 400);
  const ajout = await (await appel(true, location("2026-12-15T09:00", "2026-12-16T00:00", null))).json();
  const id = ajout.reservations[0].id;
  const deplacement = await appel(true, location("2026-12-12T08:00", "2026-12-14T09:00", ajout.revision, { id }));
  assert.equal(deplacement.status, 200);
  const modifie = await deplacement.json();
  const libere = await (await appel(true, { operation: "liberer", id, revision: modifie.revision })).json();
  assert.equal(libere.reservations.length, 9);
  assert.equal((await appel(true, { operation: "liberer", id, revision: libere.revision })).status, 409);
});

test("un seul enregistrement concurrent passe et l’horizon limite les dates publiées", async () => {
  const appel = service();
  const reponses = await Promise.all([
    appel(true, location("2026-12-20T08:30", "2026-12-24T11:00", null)),
    appel(true, location("2026-12-20T08:30", "2026-12-22T11:00", null)),
  ]);
  assert.deepEqual(reponses.map((r) => r.status).sort(), [200, 409]);
  const planning = await (await appel(true)).json();
  assert.equal(planning.reservations.length, 10);
  assert.equal((await appel(true, location("2026-12-25T10:00", "2026-12-26T17:00", null))).status, 409);
  const procheDeLaLimite = await appel(true, location("2027-06-11T09:30", "2027-06-12T12:15", planning.revision));
  assert.equal(procheDeLaLimite.status, 200);
  const suivant = await procheDeLaLimite.json();
  assert.equal((await appel(true, location("2027-07-10", "2027-07-11", suivant.revision, { journee: true }))).status, 200);
  const publicInfo = await (await appel(false)).json();
  assert.equal(publicInfo.jusquau, "2027-06-11");
  assert.deepEqual(publicInfo.occupations.at(-1), { debut: "2027-06-11T09:30", fin: "2027-06-12T00:00" });
  assert.equal(finHorizonMinibus("2027-08-31"), "2028-02-29");
});
