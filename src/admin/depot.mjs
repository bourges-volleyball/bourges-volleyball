import yaml from "js-yaml";

const INITIAL = /^---[ \t]*\r?\n([\s\S]*?)^---[ \t]*(?:\r?\n|$)/m;

export function decodeFiche(path, source) {
  if (path.endsWith(".json")) return JSON.parse(source);
  const entete = source.match(INITIAL);
  if (!entete || entete.index !== 0) throw new Error("Cette fiche n’a pas de début reconnu.");
  const data = yaml.load(entete[1], { schema: yaml.JSON_SCHEMA }) || {};
  const corps = source.slice(entete[0].length).replace(/^\r?\n/, "");
  return corps.trim() ? { ...data, body: corps.trimEnd() } : data;
}

export function encodeFiche(path, fiche) {
  if (path.endsWith(".json")) return JSON.stringify(fiche, null, 2) + "\n";
  const { body, ...champs } = fiche;
  const entete = yaml.dump(champs, { schema: yaml.JSON_SCHEMA, noRefs: true, lineWidth: 100 });
  return `---\n${entete}---\n${body ? `\n${String(body).trimEnd()}\n` : ""}`;
}

export function slugFiche(texte) {
  return String(texte || "").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase()
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 100).replace(/-+$/g, "");
}

const encoderChemin = (chemin) => chemin.split("/").map(encodeURIComponent).join("/");

function texteBlob(base64) {
  return new TextDecoder().decode(Uint8Array.from(atob(base64), (lettre) => lettre.charCodeAt(0)));
}

async function base64Fichier(fichier) {
  const bytes = new Uint8Array(await fichier.arrayBuffer());
  let chaine = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    chaine += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(chaine);
}

