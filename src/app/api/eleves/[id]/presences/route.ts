import { prisma } from "@/lib/prisma";
import { getEdtActor } from "@/lib/enseignant-auth";
import { NextRequest, NextResponse } from "next/server";

type Ctx = { params: Promise<{ id: string }> };

const SELECT = {
  id: true,
  eleveId: true,
  classeId: true,
  enseignantId: true,
  sessionId: true,
  date: true,
  statut: true,
  remarque: true,
  classe: { select: { id: true, label: true } },
  enseignant: { select: { id: true, nom: true, prenom: true } },
} as const;

export async function GET(req: NextRequest, ctx: Ctx) {
  try {
    const actor = await getEdtActor();
    const { id } = await ctx.params;

    const sessionId = req.nextUrl.searchParams.get("sessionId") || undefined;
    const dateFrom = req.nextUrl.searchParams.get("dateFrom") || undefined;
    const dateTo = req.nextUrl.searchParams.get("dateTo") || undefined;

    const where: any = { eleveId: id };
    if (sessionId) where.sessionId = sessionId;
    if (dateFrom && dateTo) {
      where.date = { gte: new Date(dateFrom), lte: new Date(dateTo) };
    }

    const fiches = await prisma.fichePresence.findMany({
      where,
      select: SELECT,
      orderBy: { date: "asc" },
    });

    return NextResponse.json(fiches);
  } catch (error) {
    console.error("Erreur GET eleve presences:", error);
    return NextResponse.json(
      { error: "Erreur lors du chargement des présences." },
      { status: 500 },
    );
  }
}
