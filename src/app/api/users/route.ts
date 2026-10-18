import { cookies } from "next/headers";
import { NextRequest, NextResponse } from "next/server";
import bcryptjs from "bcryptjs";

import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth.actions";
import { normalizeRole } from "@/lib/role";
import { validatePassword } from "@/lib/password-policy";

const USER_SELECT = {
  id: true,
  email: true,
  name: true,
  role: true,
  photo: true,
  genre: true,
  status: true,
  sessionId: true,
  createdAt: true,
} as const;

async function requireAdmin() {
  const token = (await cookies()).get("auth_session")?.value;
  const result = await getCurrentUser(token);
  if (!result || normalizeRole(result.user.role) !== "admin") return null;
  return result;
}

export async function GET() {
  if (!(await requireAdmin())) {
    return NextResponse.json({ error: "Accès réservé aux administrateurs." }, { status: 403 });
  }

  const users = await prisma.user.findMany({
    select: USER_SELECT,
    orderBy: { createdAt: "asc" },
  });
  return NextResponse.json(users);
}

export async function POST(req: NextRequest) {
  if (!(await requireAdmin())) {
    return NextResponse.json({ error: "Accès réservé aux administrateurs." }, { status: 403 });
  }

  try {
    const body = await req.json();
    const name = String(body.name ?? "").trim();
    const email = String(body.email ?? "").trim().toLowerCase();
    const password = String(body.password ?? "");
    const role = String(body.role ?? "eleve").trim().toLowerCase();
    const status = String(body.status ?? "ACTIVE").trim().toUpperCase();

    if (!name || !email || !password) {
      return NextResponse.json(
        { error: "Le nom, l'adresse e-mail et le mot de passe sont requis." },
        { status: 400 },
      );
    }
    const pwErrors = validatePassword(password);
    if (pwErrors.length) {
      return NextResponse.json(
        { error: "Mot de passe trop faible", details: pwErrors },
        { status: 400 },
      );
    }
    if (!["admin", "prof", "eleve"].includes(role)) {
      return NextResponse.json({ error: "Rôle invalide." }, { status: 400 });
    }
    if (!["ACTIVE", "INACTIVE", "SUSPENDED"].includes(status)) {
      return NextResponse.json({ error: "Statut invalide." }, { status: 400 });
    }
    const user = await prisma.user.create({
      data: {
        name,
        email,
        password: await bcryptjs.hash(password, 12),
        role,
        status,
        genre: body.genre === "f" || body.genre === "m" ? body.genre : null,
        photo: String(body.photo ?? "").trim(),
      },
      select: USER_SELECT,
    });
    return NextResponse.json(user, { status: 201 });
  } catch (error) {
    if ((error as { code?: string }).code === "P2002") {
      return NextResponse.json({ error: "Cette adresse e-mail existe déjà." }, { status: 409 });
    }
    console.error("Erreur POST users:", error);
    return NextResponse.json(
      { error: "Erreur lors de la création de l'utilisateur." },
      { status: 500 },
    );
  }
}
