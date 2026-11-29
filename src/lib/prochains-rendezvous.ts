type RendezVous = { fin: number; equipes: string[] };

/** Le calendrier est trié par date. Un derby peut couvrir deux équipes. */
export function prochainsRendezVous(rendezVous: RendezVous[], maintenant: number) {
  const equipesVues = new Set<string>();
  let evenements = 0;

  return rendezVous.map(({ fin, equipes }) => {
    if (fin <= maintenant) return false;
    if (!equipes.length) return evenements++ < 4;
    if (equipes.every((equipe) => equipesVues.has(equipe))) return false;
    equipes.forEach((equipe) => equipesVues.add(equipe));
    return true;
  });
}
