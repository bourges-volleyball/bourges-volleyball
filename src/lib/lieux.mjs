// Une référence reste stable quand le club renomme une salle.
function cle(nom) {
  return (nom || "").normalize("NFD").replace(/\p{Diacritic}/gu, "")
    .toLowerCase().trim().replace(/^gymnase(?:\s+|$)/, "").replace(/[\s–-]+/g, " ");
}

export function trouverLieu(lieux, nom) {
  const id = cle(nom);
  return id ? lieux.find(l => cle(l.reference) === id || cle(l.nom) === id) : undefined;
}

export function lienMaps(valeur) {
  try {
    const url = new URL(valeur);
    if (url.protocol !== "https:" || url.username || url.password || url.port) return "";
    const domaine = url.hostname;
    if (domaine === "maps.app.goo.gl" || /^maps\.google\.(com|fr)$/.test(domaine) ||
        (/^(?:www\.)?google\.(com|fr)$/.test(domaine) && /^\/maps(?:\/|$)/.test(url.pathname)))
      return url.href;
  } catch { /* Lien absent ou incomplet. */ }
  return "";
}

export function itineraire(lieu) {
  if (!lieu?.adresse?.trim()) return "";
  return lienMaps(lieu.maps) || "https://www.google.com/maps/dir/?api=1&destination=" +
    encodeURIComponent(lieu.nom.trim() + ", " + lieu.adresse.trim());
}

export function verifierLieux(lieux) {
  const noms = new Set();
  for (const lieu of lieux || []) {
    if (!cle(lieu.nom) || !lieu.adresse?.trim()) return "Indiquez le nom et l’adresse complète de chaque lieu.";
    if (lieu.maps?.trim() && !lienMaps(lieu.maps))
      return "Vérifiez le lien Google Maps de " + lieu.nom + " ou laissez le champ vide pour utiliser l’adresse.";
    for (const id of new Set([cle(lieu.reference || lieu.nom), cle(lieu.nom)])) {
      if (noms.has(id)) return "Ce nom est déjà utilisé. Précisez la ville dans le nom du lieu.";
      noms.add(id);
    }
  }
  if (!lieux?.some(l => l.contact)) return "Gardez au moins un gymnase sur la page Contact.";
}
