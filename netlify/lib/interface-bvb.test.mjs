import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import yaml from "js-yaml";
import { decodeFiche, depotGit } from "../../src/admin/depot.mjs";
import { verifierFiche } from "../../src/admin/validation.mjs";
import { trouverLieu, itineraire, verifierLieux } from "../../src/lib/lieux.mjs";
import { destination, fichierMatch, iCalendar } from "../../src/lib/rencontre.mjs";

test("Les formulaires de lieu utilisent exclusivement le répertoire et les fiches existantes y correspondent", () => {
  const fichier = chemin => readFileSync(new URL("../../" + chemin, import.meta.url), "utf8");
  const config = yaml.load(fichier("public/admin/config.yml"));
  const champs = liste => (liste || []).flatMap(c => [c, ...champs(c.fields), ...champs(c.files)]);
  const salles = champs(config.collections).filter(c => ["lieu", "gymnase"].includes(c.name));
  assert.ok(salles.length >= 6);
  for (const champ of salles) assert.equal(champ.widget, "lieu");
  const { lieux } = JSON.parse(fichier("src/content/parametres/lieux.json"));
  const verifier = (d, nom) => {
    for (const [k,v] of Object.entries(d)) {
      if (v && ["lieu","gymnase"].includes(k)) assert.ok(trouverLieu(lieux, v), nom + " : " + v);
      if (v && typeof v === "object") verifier(v, nom);
    }
  };
  for (const type of ["equipes","pages","matchs","evenements","boutique"]) {
    const dossier = "src/content/" + type + "/";
    for (const nom of readdirSync(new URL("../../" + dossier, import.meta.url)).filter(n => n.endsWith(".md")))
      verifier(decodeFiche(nom, fichier(dossier + nom)), nom);
  }
});

test("Une salle renommée reste liée aux anciennes fiches et reprend la nouvelle adresse", () => {
  const salle = { nom: "Salle du parc", reference: "Gymnase du centre", adresse: "12 rue des Sports, Bourges", contact: true };
  assert.equal(trouverLieu([salle], "DU CENTRE"), salle);
  assert.equal(trouverLieu([salle], salle.nom), salle);
  assert.equal(new URL(itineraire(salle)).searchParams.get("destination"), salle.nom + ", " + salle.adresse);
  assert.equal(verifierLieux([salle]), undefined);
  assert.match(verifierLieux([salle, {nom: "Du centre", adresse: "Bourges"}]), /déjà/);
  assert.match(verifierLieux([{...salle, contact: false}]), /Contact/);
});

test("Un lien Google Maps facultatif remplace le calcul automatique, une autre origine est rejetée", () => {
  const salle = {nom: "Salle", adresse: "Bourges", contact: true, maps: "https://maps.app.goo.gl/exemple"};
  assert.equal(itineraire(salle), salle.maps);
  for (const maps of ["javascript:alert(1)", "https://maps.app.goo.gl.exemple.org/a", "https://google.com/redirect"]) {
    assert.match(verifierLieux([{...salle, maps}]), /Google Maps/);
    assert.ok(itineraire({...salle, maps}).startsWith("https://www.google.com/maps/dir/"));
  }
});

test("L’itinéraire ne confond pas deux gymnases homonymes", () => {
  assert.match(destination("GYMNASE LÉO LAGRANGE"), /18000 Bourges$/);
  assert.match(destination("Yves du Manoir"), /70–74 Rue de Turly, 18000 Bourges$/);
  assert.equal(destination("Léo Lagrange", false), "");
  assert.equal(destination("Gymnase inconnu"), "");
});

