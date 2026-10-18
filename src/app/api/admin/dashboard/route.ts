import { prisma } from "@/lib/prisma";
import { getEdtActor } from "@/lib/enseignant-auth";
import { valeurNote } from "@/lib/note-value";
import { NextRequest, NextResponse } from "next/server";

const JOURS_LABELS: Record<number, string> = {
  1: "Lundi",
  2: "Mardi",
  3: "Mercredi",
  4: "Jeudi",
  5: "Vendredi",
  6: "Samedi",
};

export const dynamic = "force-dynamic";

export async function GET(_req: NextRequest) {
  try {
    const actor = await getEdtActor();
    if (!actor || actor.role !== "admin") {
      return NextResponse.json(
        { error: "Accès non autorisé." },
        { status: 403 },
      );
    }

    const aujourdhui = new Date();
    aujourdhui.setHours(0, 0, 0, 0);

    const [
      elevesCount,
      enseignantsCount,
      classesCount,
      matieresCount,
      notes,
      pointageTotal,
      pointageFait,
      pointageNonFait,
      pointageVerrouille,
      quizCount,
      reponses,
      leconsRecentes,
      examensAvenir,
      classes,
      classeTypes,
    ] = await Promise.all([
      prisma.eleve.count(),
      prisma.enseignant.count(),
      prisma.classe.count(),
      prisma.matiere.count(),
      prisma.note.findMany({
        select: {
          typeNote: true,
          nExo: true,
          nET: true,
          nQuiz: true,
          nExam: true,
        },
      }),
      prisma.grilleEmploiTemps.count(),
      prisma.grilleEmploiTemps.count({
        where: { statut: "FAIT" },
      }),
      prisma.grilleEmploiTemps.count({
        where: { statut: "NON_FAIT" },
      }),
      prisma.grilleEmploiTemps.count({
        where: { statut: "VERROUILLE" },
      }),
      prisma.quiz.count(),
      prisma.reponseQuiz.findMany({
        select: { isCorrect: true },
      }),
      prisma.lecon.findMany({
        select: {
          id: true,
          titre: true,
          categorie: true,
          niveau: true,
          date: true,
          classeTypeId: true,
        },
        orderBy: [{ date: "desc" }, { ordre: "desc" }],
        take: 5,
      }),
      prisma.examen.findMany({
        where: { date: { gte: aujourdhui } },
        select: {
          id: true,
          titre: true,
          periode: true,
          niveau: true,
          date: true,
          classeTypeId: true,
        },
        orderBy: [{ date: "asc" }, { ordre: "asc" }],
        take: 5,
      }),
      prisma.classe.findMany({
        select: {
          id: true,
          label: true,
          _count: { select: { eleves: true } },
        },
        orderBy: { label: "asc" },
        take: 12,
      }),
      prisma.classeType.findMany({
        select: { id: true, label: true },
      }),
    ]);

    const moyennes = notes
      .map((n) => valeurNote(n))
      .filter((v): v is number => v !== null);
    const moyenne = moyennes.length
      ? Math.round(
          (moyennes.reduce((a, b) => a + b, 0) / moyennes.length) *
            100,
        ) / 100
      : null;

    const tauxReussite = reponses.length
      ? Math.round(
          (reponses.filter((r) => r.isCorrect).length /
            reponses.length) *
            100,
        )
      : null;

    const labelParClasseType = new Map(
      classeTypes.map((ct) => [ct.id, ct.label]),
    );

    return NextResponse.json({
      kpis: {
        eleves: elevesCount,
        enseignants: enseignantsCount,
        classes: classesCount,
        matieres: matieresCount,
        notes: notes.length,
        moyenne,
      },
      pointage: {
        total: pointageTotal,
        fait: pointageFait,
        nonFait: pointageNonFait,
        verrouille: pointageVerrouille,
      },
      quiz: {
        totalQuiz: quizCount,
        reponses: reponses.length,
        correctes: reponses.filter((r) => r.isCorrect).length,
        tauxReussite,
      },
      leconsRecentes: leconsRecentes.map((l) => ({
        id: l.id,
        titre: l.titre,
        categorie: l.categorie,
        niveau: l.niveau,
        classeTypeLabel:
          labelParClasseType.get(l.classeTypeId) ?? null,
        date: l.date ? l.date.toISOString() : null,
      })),
      examensAvenir: examensAvenir.map((e) => ({
        id: e.id,
        titre: e.titre,
        periode: e.periode,
        niveau: e.niveau,
        classeTypeLabel:
          labelParClasseType.get(e.classeTypeId) ?? null,
        date: e.date ? e.date.toISOString() : null,
      })),
      classes: classes.map((c) => ({
        id: c.id,
        label: c.label,
        elevesCount: c._count.eleves,
      })),
    });
  } catch (error) {
    console.error("Erreur GET /api/admin/dashboard :", error);
    return NextResponse.json(
      { error: "Erreur lors du chargement du tableau de bord." },
      { status: 500 },
    );
  }
}
