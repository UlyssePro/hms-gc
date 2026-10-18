import { NextRequest, NextResponse } from "next/server";
import {
  mkdir,
  readdir,
  rename,
  rm,
  stat,
  writeFile,
} from "fs/promises";
import { basename, extname, isAbsolute, join, relative } from "path";
import { getEdtActor } from "@/lib/enseignant-auth";

export const dynamic = "force-dynamic";

const VIDEO_EXTS = new Set([".mp4", ".webm", ".ogg", ".mov"]);
const IMAGE_EXTS = new Set([".jpg", ".jpeg", ".png", ".gif", ".webp"]);

export type MediaItemType = "image" | "video";

export type MediaItem = {
  src: string;
  title: string;
  type: MediaItemType;
};

export type Category = {
  name: string;
  items: MediaItem[];
};

/** Parsing des images : 001-Catégorie-Titre_avec_espaces.jpg */
function parseImageFilename(filename: string): { category: string; title: string } | null {
  const lower = filename.toLowerCase();
  if (!IMAGE_EXTS.has(`.${lower.split(".").pop()}`)) return null;
  const withoutExt = filename.slice(0, filename.lastIndexOf("."));
  const firstDash = withoutExt.indexOf("-");
  if (firstDash === -1) return null;
  const afterNumber = withoutExt.slice(firstDash + 1);
  const secondDash = afterNumber.indexOf("-");
  if (secondDash === -1) return null;
  const category = afterNumber.slice(0, secondDash);
  const title = afterNumber.slice(secondDash + 1).replace(/_/g, " ");
  return { category, title };
}

/** Parsing des vidéos : dossier = catégorie, nom de fichier (sans ext) = titre */
function parseVideoFilename(filename: string): string | null {
  const ext = `.${filename.toLowerCase().split(".").pop()}`;
  if (!VIDEO_EXTS.has(ext)) return null;
  return filename.slice(0, filename.lastIndexOf(".")).replace(/[_-]/g, " ");
}

async function loadImages(): Promise<Category[]> {
  const dir = join(process.cwd(), "public", "uploads", "images-lecon");
  try {
    const files = await readdir(dir);
    const categories = new Map<string, MediaItem[]>();
    for (const file of files) {
      const parsed = parseImageFilename(file);
      if (!parsed) continue;
      const { category, title } = parsed;
      if (!categories.has(category)) categories.set(category, []);
      categories.get(category)!.push({ src: `/uploads/images-lecon/${file}`, title, type: "image" });
    }
    return Array.from(categories.entries())
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([name, items]) => ({ name, items: items.sort((a, b) => a.title.localeCompare(b.title)) }));
  } catch {
    return [];
  }
}

async function loadVideos(): Promise<Category[]> {
  const baseDir = join(process.cwd(), "public", "uploads", "medias");
  try {
    const entries = await readdir(baseDir, { withFileTypes: true });
    const categories: Category[] = [];

    for (const entry of entries) {
      if (entry.isDirectory()) {
        // Sous-dossiers = catégories
        const catDir = join(baseDir, entry.name);
        const files = await readdir(catDir);
        const items: MediaItem[] = [];
        for (const file of files) {
          const title = parseVideoFilename(file);
          if (!title) continue;
          items.push({ src: `/uploads/medias/${entry.name}/${file}`, title, type: "video" });
        }
        if (items.length > 0) {
          categories.push({ name: entry.name, items: items.sort((a, b) => a.title.localeCompare(b.title)) });
        }
      } else if (entry.isFile()) {
        // Vidéos directement à la racine → catégorie "Général"
        const title = parseVideoFilename(entry.name);
        if (!title) continue;
        let cat = categories.find((c) => c.name === "Général");
        if (!cat) { cat = { name: "Général", items: [] }; categories.push(cat); }
        cat.items.push({ src: `/uploads/medias/${entry.name}`, title, type: "video" });
      }
    }

    return categories.sort((a, b) => a.name.localeCompare(b.name));
  } catch {
    return [];
  }
}

export async function GET(_req: NextRequest) {
  try {
    const [imageCategories, videoCategories] = await Promise.all([loadImages(), loadVideos()]);
    return NextResponse.json({ categories: imageCategories, videoCategories });
  } catch (error) {
    console.error("Erreur GET /api/mediatheque :", error);
    return NextResponse.json(
      { error: "Erreur lors du chargement de la médiathèque." },
      { status: 500 },
    );
  }
}

