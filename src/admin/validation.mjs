import { verifierLieux } from "../lib/lieux.mjs";

export function verifierFiche(type, d) {
  if (type === "lieux") {
    const erreur = verifierLieux(d.lieux);
    return erreur && ["lieux", erreur];
  }
  const requis = {
    galerie: ["photos", "Ajoutez au moins une photo à l’album."],
    boutique: ["articles", "Ajoutez au moins un article ou un tarif."],
    equipes: ["creneaux", "Ajoutez un créneau d’entraînement à cette équipe."],
  }[type];
  if (requis && !d[requis[0]]?.length) return requis;
  if (type === "equipes" && d.ageMin > d.ageMax) return ["ageMax", "L’âge maximum doit être au moins égal à l’âge minimum."];
  if (type === "boutique" && d.ouvertureLe && d.fermetureLe && d.fermetureLe < d.ouvertureLe)
    return ["fermetureLe", "La clôture ne peut pas précéder l’ouverture."];
  if (type === "matchs" && (d.scoreNous == null) !== (d.scoreEux == null))
    return ["scoreNous", "Indiquez les deux scores ou laissez-les tous les deux vides."];
  if (type === "evenements" && d.date) {
    const debut = new Date(d.date);
    const date = debut.toLocaleDateString("sv-SE", { timeZone: "Europe/Paris" });
    if (d.dateFin && d.dateFin < date) return ["dateFin", "Vérifiez la date de fin de l’événement."];
    const heure = debut.toLocaleTimeString("fr-FR", {timeZone:"Europe/Paris",hour:"2-digit",minute:"2-digit"});
    if (d.heureFin && d.avecHeure && !d.dateFin && d.heureFin <= heure)
      return ["heureFin", "L’heure de fin doit suivre le début de l’événement."];
  }
  return null;
}
