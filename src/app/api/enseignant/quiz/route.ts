import { prisma } from "@/lib/prisma";
import { getEdtActor } from "@/lib/enseignant-auth";
import { NextRequest, NextResponse } from "next/server";
import { calendrierEtSemaineCourante } from "@/lib/repartition-queries";
import { parseFaceoffClues } from "@/lib/champion-engine";

export const dynamic = "force-dynamic";

type ExerciceRow = {
  id: string;
  titre: string | null;
  ordre: number;
  categorie: string;
  classeTypeId: string | null;
};

type QuizRow = {
  id: string;
  titre: string;
  reponse: string;
  choix: string | number | boolean | null | Record<string, unknown> | unknown[];
  ordre: number;
  categorie: string;
  classeTypeId: string | null;
  niveau: string;
  periode: number | null;
  date: string | null;
  indices: string[];
};

type ClasseTypeRow = {
  id: string;
  label: string;
  order: number;
};

type ApiResponse = {
  classeTypes: ClasseTypeRow[];
  exercices: ExerciceRow[];
  quiz: QuizRow[];
  calendrier: { semaines: { n: number; lundi: string }[]; nbSemaines: number; vacances: { debut: string; fin: string }[] } | null;
  semaineCourante: number;
};

export async function GET(req: NextRequest) {
  try {
    const actor = await getEdtActor();
    if (!actor || actor.role !== "prof") {
      return NextResponse.json({ error: "Accès non autorisé." }, { status: 403 });
    }

    const sp = req.nextUrl.searchParams;
    const classeTypeParam = (sp.get("classeTypeId") ?? "").trim();
    const classeTypeId = classeTypeParam || undefined;
    const semaineParam = sp.get("semaine");
    const dateFromParam = sp.get("dateFrom");
    const dateToParam = sp.get("dateTo");

    const [{ calendrier, semaine: semaineEnCours }, classeTypesAutorisees] = await Promise.all([
      calendrierEtSemaineCourante(),
      prisma.classeType.findMany({
        where: {
          classes: {
            some: {
              grillesEmploiTemps: {
                some: {
                  enseignantId: actor.enseignantId!,
                },
              },
            },
          },
        },
        select: { id: true, label: true, order: true },
        orderBy: { order: "asc" },
      }),
    ]);

    if (classeTypesAutorisees.length === 0) {
      return NextResponse.json({ classeTypes: [], exercices: [], quiz: [], calendrier, semaineCourante: semaineEnCours });
    }

    const classeTypeIds = new Set(classeTypesAutorisees.map((c) => c.id));
    const filtreClasseTypeId = classeTypeId && classeTypeIds.has(classeTypeId) ? classeTypeId : undefined;

    const semaineSelectionnee = semaineParam ? Number(semaineParam) : null;
    const lundiSemaine = semaineSelectionnee != null && calendrier
      ? calendrier.semaines.find((s) => s.n === semaineSelectionnee)?.lundi
      : null;
    const lundiDate = lundiSemaine ? new Date(lundiSemaine) : null;
    const dimancheDate = lundiDate
      ? new Date(lundiDate.getTime() + 6 * 24 * 60 * 60 * 1000)
      : null;

    const where: Record<string, unknown> = {
      ...(filtreClasseTypeId ? { classeTypeId: filtreClasseTypeId } : {}),
    };

    // Filtre par période : prioritaire sur le filtre semaine (une période
    // couvre plusieurs semaines, le filtre semaine les masquerait).
    const periodeParam = (sp.get("periode") ?? "").trim();
    if (periodeParam && /^\d+$/.test(periodeParam)) {
      where.periode = Number(periodeParam);
    } else if (dateFromParam && dateToParam) {
      const dateFrom = new Date(dateFromParam);
      const dateTo = new Date(dateToParam);
      dateFrom.setHours(0, 0, 0, 0);
      dateTo.setHours(23, 59, 59, 999);
      where.date = { gte: dateFrom, lte: dateTo };
    } else if (lundiDate && dimancheDate) {
      where.date = { gte: lundiDate, lte: dimancheDate };
    }

    const [exercicesRows, quizRows] = await Promise.all([
      prisma.exercice.findMany({
        where,
        select: {
          id: true,
          titre: true,
          ordre: true,
          categorie: true,
          classeTypeId: true,
        },
        orderBy: { ordre: "asc" },
      }),
      prisma.quiz.findMany({
        where,
        select: {
          id: true,
          titre: true,
          reponse: true,
          choix: true,
          ordre: true,
          categorie: true,
          classeTypeId: true,
          niveau: true,
          periode: true,
          date: true,
          points: true,
          championIndicesJson: true,
        },
        orderBy: [{ date: "asc" }, { ordre: "asc" }],
      }),
    ]);

    const exercices: ExerciceRow[] = exercicesRows;
    const quiz: QuizRow[] = quizRows.map((item) => ({
      id: item.id,
      titre: item.titre,
      reponse: item.reponse,
      choix: item.choix,
      ordre: item.ordre,
      categorie: item.categorie,
      classeTypeId: item.classeTypeId,
      niveau: item.niveau,
      periode: item.periode,
      date: item.date ? item.date.toISOString() : null,
      points: item.points,
      indices: parseFaceoffClues(item.championIndicesJson),
    }));

    return NextResponse.json({
      classeTypes: classeTypesAutorisees,
      exercices,
      quiz,
      calendrier,
      semaineCourante: semaineEnCours,
    });
  } catch (error) {
    console.error("Erreur GET /api/enseignant/quiz :", error);
    return NextResponse.json({ error: "Erreur lors du chargement des quiz et exercices." }, { status: 500 });
  }
}
