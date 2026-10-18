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

type Context = { params: Promise<{ id: string }> };

async function requireAdmin() {
  const token = (await cookies()).get("auth_session")?.value;
  const result = await getCurrentUser(token);
  if (!result || normalizeRole(result.user.role) !== "admin") return null;
  return result;
}

export async function PATCH(req: NextRequest, ctx: Context) {
  const admin = await requireAdmin();
  if (!admin) {
    return NextResponse.json({ error: "Accès réservé aux administrateurs." }, { status: 403 });
  }

  try {
    const { id } = await ctx.params;
    const existing = await prisma.user.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Utilisateur introuvable." }, { status: 404 });
    }

    const body = await req.json();
    const name = body.name === undefined ? undefined : String(body.name).trim();
    const email =
      body.email === undefined ? undefined : String(body.email).trim().toLowerCase();
    const role = body.role === undefined ? undefined : String(body.role).trim().toLowerCase();
    const status =
      body.status === undefined ? undefined : String(body.status).trim().toUpperCase();
    const password = body.password === undefined ? "" : String(body.password);

    if (name !== undefined && !name) {
      return NextResponse.json({ error: "Le nom est requis." }, { status: 400 });
    }
    if (email !== undefined && !email) {
      return NextResponse.json({ error: "L'adresse e-mail est requise." }, { status: 400 });
    }
    if (role !== undefined && !["admin", "prof", "eleve"].includes(role)) {
      return NextResponse.json({ error: "Rôle invalide." }, { status: 400 });
    }
    if (status !== undefined && !["ACTIVE", "INACTIVE", "SUSPENDED"].includes(status)) {
      return NextResponse.json({ error: "Statut invalide." }, { status: 400 });
    }
    if (password !== undefined && password !== "") {
      const pwErrors = validatePassword(password);
      if (pwErrors.length) {
        return NextResponse.json(
          { error: "Mot de passe trop faible", details: pwErrors },
          { status: 400 },
        );
      }
    }

    const user = await prisma.user.update({
      where: { id },
      data: {
        ...(name !== undefined && { name }),
        ...(email !== undefined && { email }),
        ...(role !== undefined && { role }),
        ...(status !== undefined && { status }),
        ...(body.photo !== undefined && { photo: String(body.photo).trim() }),
        ...(body.genre !== undefined && {
          genre: body.genre === "f" || body.genre === "m" ? body.genre : null,
        }),
        ...(password && { password: await bcryptjs.hash(password, 12) }),
      },
      select: USER_SELECT,
    });
    return NextResponse.json(user);
  } catch (error) {
    if ((error as { code?: string }).code === "P2002") {
      return NextResponse.json({ error: "Cette adresse e-mail existe déjà." }, { status: 409 });
    }
    console.error("Erreur PATCH user:", error);
    return NextResponse.json(
      { error: "Erreur lors de la mise à jour de l'utilisateur." },
      { status: 500 },
    );
  }
}

export async function DELETE(_req: NextRequest, ctx: Context) {
  const admin = await requireAdmin();
  if (!admin) {
    return NextResponse.json({ error: "Accès réservé aux administrateurs." }, { status: 403 });
  }

  try {
    const { id } = await ctx.params;
    if (id === admin.user.id) {
      return NextResponse.json(
        { error: "Vous ne pouvez pas supprimer votre propre compte." },
        { status: 400 },
      );
    }

    const existing = await prisma.user.findUnique({ where: { id }, select: { id: true } });
    if (!existing) {
      return NextResponse.json({ error: "Utilisateur introuvable." }, { status: 404 });
    }

    await prisma.$transaction([
      prisma.authSession.deleteMany({ where: { userId: id } }),
      prisma.user.delete({ where: { id } }),
    ]);
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Erreur DELETE user:", error);
    return NextResponse.json(
      { error: "Erreur lors de la suppression de l'utilisateur." },
      { status: 500 },
    );
  }
}
