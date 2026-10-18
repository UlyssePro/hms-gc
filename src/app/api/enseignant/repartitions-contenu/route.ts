import { prisma } from "@/lib/prisma";
import { getEdtActor } from "@/lib/enseignant-auth";
import { NextRequest, NextResponse } from "next/server";
import { calendrierEtSemaineCourante } from "@/lib/repartition-queries";

export const dynamic = "force-dynamic";

type LeconRow = {
  id: string;
  ordre: number;
  niveau: string;
  classeTypeId: string;
  categorie: string;
  titre: string;
  explication: string;
  date: string | null;
};

type ExerciceRow = {
  id: string;
  titre: string | null;
  classeTypeId: string | null;
  reponse: string | null;
  ordre: number;
  categorie: string;
  niveau: string;
  date: string | null;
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
  date: string | null;
};

type ClasseTypeRow = {
  id: string;
  label: string;
  order: number;
};

type ApiResponse = {
  classeTypes: ClasseTypeRow[];
  lecons: LeconRow[];
  exercices: ExerciceRow[];
  quiz: QuizRow[];
  examens: ExamenRow[];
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
      return NextResponse.json({ classeTypes: [], lecons: [], exercices: [], quiz: [], examens: [], calendrier, semaineCourante: semaineEnCours });
    }

    const classeTypeIds = new Set(classeTypesAutorisees.map((c) => c.id));
    const filtreClasseTypeId = classeTypeId && classeTypeIds.has(classeTypeId) ? classeTypeId : undefined;

    const classes = await prisma.classe.findMany({
      where: filtreClasseTypeId ? { classeTypeId: filtreClasseTypeId } : {},
      select: { id: true, classeTypeId: true },
    });

    const classeIds = new Set(classes.map((c) => c.id));

    const semaineSelectionnee = semaineParam ? Number(semaineParam) : null;
    const lundiSemaine = semaineSelectionnee != null && calendrier
      ? calendrier.semaines.find((s) => s.n === semaineSelectionnee)?.lundi
      : null;
    const lundiDate = lundiSemaine ? new Date(lundiSemaine) : null;
    const dimancheDate = lundiDate
      ? new Date(lundiDate.getTime() + 6 * 24 * 60 * 60 * 1000)
      : null;

    const dateFrom = dateFromParam ? new Date(dateFromParam) : lundiDate;
    const dateTo = dateToParam ? new Date(dateToParam) : dimancheDate;

    const repartitions = await prisma.repartition.findMany({
      where: {
        classeId: { in: Array.from(classeIds) },
        ...(dateFrom || dateTo
          ? {
              date: {
                ...(dateFrom ? { gte: dateFrom.toISOString().split("T")[0] } : {}),
                ...(dateTo ? { lte: dateTo.toISOString().split("T")[0] } : {}),
              },
            }
          : {}),
      },
      orderBy: { date: "asc" },
    });

    const leconIds = repartitions.filter((r) => r.leconId).map((r) => r.leconId!);
    const exerciceIds = repartitions.filter((r) => r.exerciceId).map((r) => r.exerciceId!);
    const quizIds = repartitions.filter((r) => r.quizId).map((r) => r.quizId!);
    const examenIds = repartitions.filter((r) => r.examenId).map((r) => r.examenId!);

    const [lecons, exercices, quizItems, examens] = await Promise.all([
      leconIds.length > 0
        ? prisma.lecon.findMany({
            where: { id: { in: leconIds } },
            select: { id: true, ordre: true, niveau: true, classeTypeId: true, categorie: true, titre: true, explication: true, date: true },
            orderBy: { ordre: "asc" },
          })
        : Promise.resolve([]),
      exerciceIds.length > 0
        ? prisma.exercice.findMany({
            where: { id: { in: exerciceIds } },
            select: { id: true, titre: true, classeTypeId: true, reponse: true, ordre: true, categorie: true, niveau: true, date: true },
            orderBy: { ordre: "asc" },
          })
        : Promise.resolve([]),
      quizIds.length > 0
        ? prisma.quiz.findMany({
            where: { id: { in: quizIds } },
            select: { id: true, titre: true, reponse: true, choix: true, ordre: true, categorie: true, classeTypeId: true, niveau: true, periode: true, date: true },
            orderBy: { ordre: "asc" },
          })
        : Promise.resolve([]),
      examenIds.length > 0
        ? prisma.examen.findMany({
            where: { id: { in: examenIds } },
            select: { id: true, ordre: true, niveau: true, classeTypeId: true, periode: true, categorie: true, titre: true, reponse: true, date: true },
            orderBy: { ordre: "asc" },
          })
        : Promise.resolve([]),
    ]);

    const leconsResult: LeconRow[] = lecons.map((item) => ({
      ...item,
      date: item.date ? item.date.toISOString() : null,
    }));

    const exercicesResult: ExerciceRow[] = exercices.map((item) => ({
      ...item,
      date: item.date ? item.date.toISOString() : null,
    }));

    const quizResult: QuizRow[] = quizItems.map((item) => ({
      ...item,
      date: item.date ? item.date.toISOString() : null,
    }));

    const examensResult: ExamenRow[] = examens.map((item) => ({
      ...item,
      date: item.date ? item.date.toISOString() : null,
    }));

    return NextResponse.json({
      classeTypes: classeTypesAutorisees,
      lecons: leconsResult,
      exercices: exercicesResult,
      quiz: quizResult,
      examens: examensResult,
      calendrier,
      semaineCourante: semaineEnCours,
    });
  } catch (error) {
    console.error("Erreur GET /api/enseignant/repartitions-contenu :", error);
    return NextResponse.json({ error: "Erreur lors du chargement du contenu." }, { status: 500 });
  }
}