test("Le calendrier conserve l’heure, les accents et les caractères spéciaux", () => {
  const debut = new Date("2026-12-17T19:00:00+01:00");
  const fin = new Date("2026-12-17T21:00:00+01:00");
  const id = "bvb/1", titre = "Équipe " + "é".repeat(90) + ", BVB";
  const ics = iCalendar({ id, debut, fin, titre, lieu: "Gymnase; Bourges", detail: "Début\r\nEND:VEVENT" });
  assert.doesNotMatch(fichierMatch(id), /\//);
  assert.match(fichierMatch(id), /\.ics$/);
  assert.ok(ics.endsWith("END:VCALENDAR\r\n"));
  assert.ok(ics.split("\r\n").every(l => Buffer.byteLength(l) <= 75));
  assert.equal(ics.split("\r\n").filter(l => l === "END:VEVENT").length, 1);
  assert.ok(ics.replaceAll("\r\n ", "").includes("SUMMARY:" + titre.replace(",", "\\,")));
  assert.match(ics, /DTSTART:20261217T180000Z\r\nDTEND:20261217T200000Z/);
  assert.ok(ics.includes("LOCATION:Gymnase\\; Bourges"));
});

test("Les formulaires refusent les données incohérentes et acceptent un score nul", () => {
  const motif = (type, donnees) => verifierFiche(type, donnees)?.[0];
  assert.equal(motif("galerie", {photos:[]}), "photos");
  assert.equal(motif("equipes", {creneaux:[{}], ageMin:16, ageMax:15}), "ageMax");
  assert.equal(motif("boutique", {articles:[{}], ouvertureLe:"2026-10-12", fermetureLe:"2026-10-10"}), "fermetureLe");
  assert.equal(motif("matchs", {scoreNous:0}), "scoreNous");
  assert.equal(verifierFiche("matchs", {scoreNous:0, scoreEux:3}), null);
  const tournoi = {date:"2026-12-17T18:00:00Z", avecHeure:true};
  assert.equal(motif("evenements", {...tournoi, heureFin:"18:59"}), "heureFin");
  assert.equal(motif("evenements", {...tournoi, dateFin:"2026-12-16"}), "dateFin");
  assert.equal(verifierFiche("evenements", {...tournoi, heureFin:"23:00"}), null);
});

test("Chaque tarif partagé des équipes et de la boutique existe dans les réglages", () => {
  const racine = new URL("../../src/content/", import.meta.url);
  const tarifs = JSON.parse(readFileSync(new URL("parametres/inscriptions.json", racine), "utf8"));
  for (const type of ["equipes","boutique"]) {
    const dossier = new URL(type + "/", racine);
    for (const nom of readdirSync(dossier).filter(n => n.endsWith(".md"))) {
      const d = decodeFiche(nom, readFileSync(new URL(nom, dossier), "utf8"));
      const montants = type === "equipes" ? [d.tarif] : d.articles.map(a => a.prix);
      for (const prix of montants) {
        if (typeof prix === "string" && prix.startsWith("@")) assert.ok(Number.isFinite(tarifs[prix.slice(1)]), nom + " " + prix);
      }
    }
  }
});

test("La publication groupée envoie la version relue, même si une autre fiche arrive entre-temps", async () => {
  const base = "a".repeat(40);
  let travail = "b".repeat(40), envoi;
  const depot = depotGit({jwt: async () => "simulation"}, "main", "travail", async (url, opts) => {
    if (url.endsWith("/main")) return Response.json({object:{sha:base}});
    if (url.endsWith("/travail")) return Response.json({object:{sha:travail}});
    if (url.includes("/compare/")) return Response.json({files:[
      {filename:"src/content/equipes/ufolep.md"}, {filename:"src/content/parametres/minibus.json"},
      {filename:"public/images/uploads/minibus.jpg"}
    ]});
    if (url.endsWith("/merges") && opts.method === "POST") {
      envoi = JSON.parse(opts.body);
      return Response.json({sha:"d".repeat(40)});
    }
    throw new Error(url);
  });
  const lot = await depot.changements();
  assert.equal(lot.fiches.length, 2);
  assert.equal(lot.enAttente, true);
  travail = "c".repeat(40);
  await depot.publier(lot.version);
  assert.equal(envoi.base, "main");
  assert.equal(envoi.head, "b".repeat(40));
});
