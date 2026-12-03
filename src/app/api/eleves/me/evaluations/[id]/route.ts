import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getEvaluationStudent } from "@/lib/evaluation-auth";
import { parseEvaluationChoices } from "@/lib/evaluation-quiz";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(req: NextRequest, { params }: RouteContext) {
  try {
    const auth = await getEvaluationStudent(req);
    if ("error" in auth) return auth.error;
    const { id } = await params;
    const evaluation = await prisma.evaluation.findFirst({
      where: {
        id,
        OR: [
          { classeTypeId: auth.eleve.classeTypeId },
          { classeTypeId: null, classeId: auth.eleve.classeId },
        ],
      },
      include: {
        questions: {
          orderBy: { ordre: "asc" },
          select: {
            quizId: true,
            quiz: {
              select: { titre: true, categorie: true, choix: true },
            },
          },
        },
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
    });
    if (!evaluation) {
      return NextResponse.json(
        { error: "Évaluation introuvable." },
        { status: 404 },
      );
    }

    const expiree =
      evaluation.statut === "ACTIVE" &&
      evaluation.startedAt.getTime() +
        evaluation.dureeMinutes * 60_000 <=
        Date.now();
    if (expiree) {
      await prisma.evaluation.updateMany({
        where: { id, statut: "ACTIVE" },
        data: { statut: "COMPLETED", endedAt: new Date() },
      });
    }
    const statut =
      expiree || evaluation.statut !== "ACTIVE" ? "COMPLETED" : "ACTIVE";
    const submission = evaluation.submissions[0] ?? null;
    return NextResponse.json({
      id: evaluation.id,
      titre: evaluation.titre,
      dureeMinutes: evaluation.dureeMinutes,
      startedAt: evaluation.startedAt.toISOString(),
      statut,
      submission,
      questions:
        statut === "ACTIVE" && !submission
          ? evaluation.questions.map((question) => ({
              id: question.quizId,
              titre: question.quiz.titre,
              categorie: question.quiz.categorie,
              choix: parseEvaluationChoices(question.quiz.choix).map(
                (choice) => ({ texte: choice.texte }),
              ),
            }))
          : [],
    });
  } catch (error) {
    console.error("Erreur GET /api/eleves/me/evaluations/[id] :", error);
    return NextResponse.json(
      { error: "Erreur lors du chargement de l'évaluation." },
      { status: 500 },
    );
  }
}

export async function POST(req: NextRequest, { params }: RouteContext) {
  try {
    const auth = await getEvaluationStudent(req);
    if ("error" in auth) return auth.error;
    const { id } = await params;
    const evaluation = await prisma.evaluation.findFirst({
      where: {
        id,
        OR: [
          { classeTypeId: auth.eleve.classeTypeId },
          { classeTypeId: null, classeId: auth.eleve.classeId },
        ],
      },
      include: {
        questions: {
          orderBy: { ordre: "asc" },
          select: {
            quizId: true,
            quiz: { select: { choix: true } },
          },
        },
      },
    });
    if (!evaluation) {
      return NextResponse.json(
        { error: "Évaluation introuvable." },
        { status: 404 },
      );
    }

    const deadline =
      evaluation.startedAt.getTime() + evaluation.dureeMinutes * 60_000;
    if (
      evaluation.statut !== "ACTIVE" ||
      Date.now() > deadline + 10_000
    ) {
      if (evaluation.statut === "ACTIVE") {
        await prisma.evaluation.updateMany({
          where: { id, statut: "ACTIVE" },
          data: { statut: "COMPLETED", endedAt: new Date() },
        });
      }
      return NextResponse.json(
        { error: "Le temps est écoulé ou cette évaluation est terminée." },
        { status: 410 },
      );
    }
    const existing = await prisma.evaluationSubmission.findUnique({
      where: {
        evaluationId_eleveId: {
          evaluationId: id,
          eleveId: auth.eleve.id,
        },
      },
    });
    if (existing) {
      return NextResponse.json(
        { error: "Votre réponse a déjà été enregistrée." },
        { status: 409 },
      );
    }

    const body = await req.json().catch(() => ({}));
    const answers: unknown[] = Array.isArray(body?.reponses)
      ? body.reponses
      : [];
    const answersById = new Map<string, number | null>();
    for (const answer of answers) {
      if (typeof answer !== "object" || answer === null) continue;
      const item = answer as Record<string, unknown>;
      const selectedIndex = item.selectedIndex;
      if (
        typeof item.quizId === "string" &&
        (selectedIndex === null ||
          (typeof selectedIndex === "number" &&
            Number.isInteger(selectedIndex)))
      ) {
        answersById.set(item.quizId, selectedIndex);
      }
    }
    if (
      answersById.size !== evaluation.questions.length ||
      evaluation.questions.some((question) => !answersById.has(question.quizId))
    ) {
      return NextResponse.json(
        { error: "Les réponses ne correspondent pas aux questions de l'évaluation." },
        { status: 400 },
      );
    }

    let bonnesReponses = 0;
    const reponses = evaluation.questions.map((question) => {
      const choices = parseEvaluationChoices(question.quiz.choix);
      const selectedIndex = answersById.get(question.quizId) ?? null;
      if (
        choices.length < 2 ||
        choices.filter((choice) => choice.estCorrecte).length !== 1 ||
        (selectedIndex !== null &&
          (selectedIndex < 0 || selectedIndex >= choices.length))
      ) {
        throw new Error("Les choix enregistrés pour une question sont invalides.");
      }
      const isCorrect =
        selectedIndex !== null &&
        choices[selectedIndex]?.estCorrecte === true;
      if (isCorrect) bonnesReponses++;
      return { quizId: question.quizId, selectedIndex, isCorrect };
    });
    const totalQuestions = evaluation.questions.length;
    const score =
      totalQuestions > 0
        ? Math.round((bonnesReponses / totalQuestions) * 2000) / 100
        : 0;
    const submission = await prisma.evaluationSubmission.create({
      data: {
        evaluationId: id,
        eleveId: auth.eleve.id,
        reponses,
        score,
        bonnesReponses,
        totalQuestions,
      },
      select: {
        score: true,
        bonnesReponses: true,
        totalQuestions: true,
        submittedAt: true,
      },
    });
    return NextResponse.json({ submission });
  } catch (error) {
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === "P2002"
    ) {
      return NextResponse.json(
        { error: "Votre réponse a déjà été enregistrée." },
        { status: 409 },
      );
    }
    console.error("Erreur POST /api/eleves/me/evaluations/[id] :", error);
    return NextResponse.json(
      { error: "Erreur lors de l'enregistrement de l'évaluation." },
      { status: 500 },
    );
  }
}
