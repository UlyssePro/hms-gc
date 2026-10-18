import { prisma } from "@/lib/prisma";
import { getEdtActor } from "@/lib/enseignant-auth";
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

    const quiz = await prisma.quiz.findUnique({
      where: { id },
      select: { id: true, titre: true, reponse: true, choix: true },
    });
    if (!quiz) {
      return NextResponse.json(
        { error: "Quiz introuvable." },
        { status: 404 },
      );
    }

    const reponses = await prisma.reponseQuiz.findMany({
      where: { quizId: id },
      orderBy: { submittedAt: "asc" },
      select: { eleveId: true, selectedIndex: true, isCorrect: true, submittedAt: true },
    });

    const eleveIds = [...new Set(reponses.map((r) => r.eleveId))];
    const eleves =
      eleveIds.length > 0
        ? await prisma.eleve.findMany({
            where: { id: { in: eleveIds } },
            select: { id: true, firstname: true, lastname: true, numero: true, classe: { select: { label: true } } },
          })
        : [];
    const eleveMap = new Map(eleves.map((e) => [e.id, e]));

    // Parse questions to get the selected answer text
    function parseQuestions(choix: unknown): { texte: string; estCorrecte: boolean }[] {
      const raw = choix ?? [];
      const list: unknown[] = Array.isArray(raw)
        ? raw
        : typeof raw === "string"
          ? (() => {
              try {
                const parsed = JSON.parse(raw);
                return Array.isArray(parsed) ? parsed : [];
              } catch {
                return [];
              }
            })()
          : [];
      return list
        .filter((item): item is Record<string, unknown> => typeof item === "object" && item !== null)
        .map((item) => ({
          texte: typeof item.texte === "string" ? item.texte : "",
          estCorrecte: typeof item.estCorrecte === "boolean" ? item.estCorrecte : false,
        }));
    }

    const questions = parseQuestions(quiz.choix);

    const liste = reponses.map((r) => {
      const eleve = eleveMap.get(r.eleveId);
      const selectedQuestion = questions[r.selectedIndex];
      const correctQuestion = questions.find((q) => q.estCorrecte === true);
      return {
        eleveId: r.eleveId,
        firstname: eleve?.firstname ?? "",
        lastname: eleve?.lastname ?? "",
        numero: eleve?.numero ?? "",
        classeLabel: eleve?.classe?.label ?? "",
        selectedIndex: r.selectedIndex,
        selectedAnswer: selectedQuestion?.texte ?? "—",
        correctAnswer: correctQuestion?.texte ?? quiz.reponse ?? "—",
        isCorrect: r.isCorrect,
        submittedAt: r.submittedAt.toISOString(),
      };
    });

    return NextResponse.json({
      quiz: {
        id: quiz.id,
        titre: quiz.titre,
        reponse: quiz.reponse,
      },
      reponses: liste,
    });
  } catch (error) {
    console.error("Erreur GET /api/enseignant/quiz/[id]/reponses :", error);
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

    const deleted = await prisma.reponseQuiz.deleteMany({
      where: { quizId: id, eleveId },
    });

    return NextResponse.json({ ok: true, deleted: deleted.count });
  } catch (error) {
    console.error(
      "Erreur DELETE /api/enseignant/quiz/[id]/reponses :",
      error,
    );
    return NextResponse.json(
      { error: "Erreur lors de la suppression de la réponse." },
      { status: 500 },
    );
  }
}