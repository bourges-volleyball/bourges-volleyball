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

const compteur = document.getElementById("compteur");
const dialogue = document.getElementById("recap-publication");
const relire = document.getElementById("relire-fiches");
const resultatLien = document.getElementById("voir-publication");
let lotAffiche;
let suivi;
const cle = "bvb-publication-en-cours";
const libelle = n => n === 1 ? "1 fiche" : n + " fiches";
const fixes = { accueil: "Accueil", "le-club": "Histoire et palmarès", "ecoles-de-sport": "Écoles de sport",
  lieux: "Gymnases et lieux", inscriptions: "Inscriptions et tarifs", minibus: "Photos et contrat du minibus", boutique: "Ouverture de la boutique", "ffvb-poules": "Compétitions FFVolley" };

function nomFichier(path) {
  const nom = path.split("/").at(-1).replace(/\.(md|json)$/, "");
  return fixes[nom] || nom.replace(/-/g, " ").replace(/^./, c => c.toUpperCase());
}
function rendre(lot) {
  lotAffiche = lot;
  const {fiches, enAttente, version} = lot;
  liste.replaceChildren();
  liste.hidden = !fiches.length;
  vide.hidden = fiches.length > 0;
  vide.textContent = enAttente ? "Des fichiers sont en attente." : "Aucune modification à publier.";
  compteur.textContent = fiches.length ? libelle(fiches.length) + " en attente" : enAttente ? "Fichiers en attente" : "Aucune fiche en attente";
  publier.disabled = !enAttente || enCours;
  for (const fiche of fiches) {
    const ligne = document.createElement("li");
    const action = document.createElement("strong");
    action.textContent = ({added:"Ajout", removed:"Suppression", renamed:"Renommage"})[fiche.status] || "Modification";
    const titre = document.createElement("span");
    titre.textContent = nomFichier(fiche.filename);
    ligne.append(action, titre);
    liste.append(ligne);
    if (fiche.status !== "removed" && fiche.filename.endsWith(".md") && !fiche.filename.includes("/pages/")) {
      depot.lire(fiche.filename, version).then(({data}) => {
        titre.textContent = data.titre || data.nom || data.alt || titre.textContent;
      }).catch(() => {});
    }
  }
}

async function actualiser(utilisateur) {
  const tour = ++chargement;
  session = utilisateur;
  liste.hidden = true;
  vide.hidden = false;
  publier.disabled = true;
  compte.textContent = utilisateur ? "Se déconnecter" : "Se connecter";
  if (!utilisateur) {
    compteur.textContent = "Connexion nécessaire";
    vide.textContent = "Connectez-vous pour voir les fiches à publier.";
    return;
  }
  vide.textContent = "Vérification des fiches à publier…";
  try {
    const r = await fetch("/admin/schema.json");
    if (!r.ok || r.redirected) throw new Error("Reconnectez-vous pour charger les modifications.");
    const { branche, edition } = await r.json();
    if (tour !== chargement) return;
    depot = depotGit(utilisateur, branche, edition);
    const lot = await depot.changements();
    if (tour !== chargement) return;
    rendre(lot);
    const attente = sessionStorage.getItem(cle);
    if (attente && !suivi) suivre(attente);
  } catch (error) {
    if (tour !== chargement) return;
    compteur.textContent = "Vérification indisponible";
    vide.textContent = error.message || "Les fiches en attente sont indisponibles.";
  }
}

// Une fusion Git ne prouve pas que le nouveau site est en ligne. On vérifie
// la version réellement servie, y compris si l’on revient sur le tableau.
async function suivre(sha) {
  suivi = sha;
  resultatLien.hidden = true;
  etat.textContent = "Mise en ligne en cours. Vous pouvez quitter cette page.";
  let versionVerifiee = null;
  for (let i = 0; i < 30 && suivi === sha; i++) {
    try {
      const rep = await fetch("/admin/version.json", {cache:"no-store"});
      const version = rep.ok && !rep.redirected ? (await rep.json()).version : null;
      if (suivi !== sha) return;
      if (version === sha || (version && version !== versionVerifiee && await depot.incluse(sha, version))) {
        if (suivi !== sha) return;
        etat.textContent = "Site à jour. La mise en ligne est confirmée.";
        resultatLien.hidden = false;
        sessionStorage.removeItem(cle);
        suivi = null;
        return;
      }
      versionVerifiee = version;
    } catch { /* Une réponse manquante ne permet pas de conclure à un échec. */ }
    if (i % 5 === 4 && await depot.echecNetlify(sha) && suivi === sha) {
      etat.textContent = "Échec de la mise en ligne signalé par Netlify. Prévenez le responsable du site.";
      suivi = null;
      return;
    }
    await new Promise(resolve => setTimeout(resolve, 12000));
  }
  if (suivi === sha) {
    suivi = null;
    etat.textContent = "Publication toujours non confirmée. Rechargez la page pour vérifier son état avant de recommencer.";
  }
}

function confirmer(lot) {
  relire.replaceChildren(...Array.from(liste.children, el => el.cloneNode(true)));
  document.getElementById("valider-lot").textContent = lot.fiches.length ? "Publier " + libelle(lot.fiches.length) : "Publier les fichiers";
  dialogue.returnValue = "";
  return new Promise(resolve => {
    dialogue.addEventListener("close", () => resolve(dialogue.returnValue === "oui"), {once:true});
    dialogue.showModal();
  });
}

publier.addEventListener("click", async () => {
  if (!depot || !session || enCours) return;
  enCours = true;
  publier.disabled = true;
  const changement = "La liste a changé. Vérifiez le nouveau récapitulatif avant de publier.";
  try {
    const lot = await depot.changements();
    if (!lot.enAttente || lot.version !== lotAffiche?.version || lot.base !== lotAffiche?.base) {
      rendre(lot);
      etat.textContent = lot.enAttente ? changement : "Aucune modification à publier.";
      return;
    }
    if (!await confirmer(lot)) return;
    const controle = await depot.changements();
    if (!controle.enAttente || controle.version !== lot.version || controle.base !== lot.base) {
      rendre(controle);
      etat.textContent = changement;
      return;
    }
    const resultat = await depot.publier(lot.version);
    if (resultat?.sha) {
      suivre(resultat.sha);
      sessionStorage.setItem(cle, resultat.sha);
    } else etat.textContent = "Ces modifications ont déjà été envoyées pour publication.";
  } catch (error) {
    etat.textContent = error.message || "Impossible de lancer la mise en ligne. Les fiches restent enregistrées.";
  } finally {
    enCours = false;
    await actualiser(session);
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
