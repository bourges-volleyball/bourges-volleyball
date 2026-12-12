import { trouverLieu } from "../lib/lieux.mjs";
import { depotGit, slugFiche } from "./depot.mjs";
import { verifierFiche } from "./validation.mjs";
import { installerApercu } from "./apercus.mjs";

const parId = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const identite = window.netlifyIdentity;
const formulaire = parId("edition-formulaire");
const etat = parId("edition-etat");
const hote = parId("edition-apercu");
const enregistrer = parId("edition-sauver");
const supprimer = parId("edition-supprimer");
const recherche = parId("edition-recherche");
const formatParis = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Paris", dateStyle: "short", timeStyle: "short" });
const fichiers = new Map();
const apercusMedia = new Map();
let depot, config, collection, definition, chemin, baseSha, donnees, apercu, session;
let modifie = false;
let occupe = false;
let ressourcesMedia;
let lieux = [];
const utiliseLieux = champs => champs.some(c => c.widget === "lieu" || (c.fields && utiliseLieux(c.fields)));
let saison = {};
let champsTarifs = [];

function element(tag, texte, classe) {
  const noeud = document.createElement(tag);
  if (texte !== undefined) noeud.textContent = texte;
  if (classe) noeud.className = classe;
  return noeud;
}

function bouton(texte, action) {
  const noeud = element("button", texte, "secondaire");
  noeud.type = "button";
  noeud.addEventListener("click", action);
  return noeud;
}

function adresse(options = {}) {
  const p = new URLSearchParams({ rubrique: collection?.name || params.get("rubrique") || "actus", ...options });
  return `/admin/edition/?${p}`;
}

function annoncer(message = "", erreur = false) {
  etat.textContent = message;
  etat.toggleAttribute("data-erreur", erreur);
}

function changer() {
  modifie = true;
  formulaire.querySelectorAll(".erreur-fiche").forEach(el => el.remove());
  parId("edition-etat-enregistrement").textContent = "";
  apercu?.rafraichir();
}

function nouveau(champs) {
  return Object.fromEntries(champs.filter((champ) => champ.default !== undefined)
    .map((champ) => [champ.name, structuredClone(champ.default)]));
}

function titre(d = donnees) {
  return d?.titre || d?.nom || d?.adversaire || d?.alt || definition?.label || collection?.label || "Nouvelle fiche";
}

function dossierDu(chemin) { return chemin.slice(0, chemin.lastIndexOf("/")); }

function cheminRelatif(dossier, relatif) {
  try { return decodeURIComponent(new URL(relatif, `https://bvb.test/${dossier}/`).pathname.slice(1)); }
  catch { return ""; }
}

function dossierMedia() {
  const dossier = definition.media_folder || collection.media_folder;
  const dossierFiche = chemin ? dossierDu(chemin) : collection.folder;
  return {
    depot: dossier ? cheminRelatif(dossierFiche, dossier) : config.media_folder,
    public: definition.public_folder || collection.public_folder || config.public_folder,
  };
}

function lireMedia(valeur) {
  if (!valeur || typeof valeur !== "string") return "";
  if (/^(https?:|blob:|data:image\/)/i.test(valeur)) {
    try { return new URL(valeur).href; } catch { return ""; }
  }
  if (fichiers.has(valeur)) return fichiers.get(valeur).url;
  if (apercusMedia.has(valeur)) return apercusMedia.get(valeur);
  const path = valeur.startsWith("/images/") ? "public" + valeur : cheminRelatif(chemin ? dossierDu(chemin) : collection.folder, valeur);
  if (!/^(src\/images\/|public\/images\/)/.test(path)) return "";
  const types = { pdf: "application/pdf", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg",
    webp: "image/webp", gif: "image/gif", avif: "image/avif", svg: "image/svg+xml" };
  apercusMedia.set(valeur, "");
  depot.media(path, types[path.split(".").at(-1).toLowerCase()] || "application/octet-stream")
    .then((url) => {
      apercusMedia.set(valeur, url);
      apercu?.rafraichir();
    })
    .catch(() => {
      if (valeur.startsWith("/images/")) {
        apercusMedia.set(valeur, new URL(valeur, location.origin).href);
        apercu?.rafraichir();
      }
    });
  return "";
}

