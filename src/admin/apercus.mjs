import { trouverLieu, itineraire } from "../lib/lieux.mjs";
import MarkdownIt from "markdown-it";

const markdown = new MarkdownIt({ html: false });

function noeud(tag, attributs, ...contenus) {
  const element = document.createElement(tag);
  for (const [cle, valeur] of Object.entries(attributs || {})) {
    if (cle === "className" && valeur) element.className = valeur;
    else if (cle === "style") Object.assign(element.style, valeur);
    else if (cle === "onLoad") element.addEventListener("load", valeur);
    else if (cle !== "className") element.setAttribute(cle, valeur);
  }
  for (const contenu of contenus.flat(Infinity)) {
    if (contenu !== null && contenu !== undefined && contenu !== false) element.append(contenu instanceof Node ? contenu : String(contenu));
  }
  return element;
}

  const textes = {
    equipement: "Équipements", adhesion: "Adhésions", stage: "Stage",
    tournoi: "Tournoi", buvette: "Buvette", ag: "Assemblée générale", "vie du club": "Vie du club",
  };
  const formatDate = new Intl.DateTimeFormat("fr-FR", { dateStyle: "long", timeZone: "Europe/Paris" });
  const formatHeure = new Intl.DateTimeFormat("fr-FR", { timeStyle: "short", timeZone: "Europe/Paris" });
  const euro = new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR" });
  const positions = {
    centre: "50% 50%", haut: "50% 0%", bas: "50% 100%", gauche: "0% 50%", droite: "100% 50%",
    "haut-gauche": "0% 0%", "haut-droite": "100% 0%", "bas-gauche": "0% 100%", "bas-droite": "100% 100%",
  };
  const lumieres = { claire: 0.95, normale: 0.82, sombre: 0.68 };
  const lignes = (valeur) => Array.isArray(valeur) ? valeur : [];
  const joint = (...valeurs) => valeurs.filter((valeur) => valeur !== undefined && valeur !== null && valeur !== "").join(" · ");

  function formater(valeur, format = formatDate) {
    if (!valeur) return "";
    const date = new Date(valeur);
    return Number.isNaN(date.getTime()) ? "" : format.format(date);
  }

  const presente = (valeur) => valeur !== null && valeur !== undefined && valeur !== "";
  const prix = (valeur) => presente(valeur) && Number.isFinite(Number(valeur)) ? euro.format(Number(valeur)) : "";
  const element = (tag, classe, ...contenu) => noeud(tag, classe ? { className: classe } : null, ...contenu);
  const paragraphe = (texte, classe) => texte ? element("p", classe, texte) : null;
  const note = (texte) => paragraphe(texte, "note-apercu");

  function urlSaine(valeur) {
    if (typeof valeur !== "string" || !/^(?:https?:|blob:|data:image\/|\/[^/])/i.test(valeur)) return "";
    try { return new URL(valeur, location.origin).href; } catch { return ""; }
  }

  function visuel(props, valeur) {
    if (!valeur) return "";
    return urlSaine(props.getAsset(valeur));
  }

  function image(src, alt = "", classes, proprietes = {}) {
    return src ? noeud("img", { src, alt, className: classes, ...proprietes }) : null;
  }

  function album(props, photos) {
    return photos.length ? element("div", "photos-apercu", ...photos.map((photo) => {
      const src = visuel(props, photo.photo, "photos", "photo");
      return src ? element("figure", null, image(src, photo.legende || ""),
        photo.legende && element("figcaption", null, photo.legende)) : null;
    })) : null;
  }

  function entete(titre, surtitre, intro) {
    return element("header", "tete-apercu", paragraphe(surtitre, "eyebrow"),
      element("h1", null, titre), paragraphe(intro, "introduction-apercu"));
  }

  function cadre(titre, ...contenu) {
    return element("article", "carte-apercu", titre && element("h2", null, titre), ...contenu);
  }

  function cartes(titre, items, creer) {
    return items.length ? element("section", "groupe-apercu", element("h2", null, titre),
      element("div", "cartes-apercu", ...items.map(creer))) : null;
  }

  function lien(valeur, libelle) {
    const href = urlSaine(valeur);
    return href ? noeud("a", { href, target: "_blank", rel: "noopener noreferrer", className: "lien-apercu" }, libelle) : null;
  }

  function appel(texte) {
    return element("span", "bouton-apercu", texte);
  }

  function accueil(data, src) {
    return element("section", "hero-apercu", image(src, "", "hero-photo"),
      element("div", "hero-texte-apercu",
        data.bandeau && element("span", "bandeau-apercu", data.bandeau),
        element("h1", null, data.titre || "Bourges Volley-Ball", noeud("br"),
          data.titreSuite, data.motFort && " ", element("em", null, data.motFort)),
        element("p", null, element("strong", null, data.accroche), data.texte && ` ${data.texte}`),
        element("div", "actions-apercu", appel("Nous rejoindre"), element("span", "lien-apercu", "Le prochain match"))));
  }

  let accueilPublie;
  function lireAccueil() {
    accueilPublie ??= fetch("/")
      .then((r) => r.ok ? r.text() : "")
      .then((html) => {
        const doc = new DOMParser().parseFromString(html, "text/html");
        const texte = (selecteur) => doc.querySelector(selecteur)?.textContent?.trim() || "";
        const titre = doc.querySelector(".hero h1");
        const ligne = titre?.firstChild?.textContent?.trim() || "Bourges Volley-Ball";
        const motFort = titre?.querySelector(".slash")?.textContent?.trim() || "";
        const suite = [...(titre?.childNodes ?? [])].slice(1).filter((enfant) => enfant.nodeType === 3)
          .map((enfant) => enfant.textContent.trim()).filter(Boolean).join(" ");
        const lede = doc.querySelector(".hero-lede");
        return {
          src: urlSaine(doc.querySelector(".hero img.slide.is-active, .hero .slide.is-active img")?.getAttribute("src")),
          bandeau: texte(".hero .tag"),
          titre: ligne,
          titreSuite: suite,
          motFort,
          accroche: texte(".hero-lede b"),
          texte: [...(lede?.childNodes ?? [])].filter((enfant) => enfant.nodeType === 3)
            .map((enfant) => enfant.textContent.trim()).join(" ").trim(),
        };
      })
      .catch(() => ({}));
    return accueilPublie;
  }

  const apercus = {
    actus(props, d) {
      return [
        d.brouillon && note("Cet article est marqué comme brouillon."),
        entete(d.titre || "Nouvelle actualité", formater(d.date), d.chapo),
        image(visuel(props, d.image, "image"), d.affiche ? `Affiche de ${d.titre || "l’actualité"}` : "",
          d.affiche ? "affiche-apercu" : "une-apercu"),
        element("div", "corps-apercu", props.widgetFor("body")),
        album(props, lignes(d.photos)),
      ];
    },
    accueil(_props, d, composant) {
      return accueil(d, composant.state.accueil?.src);
    },
    diaporama(props, d, composant) {
      const src = visuel(props, d.photo, "photo");
      const contenu = composant.state.accueil || {};
      const style = {
        objectPosition: positions[d.cadrage] || positions.centre,
        filter: `brightness(${lumieres[d.luminosite] || lumieres.normale})`,
      };
      const accesPhoto = (event) => {
        const img = event.currentTarget;
        if (composant.state.image !== src) composant.setState({
          image: src, largeur: img.naturalWidth, hauteur: img.naturalHeight,
        });
      };
      const ecran = (classe) => {
        const photo = image(src, d.alt || "", "hero-photo", { style, onLoad: accesPhoto });
        const texte = accueil(contenu, "");
        return element("div", `diaporama-apercu ${classe}`, photo, texte);
      };
      return [
        !src && note("Choisissez une photo pour voir son cadrage et sa lumière."),
        composant.state.image === src && composant.state.largeur < 1600 &&
          note(`La photo fait ${composant.state.largeur} px de large. Privilégiez une image d’au moins 1 600 px.`),
        composant.state.image === src && composant.state.hauteur > composant.state.largeur &&
          note("Cette photo verticale sera recadrée sur ordinateur. Une photo en paysage laisse voir davantage de la scène."),
        paragraphe("Sur ordinateur", "eyebrow"), ecran("ecran-ordinateur"),
        paragraphe("Sur téléphone", "eyebrow"), ecran("ecran-telephone"),
      ];
    },
    "ecoles-de-sport"(props, d) {
      return [entete("Nous rejoindre", "Écoles de sport", d.intro),
        cartes(d.titre || "Créneaux", lignes(d.creneaux), (c) =>
          cadre(c.public, paragraphe(c.activite), paragraphe(joint(c.jour, c.horaire, props.lieu(c.lieu)), "meta-apercu"))),
        paragraphe(d.inscription), d.inscription && appel("Écrivez-nous")];
    },
    "le-club"(_props, d) {
      return [
        entete("Le club", d.surtitre, d.intro),
        element("div", "cartes-apercu", ...lignes(d.chiffres).map((c) => cadre(c.valeur, paragraphe(c.legende)))),
        cartes("Notre histoire", lignes(d.histoire), (c) => cadre(c.titre, paragraphe(c.date, "eyebrow"), paragraphe(c.texte))),
        cartes("Palmarès", lignes(d.palmares), (c) => cadre(c.titre, paragraphe(c.annee, "eyebrow"), paragraphe(c.detail))),
        paragraphe(d.notePalmares),
      ];
    },
    equipes(props, d) {
      const ages = presente(d.ageMin) ? d.ageMax >= 99 ? `${d.ageMin} ans et plus` : d.ageMin === d.ageMax
        ? `${d.ageMin} ans` : presente(d.ageMax) ? `${d.ageMin} à ${d.ageMax} ans` : `À partir de ${d.ageMin} ans`
        : "";
      return [
        entete(d.nom || "Nouvelle équipe", joint(d.federation || "FFVolley", d.niveau), ages),
        image(visuel(props, d.photo, "photo"), d.nom || "", "une-apercu"),
        element("dl", "infos-apercu",
          d.coach && element("div", null, element("dt", null, "Encadrement"), element("dd", null, d.coach)),
          d.gymnase && element("div", null, element("dt", null, "Gymnase"), element("dd", null, props.lieu(d.gymnase))),
          presente(d.tarif) && element("div", null, element("dt", null, "Licence"), element("dd", null, props.tarif(d.tarif)))),
        cartes("Entraînements", lignes(d.creneaux), (c) => cadre(c.jour, paragraphe(joint(c.horaire, props.lieu(c.gymnase || d.gymnase))))),
        element("div", "corps-apercu", props.widgetFor("body")),
        cartes("L’effectif", lignes(d.effectif), (m) => cadre(m.nom, paragraphe(joint(presente(m.numero) ? `N° ${m.numero}` : "", m.poste)))),
      ];
    },
    matchs(props, d) {
      const domicile = d.domicile !== false;
      const bourges = d.equipe || "Bourges Volley-Ball";
      const adversaire = d.adversaire || "Équipe adverse";
      const chaine = presente(d.scoreNous) && presente(d.scoreEux)
        ? (domicile ? `${d.scoreNous} – ${d.scoreEux}` : `${d.scoreEux} – ${d.scoreNous}`) : "";
      return [entete("Matchs & résultats", "Saison en cours"),
        cadre(null, paragraphe(joint(formater(d.date), formater(d.date, formatHeure), domicile ? "Domicile" : "Extérieur"), "meta-apercu"),
          element("div", "rencontre-apercu", element("b", null, domicile ? bourges : adversaire),
            element("span", null, chaine || "reçoit"), element("b", null, domicile ? adversaire : bourges)),
          paragraphe(joint(d.competition, props.lieu(d.lieu))), chaine && paragraphe(d.sets, "meta-apercu"))];
    },
    partenaires(props, d) {
      return [entete("Partenaires", "Ils font vivre le club"),
        cadre(null, image(visuel(props, d.logo, "logo") || urlSaine(d.logoExterne), d.nom || "", "logo-partenaire"),
          paragraphe(d.niveau, "eyebrow"), element("h2", null, d.nom || "Nouveau partenaire"),
          paragraphe(d.description), lien(d.lien, "Visiter son site"))];
    },
    boutique(props, d) {
      if (Object.hasOwn(d, "ouverte") || props.reglageBoutique) {
        return [
          entete("Boutique", "En ligne"),
          cadre(d.ouverte ? "Boutique ouverte" : "La boutique du site est en pause",
            paragraphe(d.ouverte ? "Les ventes disponibles sont affichées sur cette page." : "Retrouvez les offres disponibles sur HelloAsso."),
            !d.ouverte && lien(d.lien, "Aller sur HelloAsso")),
        ];
      }
      const articles = lignes(d.articles);
      const dateLocale = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Paris" }).format(new Date());
      const message = d.ouvertureLe && d.ouvertureLe > dateLocale
        ? `Ouverture le ${formater(d.ouvertureLe)}`
        : d.fermetureLe && d.fermetureLe < dateLocale ? "Cette vente est fermée" : "";
      const complement = articles.find((a) => a.photo);
      return [
        entete(d.nom || "Nouvelle vente", joint("Boutique", textes[d.categorie]), d.description),
        image(visuel(props, d.image, "image") || visuel(props, complement?.photo, "articles", "photo"), "", "une-apercu"),
        paragraphe(joint(d.quand, props.lieu(d.lieu)), "meta-apercu"),
        message && note(message),
        cartes(d.nominatif ? "Choisissez vos places" : "Choisissez vos articles", articles, (a) => cadre(a.nom,
          image(visuel(props, a.photo, "articles", "photo"), "", "petit-visuel-apercu"),
          paragraphe(a.description),
          element("strong", "prix-apercu", `${props.tarif(a.prix)}${lignes(a.jours).length ? " par jour" : ""}`),
          presente(a.places) && paragraphe(`Capacité : ${a.places} places${lignes(a.jours).length ? " par jour" : ""}`, "meta-apercu"),
          lignes(a.tailles).length > 0 && paragraphe(`Tailles : ${a.tailles.join(", ")}`),
          lignes(a.jours).length > 0 && paragraphe(a.jours.map((jour) => formater(jour)).join(" · ")),
          lignes(a.options).map((o) => paragraphe(joint(o.nom, prix(o.prix), o.jour && formater(o.jour),
            o.parJour && "Par jour", o.offerteDes && `Offerte dès ${o.offerteDes} jours`))))),
        d.nominatif && cartes("Infos des participants", lignes(d.questions), (q) => cadre(q.libelle,
          paragraphe(q.type === "ouinon" ? "Oui ou non" : "Réponse libre"))),
      ];
    },
    galerie(props, d) {
      return [entete(d.titre || "Nouvel album", joint("Galerie", formater(d.date)), d.description),
        album(props, lignes(d.photos))];
    },
    inscriptions(_props, d) {
      return [entete("Nous rejoindre", `Saison ${d.annee}–${Number(d.annee)+1}`, d.consigne),
        cadre("M13", paragraphe(d.m13Consigne), paragraphe(prix(d.m13))),
        cadre("Jeunes", paragraphe(joint("M15", prix(d.m15))), paragraphe(joint("M18", prix(d.m18)))),
        cadre("Seniors FFVolley", paragraphe(joint(prix(d.seniors), "Tarif réduit " + prix(d.seniorsReduit))), lien(d.ffvolley,"Adhérer sur HelloAsso")),
        cadre("Ufolep", paragraphe(joint(prix(d.loisir), "Tarif réduit " + prix(d.loisirReduit))),
          paragraphe(joint("YEPS", prix(d.yeps), "Tarif réduit avec YEPS", prix(d.yepsReduit))), lien(d.ufolep, "Adhérer sur HelloAsso")),
        cadre("Sans compétition", paragraphe(prix(d.simple)), lien(d.sansCompetition,"Adhésion simple")),
        cadre("Préparer son inscription", paragraphe(d.pieces), paragraphe(d.reglement))];
    },
    evenements(props, d) {
      const horaire = d.dateFin ? `jusqu’au ${formater(d.dateFin)}` : d.avecHeure ? formater(d.date, formatHeure) : "";
      return [entete("Agenda"), d.aLaUne && note("À la une de l’accueil jusqu’à la fin de l’événement."), image(visuel(props, d.affiche), d.titre || "", "affiche-apercu"),
        cadre(null, paragraphe(formater(d.date), "date-apercu"),
          paragraphe(textes[d.type] || d.type || "Événement", "eyebrow"),
          element("h2", null, d.titre || "Nouvel événement"), paragraphe(joint(horaire && d.heureFin && !d.dateFin ? `de ${horaire} à ${d.heureFin}` : horaire, props.lieu(d.lieu)), "meta-apercu"),
          paragraphe(d.description), d.complet ? appel("Inscriptions complètes") : lien(d.lien, "S’inscrire ou en savoir plus"))];
    },
    lieux(_props, d) {
      const liste = lignes(d.lieux);
      const fiche = l => cadre(l.nom || "Nouveau lieu",
        paragraphe(l.adresse), paragraphe(l.acces, "meta-apercu"),
        lien(itineraire(l), "Itinéraire"));
      return [entete("Nos gymnases", "Contact"),
        ...liste.filter(l => l.contact).map(fiche),
        cartes("Lieux masqués sur la page Contact", liste.filter(l => !l.contact), fiche)];
    },
    minibus(props, d) {
      const contrat = visuel(props, d.contrat, "contrat");
      const photos = lignes(d.photos);
      return [entete("Le minibus du BVB", null, "Besoin d’un minibus 9 places pour un tournoi, un match, un spectacle ou une sortie ?"),
        element("div", "actions-apercu", appel("Voir les disponibilités"),
          photos.length > 0 && element("span", "lien-apercu", "Voir les photos"),
          lien(contrat, "Télécharger le contrat type (PDF)")),
        photos.length > 0 && element("h2", "titre-photos-apercu", "Photos du minibus"),
        album(props, photos)];
    },
    ffvb(_props, d) {
      return [entete("Matchs & résultats", "FFVolley"),
        note("Le site affichera le calendrier et les résultats des équipes après la prochaine récupération FFVolley."),
        cartes("Équipes suivies", lignes(d.poules), (p) => cadre(p.equipe, paragraphe(p.competition), lien(p.adresse, "Voir la poule")))];
    },
  };

