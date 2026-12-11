export async function ouvrirSession(utilisateur) {
  const resultat = await fetch("/admin/session", {
    method: "POST",
    headers: { authorization: `Bearer ${await utilisateur.jwt()}` },
  });
  if (!resultat.ok) throw new Error("Impossible d’ouvrir l’administration. Réessayez de vous connecter.");
}

export async function fermerSession() {
  const resultat = await fetch("/admin/session", { method: "DELETE" });
  if (!resultat.ok) throw new Error("La session reste ouverte. Réessayez de vous déconnecter.");
}

export function retourAdmin(adresse, origine = location.origin) {
  try {
    const url = new URL(adresse, origine);
    if (url.origin === origine && url.pathname.startsWith("/admin/") &&
        !/^\/admin\/(?:connexion|session)(?:\/|$)/.test(url.pathname)) {
      return url.pathname + url.search + url.hash;
    }
  } catch { /* Revenir au tableau de bord. */ }
  return "/admin/gestion/";
}
