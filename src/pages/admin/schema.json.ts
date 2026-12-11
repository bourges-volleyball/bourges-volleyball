import yaml from "js-yaml";
import configuration from "../../../public/admin/config.yml?raw";

export function GET() {
  const { backend, media_folder, public_folder, collections } = yaml.load(configuration) as Record<string, unknown> & {
    backend: { branch: string; edition: string };
  };
  return Response.json({ branche: backend.branch, edition: backend.edition, media_folder, public_folder, collections });
}
