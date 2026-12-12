// Seul le commit servi par la construction déployée vaut confirmation.
export function GET() {
  return Response.json({ version: process.env.COMMIT_REF || null });
}
