import { NextRequest, NextResponse } from "next/server";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { cookies } from "next/headers";

import { getCurrentUser } from "@/lib/auth.actions";
import { normalizeRole } from "@/lib/role";
export const runtime = "nodejs";

const ALLOWED = [
  "image/png",
  "image/jpeg",
  "image/jpg",
  "image/webp",
  "image/gif",
];
const MAX_SIZE = 5 * 1024 * 1024;

export async function POST(req: NextRequest) {
  try {
    const token = (await cookies()).get("auth_session")?.value;
    const current = await getCurrentUser(token);
    if (!current || normalizeRole(current.user.role) !== "admin") {
      return NextResponse.json(
        { error: "Accès réservé aux administrateurs." },
        { status: 403 },
      );
    }

    const form = await req.formData();
    const file = form.get("file");

    if (!(file instanceof File)) {
      return NextResponse.json({ error: "Aucun fichier reçu." }, { status: 400 });
    }
    if (!ALLOWED.includes(file.type)) {
      return NextResponse.json(
        { error: "Type non supporté. Utilisez PNG, JPG, WEBP ou GIF." },
        { status: 400 },
      );
    }
    if (file.size > MAX_SIZE) {
      return NextResponse.json(
        { error: "Fichier trop volumineux (max 5 Mo)." },
        { status: 400 },
      );
    }

    const ext = path.extname(file.name).toLowerCase() || ".png";
    const name = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}${ext}`;
    const dir = path.join(process.cwd(), "public", "uploads", "users");
    await mkdir(dir, { recursive: true });
    await writeFile(
      path.join(dir, name),
      Buffer.from(await file.arrayBuffer()),
    );

    return NextResponse.json({ url: `/uploads/users/${name}` }, { status: 201 });
  } catch (error) {
    console.error("Erreur upload photo utilisateur:", error);
    return NextResponse.json(
      { error: "Erreur lors de l'upload de la photo." },
      { status: 500 },
    );
  }
}
