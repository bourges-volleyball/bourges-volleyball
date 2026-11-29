var identite = window.netlifyIdentity;
var commandes = [];
var etat = document.getElementById("etat");
var choix = document.getElementById("vente");
var filtre = document.getElementById("categorie");
var categories = { equipement: "Équipements", adhesion: "Adhésions", stage: "Stages", tournoi: "Tournois", buvette: "Buvette", don: "Dons", autre: "Autres" };
function categorie(c) { return Object.hasOwn(categories, c.categorie) ? c.categorie : "autre"; }
var euros = new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR" });
var erreurAcces = document.getElementById("erreurAcces");
var contenu = document.getElementById("contenu");
var blocResume = document.getElementById("blocResume");
var blocListe = document.getElementById("blocListe");
var blocEssai = document.getElementById("blocEssai");

// SECURITE : Verification immediate de l'authentification
// Si l'utilisateur n'est pas connecte, on cache tout et on affiche l'erreur
function verifierAuth() {
  if (!identite) {
    // Widget non charge : rediriger vers la connexion
    window.location.href = "https://identity.netlify.com/v1/authorize?response_type=token&client_id=" + 
      (window.NETLIFY_SITE_ID || "") + "&redirect_uri=" + encodeURIComponent(window.location.href);
    return false;
  }
  
  return identite.currentUser() !== null;
}

function el(tag, texte, classe) {
  var e = document.createElement(tag);
  if (texte != null) e.textContent = texte;
  if (classe) e.className = classe;
  return e;
}

// Une ligne par article, et dessous une par personne ou par exemplaire :
// taille, jours du stage, options. Ce que le parent verifie d'un coup d'oeil.
function ligne(l) {
  const li = document.createElement("li");
  li.append(Object.assign(document.createElement("b"), { textContent: `${l.quantite} × ${l.article}` }));
  const precis = (l.details ?? [])
    .map((d) => {
      const jours = Array.isArray(d.jours) ? d.jours.map(jour).join(", ") : d.jours ? `${d.jours} jour(s)` : "";
      const quoi = [d.taille, jours, ...(d.options ?? [])].filter(Boolean).join(" · ");
      const texte = [d.participant, quoi].filter(Boolean).join(" : ");
      return texte && texte + (d.montant != null && l.quantite > 1 ? ` (${enEuros.format(d.montant / 100)})` : "");
    })
    .filter(Boolean);
  if (precis.length) {
    const ul = document.createElement("ul");
    ul.append(...precis.map((t) => Object.assign(document.createElement("li"), { textContent: t })));
    li.append(ul);
  }
  return li;
}

