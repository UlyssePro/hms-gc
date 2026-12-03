import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getEdtActor } from "@/lib/enseignant-auth";

export async function PATCH(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const actor = await getEdtActor();
    if (!actor || actor.role !== "prof" || !actor.enseignantId) {
      return NextResponse.json({ error: "Accès non autorisé." }, { status: 403 });
    }
    const { id } = await params;
    const evaluation = await prisma.evaluation.updateMany({
      where: { id, enseignantId: actor.enseignantId, statut: "ACTIVE" },
      data: { statut: "COMPLETED", endedAt: new Date() },
    });
    if (evaluation.count === 0) {
      return NextResponse.json(
        { error: "Évaluation introuvable ou déjà terminée." },
        { status: 404 },
      );
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Erreur PATCH /api/enseignant/evaluations/[id] :", error);
    return NextResponse.json(
      { error: "Erreur lors de l'arrêt de l'évaluation." },
      { status: 500 },
    );
  }
}

export async function DELETE(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const actor = await getEdtActor();
    if (!actor || actor.role !== "prof" || !actor.enseignantId) {
      return NextResponse.json({ error: "Accès non autorisé." }, { status: 403 });
    }

    const { id } = await params;
    const evaluation = await prisma.evaluation.deleteMany({
      where: {
        id,
        enseignantId: actor.enseignantId,
        statut: "COMPLETED",
      },
    });
    if (evaluation.count === 0) {
      const existing = await prisma.evaluation.findFirst({
        where: { id, enseignantId: actor.enseignantId },
        select: { id: true },
      });
      return NextResponse.json(
        {
          error: existing
            ? "Seules les évaluations terminées peuvent être supprimées."
            : "Évaluation introuvable.",
        },
        { status: existing ? 409 : 404 },
      );
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Erreur DELETE /api/enseignant/evaluations/[id] :", error);
    return NextResponse.json(
      { error: "Erreur lors de la suppression de l'évaluation." },
      { status: 500 },
    );
  }
}
