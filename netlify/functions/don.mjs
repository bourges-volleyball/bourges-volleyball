import { helloasso, store } from "../lib/boutique.mjs";

const campagne = "don-bvb";

export default async (req) => {
  if (req.method !== "POST") return new Response(null, { status: 405, headers: { Allow: "POST" } });
  if (req.headers.get("content-type")?.split(";")[0] !== "application/json") {
    return Response.json({ erreur: "Format de demande invalide." }, { status: 415 });
  }
  const origine = new URL(req.url).origin;
  const source = req.headers.get("origin");
  if (source && source !== origine) return new Response(null, { status: 403 });

  const { montant } = (await req.json().catch(() => null)) ?? {};
  if (!Number.isSafeInteger(montant) || montant < 100 || montant > 2147483647) {
    return Response.json({ erreur: "Indiquez un montant valide à partir de 1 €." }, { status: 400 });
  }

  const id = crypto.randomUUID();
  const retour = new URL("/boutique/paiement/", origine);
  retour.search = new URLSearchParams({ campagne, commande: id });
  const article = "Don au Bourges Volley-Ball";
  try {
    const intention = await helloasso("/checkout-intents", {
      totalAmount: montant,
      initialAmount: montant,
      itemName: "Don – Bourges Volley-Ball",
      backUrl: new URL("/nous-soutenir/", origine).href,
      errorUrl: retour.href + "&erreur=1",
      returnUrl: retour.href,
      containsDonation: true,
      metadata: { campagne, commande: id },
    });
    await store().setJSON(campagne + "/" + id, {
      id, campagne, campagneNom: article, categorie: "don",
      creeLe: new Date().toISOString(), statut: "en attente",
      checkoutIntentId: intention.id, total: montant,
      lignes: [{ article, prix: montant, quantite: 1, details: [{}] }],
    });
    return Response.json({ url: intention.redirectUrl });
  } catch {
    console.error("Impossible d’initialiser le paiement du don.");
    return Response.json({ erreur: "Le paiement est momentanément indisponible. Réessayez dans quelques minutes." }, { status: 502 });
  }
};