function champMedia(champ, objet) {
  const zone = element("div", undefined, "media-champ");
  const controle = document.createElement("input");
  controle.type = "file";
  const photoPublique = ["minibus", "evenements"].includes(definition.name);
  controle.accept = champ.widget === "file" ? "application/pdf,.pdf" : "image/png,image/jpeg,image/webp,image/gif,image/avif,image/svg+xml";
  if (photoPublique) controle.accept = controle.accept.replace(",image/svg+xml", "");
  const courant = element("p");
  const info = element("small", "", "message-media");
  info.setAttribute("role", "status");
  function fixer(valeur) {
    if (valeur) objet[champ.name] = valeur;
    else delete objet[champ.name];
    courant.textContent = valeur ? valeur.split("/").at(-1) : "Aucun fichier sélectionné.";
    controle.required = champ.required !== false && !valeur;
  }
  function choisir(valeur) { fixer(valeur); changer(); }
  const retirer = bouton("Retirer", () => { controle.value = ""; choisir(""); });
  const bibliotheque = document.createElement("details");
  bibliotheque.append(element("summary", "Choisir un fichier déjà enregistré"));
  const liste = document.createElement("select");
  liste.setAttribute("aria-label", champ.label);
  const utilisable = (nom) => !(photoPublique && /\.svg$/i.test(nom)) && (champ.widget === "file" ? /\.pdf$/i : /\.(avif|gif|jpe?g|png|svg|webp)$/i).test(nom);
  bibliotheque.append(liste);
  bibliotheque.addEventListener("toggle", async () => {
    if (!bibliotheque.open || liste.options.length > 0) return;
    try {
      ressourcesMedia ??= depot.lister(dossierMedia().depot).catch((erreur) => {
        ressourcesMedia = undefined;
        throw erreur;
      });
      const entrees = (await ressourcesMedia).filter((fichier) => utilisable(fichier.name));
      liste.append(new Option(entrees.length ? "Choisir un fichier…" : "Aucun fichier dans cette rubrique", ""));
      for (const f of entrees) liste.append(new Option(f.name, `${dossierMedia().public}/${f.name}`));
    } catch { info.textContent = "Impossible d’ouvrir les fichiers de cette rubrique."; }
  });
  liste.addEventListener("change", () => { if (liste.value) choisir(liste.value); });
  controle.addEventListener("change", () => {
    info.textContent = "";
    const fichier = controle.files[0];
    if (!fichier) return;
    if (!utilisable(fichier.name) || fichier.size > 6_000_000) {
      info.textContent = "Choisissez un fichier dans le format indiqué et de 6 Mo maximum.";
      controle.value = "";
      return;
    }
    const nom = fichier.name.replace(/\.[^.]+$/, "");
    const ext = fichier.name.split(".").at(-1).toLowerCase();
    const final = `${slugFiche(nom) || "fichier"}-${crypto.randomUUID().slice(0, 8)}.${ext}`;
    const valeur = `${dossierMedia().public}/${final}`;
    fichiers.set(valeur, { chemin: `${dossierMedia().depot}/${final}`, fichier, url: URL.createObjectURL(fichier) });
    choisir(valeur);
  });
  fixer(objet[champ.name]);
  zone.append(controle, courant, retirer, bibliotheque, info);
  return { zone, controle };
}

function barreMarkdown(controle) {
  const barre = element("div", undefined, "formatage");
  const outils = [["Gras", "**", "**", "Texte en gras"], ["Italique", "*", "*", "Texte en italique"],
    ["Titre", "\n## ", "\n", "Titre"], ["Liste", "\n- ", "\n", "Élément"],
    ["Lien", "[", "](https://)", "Texte du lien"]];
  if (collection.name === "actus") outils.push(["Planning", "[", "](/planning/)", "Voir les créneaux à jour"]);
  for (const [nom, avant, apres, exemple] of outils) barre.append(bouton(nom, () => {
    const { selectionStart, selectionEnd } = controle;
    const selection = controle.value.slice(selectionStart, selectionEnd) || exemple;
    controle.setRangeText(avant + selection + apres, selectionStart, selectionEnd, "end");
    controle.focus();
    if (nom === "Lien") controle.setSelectionRange(selectionStart + avant.length + selection.length + 2, controle.selectionEnd - 1);
    controle.dispatchEvent(new Event("input"));
  }));
  return barre;
}

