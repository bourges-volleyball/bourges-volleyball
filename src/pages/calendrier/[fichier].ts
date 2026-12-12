import { matchs, finDuMatch, nomClubMatch } from "../../lib/donnees";
import { iCalendar, fichierMatch, destination } from "../../lib/rencontre.mjs";
import type { APIRoute } from "astro";

export async function getStaticPaths() {
  const { aVenir } = await matchs();
  return aVenir.map(m => {
    const d = m.data;
    const noms = d.domicile ? [nomClubMatch(m), d.adversaire] : [d.adversaire, nomClubMatch(m)];
    return { params: { fichier: fichierMatch(m.id) }, props: { ics: iCalendar({
      id: m.id, debut: d.date, fin: finDuMatch(d.date),
      titre: d.equipe + " · " + noms.join(" – "),
      lieu: destination(d.lieu, d.lieuDuRepertoire) || d.lieu,
      detail: d.competition + " · Durée indicative de deux heures. Vérifiez le lieu et l’heure sur le site du club.",
    }) } };
  });
}
export const GET: APIRoute = ({ props }) => new Response(props.ics, {
  headers: { "Content-Type": "text/calendar; charset=utf-8", "Content-Disposition": 'attachment; filename="match-bvb.ics"' },
});
