import donnees from "../data/ufolep.json";

export function GET() {
  return new Response(JSON.stringify(donnees), { headers: { "Content-Type": "application/json; charset=utf-8" } });
}