function dateParis(valeur) {
  if (!valeur) return "";
  const date = new Date(valeur);
  return Number.isNaN(date.valueOf()) ? "" : formatParis.format(date).replace(" ", "T");
}

function enregistrerHeureParis(valeur) {
  const numeric = Date.parse(`${valeur}Z`);
  const instants = [1, 2].map((h) => new Date(numeric - h * 3_600_000))
    .filter((d) => !Number.isNaN(d.valueOf()) && dateParis(d) === valeur);
  return instants.length === 1 ? instants[0].toISOString() : "";
}

function champTarif(champ, objet) {
  const zone = element("div", undefined, "champ");
  const mode = document.createElement("select");
  mode.append(new Option("Saisir un montant", ""));
  for (const { name, label } of champsTarifs)
    mode.append(new Option(label.replace(" (€)", "") + " · " + saison[name] + " €", "@" + name));
  const libelle = element("label", champ.label);
  libelle.append(mode);
  const montant = document.createElement("input");
  montant.type = "number";
  montant.min = champ.min ?? 1;
  montant.step = "0.01";
  montant.setAttribute("aria-label", "Montant en euros");
  const aide = element("small", "Les tarifs de saison sont communs aux équipes et à la boutique. ");
  const lien = element("a", "Modifier les tarifs de saison");
  lien.href = "/admin/edition/?rubrique=reglages&fiche=inscriptions";
  aide.append(lien);
  const initial = objet[champ.name];
  if (typeof initial === "string" && initial.startsWith("@")) mode.value = initial;
  else montant.value = initial ?? "";
  function basculer() {
    montant.hidden = montant.disabled = Boolean(mode.value);
    montant.required = !mode.value;
  }
  basculer();
  mode.addEventListener("change", () => {
    basculer();
    objet[champ.name] = mode.value || Number(montant.value);
    changer();
  });
  montant.addEventListener("input", () => { objet[champ.name] = Number(montant.value); changer(); });
  zone.append(libelle, montant, aide);
  return zone;
}

