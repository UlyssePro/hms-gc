import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth.actions";
import { normalizeRole } from "@/lib/role";
import { calendrierEtSemaineCourante } from "@/lib/repartition-queries";

export const dynamic = "force-dynamic";

type ExerciceRow = {
  id: string;
  titre: string | null;
  classeTypeId: string | null;
  reponse: string | null;
  ordre: number;
  categorie: string;
  niveau: string;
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

export async function GET(_req: NextRequest) {
  try {
    const token = _req.headers
      .get("cookie")
      ?.match(/auth_session=([^;]+)/)?.[1];
    const result = token ? await getCurrentUser(token) : null;

    if (!result) {
      return NextResponse.json({ error: "Non authentifié." }, { status: 401 });
    }

    const role = normalizeRole(result.user.role);
    if (role !== "eleve") {
      return NextResponse.json(
        { error: "Accès réservé aux élèves." },
        { status: 403 },
      );
    }

    const email = result.user.email;
    const eleveId = email.replace(/^eleve\./, "").split("@")[0].trim();
    const eleve = await prisma.eleve.findUnique({
      where: { id: eleveId },
      select: { id: true, classeId: true },
    });

    if (!eleve || !eleve.classeId) {
      return NextResponse.json({
        classes: [],
        matieres: [],
        exercices: [],
        quiz: [],
        calendrier: null,
        semaineCourante: 1,
      });
    }

    const classe = await prisma.classe.findUnique({
      where: { id: eleve.classeId },
      select: { id: true, label: true, classeTypeId: true },
    });

    const [{ calendrier, semaine: semaineEnCours }, matieres, repartitions] =
      await Promise.all([
        calendrierEtSemaineCourante(),
        prisma.matiere.findMany({
          where: {
            grillesEmploiTemps: {
              some: { classeId: eleve.classeId! },
            },
          },
          select: { id: true, label: true, abrev: true },
          orderBy: { label: "asc" },
        }),
        prisma.repartition.findMany({
          where: { classeId: eleve.classeId },
          select: {
            id: true,
            date: true,
            leconId: true,
            exerciceId: true,
            quizId: true,
            examenId: true,
          },
        }),
      ]);

    const semaineSelectionnee = _req.nextUrl.searchParams.get("semaine")
      ? Number(_req.nextUrl.searchParams.get("semaine"))
      : semaineEnCours;
    const lundiSemaine = calendrier?.semaines.find((s) => s.n === semaineSelectionnee)?.lundi;
    const lundiDate = lundiSemaine ? new Date(lundiSemaine) : null;
    const dimancheDate = lundiDate
      ? new Date(lundiDate.getTime() + 6 * 24 * 60 * 60 * 1000)
      : null;

    const repartitionsFiltrees = repartitions.filter((r) => {
      if (!lundiDate || !dimancheDate || !r.date) return true;
      const d = new Date(r.date);
      return d >= lundiDate && d <= dimancheDate;
    });

    const exerciceIds = Array.from(
      new Set(
        repartitionsFiltrees
          .map((r) => r.exerciceId)
          .filter((id): id is string => !!id),
      ),
    );
    const quizIds = Array.from(
      new Set(
        repartitionsFiltrees
          .map((r) => r.quizId)
          .filter((id): id is string => !!id),
      ),
    );

    const where = classe?.classeTypeId ? { classeTypeId: classe.classeTypeId } : {};

    const [exercicesRows, quizRows, reponsesRows] = await Promise.all([
      prisma.exercice.findMany({
        where: exerciceIds.length > 0
          ? { ...where, id: { in: exerciceIds } }
          : { ...where, id: { in: [] } },
        select: {
          id: true,
          titre: true,
          ordre: true,
          categorie: true,
          classeTypeId: true,
          reponse: true,
        },
        orderBy: { ordre: "asc" },
      }),
      prisma.quiz.findMany({
        where: quizIds.length > 0
          ? { ...where, id: { in: quizIds } }
          : { ...where, id: { in: [] } },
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
        },
        orderBy: { ordre: "asc" },
      }),
      prisma.reponseQuiz.findMany({
        where: {
          eleveId,
          quizId: {
            in: quizIds,
          },
        },
        select: {
          quizId: true,
          selectedIndex: true,
          isCorrect: true,
        },
      }),
    ]);

    const reponsesMap = new Map(
      reponsesRows.map((r) => [r.quizId, r]),
    );

    return NextResponse.json({
      classes: classe
        ? [{ id: classe.classeTypeId, label: classe.label }]
        : [],
      matieres,
      exercices: exercicesRows,
      quiz: quizRows.map((item) => ({
        ...item,
        reponseSoumise: reponsesMap.has(item.id),
        selectedIndex: reponsesMap.get(item.id)?.selectedIndex ?? null,
        isCorrect: reponsesMap.get(item.id)?.isCorrect ?? null,
      })),
      calendrier,
      semaineCourante: semaineEnCours,
    });
  } catch (error) {
    console.error("Erreur GET /api/eleves/me/quiz :", error);
    return NextResponse.json(
      { error: "Erreur lors du chargement des quiz et exercices." },
      { status: 500 },
    );
  }
}
