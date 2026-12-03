import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getEvaluationStudent } from "@/lib/evaluation-auth";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const auth = await getEvaluationStudent(req);
    if ("error" in auth) return auth.error;

    const evaluations = await prisma.evaluation.findMany({
      where: {
        OR: [
          { classeTypeId: auth.eleve.classeTypeId },
          { classeTypeId: null, classeId: auth.eleve.classeId },
        ],
      },
      include: {
        _count: { select: { questions: true } },
        submissions: {
          where: { eleveId: auth.eleve.id },
          select: {
            score: true,
            bonnesReponses: true,
            totalQuestions: true,
            submittedAt: true,
          },
        },
      },
      orderBy: { createdAt: "desc" },
      take: 50,
    });

    const now = Date.now();
    const expirees = evaluations.filter(
      (evaluation) =>
        evaluation.statut === "ACTIVE" &&
        evaluation.startedAt.getTime() +
          evaluation.dureeMinutes * 60_000 <=
          now,
    );
    if (expirees.length > 0) {
      await prisma.evaluation.updateMany({
        where: {
          id: { in: expirees.map((evaluation) => evaluation.id) },
          statut: "ACTIVE",
        },
        data: { statut: "COMPLETED", endedAt: new Date(now) },
      });
    }
    return NextResponse.json(
      evaluations.map((evaluation) => {
        const submission = evaluation.submissions[0] ?? null;
        return {
          id: evaluation.id,
          titre: evaluation.titre,
          dureeMinutes: evaluation.dureeMinutes,
          startedAt: evaluation.startedAt.toISOString(),
          statut:
            expirees.some((expired) => expired.id === evaluation.id) ||
            evaluation.statut !== "ACTIVE"
              ? "COMPLETED"
              : "ACTIVE",
          totalQuestions: evaluation._count.questions,
          score: submission?.score ?? null,
          bonnesReponses: submission?.bonnesReponses ?? null,
          submittedAt: submission?.submittedAt.toISOString() ?? null,
          aSoumis: Boolean(submission),
        };
      }),
    );
  } catch (error) {
    console.error("Erreur GET /api/eleves/me/evaluations :", error);
    return NextResponse.json(
      { error: "Erreur lors du chargement des évaluations." },
      { status: 500 },
    );
  }
}
