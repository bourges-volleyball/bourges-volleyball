/* /.netlify/functions/mettre-en-ligne : le bouton « Mettre en ligne » de
   l'administration. Reconstruit le site avec tout ce qui a ete enregistre
   depuis la derniere mise en ligne (15 credits Netlify, une seule fois).
   Reserve aux benevoles connectes. BUILD_HOOK_URL : voir reconstruire.mjs. */

import { benevoleConnecte } from "../lib/boutique.mjs";

export default async (req) => {
  if (req.method !== "POST") return new Response(null, { status: 405 });
  if (!(await benevoleConnecte(req))) return new Response("Connexion requise", { status: 401 });
  if (!process.env.BUILD_HOOK_URL) return new Response("BUILD_HOOK_URL absente", { status: 500 });
  const r = await fetch(process.env.BUILD_HOOK_URL, { method: "POST" });
  return new Response(null, { status: r.ok ? 204 : 502 });
};
