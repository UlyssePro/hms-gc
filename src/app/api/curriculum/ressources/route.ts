import { prisma } from "@/lib/prisma";
import { getEdtActor } from "@/lib/enseignant-auth";
import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";

type LeconRow = {
  id: string;
  ordre: number;
  niveau: string;
  classeTypeId: string;
  categorie: string;
  titre: string;
  explication: string;
};

type ExerciceRow = {
  id: string;
  ordre: number;
  niveau: string;
  classeTypeId: string;
  categorie: string;
  titre: string;
  reponse: string;
};

type QuizRow = {
  id: string;
  ordre: number;
  niveau: string;
  classeTypeId: string;
  categorie: string;
  titre: string;
  reponse: string;
  choix: string | number | boolean | null | Record<string, unknown> | unknown[];
};

type ExamenRow = {
  id: string;
  ordre: number;
  niveau: string;
  classeTypeId: string;
  periode: number;
  categorie: string;
  titre: string;
  reponse: string;
};

export async function GET(req: NextRequest) {
  try {
    const actor = await getEdtActor();
    if (!actor) {
      return NextResponse.json({ error: "Accès non autorisé." }, { status: 403 });
    }

    const sp = req.nextUrl.searchParams;
    const classeTypeParam = (sp.get("classeTypeId") ?? "").trim();
    const classeTypeId = classeTypeParam || undefined;

    if (!classeTypeId) {
      return NextResponse.json({
        lecons: [],
        exercices: [],
        quiz: [],
        examens: [],
      });
    }

    const [leconsRows, exercicesRows, quizRows, examensRows] = await Promise.all([
      prisma.lecon.findMany({
        where: { classeTypeId },
        select: {
          id: true,
          ordre: true,
          niveau: true,
          classeTypeId: true,
          categorie: true,
          titre: true,
          explication: true,
        },
        orderBy: { ordre: "asc" },
      }),
      prisma.exercice.findMany({
        where: { classeTypeId },
        select: {
          id: true,
          ordre: true,
          niveau: true,
          classeTypeId: true,
          categorie: true,
          titre: true,
          reponse: true,
        },
        orderBy: { ordre: "asc" },
      }),
      prisma.quiz.findMany({
        where: { classeTypeId },
        select: {
          id: true,
          ordre: true,
          niveau: true,
          classeTypeId: true,
          categorie: true,
          titre: true,
          reponse: true,
          choix: true,
        },
        orderBy: { ordre: "asc" },
      }),
      prisma.examen.findMany({
        where: { classeTypeId },
        select: {
          id: true,
          ordre: true,
          niveau: true,
          classeTypeId: true,
          periode: true,
          categorie: true,
          titre: true,
          reponse: true,
          createdAt: true,
          updatedAt: true,
        },
        orderBy: { ordre: "asc" },
      }),
    ]);

    return NextResponse.json({
      lecons: leconsRows,
      exercices: exercicesRows,
      quiz: quizRows,
      examens: examensRows,
    });
  } catch (error) {
    console.error("Erreur GET /api/curriculum/ressources :", error);
    return NextResponse.json(
      { error: "Erreur lors du chargement des ressources." },
      { status: 500 },
    );
  }
}
