const cookie = "__Host-bvb_admin";
const connexion = "/admin/connexion/";
const accueil = "/admin/gestion/";
const entetePrive = "private, no-store";
const portes = new Set(["/admin", "/admin/index.html", "/admin/entree.js", "/admin/connexion", "/admin/connexion/index.html"]);
const jwt = /^[\w-]+\.[\w-]+\.[\w-]+$/;

async function compteValide(origin, jeton) {
  if (!jeton || !jwt.test(jeton)) return false;
  try {
    const r = await fetch(new URL("/.netlify/identity/user", origin), {
      headers: { authorization: `Bearer ${jeton}` },
      redirect: "error",
      signal: AbortSignal.timeout(4500),
    });
    return r.ok && Boolean((await r.json()).id);
  } catch {
    return false;
  }
}

function session(jeton, duree) {
  return `${cookie}=${jeton}; Path=/; Max-Age=${duree}; Secure; HttpOnly; SameSite=Lax`;
}

export default async function accesAdmin(requete, contexte) {
  const url = new URL(requete.url);
  const chemin = url.pathname.replace(/\/$/, "");
  const entetes = new Headers({ "Cache-Control": entetePrive, "X-Robots-Tag": "noindex, nofollow" });

  if (chemin === "/admin/session") {
    if (!["POST", "DELETE"].includes(requete.method)) {
      entetes.set("Allow", "POST, DELETE");
      return new Response(null, { status: 405, headers: entetes });
    }
    if (requete.headers.get("origin") !== url.origin) return new Response(null, { status: 403, headers: entetes });
    if (requete.method === "DELETE") {
      entetes.set("Set-Cookie", session("", 0));
      return new Response(null, { status: 204, headers: entetes });
    }
    const jeton = requete.headers.get("authorization")?.match(/^Bearer (\S+)$/)?.[1];
    if (!(await compteValide(url.origin, jeton))) return new Response(null, { status: 401, headers: entetes });
    entetes.set("Set-Cookie", session(jeton, 3600));
    return new Response(null, { status: 204, headers: entetes });
  }

  if (portes.has(chemin)) return contexte.next();
  if (!(await compteValide(url.origin, contexte.cookies.get(cookie)))) {
    const retour = new URL(connexion, url.origin);
    if (url.pathname !== accueil) retour.searchParams.set("retour", url.pathname + url.search);
    entetes.set("Location", retour.pathname + retour.search);
    return new Response(null, { status: 302, headers: entetes });
  }
  const page = await contexte.next();
  const privee = new Response(page.body, page);
  privee.headers.set("Cache-Control", entetePrive);
  privee.headers.set("X-Robots-Tag", "noindex, nofollow");
  return privee;
}

export const config = { path: ["/admin", "/admin/*"] };