// ---------------------------------------------------------------------------
// POST /api/mediatheque — ajout d'un média par l'enseignant.
// Images : public/uploads/images-lecon/{ordre}-{Categorie}-{Titre}.{ext}
// Vidéos : public/uploads/medias/{Categorie}/{Titre}.{ext} (racine = Général)
// ---------------------------------------------------------------------------
const IMAGE_MIME = new Set([
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/gif",
  "image/webp",
]);
const VIDEO_MIME = new Set([
  "video/mp4",
  "video/webm",
  "video/ogg",
  "video/quicktime",
]);
const MAX_IMAGE_SIZE = 10 * 1024 * 1024; // 10 Mo
const MAX_VIDEO_SIZE = 200 * 1024 * 1024; // 200 Mo

function nettoyer(valeur: string): string {
  return valeur.replace(/[\\/:*?"<>|\n\r\t]/g, "").trim();
}

function titreEnNom(titre: string): string {
  return nettoyer(titre).replace(/[\s-]+/g, "_");
}

function categorieEnNom(categorie: string): string {
  return nettoyer(categorie).replace(/-+/g, " ");
}

async function prochainOrdre(dir: string): Promise<number> {
  try {
    const fichiers = await readdir(dir);
    let max = 0;
    for (const fichier of fichiers) {
      const m = /^(\d+)-/.exec(fichier);
      if (m) {
        max = Math.max(max, Number.parseInt(m[1], 10));
      }
    }
    return max + 1;
  } catch {
    return 1;
  }
}

export async function POST(req: NextRequest) {
  try {
    const actor = await getEdtActor();
    if (!actor || actor.role !== "prof") {
      return NextResponse.json({ error: "Accès non autorisé." }, { status: 403 });
    }

    const form = await req.formData();
    const file = form.get("file");
    const categorie = categorieEnNom(String(form.get("categorie") ?? ""));
    const titre = titreEnNom(String(form.get("titre") ?? ""));

    if (!(file instanceof File) || file.size === 0) {
      return NextResponse.json({ error: "Aucun fichier reçu." }, { status: 400 });
    }

    const ext = extname(file.name).toLowerCase();
    const isImage =
      IMAGE_EXTS.has(ext) && (!file.type || IMAGE_MIME.has(file.type));
    const isVideo =
      VIDEO_EXTS.has(ext) && (!file.type || VIDEO_MIME.has(file.type));

    if (!isImage && !isVideo) {
      return NextResponse.json(
        {
          error:
            "Type non supporté. Images : JPG, PNG, GIF, WEBP. Vidéos : MP4, WEBM, OGG, MOV.",
        },
        { status: 400 },
      );
    }

    const maxSize = isImage ? MAX_IMAGE_SIZE : MAX_VIDEO_SIZE;
    if (file.size > maxSize) {
      return NextResponse.json(
        {
          error: `Fichier trop volumineux (max ${Math.round(maxSize / 1024 / 1024)} Mo).`,
        },
        { status: 400 },
      );
    }

    const nomTitre =
      titre ||
      titreEnNom(file.name.slice(0, file.name.lastIndexOf(".")));
    if (!nomTitre) {
      return NextResponse.json(
        { error: "Le titre est requis." },
        { status: 400 },
      );
    }

    let src: string;
    let categoryName: string;

    if (isImage) {
      if (!categorie) {
        return NextResponse.json(
          { error: "La catégorie est requise pour une image." },
          { status: 400 },
        );
      }
      const dir = join(process.cwd(), "public", "uploads", "images-lecon");
      await mkdir(dir, { recursive: true });
      const ordre = await prochainOrdre(dir);
      const nom = `${ordre}-${categorie}-${nomTitre}${ext}`;
      const bytes = await file.arrayBuffer();
      await writeFile(join(dir, nom), Buffer.from(bytes));
      src = `/uploads/images-lecon/${nom}`;
      categoryName = categorie;
    } else {
      const baseDir = join(process.cwd(), "public", "uploads", "medias");
      const categorieEffective = categorie === "Général" ? "" : categorie;
      const dir = categorieEffective
        ? join(baseDir, categorieEffective)
        : baseDir;
      await mkdir(dir, { recursive: true });
      const nom = `${nomTitre}${ext}`;
      const bytes = await file.arrayBuffer();
      await writeFile(join(dir, nom), Buffer.from(bytes));
      src = categorieEffective
        ? `/uploads/medias/${categorieEffective}/${nom}`
        : `/uploads/medias/${nom}`;
      categoryName = categorieEffective || "Général";
    }

    return NextResponse.json(
      {
        src,
        title: nomTitre.replace(/_/g, " "),
        type: isImage ? "image" : "video",
        category: categoryName,
      },
      { status: 201 },
    );
  } catch (error) {
    console.error("Erreur POST /api/mediatheque :", error);
    return NextResponse.json(
      { error: "Erreur lors de l'ajout du média." },
      { status: 500 },
    );
  }
}

/** Convertit un src public en chemin disque, en interdisant le traversal. */
function srcVersChemin(src: string): string | null {
  if (
    !src.startsWith("/uploads/images-lecon/") &&
    !src.startsWith("/uploads/medias/")
  ) {
    return null;
  }
  const rel = src.slice("/uploads/".length);
  if (rel.includes("..") || isAbsolute(rel)) {
    return null;
  }
  const base = join(process.cwd(), "public", "uploads");
  const chemin = join(base, rel);
  const verif = relative(base, chemin);
  if (verif.startsWith("..") || isAbsolute(verif)) {
    return null;
  }
  return chemin;
}

// ---------------------------------------------------------------------------
// PATCH /api/mediatheque — renommer / déplacer un média (change le titre et/ou
// la catégorie). Le fichier est renommé sur disque selon la convention.
// ---------------------------------------------------------------------------
export async function PATCH(req: NextRequest) {
  try {
    const actor = await getEdtActor();
    if (!actor || actor.role !== "prof") {
      return NextResponse.json({ error: "Accès non autorisé." }, { status: 403 });
    }

    const body = (await req.json()) as {
      src?: string;
      categorie?: string;
      titre?: string;
    };
    if (!body.src) {
      return NextResponse.json({ error: "Média requis." }, { status: 400 });
    }

    const chemin = srcVersChemin(body.src);
    if (!chemin) {
      return NextResponse.json({ error: "Média invalide." }, { status: 400 });
    }

    const categorie = categorieEnNom(String(body.categorie ?? ""));
    const titre = titreEnNom(String(body.titre ?? ""));
    if (!titre) {
      return NextResponse.json(
        { error: "Le titre est requis." },
        { status: 400 },
      );
    }

    const ext = extname(chemin).toLowerCase();
    const isImage = IMAGE_EXTS.has(ext);
    const base = join(process.cwd(), "public", "uploads");

    let nouveauSrc: string;
    let categoryName: string;

    if (isImage) {
      if (!categorie) {
        return NextResponse.json(
          { error: "La catégorie est requise pour une image." },
          { status: 400 },
        );
      }
      const nomActuel = basename(chemin);
      const m = /^(\d+)-/.exec(nomActuel);
      const ordre = m
        ? m[1]
        : String(await prochainOrdre(join(base, "images-lecon")));
      const nom = `${ordre}-${categorie}-${titre}${ext}`;
      const dest = join(base, "images-lecon", nom);
      await rm(dest, { force: true });
      await rename(chemin, dest);
      nouveauSrc = `/uploads/images-lecon/${nom}`;
      categoryName = categorie;
    } else {
      const categorieEffective = categorie === "Général" ? "" : categorie;
      const dir = categorieEffective
        ? join(base, "medias", categorieEffective)
        : join(base, "medias");
      await mkdir(dir, { recursive: true });
      const nom = `${titre}${ext}`;
      const dest = join(dir, nom);
      await rm(dest, { force: true });
      await rename(chemin, dest);
      nouveauSrc = categorieEffective
        ? `/uploads/medias/${categorieEffective}/${nom}`
        : `/uploads/medias/${nom}`;
      categoryName = categorieEffective || "Général";
    }

    return NextResponse.json({
      src: nouveauSrc,
      title: titre.replace(/_/g, " "),
      type: isImage ? "image" : "video",
      category: categoryName,
    });
  } catch (error) {
    console.error("Erreur PATCH /api/mediatheque :", error);
    return NextResponse.json(
      { error: "Erreur lors de la mise à jour." },
      { status: 500 },
    );
  }
}

// ---------------------------------------------------------------------------
// DELETE /api/mediatheque — supprime le fichier du disque.
// ---------------------------------------------------------------------------
export async function DELETE(req: NextRequest) {
  try {
    const actor = await getEdtActor();
    if (!actor || actor.role !== "prof") {
      return NextResponse.json({ error: "Accès non autorisé." }, { status: 403 });
    }

    const body = (await req.json()) as { src?: string };
    if (!body.src) {
      return NextResponse.json({ error: "Média requis." }, { status: 400 });
    }

    const chemin = srcVersChemin(body.src);
    if (!chemin) {
      return NextResponse.json({ error: "Média invalide." }, { status: 400 });
    }

    await rm(chemin, { force: true });
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Erreur DELETE /api/mediatheque :", error);
    return NextResponse.json(
      { error: "Erreur lors de la suppression." },
      { status: 500 },
    );
  }
}
