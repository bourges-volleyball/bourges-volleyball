import { getCollection, getEntry } from "astro:content";
import { nomLieu } from "./rencontre.mjs";
import ffvb from "../data/ffvb.json";
import ufolep from "../data/ufolep.json";
import reglageBoutique from "../data/boutique.json";

/* Toute la logique de tri et de filtrage vit ici, pour que l'accueil et les
   pages internes ne divergent jamais sur ce qu'est « un match a venir ». */

/** Libelles affiches des types d evenement. Le schema stocke des valeurs
 *  techniques en minuscules ; c est ici qu on les rend presentables. */
export const LIBELLE_TYPE: Record<string, string> = {
  match: "Match",
  tournoi: "Tournoi",
  "vie du club": "Vie du club",
  stage: "Stage",
  autre: "Événement",
};

export const FUSEAU = "Europe/Paris";

export async function equipes() {
  const liste = await getCollection("equipes");
  return liste.sort((a, b) => a.data.ordre - b.data.ordre);
}

/* Planning : les creneaux de toutes les equipes et des ecoles de sport de la
   Ville, jour par jour, chaque jour range par heure de debut. Des equipes qui
   s'entrainent ensemble (meme jour, meme horaire, meme gymnase) partagent une
   ligne. Un jour mal orthographie n'est pas perdu : il passe apres dimanche. */
export const JOURS = ["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi", "Dimanche"];
const minutesDebut = (horaire: string) => {
  const m = horaire.match(/(\d{1,2})\s*h\s*(\d{2})?/i);
  return m ? Number(m[1]) * 60 + Number(m[2] ?? 0) : 24 * 60;
};
const ages = (min: number, max: number) => (max >= 99 ? `${min} ans et plus` : `${min} à ${max} ans`);

export async function planning() {
  const [liste, ecoles] = await Promise.all([equipes(), getEntry("pageEcoles", "ecoles-de-sport")]);
  type Ligne = { jour: string; horaire: string; lieu: string; ville: boolean; qui: { nom: string; href: string }[]; pour: string; ageMin: number; ageMax: number; groupe: string };
  const lignes = new Map<string, Ligne>();
  const ajouter = (c: { jour: string; horaire: string }, lieu: string, ville: boolean, qui: Ligne["qui"][number], pour: string, ageMin = 0, ageMax = 0, groupe = "Écoles de sport") => {
    const jour = JOURS.find((j) => j.toLowerCase() === c.jour.trim().toLowerCase()) ?? c.jour.trim();
    const cle = [jour, c.horaire.trim(), lieu.trim(), groupe].join("|");
    const l = lignes.get(cle);
    if (!l) {
      lignes.set(cle, { jour, horaire: c.horaire.trim(), lieu: lieu.trim(), ville, qui: [qui], pour, ageMin, ageMax, groupe });
      return;
    }
    l.qui.push(qui);
    l.ageMin = Math.min(l.ageMin, ageMin);
    l.ageMax = Math.max(l.ageMax, ageMax);
  };
  for (const e of liste)
    for (const c of e.data.creneaux)
      ajouter(c, c.gymnase ?? e.data.gymnase, false, { nom: e.data.nom, href: `/equipes/${e.id}/` }, "", e.data.ageMin, e.data.ageMax,
        c.partageFFVolley ? "Jeunes – FFVolley et UFOLEP" : `${e.data.ageMax < 18 ? "Jeunes" : "Adultes"} – ${e.data.federation}`);
  for (const c of ecoles?.data.creneaux ?? [])
    ajouter(c, c.lieu, true, { nom: c.activite.split(/[,.:;]/)[0].trim(), href: "/nous-rejoindre/#ecoles-de-sport" }, `${c.public} · École de sport de la Ville`);

  const tout = [...lignes.values()].map((l) => ({ ...l, pour: l.ville ? l.pour : ages(l.ageMin, l.ageMax) }));
  const jours = [...new Set([...JOURS, ...tout.map((l) => l.jour)])];
  return jours.map((jour) => ({
    jour,
    lignes: tout.filter((l) => l.jour === jour).sort((a, b) => minutesDebut(a.horaire) - minutesDebut(b.horaire)),
  }));
}

/* Le site n'est reconstruit qu'une fois par semaine (netlify/functions/
   reconstruire.mjs) : entre deux, c'est le navigateur qui retire ce qui est
   passe, grace a l'attribut data-jusqua (script dans Base.astro).
   Un match quitte « a venir » deux heures apres son debut, un evenement le lendemain. */
export const finDuMatch = (d: Date) => new Date(d.getTime() + 2 * 3600000);

/** Un match est « joué » des lors qu'il porte un score. */
function estJoue(m: { data: { scoreNous?: number; scoreEux?: number } }) {
  return m.data.scoreNous !== undefined && m.data.scoreEux !== undefined;
}

