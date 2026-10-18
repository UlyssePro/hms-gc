import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth.actions";
import { normalizeRole } from "@/lib/role";

export const dynamic = "force-dynamic";

export async function GET(_req: NextRequest) {
  try {
    const token = _req.headers
      .get("cookie")
      ?.match(/auth_session=([^;]+)/)?.[1];
    const result = token ? await getCurrentUser(token) : null;

    if (!result) {
      return NextResponse.json({ error: "Non authentifié." }, { status: 401 });
    }

    const role = normalizeRole(result.user.role);
    if (role !== "eleve") {
      return NextResponse.json(
        { error: "Accès réservé aux élèves." },
        { status: 403 },
      );
    }

    const email = result.user.email;
    const eleveId = email.replace(/^eleve\./, "").split("@")[0].trim();
    const eleve = await prisma.eleve.findUnique({
      where: { id: eleveId },
      select: { id: true, classeId: true },
    });

    if (!eleve || !eleve.classeId) {
      return NextResponse.json({ horaires: [] });
    }

    const classe = await prisma.classe.findUnique({
      where: { id: eleve.classeId },
      select: { id: true, label: true, classeTypeId: true },
    });

    const where: Record<string, unknown> = {};
    if (classe?.classeTypeId) {
      where.classeTypeId = classe.classeTypeId;
    }

    const horaires = await prisma.horaire.findMany({
      where,
      orderBy: { position: "asc" },
      select: {
        id: true,
        saisonId: true,
        position: true,
        debut: true,
        fin: true,
        type: true,
        section: true,
      },
    });

    return NextResponse.json({ horaires });
  } catch (error) {
    console.error("Erreur GET /api/eleves/me/horaires :", error);
    return NextResponse.json(
      { error: "Erreur lors du chargement des horaires." },
      { status: 500 },
    );
  }
}
