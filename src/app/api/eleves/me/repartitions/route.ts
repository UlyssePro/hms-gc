import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth.actions";
import { normalizeRole } from "@/lib/role";
import { calendrierEtSemaineCourante } from "@/lib/repartition-queries";

export const dynamic = "force-dynamic";

type Seance = {
  id: string;
  date: string;
  classeId: string;
  position: number | null;
  leconId: string | null;
  exerciceId: string | null;
  quizId: string | null;
  examenId: string | null;
  contenu: string | null;
  lecon?: { id: string; titre: string } | null;
  exercice?: { id: string; titre: string } | null;
  quiz?: { id: string; titre: string } | null;
  examen?: { id: string; titre: string } | null;
};

type ApiResponse = {
  seances: Seance[];
  calendrier: { semaines: { n: number; lundi: string }[]; nbSemaines: number; vacances: { debut: string; fin: string }[] } | null;
  semaineCourante: number;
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
      return NextResponse.json({ seances: [], calendrier: null, semaineCourante: 1 });
    }

    const [{ calendrier, semaine: semaineEnCours }, repartitions] =
      await Promise.all([
        calendrierEtSemaineCourante(),
        prisma.repartition.findMany({
          where: { classeId: eleve.classeId },
          orderBy: { date: "asc" },
          select: {
            id: true,
            date: true,
            classeId: true,
            position: true,
            leconId: true,
            exerciceId: true,
            quizId: true,
            examenId: true,
            contenu: true,
          },
        }),
      ]);

    const leconIds = repartitions.map((r) => r.leconId).filter((id): id is string => !!id);
    const exerciceIds = repartitions.map((r) => r.exerciceId).filter((id): id is string => !!id);
    const quizIds = repartitions.map((r) => r.quizId).filter((id): id is string => !!id);
    const examenIds = repartitions.map((r) => r.examenId).filter((id): id is string => !!id);

    const [lecons, exercices, quizzes, examens] = await Promise.all([
      leconIds.length > 0
        ? prisma.lecon.findMany({ where: { id: { in: leconIds } }, select: { id: true, titre: true } })
        : Promise.resolve([]),
      exerciceIds.length > 0
        ? prisma.exercice.findMany({ where: { id: { in: exerciceIds } }, select: { id: true, titre: true } })
        : Promise.resolve([]),
      quizIds.length > 0
        ? prisma.quiz.findMany({ where: { id: { in: quizIds } }, select: { id: true, titre: true } })
        : Promise.resolve([]),
      examenIds.length > 0
        ? prisma.examen.findMany({ where: { id: { in: examenIds } }, select: { id: true, titre: true } })
        : Promise.resolve([]),
    ]);

    const leconMap = new Map(lecons.map((l) => [l.id, l]));
    const exerciceMap = new Map(exercices.map((e) => [e.id, e]));
    const quizMap = new Map(quizzes.map((q) => [q.id, q]));
    const examenMap = new Map(examens.map((e) => [e.id, e]));

    const seances = repartitions.map((r) => ({
      ...r,
      lecon: r.leconId ? leconMap.get(r.leconId) ?? null : null,
      exercice: r.exerciceId ? exerciceMap.get(r.exerciceId) ?? null : null,
      quiz: r.quizId ? quizMap.get(r.quizId) ?? null : null,
      examen: r.examenId ? examenMap.get(r.examenId) ?? null : null,
    }));

    return NextResponse.json({
      seances,
      calendrier,
      semaineCourante: semaineEnCours,
    });
  } catch (error) {
    console.error("Erreur GET /api/eleves/me/repartitions :", error);
    return NextResponse.json(
      { error: "Erreur lors du chargement des répartitions." },
      { status: 500 },
    );
  }
}
