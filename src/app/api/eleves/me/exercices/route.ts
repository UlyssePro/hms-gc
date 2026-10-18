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
  reponseEleve: string | null;
  ordre: number;
  categorie: string;
  niveau: string;
};

type ClasseTypeRow = {
  id: string;
  label: string;
  order: number;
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
      return NextResponse.json({ classeTypes: [], exercices: [], reponses: [], calendrier: null, semaineCourante: 1 });
    }

    const classe = await prisma.classe.findUnique({
      where: { id: eleve.classeId },
      select: { id: true, label: true, classeTypeId: true },
    });

    const semaineParam = _req.nextUrl.searchParams.get("semaine");

    const [{ calendrier, semaine: semaineEnCours }, repartitions] =
      await Promise.all([
        calendrierEtSemaineCourante(),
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

    const semaineSelectionnee = semaineParam ? Number(semaineParam) : semaineEnCours;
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

    const where: Record<string, unknown> = {};
    if (classe?.classeTypeId) {
      where.classeTypeId = classe.classeTypeId;
    }
    if (exerciceIds.length > 0) {
      where.id = { in: exerciceIds };
    }

    const [exercicesRows, reponsesEleve] = await Promise.all([
      prisma.exercice.findMany({
        where,
        select: {
          id: true,
          titre: true,
          classeTypeId: true,
          reponse: true,
          ordre: true,
          categorie: true,
          niveau: true,
          date: true,
        },
        orderBy: { ordre: "asc" },
      }),
      prisma.reponseExercice.findMany({
        where: { eleveId },
        select: { exerciceId: true, reponseEleve: true },
      }),
    ]);

    const reponseParExercice = new Map(
      reponsesEleve.map((r) => [r.exerciceId, r.reponseEleve]),
    );

    const exercices: ExerciceRow[] = exercicesRows.map((item) => ({
      ...item,
      reponseEleve: reponseParExercice.get(item.id) ?? null,
    }));

    // Toutes les réponses de l'élève (pas seulement celles des exercices
    // affichés) : la modale de lot les utilise pour pré-remplir les
    // réponses déjà faites, quel que soit le filtre semaine.
    const reponses = reponsesEleve.map((r) => ({
      exerciceId: r.exerciceId,
      reponseEleve: r.reponseEleve,
    }));

    return NextResponse.json({
      classeTypes: classe?.classeTypeId ? [{ id: classe.classeTypeId, label: classe.label }] : [],
      exercices,
      reponses,
      calendrier,
      semaineCourante: semaineEnCours,
    });
  } catch (error) {
    console.error("Erreur GET /api/eleves/me/exercices :", error);
    return NextResponse.json(
      { error: "Erreur lors du chargement des exercices." },
      { status: 500 },
    );
  }
}