/* Les rencontres FFVolley sont recuperees automatiquement (voir
   scripts/ffvb.mjs) et presentees comme celles saisies a la main. Les
   benevoles n ont donc a saisir que les matchs Ufolep et amicaux. */
type LigneClassement = { rang: number; nom: string; points: number; joues: number; gagnes: number; perdus: number; nous: boolean };
type RencontreImportee = {
  id: string; sourceId?: string; equipe: string; competition: string; date: string; domicile: boolean; adversaire: string;
  lieu?: string | null; scoreNous?: number; scoreEux?: number; sets?: string; forfait?: boolean;
};
const FFVB = ffvb as { matchs: RencontreImportee[]; classements?: Record<string, LigneClassement[]> };

/** Classement de chaque poule FFVolley, par équipe du club, dans l’ordre des poules. */
export const classements: Record<string, LigneClassement[]> = FFVB.classements ?? {};

type MatchIdentifie = { id: string; data: { equipe: string; competition: string; sourceId?: string } };

export function federationMatch(m: MatchIdentifie) {
  if (m.id.startsWith("ffvb-") || /\b(?:ffvb|ffvolley)\b/i.test(m.data.competition)) return "FFVolley";
  if (m.id.startsWith("ufolep-") || /\bufolep\b/i.test(m.data.competition) || /\bBVB\s*\d+\b/i.test(m.data.equipe)) return "UFOLEP";
}

const codeBvb = (nom: string) => nom.match(/\bBVB\s*(\d+)\b/i)?.[1];

export function nomClubMatch(m: MatchIdentifie) {
  const code = federationMatch(m) === "UFOLEP" ? codeBvb(m.data.equipe) : undefined;
  return code ? "BVB" + code : "Bourges VB";
}

export function libelleMatch(m: MatchIdentifie, equipes = [m.data.equipe]) {
  const federation = federationMatch(m);
  if (federation === "FFVolley") return ["FFVolley", ...equipes].join(" · ");
  if (federation === "UFOLEP") {
    const noms = equipes.map((nom) => {
      const code = codeBvb(nom);
      return code ? "BVB" + code : nom;
    });
    const categorie = noms.every((nom) => /^BVB\d+$/.test(nom)) ? "Seniors" : undefined;
    return [federation, categorie, noms.join(" et ")].filter(Boolean).join(" · ");
  }
  return [...new Set([m.data.competition, ...equipes])].filter(Boolean).join(" · ");
}

function rencontresImportees(matchs: RencontreImportee[], source: "ffvb" | "ufolep") {
  return matchs.map((m) => ({
    id: source + "-" + m.id,
    data: {
      date: new Date(m.date),
      equipe: m.equipe,
      sourceId: m.sourceId,
      adversaire: m.adversaire,
      domicile: m.domicile,
      competition: m.competition,
      lieu: m.domicile && m.lieu ? nomLieu(m.lieu) : m.lieu ?? undefined,
      lieuDuRepertoire: m.domicile,
      scoreNous: m.scoreNous ?? undefined,
      scoreEux: m.scoreEux ?? undefined,
      sets: m.sets,
      forfait: m.forfait === true,
    },
  }));
}

/** Une rencontre entre deux BVB figure dans les deux fiches et une seule fois dans le calendrier commun. */
export function rencontresUniques<T extends { id: string; data: { sourceId?: string; domicile: boolean } }>(matchs: T[]) {
  const uniques = new Map<string, T>();
  for (const m of matchs) {
    const cle = m.data.sourceId ? "source-" + m.data.sourceId : m.id;
    if (!uniques.has(cle) || m.data.domicile) uniques.set(cle, m);
  }
  return [...uniques.values()];
}

export async function matchs() {
  const importes = rencontresImportees(ufolep.matchs, "ufolep");
  const normaliser = (texte: string) => texte.normalize("NFD").replace(/\p{Diacritic}|[^\p{L}\d]/gu, "").toLowerCase();
  const cle = (m: (typeof importes)[number]) => [
    nomClubMatch(m),
    normaliser(m.data.adversaire),
    m.data.date.toLocaleDateString("fr-CA", { timeZone: FUSEAU }),
  ].join("|");
  const depuisScore = new Set(importes.map(cle));
  const saisis = (await getCollection("matchs"))
    .map((m) => ({ id: m.id, data: { ...m.data, sourceId: undefined, forfait: false, lieuDuRepertoire: true } }))
    .filter((m) => federationMatch(m) !== "UFOLEP" || !depuisScore.has(cle(m)));
  const tous = [...rencontresImportees(FFVB.matchs, "ffvb"), ...importes, ...saisis];
  const joues = tous
    .filter(estJoue)
    .sort((a, b) => b.data.date.getTime() - a.data.date.getTime());
  const aVenir = tous
    .filter((m) => !estJoue(m))
    .sort((a, b) => a.data.date.getTime() - b.data.date.getTime());
  return { joues, aVenir, prochain: aVenir[0] ?? null };
}