export function depotGit(utilisateur, production, edition, envoyer = fetch) {
  const ref = `heads/${encoderChemin(edition)}`;
  const api = "/.netlify/git/github";

  async function requete(path, { method = "GET", data, manque = false } = {}) {
    const r = await envoyer(api + path, {
      method,
      headers: { authorization: `Bearer ${await utilisateur.jwt()}`, "content-type": "application/json" },
      body: data === undefined ? undefined : JSON.stringify(data),
      cache: "no-store",
    });
    if (r.status === 404 && manque) return null;
    if (!r.ok) {
      const message = r.status === 401 || r.status === 403
        ? "La connexion ne permet pas cet accès. Reconnectez-vous et réessayez."
        : `GitHub n’a pas pu traiter la demande (code ${r.status}).`;
      throw Object.assign(new Error(message), { status: r.status });
    }
    return r.status === 204 ? null : r.json();
  }

  const tete = async (branche) =>
    (await requete(`/git/ref/heads/${encoderChemin(branche)}`, { manque: true }))?.object.sha;
  const fusionner = (base, head, commit_message) =>
    requete("/merges", { method: "POST", data: { base, head, commit_message } });
  const meta = (path, version = edition) =>
    requete(`/contents/${encoderChemin(path)}?ref=${encodeURIComponent(version)}`, { manque: true });

  async function preparer() {
    const [publique, travail] = await Promise.all([tete(production), tete(edition)]);
    if (!publique) throw new Error("La branche du site est indisponible.");
    if (!travail) {
      try {
        await requete("/git/refs", { method: "POST", data: { ref: `refs/${ref}`, sha: publique } });
      } catch (error) {
        if (error.status !== 422 || !(await tete(edition))) throw error;
      }
    } else if (travail !== publique) {
      try {
        await fusionner(edition, publique, "Synchronise les contenus du site");
      } catch (error) {
        if (error.status !== 409) throw error;
        throw new Error("Un contenu a aussi changé sur le site. Un responsable doit résoudre le conflit avant la prochaine modification.");
      }
    }
  }

  async function changements() {
    const [publique, travail] = await Promise.all([tete(production), tete(edition)]);
    if (!travail || publique === travail) return { base: publique, version: travail, fiches: [], enAttente: false };
    const resultat = await requete(`/compare/${publique}...${travail}`);
    const fiches = (resultat.files || []).filter(({ filename }) => /^(src\/content\/.*\.(md|json)|src\/data\/(boutique|ffvb-poules)\.json)$/.test(filename));
    return { base: publique, version: travail, fiches, enAttente: Boolean(resultat.files?.length) };
  }

  async function publier(version) {
    try {
      return await fusionner(production, version, "Publication du site BVB");
    } catch (error) {
      if (error.status !== 409) throw error;
      throw new Error("Une fiche a changé sur le site pendant l’édition. Les fiches restent en attente. Un responsable doit résoudre le conflit.");
    }
  }

  async function lire(path, version = edition) {
    const fichier = await meta(path, version);
    if (!fichier?.sha) throw new Error("Cette fiche n’existe plus.");
    const contenu = fichier.content || (await requete(`/git/blobs/${fichier.sha}`)).content;
    return { sha: fichier.sha, data: decodeFiche(path, texteBlob(contenu)) };
  }

  async function media(path, type) {
    const fichier = await meta(path);
    if (!fichier?.sha) throw new Error("Ce fichier n’existe plus.");
    const contenu = fichier.content || (await requete(`/git/blobs/${fichier.sha}`)).content;
    const bytes = Uint8Array.from(atob(contenu), (lettre) => lettre.charCodeAt(0));
    return URL.createObjectURL(new Blob([bytes], { type }));
  }

  async function sauver({ path, sha, fiche, fichiers = [], titre, supprimer = false }) {
    const ajouts = [];
    for (const { chemin, fichier } of fichiers) {
      const blob = await requete("/git/blobs", {
        method: "POST", data: { content: await base64Fichier(fichier), encoding: "base64" },
      });
      ajouts.push({ path: chemin, mode: "100644", type: "blob", sha: blob.sha });
    }
    const modification = supprimer ? { sha: null } : { content: encodeFiche(path, fiche) };
    for (let tentative = 0; tentative < 2; tentative++) {
      const version = await tete(edition);
      const actuel = await meta(path, version);
      if ((actuel?.sha || null) !== (sha || null)) {
        throw new Error("Cette fiche a changé depuis son ouverture. Copiez votre saisie si nécessaire, puis rouvrez la fiche.");
      }
      const parent = await requete(`/git/commits/${version}`);
      const arbre = await requete("/git/trees", {
        method: "POST",
        data: { base_tree: parent.tree.sha, tree: [...ajouts, { path, mode: "100644", type: "blob", ...modification }] },
      });
      const commit = await requete("/git/commits", {
        method: "POST",
        data: { tree: arbre.sha, parents: [version], message: `${supprimer ? "Supprime" : "Enregistre"} : ${titre}` },
      });
      try {
        await requete(`/git/refs/${ref}`, { method: "PATCH", data: { sha: commit.sha, force: false } });
        const change = arbre.tree?.find((fichier) => fichier.path === path);
        return change?.sha || (supprimer ? null : (await meta(path, commit.sha))?.sha);
      } catch (error) {
        if (tentative || ![409, 422].includes(error.status)) throw error;
      }
    }
  }

  return {
    lister: async (folder) => (await meta(folder) || []).filter((entree) => entree.type === "file"),
    incluse: async (avant, apres) => {
      if (![avant, apres].every(v => /^[a-f0-9]{40}$/.test(v))) return false;
      const r = await requete(`/compare/${avant}...${apres}`);
      return r.status === "ahead" || r.status === "identical";
    },
    echecNetlify: async sha => {
      try {
        const r = await requete(`/commits/${sha}/status`);
        return r.statuses?.some(s => /netlify/i.test(s.context) && ["failure","error"].includes(s.state)) || false;
      } catch { return false; }
    },
    lire, media, sauver, preparer, changements, publier,
  };
}