export const typesApercus = Object.keys(apercus);

export function installerApercu(hote, nom, data, getAsset, reglageBoutique, saison = {}, lieux = []) {
  const cadreApercu = hote.shadowRoot || hote.attachShadow({ mode: "open" });
  if (!cadreApercu.firstChild) {
    cadreApercu.append(noeud("link", { rel: "stylesheet", href: "/admin/apercu.css" }), noeud("div"));
  }
  const surface = cadreApercu.lastChild;
  const composant = { state: {}, setState: (valeurs) => { Object.assign(composant.state, valeurs); rafraichir(); } };
  let actif = true;
  let requis = false;
  const props = {
    getAsset, reglageBoutique,
    lieu: nom => trouverLieu(lieux, nom)?.nom || nom,
    tarif: v => prix(typeof v === "string" && v.startsWith("@") ? saison[v.slice(1)] : v),
    widgetFor(nom) {
      const zone = document.createElement("div");
      zone.innerHTML = markdown.render(String(data[nom] || ""));
      for (const img of zone.querySelectorAll("img")) {
        const src = getAsset(img.getAttribute("src"));
        if (src) img.src = src;
        else img.removeAttribute("src");
      }
      return zone;
    },
  };
  function rafraichir() {
    if (!actif || requis) return;
    requis = true;
    requestAnimationFrame(() => {
      requis = false;
      if (!actif) return;
      const contenu = apercus[nom]?.(props, data, composant);
      surface.replaceChildren(element("div", "apercu-page",
        element("div", "apercu-marque", image(`${location.origin}/images/logo-bvb.png`, ""), element("span", null, "Bourges Volley-Ball")),
        element("div", "apercu-corps", contenu)));
    });
  }
  if (nom === "accueil" || nom === "diaporama") lireAccueil().then((infos) => composant.setState({ accueil: infos }));
  rafraichir();
  return { rafraichir, arreter() { actif = false; } };
}
