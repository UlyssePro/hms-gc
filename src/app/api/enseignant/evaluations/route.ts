import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getEdtActor } from "@/lib/enseignant-auth";
import { parseEvaluationChoices } from "@/lib/evaluation-quiz";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const actor = await getEdtActor();
    if (!actor || actor.role !== "prof" || !actor.enseignantId) {
      return NextResponse.json({ error: "Accès non autorisé." }, { status: 403 });
    }

    const evaluations = await prisma.evaluation.findMany({
      where: { enseignantId: actor.enseignantId },
      include: {
        classe: { select: { label: true } },
        classeType: { select: { label: true } },
        questions: {
          orderBy: { ordre: "asc" },
          select: {
            quizId: true,
            quiz: { select: { titre: true, categorie: true, choix: true } },
          },
        },
        submissions: {
          orderBy: { submittedAt: "desc" },
          select: {
            id: true,
            score: true,
            bonnesReponses: true,
            totalQuestions: true,
            reponses: true,
            submittedAt: true,
            eleve: {
              select: { firstname: true, lastname: true, numero: true },
            },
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
      evaluations.map((evaluation) => ({
        ...evaluation,
        statut: expirees.some((expired) => expired.id === evaluation.id)
          ? "COMPLETED"
          : evaluation.statut,
      })),
    );
  } catch (error) {
    console.error("Erreur GET /api/enseignant/evaluations :", error);
    return NextResponse.json(
      { error: "Erreur lors du chargement des évaluations." },
      { status: 500 },
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const actor = await getEdtActor();
    if (!actor || actor.role !== "prof" || !actor.enseignantId) {
      return NextResponse.json({ error: "Accès non autorisé." }, { status: 403 });
    }

    const body = await req.json().catch(() => ({}));
    const classeTypeId = String(body?.classeTypeId ?? "").trim();
    const titre = String(body?.titre ?? "").trim();
    const dureeMinutes = Number(body?.dureeMinutes);
    const quizIds: string[] = Array.isArray(body?.quizIds)
      ? [
          ...new Set<string>(
            body.quizIds
              .map((id: unknown) => String(id).trim())
              .filter((id: string) => id.length > 0),
          ),
        ]
      : [];

    if (
      !classeTypeId ||
      !titre ||
      titre.length > 120 ||
      !Number.isInteger(dureeMinutes) ||
      dureeMinutes < 1 ||
      dureeMinutes > 180 ||
      quizIds.length === 0 ||
      quizIds.length > 50
    ) {
      return NextResponse.json(
        { error: "Titre, type de classe, durée (1 à 180 min) et questions valides requis." },
        { status: 400 },
      );
    }

    const classeType = await prisma.classeType.findFirst({
      where: {
        id: classeTypeId,
        classes: {
          some: {
            grillesEmploiTemps: {
              some: { enseignantId: actor.enseignantId },
            },
          },
        },
      },
      select: { id: true, label: true, classes: { select: { id: true } } },
    });
    if (!classeType || classeType.classes.length === 0) {
      return NextResponse.json(
        { error: "Ce type de classe n'est pas accessible ou ne contient aucune classe." },
        { status: 403 },
      );
    }
    const classeIds = classeType.classes.map((classe) => classe.id);

    const quizzes = await prisma.quiz.findMany({
      where: {
        id: { in: quizIds },
        classeTypeId,
      },
      select: { id: true, ordre: true, choix: true },
    });
    if (quizzes.length !== quizIds.length) {
      return NextResponse.json(
        { error: "Une ou plusieurs questions ne sont pas disponibles pour cette classe." },
        { status: 400 },
      );
    }

    for (const quiz of quizzes) {
      const choices = parseEvaluationChoices(quiz.choix);
      if (
        choices.length < 2 ||
        choices.filter((choice) => choice.estCorrecte).length !== 1 ||
        choices.some((choice) => !choice.texte.trim())
      ) {
        return NextResponse.json(
          { error: "Chaque question doit avoir au moins deux choix et une seule bonne réponse." },
          { status: 400 },
        );
      }
    }

    const shuffledQuizzes = [...quizzes];
    for (let index = shuffledQuizzes.length - 1; index > 0; index--) {
      const randomIndex = Math.floor(Math.random() * (index + 1));
      [shuffledQuizzes[index], shuffledQuizzes[randomIndex]] = [
        shuffledQuizzes[randomIndex],
        shuffledQuizzes[index],
      ];
    }

    const evaluation = await prisma.$transaction(async (tx) => {
      await tx.evaluation.updateMany({
        where: {
          statut: "ACTIVE",
          OR: [
            { classeTypeId },
            { classeTypeId: null, classeId: { in: classeIds } },
          ],
        },
        data: { statut: "COMPLETED", endedAt: new Date() },
      });
      return tx.evaluation.create({
        data: {
          titre,
          classeTypeId,
          enseignantId: actor.enseignantId!,
          dureeMinutes,
          questions: {
            create: shuffledQuizzes.map((quiz, index) => ({
              quizId: quiz.id,
              ordre: index + 1,
            })),
          },
        },
        select: {
          id: true,
          titre: true,
          classeId: true,
          classeTypeId: true,
          dureeMinutes: true,
          startedAt: true,
          questions: {
            orderBy: { ordre: "asc" },
            select: { quizId: true },
          },
        },
      });
    });

    return NextResponse.json(
      {
        ...evaluation,
        classeIds,
        classeTypeLabel: classeType.label,
        quizIds: evaluation.questions.map((question) => question.quizId),
      },
      { status: 201 },
    );
  } catch (error) {
    console.error("Erreur POST /api/enseignant/evaluations :", error);
    return NextResponse.json(
      { error: "Erreur lors de la création de l'évaluation." },
      { status: 500 },
    );
  }
}
