import { NextRequest, NextResponse } from "next/server";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

export const runtime = "nodejs";

const ALLOWED = [
  "image/png",
  "image/jpeg",
  "image/jpg",
  "image/webp",
  "image/gif",
];
const MAX_SIZE = 5 * 1024 * 1024; // 5 Mo

function extFrom(name: string, type: string): string {
  const e = path.extname(name).toLowerCase();
  if ([".png", ".jpg", ".jpeg", ".webp", ".gif"].includes(e)) return e;
  if (type === "image/png") return ".png";
  if (type === "image/webp") return ".webp";
  if (type === "image/gif") return ".gif";
  return ".jpg";
}

// Upload de la photo d'un élève → renvoie l'URL publique
export async function POST(req: NextRequest) {
  try {
    const form = await req.formData();
    const file = form.get("file");

    if (
      !file ||
      typeof file === "string" ||
      typeof (file as File).arrayBuffer !== "function"
    ) {
      return NextResponse.json(
        { error: "Aucun fichier reçu." },
        { status: 400 },
      );
    }

    const f = file as File;
    if (!ALLOWED.includes(f.type)) {
      return NextResponse.json(
        { error: "Type non autorisé (PNG, JPG, WEBP, GIF uniquement)." },
        { status: 400 },
      );
    }
    if (f.size > MAX_SIZE) {
      return NextResponse.json(
        { error: "Fichier trop volumineux (max 5 Mo)." },
        { status: 400 },
      );
    }

    const ext = extFrom(f.name, f.type);
    const name = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}${ext}`;
    const dir = path.join(process.cwd(), "public", "uploads", "eleves");
    await mkdir(dir, { recursive: true });

    const bytes = await f.arrayBuffer();
    await writeFile(path.join(dir, name), Buffer.from(bytes));

    return NextResponse.json(
      { url: `/uploads/eleves/${name}` },
      { status: 201 },
    );
  } catch (error) {
    console.error("Upload eleve error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}