export async function albums(limite?: number) {
  const liste = (await getCollection("galerie")).sort((a, b) => b.data.date.getTime() - a.data.date.getTime());
  return limite ? liste.slice(0, limite) : liste;
}

/* Vignette d'une actualite (listes, accueil, partage) : la photo de une, a
   defaut la premiere des autres photos. Une affiche n'est jamais recadree :
   « affiche » ne vaut que pour la photo de une. */
type Actu = Awaited<ReturnType<typeof actus>>[number];
export const vignette = (a: Actu) => a.data.image ?? a.data.photos[0]?.photo;
export const vignetteAffiche = (a: Actu) => !!a.data.image && a.data.affiche;

export async function actus(limite?: number) {
  const liste = (await getCollection("actus"))
    .filter((a) => !a.data.brouillon)
    .sort((a, b) => b.data.date.getTime() - a.data.date.getTime());
  return limite ? liste.slice(0, limite) : liste;
}

export async function diaporama() {
  return (await getCollection("diaporama")).sort((a, b) => a.data.ordre - b.data.ordre);
}

export async function partenaires() {
  const liste = await getCollection("partenaires");
  const par = (niveau: string) =>
    liste
      .filter((p) => p.data.niveau === niveau)
      .sort((a, b) => a.data.ordre - b.data.ordre);
  return {
    principal: par("principal"),
    officiel: par("officiel"),
    institutionnel: par("institutionnel"),
  };
}

/** « samedi 14 septembre » — sans l'année, qui alourdit sans informer. */
export function dateLongue(d: Date) {
  return d.toLocaleDateString("fr-FR", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: FUSEAU,
  });
}

export function heure(d: Date) {
  return d
    .toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: FUSEAU })
    .replace(":", "h");
}

/** Victoire du point de vue du club : c'est ce qui declenche le vert lime. */
export function gagne(m: { data: { scoreNous?: number; scoreEux?: number } }) {
  const { scoreNous, scoreEux } = m.data;
  return scoreNous !== undefined && scoreEux !== undefined && scoreNous > scoreEux;
}

/** Bilan d'une equipe a partir de ses matchs joues, du plus recent au plus ancien
 *  (l'ordre de matchs().joues) : la serie part du dernier match. */
export function bilan(joues: { data: { scoreNous?: number; scoreEux?: number } }[]) {
  const victoires = joues.filter(gagne).length;
  const enGagnant = joues.length > 0 && gagne(joues[0]);
  let serie = 0;
  while (serie < joues.length && gagne(joues[serie]) === enGagnant) serie++;
  return { victoires, defaites: joues.length - victoires, serie, enGagnant };
}

/** Regroupe des matchs tries par date en semaines du lundi au dimanche, a
 *  l'heure de Paris : un groupe, c'est un week-end de championnat. */
export function parSemaine<T extends { data: { date: Date } }>(liste: T[]) {
  const groupes = new Map<string, T[]>();
  for (const m of liste) {
    const [a, mo, j] = m.data.date.toLocaleDateString("fr-CA", { timeZone: FUSEAU }).split("-").map(Number);
    const lundi = new Date(Date.UTC(a, mo - 1, j));
    lundi.setUTCDate(j - ((lundi.getUTCDay() + 6) % 7));
    const cle = lundi.toISOString().slice(0, 10);
    groupes.set(cle, [...(groupes.get(cle) ?? []), m]);
  }
  return [...groupes.values()];
}

/* Boutique : les rayons, dans l'ordre de la page. */
export const RAYONS = [
  { id: "equipement", titre: "Équipements", action: "Commander" },
  { id: "adhesion", titre: "Adhésions", action: "Adhérer" },
  { id: "stage", titre: "Stages", action: "S’inscrire" },
  { id: "tournoi", titre: "Tournois", action: "S’inscrire" },
  { id: "buvette", titre: "Buvette", action: "Commander" },
] as const;

/* Une vente est ouverte jusqu'au soir de sa date de fermeture ; sans date,
   elle reste ouverte. Meme regle que ouverte() dans netlify/lib/boutique.mjs,
   qui refuse les commandes : les deux doivent rester d'accord. */
export function venteOuverte(d: { ouvertureLe?: Date; fermetureLe?: Date }, maintenant = Date.now()) {
  return (
    (!d.ouvertureLe || d.ouvertureLe.getTime() <= maintenant) &&
    (!d.fermetureLe || d.fermetureLe.getTime() + 86400000 > maintenant)
  );
}

