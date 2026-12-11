import { getStore } from "@netlify/blobs";
import { randomUUID } from "node:crypto";
import {
  aujourdHuiMinibus, dateMinibusValide, decalerJourMinibus, finHorizonMinibus, horaireMinibusValide,
} from "../../src/lib/dates-minibus.mjs";
import { benevoleConnecte } from "./boutique.mjs";

const CLE = "planning";
const DEBUT = "2026-12-07";
// Les neuf cases « RESERVE » du calendrier 2026–2027 fourni par le club.
const RESERVATIONS_BVB = [
  "2026-12-16", "2026-12-17", "2027-01-04", "2027-01-09", "2027-01-16",
  "2027-01-30", "2027-01-31", "2027-02-13", "2027-04-10",
];
const planningInitial = {
  reservations: RESERVATIONS_BVB.map((jour) => ({
    id: `bvb-${jour}`,
    debut: `${jour}T00:00`,
    fin: `${decalerJourMinibus(jour, 1)}T00:00`,
    journee: true,
    type: "bvb",
    libelle: "",
  })),
};
const types = ["bvb", "location", "indisponible"];

function reponse(donnees, status = 200) {
  return Response.json(donnees, { status, headers: { "cache-control": "no-store" } });
}

function publicMinibus(planning, aujourdhui) {
  const depuis = aujourdhui > DEBUT ? aujourdhui : DEBUT;
  const jusquau = finHorizonMinibus(aujourdhui);
  const ouverture = `${depuis}T00:00`;
  const fermeture = `${decalerJourMinibus(jusquau, 1)}T00:00`;
  const occupations = [];
  for (const { debut, fin } of planning.reservations) {
    if (debut >= fermeture || fin <= ouverture) continue;
    const creneau = { debut: debut > ouverture ? debut : ouverture, fin: fin < fermeture ? fin : fermeture };
    const precedent = occupations.at(-1);
    if (precedent?.fin === creneau.debut) precedent.fin = creneau.fin;
    else occupations.push(creneau);
  }
  return { depuis, jusquau, occupations };
}

function modifier(planning, action) {
  const reservations = planning.reservations;
  if (action.id && !reservations.some(({ id }) => id === action.id)) {
    return { erreur: "Cette réservation a disparu du planning. Rechargez la page.", status: 409 };
  }
  if (action.operation === "liberer" && action.id) {
    return { planning: { ...planning, reservations: reservations.filter(({ id }) => id !== action.id) } };
  }
  if (action.operation !== "reserver") return { erreur: "Action inconnue." };

  let { debut, fin } = action;
  const { type } = action;
  const journee = action.journee === true;
  const libelle = typeof action.libelle === "string" ? action.libelle.trim() : "";
  if (journee) {
    if (!dateMinibusValide(debut) || !dateMinibusValide(fin) || fin < debut || fin === "9999-12-31") {
      return { erreur: "Renseignez les dates de la période, retour inclus." };
    }
    debut = `${debut}T00:00`;
    fin = `${decalerJourMinibus(fin, 1)}T00:00`;
  } else if (!horaireMinibusValide(debut) || !horaireMinibusValide(fin)) {
    return { erreur: "Choisissez des dates et des heures valides en France métropolitaine, hors des heures ambiguës lors d’un changement d’heure." };
  }
  if (debut < `${DEBUT}T00:00` || debut >= fin) {
    return { erreur: "Le retour doit être après le départ." };
  }
  if (!types.includes(type) || libelle.length > 200) {
    return { erreur: "Sélectionnez un type valide et limitez le détail interne à 200 caractères." };
  }

  const conflit = reservations.find((r) => r.id !== action.id && r.debut < fin && r.fin > debut);
  if (conflit) {
    const erreur = conflit.type === "bvb"
      ? "Cette période chevauche une date prioritaire du BVB. Vérifiez le planning."
      : "Cette période chevauche une réservation existante. Vérifiez le planning.";
    return { erreur, status: 409 };
  }
  const reservation = { id: action.id || randomUUID(), debut, fin, journee, type, libelle };
  return {
    planning: {
      ...planning,
      reservations: [...reservations.filter(({ id }) => id !== reservation.id), reservation]
        .sort((a, b) => a.debut.localeCompare(b.debut)),
    },
  };
}

export function gestionMinibus({
  ouvrir = () => getStore({ name: "planning-minibus", consistency: "strong" }),
  connecte = benevoleConnecte,
  aujourdHui = aujourdHuiMinibus,
} = {}) {
  return async (req) => {
    if (req.method !== "GET" && req.method !== "POST") {
      return new Response(null, { status: 405, headers: { allow: "GET, POST" } });
    }
    const admin = req.method === "POST" || new URL(req.url).searchParams.has("admin");
    if (admin && !(await connecte(req))) return reponse({ erreur: "Connexion requise." }, 401);

    try {
      const store = ouvrir();
      const blob = await store.getWithMetadata(CLE, { type: "json" });
      const planning = blob?.data ?? planningInitial;
      const revision = blob?.etag ?? null;
      if (req.method === "GET") {
        return reponse(admin ? { ...planning, revision, depuis: DEBUT } : publicMinibus(planning, aujourdHui()));
      }
      if (blob && !revision) throw new Error("Version de stockage manquante");

      const action = await req.json().catch(() => null);
      if (!action || typeof action !== "object" || !Object.hasOwn(action, "revision") ||
          (action.id !== undefined && typeof action.id !== "string")) {
        return reponse({ erreur: "Enregistrement invalide." }, 400);
      }
      const conflitModification = () => reponse({
        erreur: "Le planning a été modifié. Rechargez la page avant de réessayer.",
      }, 409);
      if (action.revision !== revision) return conflitModification();
      const modification = modifier(planning, action);
      if (modification.erreur) return reponse({ erreur: modification.erreur }, modification.status ?? 400);

      const result = await store.setJSON(CLE, modification.planning, blob
        ? { onlyIfMatch: revision }
        : { onlyIfNew: true });
      if (!result.modified) return conflitModification();
      return reponse({ ...modification.planning, revision: result.etag, depuis: DEBUT });
    } catch (error) {
      console.error("Planning du minibus indisponible", error?.name);
      return reponse({ erreur: "Le planning est momentanément indisponible." }, 503);
    }
  };
}
