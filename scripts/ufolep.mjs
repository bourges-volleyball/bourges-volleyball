import fs from "node:fs/promises";
import { dernierUfolepPublie, lireScore, normaliserUfolep } from "../netlify/lib/ufolep.mjs";

const fichier = new URL("../src/data/ufolep.json", import.meta.url);
const ancien = JSON.parse(await fs.readFile(fichier, "utf8"));
try {
  const provenance = process.argv[2];
  const matches = provenance ? JSON.parse(await fs.readFile(provenance, "utf8")) : await lireScore();
  const date = provenance ? new Date(ancien.releve) : new Date();
  const actuel = normaliserUfolep(ancien, matches, date);
  await fs.writeFile(fichier, JSON.stringify(actuel, null, 2) + "\n");
  console.log("UFOLEP : " + actuel.matchs.length + " entrées pour les équipes BVB.");
} catch (erreur) {
  if (process.argv[2]) throw erreur;
  console.warn("UFOLEP : " + erreur.message + ". Conservation du dernier relevé disponible.");
  const site = process.env.URL;
  if (site) {
    const publie = await dernierUfolepPublie(site).catch(() => null);
    if (publie?.phase === ancien.phase && Date.parse(publie.releve) > Date.parse(ancien.releve)) {
      await fs.writeFile(fichier, JSON.stringify(publie, null, 2) + "\n");
    }
  }
}