function champSimple(champ, objet) {
  if ((collection.name === "equipes" && champ.name === "tarif") ||
    (collection.name === "boutique" && champ.name === "prix" && donnees.articles?.includes(objet))) return champTarif(champ, objet);
  const zone = element("div", undefined, "champ");
  const libelle = element("label", champ.label);
  if (champ.widget === "boolean") {
    const controle = document.createElement("input");
    controle.type = "checkbox";
    controle.checked = Boolean(objet[champ.name] ?? champ.default);
    controle.addEventListener("change", () => { objet[champ.name] = controle.checked; changer(); });
    libelle.className = "case-champ";
    libelle.prepend(controle);
    zone.append(libelle);
  } else if (champ.widget === "image" || champ.widget === "file") {
    const media = champMedia(champ, objet);
    const id = `fichier-${crypto.randomUUID()}`;
    media.controle.id = id;
    libelle.htmlFor = id;
    zone.append(libelle, media.zone);
  } else {
    const lieu = champ.widget === "lieu";
    const select = lieu || champ.widget === "select";
    const texte = ["text", "markdown"].includes(champ.widget);
    const controle = document.createElement(select ? "select" : texte ? "textarea" : "input");
    const original = objet[champ.name] ?? champ.default ?? "";
    const heure = champ.widget === "datetime" && champ.time_format !== false;
    controle.required = champ.required !== false;
    if (lieu) {
      const invite = controle.required ? "Choisir un lieu…" : champ.name === "gymnase" ? "Gymnase habituel de l’équipe" : "Non renseigné";
      controle.append(new Option(invite, ""));
      for (const salle of lieux) controle.append(new Option(salle.nom, salle.reference || salle.nom));
    } else if (select) {
      controle.append(new Option("Choisir…", ""));
      for (const o of champ.options || []) controle.append(new Option(o.label || o, o.value ?? o));
    } else if (texte) {
      controle.rows = champ.widget === "markdown" ? 11 : 3;
    } else if (champ.widget === "datetime") {
      controle.type = heure ? "datetime-local" : "date";
    } else if (champ.widget === "number") {
      controle.type = "number";
      controle.step = champ.step || (champ.value_type === "float" ? "any" : "1");
      if (champ.min !== undefined) controle.min = champ.min;
      if (champ.max !== undefined) controle.max = champ.max;
    }
    controle.value = lieu ? trouverLieu(lieux, original)?.reference || original
      : heure ? dateParis(original) : champ.widget === "datetime" ? String(original).slice(0, 10) : original;
    controle.addEventListener("input", () => {
      const brut = controle.value;
      const valeur = heure && brut ? enregistrerHeureParis(brut) : brut;
      const motif = champ.pattern?.[0];
      controle.setCustomValidity(heure && brut && !valeur ? "Indiquez une heure valide en France métropolitaine." :
        brut && motif && !new RegExp(motif).test(brut) ? champ.pattern[1] : "");
      if (valeur === "" && champ.required === false) delete objet[champ.name];
      else objet[champ.name] = champ.widget === "number" && valeur !== "" ? Number(valeur) : valeur;
      changer();
    });
    if (champ.widget === "markdown") {
      const id = `texte-${crypto.randomUUID()}`;
      controle.id = id;
      libelle.htmlFor = id;
      zone.append(libelle, barreMarkdown(controle), controle);
    } else {
      libelle.append(controle);
      zone.append(libelle);
    }
  }
  if (champ.hint) zone.append(element("small", champ.hint));
  return zone;
}

function champListe(champ, objet) {
  const zone = element("div", undefined, "champ");
  zone.append(element("span", champ.label, "libelle-champ"));
  const valeurs = Array.isArray(objet[champ.name]) ? objet[champ.name] : [];
  const liste = element("div", undefined, "liste-elements");
  const entree = champ.label_singular || "élément";
  function mettreAJour() { objet[champ.name] = valeurs; changer(); }
  function afficher(ouvrir = -1) {
    liste.replaceChildren();
    valeurs.forEach((valeur, index) => {
      const details = document.createElement("details");
      details.open = ouvrir === index || valeurs.length <= 2;
      const nom = valeur?.titre || valeur?.nom || valeur?.equipe || valeur?.jour || valeur?.libelle || valeur?.legende || (typeof valeur === "string" && valeur);
      const entete = element("summary", nom || `${entree} ${index + 1}`);
      const interieur = element("div", undefined, "element-interieur");
      if (champ.fields) {
        const ligne = valeur && typeof valeur === "object" ? valeur : (valeurs[index] = {});
        interieur.append(...champ.fields.map((sousChamp) => creerChamp(sousChamp, ligne)));
      } else {
        const ligne = { valeur };
        const definition = { label: entree, widget: "string", ...champ.field, name: "valeur" };
        const champUnique = champSimple(definition, ligne);
        champUnique.addEventListener("input", () => { valeurs[index] = ligne.valeur; mettreAJour(); });
        interieur.append(champUnique);
      }
      const monter = bouton("Monter", () => {
        [valeurs[index - 1], valeurs[index]] = [valeurs[index], valeurs[index - 1]];
        mettreAJour();
        afficher(index - 1);
      });
      monter.disabled = index === 0;
      const descendre = bouton("Descendre", () => {
        [valeurs[index + 1], valeurs[index]] = [valeurs[index], valeurs[index + 1]];
        mettreAJour();
        afficher(index + 1);
      });
      descendre.disabled = index >= valeurs.length - 1;
      const retirer = bouton("Retirer cet élément", () => { valeurs.splice(index, 1); mettreAJour(); afficher(); });
      const actions = element("div", undefined, "edition-actions");
      actions.append(monter, descendre);
      // Un lieu déjà enregistré peut être référencé par plusieurs fiches.
      if (champ.name !== "lieux" || !valeur.reference) actions.append(retirer);
      interieur.append(actions);
      details.append(entete, interieur);
      liste.append(details);
    });
    ajouter.disabled = Boolean(champ.max && valeurs.length >= champ.max);
  }
  const ajouter = bouton(`Ajouter ${entree}`, () => {
    valeurs.push(champ.fields ? nouveau(champ.fields) : "");
    mettreAJour();
    afficher(valeurs.length - 1);
    liste.lastElementChild?.querySelector("input,select,textarea")?.focus();
  });
  const emplacementBouton = element("div");
  emplacementBouton.append(ajouter);
  afficher();
  if (champ.hint) zone.append(element("small", champ.hint));
  zone.append(liste, emplacementBouton);
  return zone;
}

