import { prisma } from "@/lib/prisma";
import { NextResponse } from "next/server";
import { createSession, signOutAllForUser } from "@/lib/auth.actions";
import { cookies } from "next/headers";
import bcryptjs from "bcryptjs";
import { normalizeRole } from "@/lib/role";
import { rateLimit } from "@/lib/rate-limit";

function getIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0]?.trim() || "unknown";
  const real = request.headers.get("x-real-ip");
  if (real) return real.trim();
  return "unknown";
}

function rateLimitKey(request: Request, role: string, identifier?: string): string {
  const ip = getIp(request);
  const id = (identifier ?? "").trim().toLowerCase();
  return `login:${ip}:${role}:${id}`;
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { role, nom, password, eleveId, sessionId } = body;

    // Protection contre les attaques par force brute (par compte visé).
    const identifier = role === "eleve" ? eleveId : nom;
    const limit = rateLimit(rateLimitKey(request, role ?? "", identifier));
    if (!limit.allowed) {
      return NextResponse.json(
        {
          error:
            "Trop de tentatives de connexion. Veuillez réessayer plus tard.",
        },
        { status: 429 },
      );
    }

    let user = null;

    if (role === "eleve") {
      if (!eleveId) {
        return NextResponse.json(
          { error: "Eleve ID is required" },
          { status: 400 },
        );
      }
      const eleve = await prisma.eleve.findUnique({
        where: { id: eleveId },
        select: { firstname: true, lastname: true },
      });
      if (!eleve) {
        return NextResponse.json(
          { error: "Élève introuvable." },
          { status: 401 },
        );
      }
      const nomEleve = `${eleve.firstname} ${eleve.lastname}`
        .trim()
        .toLowerCase();
      const utilisateurs = await prisma.user.findMany({
        select: { id: true, email: true, name: true, password: true, role: true, photo: true, genre: true, status: true, sessionId: true },
      });
      const comptes = utilisateurs.filter(
        (candidate) =>
          normalizeRole(candidate.role) === "eleve" &&
          candidate.name.trim().toLowerCase() === nomEleve,
      );
      if (comptes.length !== 1) {
        return NextResponse.json(
          { error: "Le compte utilisateur de cet élève n'est pas configuré ou est ambigu." },
          { status: 409 },
        );
      }
      user = comptes[0];
    } else {
      // Login as admin or prof: check nom (name) and password
      if (!nom || !password) {
        return NextResponse.json(
          { error: "Nom and password are required" },
          { status: 400 },
        );
      }
      user = await prisma.user.findFirst({
        where: { name: nom },
      });
      if (!user) {
        return NextResponse.json(
          { error: "Invalid credentials" },
          { status: 401 },
        );
      }
      const passwordMatch = await bcryptjs.compare(password, user.password);
      if (!passwordMatch) {
        return NextResponse.json(
          { error: "Invalid credentials" },
          { status: 401 },
        );
      }
      // Optionally check that the role matches expected (admin/prof)
      const normalizedRole = (await import("@/lib/role")).normalizeRole(
        user.role,
      );
      if (role !== normalizedRole) {
        return NextResponse.json(
          { error: "Role does not match" },
          { status: 401 },
        );
      }
    }

    // Rotation de session : invalider les sessions actives précédentes
    // pour ce compte (une session valide à la fois, limite le vol de session).
    await signOutAllForUser(user.id);

    // Create session
    const token = await createSession(user.id);

    // Persist the selected school session on the user (server-side)
    if (sessionId) {
      await prisma.user.update({
        where: { id: user.id },
        data: { sessionId },
      });
    }

    // Set cookie
    const cookieStore = await cookies();
    cookieStore.set("auth_session", token, {
      httpOnly: true,
      path: "/",
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      maxAge: 60 * 60 * 24 * 7, // 7 days
    });

    // Return user without password
    const { password: _, ...userWithoutPassword } = user;
    return NextResponse.json({
      user: sessionId
        ? { ...userWithoutPassword, sessionId }
        : userWithoutPassword,
    });
  } catch (error) {
    console.error("Login error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}
