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

function rateLimitKey(
  request: Request,
  role: string,
  identifier?: string,
): string {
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
      const emailCompte = `eleve.${eleveId}@hms-gc.local`;
      user = await prisma.user.findUnique({
        where: { email: emailCompte },
        select: {
          id: true,
          email: true,
          name: true,
          password: true,
          role: true,
          photo: true,
          genre: true,
          status: true,
          sessionId: true,
        },
      });
      if (!user) {
        // Créer automatiquement le compte utilisateur de l'élève s'il manque
        const created = await prisma.user.create({
          data: {
            name: `${eleve.firstname} ${eleve.lastname}`.trim(),
            email: emailCompte,
            password: await bcryptjs.hash(eleveId, 12),
            role: "eleve",
            status: "ACTIVE",
            photo: "",
            genre: null,
            sessionId: sessionId || null,
          },
          select: {
            id: true,
            email: true,
            name: true,
            password: true,
            role: true,
            photo: true,
            genre: true,
            status: true,
            sessionId: true,
          },
        });
        user = created;
      }
  } else {
    // Login as admin or prof: check nom (name) and password
    const nomTrimmed = typeof nom === "string" ? nom.trim() : "";
    if (!nomTrimmed || !password) {
      return NextResponse.json(
        { error: "Nom and password are required" },
        { status: 400 },
      );
    }
    user = await prisma.user.findFirst({
      where: { name: nomTrimmed },
    });
    if (!user) {
      const targetRole = role === "admin" ? "admin" : "prof";
      const candidates = await prisma.user.findMany({
        where: { role: targetRole },
      });
      user =
        candidates.find(
          (u) => u.name.trim().toLowerCase() === nomTrimmed.toLowerCase(),
        ) ?? null;
    }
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
    const normalizedRole = normalizeRole(user.role);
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
