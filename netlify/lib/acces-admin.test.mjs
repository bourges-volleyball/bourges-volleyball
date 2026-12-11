import { test } from "node:test";
import assert from "node:assert/strict";
import accesAdmin from "../edge-functions/acces-admin.js";
import { retourAdmin } from "../../src/admin/session.mjs";

const site = "https://club.example";
const jetonTest = "entete.charge.signature";
const requete = (chemin, options) => new Request(site + chemin, options);
function contexte(t, jeton) {
  return {
    cookies: { get: () => jeton },
    next: t.mock.fn(() => new Response("Administration du club")),
  };
}

test("les pages et le guide exigent une session, avec retour vers la fiche", async (t) => {
  const c = contexte(t);
  for (const chemin of ["/admin/gestion/", "/admin/edition/?rubrique=pages&fiche=accueil",
    "/admin/guide/guide-administration-bvb.pdf", "/admin/commandes", "/admin/schema.json"]) {
    const r = await accesAdmin(requete(chemin), c);
    assert.equal(r.status, 302);
    assert.match(r.headers.get("location"), /^\/admin\/connexion\//);
    assert.equal(r.headers.get("cache-control"), "private, no-store");
    if (chemin.includes("?")) assert.equal(new URL(r.headers.get("location"), site).searchParams.get("retour"), chemin);
  }
  assert.equal(c.next.mock.callCount(), 0);
  await accesAdmin(requete("/admin/connexion/"), c);
  assert.equal(c.next.mock.callCount(), 1);
});

test("une session validée par Identity donne accès sans mise en cache publique", async (t) => {
  t.mock.method(globalThis, "fetch", async (requete, options) => {
    assert.equal(requete.href, site + "/.netlify/identity/user");
    assert.equal(options.headers.authorization, "Bearer " + jetonTest);
    return Response.json({ id: "compte-essai" });
  });
  const r = await accesAdmin(requete("/admin/gestion/"), contexte(t, jetonTest));
  assert.equal(r.status, 200);
  assert.equal(r.headers.get("cache-control"), "private, no-store");
});

test("Identity peut refuser le cookie ou la création de session", async (t) => {
  t.mock.method(globalThis, "fetch", async () => new Response(null, { status: 401 }));
  const c = contexte(t, jetonTest);
  assert.equal((await accesAdmin(requete("/admin/guide/"), c)).status, 302);
  const r = await accesAdmin(requete("/admin/session", {
    method: "POST", headers: { origin: site, authorization: "Bearer " + jetonTest },
  }), c);
  assert.equal(r.status, 401);
  assert.equal(r.headers.get("set-cookie"), null);
});

test("la session ne peut être ouverte ou fermée que depuis le site", async (t) => {
  t.mock.method(globalThis, "fetch", async () => Response.json({ id: "compte-essai" }));
  const c = contexte(t);
  for (const method of ["POST", "DELETE"]) {
    assert.equal((await accesAdmin(requete("/admin/session", { method, headers: { origin: "https://autre.example" } }), c)).status, 403);
  }
  const cookie = (await accesAdmin(requete("/admin/session", {
    method: "POST", headers: { origin: site, authorization: "Bearer " + jetonTest },
  }), c)).headers.get("set-cookie");
  assert.match(cookie, /^__Host-bvb_admin=.*; Path=\/; Max-Age=3600; Secure; HttpOnly; SameSite=Lax$/);
  const r = await accesAdmin(requete("/admin/session", { method: "DELETE", headers: { origin: site } }), c);
  assert.match(r.headers.get("set-cookie"), /^__Host-bvb_admin=; .*Max-Age=0;/);
});

test("le retour de connexion est limité aux pages du club", () => {
  assert.equal(retourAdmin("//autre.example/admin/", site), "/admin/gestion/");
  assert.equal(retourAdmin("/admin/connexion/", site), "/admin/gestion/");
  assert.equal(retourAdmin("/admin/session", site), "/admin/gestion/");
  assert.equal(retourAdmin("/admin/edition/?rubrique=pages", site), "/admin/edition/?rubrique=pages");
});
