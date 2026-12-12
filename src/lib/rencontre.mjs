import repertoire from "../content/parametres/lieux.json" with { type: "json" };
import { trouverLieu, verifierLieux } from "./lieux.mjs";

export const lieux = repertoire.lieux;
const erreur = verifierLieux(lieux);
if (erreur) throw new Error(erreur);
export const gymnases = lieux.filter(l => l.contact);
export const nomLieu = valeur => trouverLieu(lieux, valeur)?.nom || valeur;

export function destination(lieu, local = true) {
  const salle = local && trouverLieu(lieux, lieu);
  return salle ? salle.nom + ", " + salle.adresse : "";
}

export const fichierMatch = id => encodeURIComponent(id).replaceAll("%", "_") + ".ics";

function echapper(valeur) {
  return String(valeur).replaceAll("\\", "\\\\").replace(/[\r\n]+/g, "\\n").replace(/[,;]/g, "\\$&");
}

// RFC 5545 : les lignes repliées commencent par une espace et tiennent dans 75 octets UTF-8.
function replier(texte) {
  let sortie = "", n = 0;
  for (const c of texte) {
    const taille = Buffer.byteLength(c);
    if (n + taille > 75) { sortie += "\r\n "; n = 1; }
    sortie += c;
    n += taille;
  }
  return sortie;
}

export function iCalendar({ id, debut, fin, titre, lieu, detail }, creation = new Date()) {
  const utc = d => d.toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z");
  return ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Bourges Volley-Ball//Matchs//FR",
    "BEGIN:VEVENT", "UID:" + echapper(id) + "@bourges-volley.fr", "DTSTAMP:" + utc(creation),
    "DTSTART:" + utc(debut), "DTEND:" + utc(fin), "SUMMARY:" + echapper(titre),
    lieu && "LOCATION:" + echapper(lieu), "DESCRIPTION:" + echapper(detail),
    "URL:https://www.bourges-volley.fr/matchs/", "END:VEVENT", "END:VCALENDAR"
  ].filter(Boolean).map(replier).join("\r\n") + "\r\n";
}
