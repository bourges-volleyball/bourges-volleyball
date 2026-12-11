import { ouvrirSession, retourAdmin } from "./session.mjs";

const identite = window.netlifyIdentity;
const bouton = document.getElementById("admin-connexion");
const etat = document.getElementById("admin-etat");
const retour = retourAdmin(new URLSearchParams(location.search).get("retour"));
let enCours = false;

async function ouvrir(utilisateur) {
  if (!utilisateur || enCours) return;
  enCours = true;
  bouton.disabled = true;
  etat.textContent = "Ouverture de l’administration…";
  try {
    await ouvrirSession(utilisateur);
    identite.close();
    location.replace(retour);
  } catch (error) {
    etat.textContent = error.message || "Impossible d’ouvrir l’administration.";
    bouton.disabled = false;
    enCours = false;
  }
}

if (identite) {
  bouton.disabled = false;
  bouton.addEventListener("click", () => identite.open("login"));
  identite.on("init", ouvrir);
  identite.on("login", ouvrir);
  ouvrir(identite.currentUser());
} else {
  etat.textContent = "Le service de connexion est momentanément indisponible.";
}
