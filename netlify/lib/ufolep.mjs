import source from "../../src/data/ufolep-source.json" with { type: "json" };

const CHAMPS = "id,home_name,away_name,status,scheduled_at,started_at,completed_at,home_score,away_score,result,venue";
const equipeBvb = (nom) => /^BVB\d+$/.test(nom);
const termine = (m) => m.status === "finished" && Number.isInteger(m.home_score) && Number.isInteger(m.away_score);
const sets = (m) => (m.result?.segments ?? []).filter((s) => Number.isInteger(s.home) && Number.isInteger(s.away));
const ligneVide = (nom) => ({ nom, joue: 0, gagne: 0, perdu: 0, points: 0, diff: 0, pour: 0, contre: 0 });

function mettreAJourPoule(poule, rencontres) {
  const table = new Map(poule.map(({ nom }) => [nom, ligneVide(nom)]));
  for (const match of rencontres) {
    const local = table.get(match.home_name);
    const visiteur = table.get(match.away_name);
    if (!local || !visiteur || !termine(match)) continue;
    const diff = match.home_score - match.away_score;
    const serré = Math.min(match.home_score, match.away_score) === 2;
    const segments = sets(match);
    const pointsLocaux = segments.reduce((total, s) => total + s.home, 0);
    const pointsVisiteurs = segments.reduce((total, s) => total + s.away, 0);
    for (const [ligne, ecart, pour, contre] of [[local, diff, pointsLocaux, pointsVisiteurs], [visiteur, -diff, pointsVisiteurs, pointsLocaux]]) {
      ligne.joue++;
      ligne.gagne += Number(ecart > 0);
      ligne.perdu += Number(ecart < 0);
      ligne.diff += ecart;
      ligne.points += ecart > 0 ? (serré ? 2 : 3) : ecart < 0 && serré ? 1 : 0;
      ligne.pour += pour;
      ligne.contre += contre;
    }
  }
  const ratio = (l) => l.pour / Math.max(1, l.contre);
  return [...table.values()]
    .sort((a, b) => b.points - a.points || b.gagne - a.gagne || b.diff - a.diff || ratio(b) - ratio(a) || a.nom.localeCompare(b.nom, "fr"))
    .map((l, i) => ({ rang: i + 1, nom: l.nom, joues: l.joue, gagnes: l.gagne, perdus: l.perdu, points: l.points }));
}

export function normaliserUfolep(ancien, reponse, maintenant = new Date()) {
  if (!Array.isArray(reponse) || !reponse.length || reponse.some((m) => !m || typeof m.id !== "string" || typeof m.home_name !== "string" || typeof m.away_name !== "string")) {
    throw new Error("Réponse Score vide ou inattendue");
  }
  const rencontres = [...new Map(reponse.map((m) => [m.id, m])).values()];
  const poules = Object.fromEntries(Object.entries(ancien.poules).map(([nom, lignes]) => [nom, mettreAJourPoule(lignes, rencontres)]));
  const matchs = rencontres.flatMap((m) => {
    if (!termine(m) && m.status !== "scheduled" && m.status !== "live" && m.status !== "in_progress") return [];
    const date = m.scheduled_at ?? m.started_at ?? m.completed_at;
    if (!date || !Number.isFinite(Date.parse(date))) return [];
    return [m.home_name, m.away_name].flatMap((equipe, index) => {
      if (!equipeBvb(equipe)) return [];
      const domicile = index === 0;
      return [{
        id: m.id + "-" + equipe.toLowerCase(),
        sourceId: m.id,
        equipe,
        competition: "UFOLEP – " + ancien.phase,
        date: new Date(date).toISOString(),
        domicile,
        adversaire: domicile ? m.away_name : m.home_name,
        lieu: m.venue || null,
        ...(termine(m) ? {
          scoreNous: domicile ? m.home_score : m.away_score,
          scoreEux: domicile ? m.away_score : m.home_score,
          sets: sets(m).map((s) => s.home + "-" + s.away).join(", ") || undefined,
          forfait: m.result?.endedBy === "forfeit" || m.result?.endedBy === "forfait",
        } : {}),
      }];
    });
  });
  if (!matchs.length) throw new Error("Score n’a renvoyé aucun match du BVB");
  matchs.sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
  return { ...ancien, releve: maintenant.toISOString(), poules, matchs };
}

const comparable = (d) => JSON.stringify({ poules: d.poules, matchs: d.matchs });
export const ufolepChange = (avant, apres) => comparable(avant) !== comparable(apres);

export async function lireScore() {
  const url = new URL(source.api);
  url.searchParams.set("select", CHAMPS);
  url.searchParams.set("tournament_id", "eq." + source.tournoi);
  url.searchParams.set("archived_at", "is.null");
  url.searchParams.set("order", "round.asc,position.asc");
  // Clé anonyme publique utilisée par la page Score sans connexion.
  const r = await fetch(url, {
    headers: { apikey: source.clePublique, authorization: "Bearer " + source.clePublique, "accept-profile": "public" },
    signal: AbortSignal.timeout(8000),
  });
  if (!r.ok) throw new Error("Score HTTP " + r.status);
  return r.json();
}

export async function dernierUfolepPublie(site) {
  const r = await fetch(new URL("/ufolep.json", site), { signal: AbortSignal.timeout(3500) });
  if (!r.ok) throw new Error("Données UFOLEP publiées indisponibles");
  const d = await r.json();
  if (!d.phase || !d.poules || !Array.isArray(d.matchs)) throw new Error("Données UFOLEP publiées illisibles");
  return d;
}

export async function aRepublierUfolep(site, base) {
  const precedent = await dernierUfolepPublie(site).catch(() => base);
  const actuel = normaliserUfolep(precedent, await lireScore());
  return ufolepChange(precedent, actuel) ? "UFOLEP : calendrier, résultats ou classement modifiés" : null;
}
