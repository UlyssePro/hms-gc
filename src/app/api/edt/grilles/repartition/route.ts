import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const classeId = String(searchParams.get("classeId") ?? "").trim();
    const date = String(searchParams.get("date") ?? "").trim();

    if (!classeId || !date) {
      return NextResponse.json(
        { error: "classeId et date sont requis." },
        { status: 400 },
      );
    }

    const start = new Date(date);
    start.setHours(0, 0, 0, 0);
    const end = new Date(date);
    end.setHours(23, 59, 59, 999);

    const lignes = await prisma.grilleEmploiTemps.findMany({
      where: {
        classeId,
        date: { gte: start, lte: end },
      },
      orderBy: { position: "asc" },
      select: {
        id: true,
        jour: true,
        position: true,
        date: true,
        task: true,
        statut: true,
        enseignantId: true,
        matiereId: true,
        lieuId: true,
        horaireId: true,
        classeId: true,
        edtSemaineId: true,
        enseignant: { select: { id: true, nom: true, prenom: true } },
        matiere: { select: { id: true, label: true } },
        lieuEcole: { select: { id: true, label: true } },
        horaire: { select: { id: true, debut: true, fin: true, position: true } },
      },
    });

    return NextResponse.json({ lignes });
  } catch (error) {
    console.error("Erreur GET /api/edt/grilles/repartition :", error);
    return NextResponse.json(
      { error: "Erreur lors du chargement de la grille." },
      { status: 500 },
    );
  }
}