function enEuros(v) { return new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR" }).format(v / 100); }

function jour(j) {
  return new Date(j).toLocaleDateString("fr-FR", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
}

function parCategorie() {
  return commandes.filter(function (c) { return !filtre.value || categorie(c) === filtre.value; });
}

function selection() {
  return parCategorie().filter(function (c) { return !choix.value || c.campagne === choix.value; });
}

function option(valeur, texte) { var o = el("option", texte); o.value = valeur; return o; }

function listerVentes() {
  var avant = choix.value;
  var ventes = new Map(parCategorie().map(function (c) { return [c.campagne, c.campagneNom]; }));
  choix.replaceChildren(option("", "Toutes les ventes"), ...Array.from(ventes, function ([id, nom]) { return option(id, nom); }));
  if (ventes.has(avant)) choix.value = avant;
}
filtre.addEventListener("change", function () { listerVentes(); afficher(); });

function afficher() {
  var liste = selection();
  // Le resume sert a passer la commande groupee : combien de chaque article, par taille.
  // Pour un stage : combien d'enfants chaque jour, et de chaque option (repas)
  var compte = {};
  var ajouter = function (cle, n) { compte[cle] = (compte[cle] || 0) + n; };
  liste.forEach(function (c) {
    c.lignes.forEach(function (l) {
      if (Array.isArray(l.details) && l.details.length) {
        l.details.forEach(function (d) {
          if (Array.isArray(d.jours) && d.jours.length) {
            d.jours.forEach(function (j) { ajouter(j + "|" + l.article + " - " + jour(j), 1); });
          } else ajouter(l.article + (d.taille ? " - " + d.taille : ""), 1);
          (d.options ?? []).forEach(function (o) { ajouter(o, 1); });
        });
      } else {
        for (var i = 0; i < l.quantite; i++) ajouter(l.article, 1);
      }
    });
  });
  var resume = document.getElementById("resume");
  // Les jours en tete, dans l'ordre du calendrier (cle prefixee par la date)
  resume.replaceChildren.apply(resume, Object.keys(compte).sort().map(function (k) {
    var d = el("div"); d.append(el("span", k.split("|").pop()), el("b", String(compte[k]))); return d;
  }));
  if (!liste.length) resume.append(el("div", "Aucune opération payée pour cette sélection.", "vide"));

  var total = liste.reduce(function (s, c) { return s + c.total; }, 0);
  document.getElementById("titreListe").textContent = "Commande" + (liste.length > 1 ? "s" : "") + " payée" + (liste.length > 1 ? "s" : "");
  document.getElementById("totalListe").textContent = liste.length + " · " + enEuros(total);

  var zone = document.getElementById("liste");
  zone.replaceChildren.apply(zone, liste.map(function (c) {
    var bloc = el("article", null, "commande" + (c.remis ? " remis" : ""));
    var tete = el("div", null, "tete");
    tete.append(el("span", [c.payeur?.prenom, c.payeur?.nom].filter(Boolean).join(" ") || "Payeur non renseigné", "qui"));
    if (c.payeur?.email) {
      var mail = el("a", c.payeur.email);
      mail.href = "mailto:" + c.payeur.email;
      tete.append(mail);
    }
    var ul = el("ul");
    c.lignes.forEach(function (l) {
      var li = ligne(l);
      ul.append(li);
    });
    var pied = el("div", null, "pied");
    var remis = el("label", null, "remis");
    var caseRemis = el("input"); caseRemis.type = "checkbox"; caseRemis.checked = !!c.remis;
    caseRemis.addEventListener("change", function () { marquer(c, caseRemis, bloc); });
    remis.append(caseRemis, "Remis");
    pied.append(
      el("b", enEuros(c.total), "montant"),
      el("span", new Date(c.payeeLe || c.creeLe).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" }) + " · n° " + c.id.slice(0, 8).toUpperCase(), "eyebrow ref"),
      el("span", categories[categorie(c)] + " · " + c.campagneNom, "eyebrow ref")
    );
    if (c.commandeHelloAsso) pied.append(el("span", "HelloAsso n° " + c.commandeHelloAsso, "eyebrow ref"));
    if (c.categorie !== "don") pied.append(remis);
    bloc.append(tete, ul, pied);
    return bloc;
  }));
}

/* Essai sur l'ordinateur (npm run dev) : il n'y a ni connexion Netlify
   ni fonctions. On montre des commandes d'exemple pour voir la page.
   
   SECURITE : Les exemples ne contiennent plus de donnees reelles.
   */
var essai = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
var EXEMPLES = []; // Exemples supprimes pour des raisons de securite

function appel(methode, corps) {
  if (essai) return Promise.resolve(new Response(JSON.stringify(methode === "GET" ? EXEMPLES : { ok: true })));
  return identite.currentUser().jwt().then(function (jeton) {
    return fetch("/.netlify/functions/commandes", {
      method: methode,
      headers: { authorization: "Bearer " + jeton, "content-type": "application/json" },
      body: corps ? JSON.stringify(corps) : undefined,
    });
  });
}

function marquer(c, caseRemis, bloc) {
  appel("POST", { cle: c.cle, remis: caseRemis.checked }).then(function (r) {
    if (!r.ok) throw new Error();
    c.remis = caseRemis.checked;
    bloc.classList.toggle("remis", c.remis);
  }).catch(function () {
    caseRemis.checked = !caseRemis.checked;
    alert("Enregistrement impossible. Reessayez.");
  });
}

function charger() {
  etat.textContent = "Chargement…";
  appel("GET").then(function (r) {
    if (r.status === 401) throw new Error("Session expirée : reconnectez-vous.");
    if (!r.ok) throw new Error("La liste n'a pas pu être chargée (" + r.status + ").");
    return r.json();
  }).then(function (liste) {
    commandes = liste;
    var avant = filtre.value;
    filtre.replaceChildren(option("", "Toutes les catégories"), ...Object.entries(categories).map(function ([id, nom]) { return option(id, nom); }));
    filtre.value = avant;
    listerVentes();
    etat.hidden = !!liste.length;
    etat.textContent = "Aucune commande payée pour le moment.";
    document.getElementById("blocEssai").hidden = essai;
    ["contenu", "blocResume", "blocListe"].forEach(function (id) { document.getElementById(id).hidden = !liste.length; });
    afficher();
  }).catch(function (e) {
    etat.hidden = false;
    etat.textContent = e.message;
  });
}

// Export CSV : une ligne par article, lisible par Excel (point-virgule, BOM)
document.getElementById("export").addEventListener("click", function () {
  var liste = selection();
  var questions = [];
  liste.forEach(function (c) { 
    c.lignes.forEach(function (l) { 
      (l.details ?? []).forEach(function (d) { 
        Object.keys(d.reponses ?? {}).forEach(function (q) { 
          if (questions.indexOf(q) < 0) questions.push(q); 
        }); 
      }); 
    }); 
  });
  var lignes = [["Date", "Commande BVB", "Commande HelloAsso", "Catégorie", "Vente", "Prénom", "Nom", "Mail", "Article", "Montant encaissé", "Taille", "Participant", "Jours", "Options"].concat(questions, ["Remis"])];
  liste.forEach(function (c) {
    c.lignes.forEach(function (l) {
      (l.details ?? [{}]).forEach(function (d) {
        lignes.push([
          new Date(c.payeeLe || c.creeLe).toLocaleString("fr-FR"), c.id.slice(0, 8).toUpperCase(),
          c.commandeHelloAsso ?? "", categories[categorie(c)], c.campagneNom,
          c.payeur?.prenom ?? "", c.payeur?.nom ?? "", c.payeur?.email ?? "", l.article, ((d.montant ?? l.prix) / 100).toFixed(2).replace(".", ","),
          d.taille || "", d.participant || "", Array.isArray(d.jours) ? d.jours.map(jour).join(", ") : "", d.options ? d.options.join(", ") : "",
        ].concat(questions.map(function (q) { return d.reponses?.[q] || ""; }), [c.categorie === "don" ? "" : c.remis ? "oui" : "non"]));
      });
    });
  });
  var csv = lignes.map(function (l) {
    return l.map(function (v) {
      v = String(v);
      if (/^[=+\-@]/.test(v)) v = "'" + v;
      return '"' + v.replace(/"/g, '""') + '"';
    }).join(";");
  }).join("\r\n");
  var a = el("a");
  a.href = URL.createObjectURL(new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" }));
  a.download = "commandes-" + (choix.value || filtre.value || "toutes") + ".csv";
  a.click();
  URL.revokeObjectURL(a.href);
});

// Essai de la cle API HelloAsso, sans paiement (netlify/functions/essai-helloasso.mjs)
document.getElementById("tester").addEventListener("click", function () {
  var sortie = document.getElementById("resultatEssai");
  sortie.hidden = false;
  sortie.textContent = "Test en cours…";
  identite.currentUser().jwt().then(function (jeton) {
    return fetch("/.netlify/functions/essai-helloasso", { method: "POST", headers: { authorization: "Bearer " + jeton } });
  }).then(function (r) {
    if (r.status === 401) throw new Error("session expirée : reconnectez-vous.");
    if (!r.ok) throw new Error("le test n'a pas pu se lancer (" + r.status + ").");
    return r.json();
  }).then(function (j) {
    if (j.erreur) throw new Error(j.erreur);
    var lien = el("a", "Voir la page de paiement d'essai (1 €), sans payer");
    lien.href = j.lien;
    lien.target = "_blank";
    lien.rel = "noopener";
    sortie.replaceChildren(
      el("span", "\u2713 La clé API fonctionne. Association : " + j.association + (j.bacASable ? " (bac à sable HelloAsso)." : " (compte réel).") + " "),
      lien,
    );
  }).catch(function (e) {
    sortie.textContent = "Échec : " + e.message;
  });
});

choix.addEventListener("change", afficher);

// Bouton de connexion dans le message d'erreur
document.getElementById("boutonConnexion").addEventListener("click", function(e) {
  e.preventDefault();
  if (identite) identite.open("login");
});

document.getElementById("seConnecter").addEventListener("click", function() { 
  if (identite) identite.open("login"); 
});

// Widget Netlify absent (bloque par le reseau, ou essai sur l'ordinateur)
if (!identite) {
  identite = { on: function () {}, open: function () {}, close: function () {} };
  if (!essai) etat.textContent = "La connexion Netlify n'a pas pu se charger. Rechargez la page.";
}

// Verification initiale de l'authentification
if (essai) {
  document.getElementById("essai").hidden = false;
  charger();
} else {
  // Verifier si l'utilisateur est connecte
  var user = identite.currentUser();
  if (!user) {
    // Utilisateur non connecte : afficher l'erreur et cacher le contenu
    erreurAcces.hidden = false;
    contenu.hidden = true;
    blocResume.hidden = true;
    blocListe.hidden = true;
    blocEssai.hidden = true;
    
    // Ecouter les changements d'authentification
    identite.on("login", function() {
      window.location.reload();
    });
  } else {
    // Utilisateur connecte : charger les commandes
    charger();
  }
  
  identite.on("init", function (user) {
    if (user) return charger();
    erreurAcces.hidden = false;
    contenu.hidden = true;
    blocResume.hidden = true;
    blocListe.hidden = true;
    blocEssai.hidden = true;
  });
  
  identite.on("login", function () {
    identite.close();
    window.location.reload();
  });
}
// Pas d'init() ici : charge par une balise <script> de la page, le
// widget s'initialise seul, apres que ces ecouteurs sont poses.
