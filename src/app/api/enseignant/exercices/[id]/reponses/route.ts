import { prisma } from "@/lib/prisma";
import { getEdtActor } from "@/lib/enseignant-auth";
import { similarite, mentionPour } from "@/lib/notation-exercice";
import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const actor = await getEdtActor();
    if (!actor || actor.role !== "prof") {
      return NextResponse.json(
        { error: "Accès non autorisé." },
        { status: 403 },
      );
    }

    const { id } = await params;

    const exercice = await prisma.exercice.findUnique({
      where: { id },
      select: { id: true, titre: true, reponse: true },
    });
    if (!exercice) {
      return NextResponse.json(
        { error: "Exercice introuvable." },
        { status: 404 },
      );
    }

    const reponses = await prisma.reponseExercice.findMany({
      where: { exerciceId: id },
      orderBy: { submittedAt: "asc" },
      select: { eleveId: true, reponseEleve: true, submittedAt: true },
    });

    const eleveIds = [...new Set(reponses.map((r) => r.eleveId))];
    const eleves =
      eleveIds.length > 0
        ? await prisma.eleve.findMany({
            where: { id: { in: eleveIds } },
            select: {
              id: true,
              firstname: true,
              numero: true,
              classe: { select: { label: true } },
            },
          })
        : [];
    const eleveMap = new Map(eleves.map((e) => [e.id, e]));

    const liste = reponses.map((r) => {
      const eleve = eleveMap.get(r.eleveId);
      const score =
        r.reponseEleve != null
          ? similarite(exercice.reponse, r.reponseEleve)
          : 0;
      const mention = mentionPour(score);
      return {
        eleveId: r.eleveId,
        firstname: eleve?.firstname ?? "",
        numero: eleve?.numero ?? "",
        classeLabel: eleve?.classe?.label ?? "",
        reponseEleve: r.reponseEleve,
        submittedAt: r.submittedAt.toISOString(),
        similarite: mention.pourcentage,
        mention: mention.label,
        variant: mention.variant,
      };
    });

    return NextResponse.json({
      exercice: {
        id: exercice.id,
        titre: exercice.titre,
        reponse: exercice.reponse,
      },
      reponses: liste,
    });
  } catch (error) {
    console.error(
      "Erreur GET /api/enseignant/exercices/[id]/reponses :",
      error,
    );
    return NextResponse.json(
      { error: "Erreur lors du chargement des réponses." },
      { status: 500 },
    );
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const actor = await getEdtActor();
    if (!actor || actor.role !== "prof") {
      return NextResponse.json(
        { error: "Accès non autorisé." },
        { status: 403 },
      );
    }

    const { id } = await params;
    const eleveId = req.nextUrl.searchParams.get("eleveId");
    if (!eleveId) {
      return NextResponse.json(
        { error: "Élève requis." },
        { status: 400 },
      );
    }

    const deleted = await prisma.reponseExercice.deleteMany({
      where: { exerciceId: id, eleveId },
    });

    return NextResponse.json({ ok: true, deleted: deleted.count });
  } catch (error) {
    console.error(
      "Erreur DELETE /api/enseignant/exercices/[id]/reponses :",
      error,
    );
    return NextResponse.json(
      { error: "Erreur lors de la suppression de la réponse." },
      { status: 500 },
    );
  }
}