/* Boutique en pause (administration, Reglages > Boutique) : plus de lien
   dans le menu, des pages qui annoncent l'ouverture, et un catalogue vide
   pour que netlify/functions/commande.mjs refuse toute commande. `lien` :
   la page HelloAsso du club, ou payer en attendant. */
const reglage: { ouverte: boolean; lien?: string } = reglageBoutique;
export const boutiqueEnPause = !reglage.ouverte;
export const lienEnAttendant = reglage.lien || undefined;

export async function boutique() {
  const tous = (await getCollection("boutique")).sort((a, b) => a.data.ordre - b.data.ordre);
  const maintenant = Date.now();
  return {
    ouverts: tous.filter((c) => venteOuverte(c.data, maintenant)),
    aVenir: tous.filter((c) => c.data.ouvertureLe && c.data.ouvertureLe.getTime() > maintenant),
  };
}

/** 17.99 -> « 17,99 € » ; 13 -> « 13 € » */
export function euros(n: number) {
  return n.toLocaleString("fr-FR", { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 }) + " €";
}

/* Agenda : matchs a venir et evenements fusionnes, par ordre chronologique.
   Un visiteur veut savoir ce qui se passe au club, pas naviguer entre
   deux calendriers separes. */
export async function agenda(limite?: number) {
  const [{ aVenir }, evts] = await Promise.all([matchs(), getCollection("evenements")]);
  const maintenant = Date.now();
  const equipesParRencontre = new Map<string, Set<string>>();
  for (const m of aVenir) {
    const cle = m.data.sourceId ?? m.id;
    const equipes = equipesParRencontre.get(cle) ?? new Set<string>();
    equipes.add(m.data.equipe);
    equipesParRencontre.set(cle, equipes);
  }

  const depuisMatchs = rencontresUniques(aVenir).filter((m) => finDuMatch(m.data.date).getTime() >= maintenant).map((m) => {
    const noms = [...(equipesParRencontre.get(m.data.sourceId ?? m.id) ?? [m.data.equipe])];
    const federation = federationMatch(m);
    return {
      type: "match" as const,
      id: m.id,
      complet: false,
      aLaUne: false,
      heureFin: undefined,
      affiche: undefined,
      categorie: m.data.equipe,
      domicile: m.data.domicile,
      federation,
      libelle: libelleMatch(m, noms),
      equipes: noms.map((nom) => {
        const code = federation === "UFOLEP" ? codeBvb(nom) : undefined;
        return [federation, code ? "bvb" + code : nom.trim().toLowerCase()].join(":");
      }),
      date: m.data.date,
      jusqua: finDuMatch(m.data.date),
      dateFin: undefined as Date | undefined,
      avecHeure: true,
      titre: m.data.domicile
        ? `${nomClubMatch(m)} — ${m.data.adversaire}`
        : `${m.data.adversaire} — ${nomClubMatch(m)}`,
      detail: m.data.competition,
      lieu: m.data.lieu,
      // Le lien vers le calendrier figure dans l’en-tête de la section.
      lien: undefined as string | undefined,
    };
  });

  const finEvenement = (e: typeof evts[number]) => {
    if (e.data.dateFin || !e.data.heureFin || !e.data.avecHeure) return new Date((e.data.dateFin ?? e.data.date).getTime() + 86400000);
    const [h,m] = e.data.heureFin.split(":").map(Number);
    const local = e.data.date.toLocaleTimeString("fr-FR", { timeZone: FUSEAU, hour: "2-digit", minute: "2-digit" });
    const [dh,dm] = local.split(":").map(Number);
    return new Date(e.data.date.getTime() + ((h-dh)*60 + m-dm)*60000);
  };
  const depuisEvts = evts
    .filter((e) => finEvenement(e).getTime() >= maintenant)
    .map((e) => ({
      type: e.data.type,
      id: e.id,
      complet: e.data.complet,
      aLaUne: e.data.aLaUne,
      heureFin: e.data.heureFin,
      affiche: e.data.affiche,
      domicile: undefined,
      federation: undefined,
      libelle: LIBELLE_TYPE[e.data.type] ?? "Événement",
      equipes: [],
      categorie: LIBELLE_TYPE[e.data.type] ?? "Événement",
      date: e.data.date,
      jusqua: finEvenement(e),
      dateFin: e.data.dateFin,
      avecHeure: e.data.avecHeure,
      titre: e.data.titre,
      detail: e.data.description,
      lieu: e.data.lieu,
      lien: e.data.lien,
    }));

  const tout = [...depuisMatchs, ...depuisEvts].sort(
    (a, b) => a.date.getTime() - b.date.getTime(),
  );
  return limite ? tout.slice(0, limite) : tout;
}
