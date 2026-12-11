const ancienLien = location.hash.match(/^#\/collections\/([\w-]+)(?:\/entries\/([^/?#]+)|\/(new))?\/?$/);
if (ancienLien) {
  const [, rubrique, fiche, nouveau] = ancienLien;
  const cible = new URL("/admin/edition/", location.origin);
  cible.searchParams.set("rubrique", rubrique);
  if (fiche) {
    try { cible.searchParams.set("fiche", decodeURIComponent(fiche)); }
    catch { cible.searchParams.set("fiche", fiche); }
  }
  if (nouveau) cible.searchParams.set("nouveau", "1");
  location.replace(cible);
} else {
  location.replace("/admin/gestion/" + (location.hash.startsWith("#/") ? "" : location.hash));
}
