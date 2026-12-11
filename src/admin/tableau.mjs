import { depotGit } from "./depot.mjs";
import { fermerSession } from "./session.mjs";

const identite = window.netlifyIdentity;
const compte = document.getElementById("compte-admin");
const liste = document.getElementById("file-publication");
const vide = document.getElementById("file-vide");
const publier = document.getElementById("mettre-en-ligne");
const etat = document.getElementById("etat-publication");
let depot;
let session;
let chargement = 0;
let enCours = false;

function nomFichier(path) {
  const nom = path.split("/").at(-1).replace(/\.(md|json)$/, "").replace(/-/g, " ");
  return nom.charAt(0).toUpperCase() + nom.slice(1);
}

async function actualiser(utilisateur, { effacerMessage = true } = {}) {
  const tour = ++chargement;
  session = utilisateur;
  if (effacerMessage) etat.textContent = "";
  liste.hidden = true;
  liste.replaceChildren();
  vide.hidden = false;
  publier.disabled = true;
  compte.textContent = utilisateur ? "Se déconnecter" : "Se connecter";
  if (!utilisateur) {
    vide.textContent = "Connectez-vous pour voir les fiches à publier.";
    return;
  }
  vide.textContent = "Vérification des fiches à publier…";
  try {
    const r = await fetch("/admin/schema.json");
    if (!r.ok) throw new Error("Impossible de charger l’administration.");
    const { branche, edition } = await r.json();
    depot = depotGit(utilisateur, branche, edition);
    const { fiches, enAttente } = await depot.changements();
    if (tour !== chargement) return;
    vide.hidden = fiches.length > 0;
    vide.textContent = enAttente ? "Des fichiers sont en attente." : "Aucune modification à publier.";
    liste.hidden = !fiches.length;
    publier.disabled = !enAttente || enCours;
    for (const fiche of fiches) {
      const ligne = document.createElement("li");
      const suppression = fiche.status === "removed" ? " (suppression)" : "";
      ligne.textContent = nomFichier(fiche.filename) + suppression;
      liste.append(ligne);
      if (!suppression && fiche.filename.endsWith(".md")) {
        depot.lire(fiche.filename).then(({ data }) => {
          ligne.textContent = data.titre || data.nom || ligne.textContent;
        }).catch(() => {});
      }
    }
  } catch (error) {
    if (tour === chargement) vide.textContent = error.message || "Les fiches en attente sont indisponibles.";
  }
}

publier.addEventListener("click", async () => {
  if (!depot || !session || enCours) return;
  enCours = true;
  publier.disabled = true;
  try {
    const { version, enAttente } = await depot.changements();
    if (!enAttente) return;
    if (!confirm("Mettre en ligne toutes les modifications enregistrées ?")) return;
    etat.textContent = "Demande de mise en ligne en cours…";
    const resultat = await depot.publier(version);
    etat.textContent = resultat
      ? "Mise en ligne demandée. Le site se mettra à jour après la construction."
      : "Ces modifications ont déjà été envoyées pour la mise en ligne.";
  } catch (error) {
    etat.textContent = error.message || "Impossible de lancer la mise en ligne. Les fiches restent enregistrées.";
  } finally {
    enCours = false;
    await actualiser(session, { effacerMessage: false });
  }
});

if (identite) {
  compte.hidden = false;
  compte.addEventListener("click", async () => {
    if (!identite.currentUser()) {
      location.assign("/admin/connexion/");
      return;
    }
    compte.disabled = true;
    try {
      await fermerSession();
      await identite.logout();
      location.replace("/admin/connexion/");
    } catch (error) {
      etat.textContent = error.message || "Impossible de terminer la déconnexion.";
      compte.disabled = false;
    }
  });
  identite.on("init", actualiser);
  identite.on("login", (utilisateur) => { identite.close(); actualiser(utilisateur); });
  identite.on("logout", () => location.replace("/admin/connexion/"));
  window.addEventListener("pageshow", (event) => {
    if (event.persisted) actualiser(identite.currentUser());
  });
  actualiser(identite.currentUser());
} else {
  vide.textContent = "Le service de connexion est momentanément indisponible.";
}