const creerChamp = (champ, objet) => champ.widget === "list" ? champListe(champ, objet) : champSimple(champ, objet);

function idFiche() {
  const base = slugFiche(collection.name === "matchs" ? `${donnees.date?.slice(0, 10) || ""} ${donnees.adversaire || ""}` : titre());
  return base || `fiche-${crypto.randomUUID().slice(0, 8)}`;
}

function fichiersUtilises(objet) {
  const utilisations = new Set();
  function parcourir(valeur) {
    if (typeof valeur === "string" && fichiers.has(valeur)) utilisations.add(valeur);
    else if (valeur && typeof valeur === "object") Object.values(valeur).forEach(parcourir);
  }
  parcourir(objet);
  return [...utilisations].map((nom) => fichiers.get(nom));
}

async function operation(effacer = false) {
  if (occupe || !depot || !donnees) return;
  if (!effacer) {
    formulaire.querySelectorAll(".erreur-fiche").forEach(el => el.remove());
    const erreur = definition.name === "lieux" ? verifierFiche("lieux", donnees)
      : collection.folder && verifierFiche(collection.name, donnees);
    if (erreur) {
      const [nom, message] = erreur;
      const zone = parId("edition-champs").children[definition.fields.findIndex(c => c.name === nom)];
      const detail = element("p", message, "erreur-fiche");
      detail.setAttribute("role", "alert");
      zone.prepend(detail);
      zone.querySelector("input,select,button,textarea")?.focus({preventScroll:true});
      zone.scrollIntoView({block:"center"});
      parId("edition-etat-enregistrement").textContent = message;
      return;
    }
  }
  if (effacer && !window.confirm(`Supprimer « ${titre()} » ? La suppression sera visible lors de la prochaine mise en ligne.`)) return;
  occupe = true;
  enregistrer.disabled = supprimer.disabled = true;
  const champs = parId("edition-champs");
  champs.inert = true;
  const etatAction = parId("edition-etat-enregistrement");
  etatAction.removeAttribute("data-erreur");
  etatAction.textContent = effacer ? "Suppression…" : "Enregistrement…";
  try {
    let dest = chemin;
    if (!dest) {
      const base = idFiche();
      const noms = new Set((await depot.lister(collection.folder)).map((f) => f.name));
      let nom = base;
      for (let i = 2; noms.has(`${nom}.md`); i++) nom = `${base}-${i}`;
      dest = `${collection.folder}/${nom}.md`;
    }
    if (definition.name === "lieux") {
      for (const l of donnees.lieux) {
        l.nom = l.nom.trim();
        l.adresse = l.adresse.trim();
        l.reference ||= l.nom;
      }
    }
    const valeur = await depot.sauver({
      path: dest, sha: baseSha, fiche: donnees, fichiers: effacer ? [] : fichiersUtilises(donnees),
      titre: titre(), supprimer: effacer,
    });
    modifie = false;
    if (effacer) {
      location.assign(adresse());
      return;
    }
    if (!chemin) {
      chemin = dest;
      history.replaceState(null, "", adresse({ fiche: chemin.split("/").at(-1).replace(/\.md$/, "") }));
    }
    baseSha = valeur;
    if (definition.name === "lieux") dessinerFiche();
    for (const [nom, f] of fichiers) apercusMedia.set(nom, f.url);
    fichiers.clear();
    etatAction.textContent = "Fiche enregistrée. Elle est en attente de mise en ligne.";
    parId("edition-titre").textContent = definition.file ? definition.label : titre();
    boutonsFiche();
  } catch (error) {
    etatAction.setAttribute("data-erreur", "");
    etatAction.textContent = error.message || "Impossible d’enregistrer la fiche. Réessayez.";
  } finally {
    occupe = false;
    champs.inert = false;
    enregistrer.disabled = supprimer.disabled = false;
  }
}

