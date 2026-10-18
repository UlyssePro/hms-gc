import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const classeId = String(searchParams.get("classeId") ?? "").trim();
    const date = String(searchParams.get("date") ?? "").trim();
    const positionParam = searchParams.get("position");

    if (!classeId || !date) {
      return NextResponse.json(
        { error: "classeId et date sont requis." },
        { status: 400 },
      );
    }

    const where: any = { classeId, date };
    if (positionParam && !Number.isNaN(Number(positionParam))) {
      where.position = Number(positionParam);
    }

    const repartition = await prisma.repartition.findFirst({
      where,
      orderBy: { createdAt: "asc" },
    });

    if (!repartition) {
      return NextResponse.json({ content: null });
    }

    const lecon = repartition.leconId
      ? await prisma.lecon.findUnique({
          where: { id: repartition.leconId },
          select: { titre: true },
        })
      : null;

    const exercice = repartition.exerciceId
      ? await prisma.exercice.findUnique({
          where: { id: repartition.exerciceId },
          select: { titre: true },
        })
      : null;

    const quiz = repartition.quizId
      ? await prisma.quiz.findUnique({
          where: { id: repartition.quizId },
          select: { titre: true, question: true },
        })
      : null;

    const examen = repartition.examenId
      ? await prisma.examen.findUnique({
          where: { id: repartition.examenId },
          select: { titre: true, contenu: true },
        })
      : null;

    let content: string | null = null;
    if (repartition.contenu) {
      content = repartition.contenu;
    } else if (lecon?.titre) {
      content = lecon.titre;
    } else if (exercice?.titre) {
      content = exercice.titre;
    } else if (quiz?.titre || quiz?.question) {
      content = quiz.titre ?? quiz.question;
    } else if (examen?.titre || examen?.contenu) {
      content = examen.titre ?? examen.contenu;
    }

    return NextResponse.json({ id: repartition.id, content });
  } catch (error) {
    console.error("Erreur GET /api/repartitions/content :", error);
    return NextResponse.json(
      { error: "Erreur lors du chargement du contenu." },
      { status: 500 },
    );
  }
}
