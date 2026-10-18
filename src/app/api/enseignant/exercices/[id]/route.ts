import { prisma } from "@/lib/prisma";
import { getEdtActor } from "@/lib/enseignant-auth";
import { NextRequest, NextResponse } from "next/server";
import { periodeDeDate } from "@/lib/calendrier";
import { calendrierEtSemaineCourante } from "@/lib/repartition-queries";

export const dynamic = "force-dynamic";

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const actor = await getEdtActor();
    if (!actor || actor.role !== "prof") {
      return NextResponse.json({ error: "Accès non autorisé." }, { status: 403 });
    }

    const { id } = await params;
    const body = (await req.json()) as { date?: string };
    if (!body.date) {
      return NextResponse.json({ error: "Date requise." }, { status: 400 });
    }

    const exercice = await prisma.exercice.findUnique({
      where: { id },
      select: { id: true },
    });
    if (!exercice) {
      return NextResponse.json({ error: "Exercice introuvable." }, { status: 404 });
    }

    // La période est déduite de la nouvelle date (cohérent avec les examens)
    const nouvelleDate = new Date(body.date);
    const { calendrier } = await calendrierEtSemaineCourante();
    const periode = periodeDeDate(nouvelleDate, calendrier);

    const updated = await prisma.exercice.update({
      where: { id },
      data: { date: nouvelleDate, periode },
      select: { id: true, date: true, periode: true },
    });

    return NextResponse.json({
      id: updated.id,
      date: updated.date ? updated.date.toISOString().slice(0, 10) : null,
      periode: updated.periode,
    });
  } catch (error) {
    console.error("Erreur PATCH /api/enseignant/exercices/[id] :", error);
    return NextResponse.json({ error: "Erreur lors de la mise à jour." }, { status: 500 });
  }
}
