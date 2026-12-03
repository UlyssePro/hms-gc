import { NextResponse } from "next/server";
import { getEdtActor } from "@/lib/enseignant-auth";
import { prisma } from "@/lib/prisma";

type RouteContext = {
  params: Promise<{ id: string; submissionId: string }>;
};

export async function DELETE(_req: Request, { params }: RouteContext) {
  try {
    const actor = await getEdtActor();
    if (!actor || actor.role !== "prof" || !actor.enseignantId) {
      return NextResponse.json({ error: "Accès non autorisé." }, { status: 403 });
    }

    const { id, submissionId } = await params;
    const evaluation = await prisma.evaluation.findFirst({
      where: { id, enseignantId: actor.enseignantId },
      select: { id: true },
    });
    if (!evaluation) {
      return NextResponse.json(
        { error: "Évaluation introuvable." },
        { status: 404 },
      );
    }

    const submission = await prisma.evaluationSubmission.deleteMany({
      where: { id: submissionId, evaluationId: evaluation.id },
    });
    if (submission.count === 0) {
      return NextResponse.json(
        { error: "Réponse d’élève introuvable." },
        { status: 404 },
      );
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error(
      "Erreur DELETE /api/enseignant/evaluations/[id]/soumissions/[submissionId] :",
      error,
    );
    return NextResponse.json(
      { error: "Erreur lors de la suppression de la réponse de l’élève." },
      { status: 500 },
    );
  }
}
