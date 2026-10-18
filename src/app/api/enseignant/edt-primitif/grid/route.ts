import { prisma } from "@/lib/prisma";
import { getEdtActor } from "@/lib/enseignant-auth";
import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const actor = await getEdtActor();
    if (!actor || actor.role !== "prof") {
      return NextResponse.json({ error: "Accès non autorisé." }, { status: 403 });
    }

    const { searchParams } = new URL(req.url);
    const rawSemaineId = searchParams.get("edtSemaineId");
    const classeIdFilter = searchParams.get("classeId") || undefined;

    let semaineId = rawSemaineId;

    if (!semaineId || semaineId === "reference") {
      const session = await prisma.session.findFirst({
        where: { isCurrent: true },
        orderBy: { label: "asc" },
        select: { id: true },
      });
      const semaines = await prisma.edtSemaine.findMany({
        where: { sessionId: session?.id ?? "" },
        select: { id: true, reference: true },
      });
      const reference = semaines.find((s) => s.reference) ?? semaines[0];
      semaineId = reference?.id ?? null;
    }

    if (!semaineId) {
      return NextResponse.json({ grid: [] });
    }

    const where: any = {
      edtSemaineId: semaineId,
      enseignantId: actor.enseignantId ?? undefined,
    };
    if (classeIdFilter) {
      where.classeId = classeIdFilter;
    }

    const items = await prisma.edtPrimitif.findMany({
      where,
      select: {
        id: true,
        jour: true,
        position: true,
        classeId: true,
        classe: { select: { id: true, label: true } },
        matiereId: true,
        matiere: { select: { id: true, label: true } },
        lieuId: true,
        lieuEcole: { select: { id: true, label: true } },
        horaire: { select: { id: true, debut: true, fin: true, position: true } },
      },
      orderBy: { position: "asc" },
    });

    const grid = items.map((item) => ({
      id: item.id,
      jour: item.jour,
      position: item.position,
      classeId: item.classeId,
      classeLabel: item.classe?.label ?? null,
      matiereId: item.matiereId,
      matiereLabel: item.matiere?.label ?? null,
      lieuId: item.lieuId,
      lieuLabel: item.lieuEcole?.label ?? null,
      horaire: item.horaire
        ? {
            id: item.horaire.id,
            debut: item.horaire.debut,
            fin: item.horaire.fin,
            position: item.horaire.position,
          }
        : null,
    }));

    return NextResponse.json({ grid, semaineId });
  } catch (error) {
    console.error("Erreur GET /api/enseignant/edt-primitif/grid :", error);
    return NextResponse.json({ error: "Erreur lors du chargement de la grille EDT." }, { status: 500 });
  }
}
