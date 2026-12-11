export function dateMinibusValide(jour) {
  if (typeof jour !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(jour)) return false;
  const date = new Date(jour);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === jour;
}

const horlogeParis = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Europe/Paris", dateStyle: "short", timeStyle: "short",
});

export function maintenantMinibus(date = new Date()) {
  return horlogeParis.format(date).replace(" ", "T");
}

export function aujourdHuiMinibus() {
  return maintenantMinibus().slice(0, 10);
}

export function decalerJourMinibus(jour, delta) {
  const date = new Date(jour);
  date.setUTCDate(date.getUTCDate() + delta);
  return date.toISOString().slice(0, 10);
}

export function finHorizonMinibus(jour) {
  const date = new Date(jour);
  const jourDuMois = date.getUTCDate();
  date.setUTCDate(1);
  date.setUTCMonth(date.getUTCMonth() + 7);
  date.setUTCDate(0); // Dernier jour du mois, six mois plus tard.
  date.setUTCDate(Math.min(date.getUTCDate(), jourDuMois));
  return date.toISOString().slice(0, 10);
}

export function horaireMinibusValide(valeur) {
  if (typeof valeur !== "string" ||
      !/^\d{4}-\d{2}-\d{2}T([01]\d|2[0-3]):[0-5]\d$/.test(valeur) ||
      !dateMinibusValide(valeur.slice(0, 10))) return false;
  const utc = Date.parse(`${valeur}Z`);
  // En France métropolitaine, les heures saisies lors du changement d’heure
  // doivent correspondre à un seul instant, en heure d’hiver (+1) ou d’été (+2).
  const hiver = maintenantMinibus(new Date(utc - 3_600_000)) === valeur;
  const ete = maintenantMinibus(new Date(utc - 7_200_000)) === valeur;
  return hiver !== ete;
}

export function heureMinibus(horaire) {
  return horaire.slice(11).replace(":", " h ");
}

const dateLongue = new Intl.DateTimeFormat("fr-FR", { dateStyle: "long", timeZone: "UTC" });

export function jourMinibus(jour) {
  return dateLongue.format(new Date(jour));
}

export function creneauxMinibus(jour, occupations) {
  const ouverture = `${jour}T00:00`;
  const fermeture = `${decalerJourMinibus(jour, 1)}T00:00`;
  return occupations.filter((o) => o.debut < fermeture && o.fin > ouverture).map((o) => ({
    de: o.debut > ouverture ? heureMinibus(o.debut) : "00 h 00",
    a: o.fin < fermeture ? heureMinibus(o.fin) : "24 h 00",
  }));
}

export function jourMinibusReserve(creneaux) {
  return creneaux.some(({ de, a }) => de === "00 h 00" && a === "24 h 00");
}