function boutonsFiche() {
  const dossier = Boolean(collection.folder && chemin);
  supprimer.hidden = !dossier || collection.delete === false;
  const copier = parId("edition-copier");
  copier.hidden = !dossier || !collection.create;
  if (!copier.hidden) copier.href = adresse({ copier: chemin.split("/").at(-1).replace(/\.md$/, "") });
}

function dessinerFiche() {
  parId("edition-liste").hidden = true;
  parId("edition-vue").hidden = false;
  parId("edition-vue").dataset.mode = "formulaire";
  parId("edition-champs").replaceChildren(...definition.fields.map((champ) => creerChamp(champ, donnees)));
  apercu?.arreter();
  apercu = installerApercu(hote, definition.name, donnees, lireMedia, collection.name === "reglages" && definition.name === "boutique", saison, lieux);
  parId("edition-titre").textContent = definition.file ? definition.label
    : chemin ? titre() : collection.name === "actus" ? "Écrire une actualité" : "Ajouter une fiche";
  if (collection.folder) {
    const retour = parId("edition-retour");
    retour.href = adresse();
    retour.hidden = false;
  }
  boutonsFiche();
}

function nomFichier(nom) {
  const sansExtension = nom.replace(/\.[^.]+$/, "");
  const humain = sansExtension.replace(/-/g, " ");
  return humain.charAt(0).toUpperCase() + humain.slice(1);
}

async function afficherListe() {
  const fichiers = collection.folder ? (await depot.lister(collection.folder)).filter((f) => f.name.endsWith(".md"))
    : collection.files.map((f) => ({ name: f.name, label: f.label }));
  const noms = fichiers.map((f) => ({ ...f, label: f.label || nomFichier(f.name) }));
  const liste = parId("edition-entrees");
  const vide = parId("edition-vide");
  const afficher = () => {
    const requete = slugFiche(recherche.value);
    const filtrer = noms.filter((f) => !requete || slugFiche(f.label).includes(requete));
    liste.replaceChildren(...filtrer.map((f) => {
      const ligne = element("li");
      const lien = element("a", f.label);
      lien.href = adresse({ fiche: f.name.replace(/\.md$/, "") });
      lien.append(element("span", "›"));
      ligne.append(lien);
      return ligne;
    }));
    vide.hidden = filtrer.length > 0;
    if (!noms.length) vide.textContent = "Aucune fiche dans cette rubrique.";
  };
  recherche.oninput = afficher;
  if (collection.create) {
    const ajouter = parId("edition-nouveau");
    ajouter.href = adresse({ nouveau: "1" });
    ajouter.hidden = false;
  }
  afficher();
  parId("edition-liste").hidden = false;
  if (collection.folder) {
    // Afficher rapidement la liste. Les titres complets arrivent au fur
    // et à mesure, avec quatre lectures à la fois pour les grands albums.
    let index = 0;
    await Promise.all(Array.from({ length: 4 }, async () => {
      while (index < noms.length) {
        const f = noms[index++];
        try {
          const { data } = await depot.lire(`${collection.folder}/${f.name}`);
          f.label = data.titre || data.nom || data.alt || (data.adversaire && `${data.equipe} – ${data.adversaire}`) || f.label;
        } catch { /* Le nom du fichier reste visible. */ }
      }
    }));
    if (session) afficher();
  }
}

async function ouvrir(utilisateur) {
  const connexion = parId("edition-connexion");
  if (!utilisateur) {
    session = null;
    connexion.hidden = false;
    parId("edition-vue").hidden = parId("edition-liste").hidden = true;
    annoncer("Connectez-vous avec votre compte d’administration du club.");
    return;
  }
  if (session === utilisateur) return;
  session = utilisateur;
  connexion.hidden = true;
  annoncer("Chargement de la rubrique…");
  try {
    const r = await fetch("/admin/schema.json");
    if (!r.ok) throw new Error("Les formulaires ne sont pas disponibles.");
    config = await r.json();
    collection = config.collections.find((groupe) => groupe.name === params.get("rubrique"));
    if (!collection) throw new Error("Cette rubrique n’existe pas. Revenez à l’accueil admin.");
    depot = depotGit(utilisateur, config.branche, config.edition);
    await depot.preparer();
    if (["equipes", "boutique"].includes(collection.name)) {
      const ficheSaison = config.collections.find(c => c.name === "reglages").files.find(c => c.name === "inscriptions");
      saison = (await depot.lire(ficheSaison.file)).data;
      champsTarifs = ficheSaison.fields.filter(c => c.widget === "number" && c.name !== "annee");
    }
    parId("edition-rubrique").textContent = collection.label;
    parId("edition-titre").textContent = collection.label;
    parId("edition-description").textContent = collection.description || "";
    const nom = params.get("fiche");
    const copie = params.get("copier");
    const demandeCreation = params.has("nouveau") || copie;
    if (!nom && !demandeCreation) {
      await afficherListe();
    } else {
      definition = collection.files ? collection.files.find((f) => f.name === nom) : collection;
      if (!definition || (demandeCreation && (!collection.create || !collection.folder))) throw new Error("Cette fiche n’est pas disponible.");
      if (utiliseLieux(definition.fields)) {
        const repertoire = config.collections.find(c => c.name === "reglages").files.find(c => c.name === "lieux");
        lieux = (await depot.lire(repertoire.file)).data.lieux;
      }
      parId("edition-description").textContent = definition.description || collection.description || "";
      const fichier = nom || copie;
      if (fichier && !/^[\p{L}\p{N} _.-]+$/u.test(fichier)) throw new Error("Adresse de fiche invalide.");
      const original = definition.file || (fichier && `${collection.folder}/${fichier}.md`);
      donnees = nouveau(definition.fields);
      if (original) {
        const relu = await depot.lire(original);
        donnees = { ...donnees, ...relu.data };
        if (!copie) { chemin = original; baseSha = relu.sha; }
        else {
          const cle = donnees.titre ? "titre" : donnees.nom ? "nom" : "alt";
          donnees[cle] = `${donnees[cle] || titre()} (copie)`;
          modifie = true;
        }
      }
      dessinerFiche();
    }
    annoncer();
  } catch (error) { annoncer(error.message || "La rubrique n’a pas pu être ouverte.", true); }
}

for (const mode of ["formulaire", "apercu"]) {
  parId(`montrer-${mode}`).addEventListener("click", () => {
    parId("edition-vue").dataset.mode = mode;
    parId("edition-vue").scrollIntoView({block:"start"});
    for (const autre of ["formulaire", "apercu"]) parId(`montrer-${autre}`).setAttribute("aria-pressed", String(mode === autre));
  });
}
window.addEventListener("beforeunload", (event) => {
  if (modifie) event.preventDefault();
});
formulaire.addEventListener("submit", (event) => { event.preventDefault(); operation(); });
formulaire.addEventListener("invalid", (event) => {
  for (let parent = event.target.parentElement; parent && parent !== formulaire; parent = parent.parentElement) {
    if (parent instanceof HTMLDetailsElement) parent.open = true;
  }
}, true);
supprimer.addEventListener("click", () => operation(true));
parId("edition-connexion").addEventListener("click", () => identite?.open("login"));
if (identite) {
  identite.on("init", ouvrir);
  identite.on("login", (utilisateur) => { identite.close(); ouvrir(utilisateur); });
  identite.on("logout", () => ouvrir(null));
  ouvrir(identite.currentUser());
} else {
  annoncer("Le service de connexion est momentanément indisponible.", true);
}
