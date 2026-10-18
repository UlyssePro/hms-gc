import { prisma } from "@/lib/prisma";
import { getEdtActor } from "@/lib/enseignant-auth";
import { valeurNote } from "@/lib/note-value";
import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";

const JOURS_LABELS: Record<number, string> = {
  1: "Lundi",
  2: "Mardi",
  3: "Mercredi",
  4: "Jeudi",
  5: "Vendredi",
  6: "Samedi",
};

export async function GET(_req: NextRequest) {
  try {
    const actor = await getEdtActor();
    if (!actor || actor.role !== "prof" || !actor.enseignantId) {
      return NextResponse.json(
        { error: "Accès non autorisé." },
        { status: 403 },
      );
    }
    const enseignantId = actor.enseignantId;

    const classes = await prisma.classe.findMany({
      where: { grillesEmploiTemps: { some: { enseignantId } } },
      select: {
        id: true,
        label: true,
        classeTypeId: true,
        _count: { select: { eleves: true } },
      },
      orderBy: { label: "asc" },
    });

    const classeTypeIds = Array.from(
      new Set(
        classes
          .map((c) => c.classeTypeId)
          .filter((id): id is string => !!id),
      ),
    );

    if (classeTypeIds.length === 0) {
      return NextResponse.json({
        profile: null,
        classes: [],
        kpis: { lecons: 0, exercices: 0, quiz: 0, examens: 0, eleves: 0, moyenne: null },
        seances: { total: 0, faites: 0 },
        quizStats: { totalQuiz: 0, parDifficulte: [], tauxReussite: null },
        leconsRecentes: [],
        examensAvenir: [],
        prochainCours: null,
      });
    }

    const classeTypes = await prisma.classeType.findMany({
      where: { id: { in: classeTypeIds } },
      select: { id: true, label: true },
    });
    const labelParClasseType = new Map(
      classeTypes.map((ct) => [ct.id, ct.label]),
    );

    const filtreNiveau = { classeTypeId: { in: classeTypeIds } };

    const aujourdhui = new Date();
    aujourdhui.setHours(0, 0, 0, 0);

    const [
      leconsCount,
      exercicesCount,
      quizCount,
      examensCount,
      notes,
      seancesTotales,
      seancesFaites,
      leconsRecentes,
      examensAvenir,
      quizRows,
      prochainCours,
      profil,
    ] = await Promise.all([
      prisma.lecon.count({ where: filtreNiveau }),
      prisma.exercice.count({ where: filtreNiveau }),
      prisma.quiz.count({ where: filtreNiveau }),
      prisma.examen.count({ where: filtreNiveau }),
      prisma.note.findMany({
        where: { profId: enseignantId },
        select: {
          typeNote: true,
          nExo: true,
          nET: true,
          nQuiz: true,
          nExam: true,
        },
      }),
      prisma.grilleEmploiTemps.count({ where: { enseignantId } }),
      prisma.grilleEmploiTemps.count({
        where: { enseignantId, statut: { in: ["FAIT", "VERROUILLE"] } },
      }),
      prisma.lecon.findMany({
        where: filtreNiveau,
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
        where: { ...filtreNiveau, date: { gte: aujourdhui } },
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
      prisma.quiz.findMany({
        where: filtreNiveau,
        select: { id: true, niveau: true },
      }),
      prisma.grilleEmploiTemps.findFirst({
        where: { enseignantId, date: { gte: aujourdhui } },
        orderBy: [{ date: "asc" }, { position: "asc" }],
        select: {
          id: true,
          jour: true,
          position: true,
          date: true,
          horaireId: true,
          classe: { select: { id: true, label: true } },
          matiere: { select: { id: true, label: true } },
        },
      }),
      prisma.enseignant.findUnique({
        where: { id: enseignantId },
        select: {
          nom: true,
          prenom: true,
          matiere: { select: { label: true } },
          session: { select: { label: true } },
        },
      }),
    ]);

    const moyennes = notes
      .map((n) => valeurNote(n))
      .filter((v): v is number => v !== null);
    const moyenne = moyennes.length
      ? Math.round(
          (moyennes.reduce((a, b) => a + b, 0) / moyennes.length) * 100,
        ) / 100
      : null;

    const quizIds = quizRows.map((q) => q.id);
    const reponses = quizIds.length
      ? await prisma.reponseQuiz.findMany({
          where: { quizId: { in: quizIds } },
          select: { isCorrect: true },
        })
      : [];
    const tauxReussite = reponses.length
      ? Math.round(
          (reponses.filter((r) => r.isCorrect).length / reponses.length) * 100,
        )
      : null;

    const parDifficulte = new Map<string, number>();
    for (const q of quizRows) {
      parDifficulte.set(q.niveau, (parDifficulte.get(q.niveau) ?? 0) + 1);
    }

    const elevesTotal = classes.reduce((acc, c) => acc + c._count.eleves, 0);

    const horaireProchain = prochainCours?.horaireId
      ? await prisma.horaire.findUnique({
          where: { id: prochainCours.horaireId },
          select: { debut: true, fin: true },
        })
      : null;

    return NextResponse.json({
      profile: {
        nom: profil?.nom ?? "",
        prenom: profil?.prenom ?? "",
        matiereLabel: profil?.matiere?.label ?? null,
        sessionLabel: profil?.session?.label ?? null,
      },
      classes: classes.map((c) => ({
        id: c.id,
        label: c.label,
        elevesCount: c._count.eleves,
      })),
      kpis: {
        lecons: leconsCount,
        exercices: exercicesCount,
        quiz: quizCount,
        examens: examensCount,
        eleves: elevesTotal,
        moyenne,
      },
      seances: { total: seancesTotales, faites: seancesFaites },
      quizStats: {
        totalQuiz: quizCount,
        parDifficulte: Array.from(parDifficulte.entries())
          .map(([difficulte, count]) => ({ difficulte, count }))
          .sort((a, b) => a.difficulte.localeCompare(b.difficulte)),
        tauxReussite,
      },
      leconsRecentes: leconsRecentes.map((l) => ({
        id: l.id,
        titre: l.titre,
        categorie: l.categorie,
        niveau: l.niveau,
        classeTypeLabel: labelParClasseType.get(l.classeTypeId) ?? null,
        date: l.date ? l.date.toISOString() : null,
      })),
      examensAvenir: examensAvenir.map((e) => ({
        id: e.id,
        titre: e.titre,
        periode: e.periode,
        niveau: e.niveau,
        classeTypeLabel: labelParClasseType.get(e.classeTypeId) ?? null,
        date: e.date ? e.date.toISOString() : null,
      })),
      prochainCours: prochainCours
        ? {
            id: prochainCours.id,
            jour: prochainCours.jour,
            jourLabel:
              JOURS_LABELS[prochainCours.jour] ?? `Jour ${prochainCours.jour}`,
            position: prochainCours.position,
            date: prochainCours.date ? prochainCours.date.toISOString() : null,
            classeLabel: prochainCours.classe?.label ?? null,
            matiereLabel: prochainCours.matiere?.label ?? null,
            horaire: horaireProchain
              ? `${horaireProchain.debut} – ${horaireProchain.fin}`
              : null,
          }
        : null,
    });
  } catch (error) {
    console.error("Erreur GET /api/enseignant/dashboard :", error);
    return NextResponse.json(
      { error: "Erreur lors du chargement du tableau de bord." },
      { status: 500 },
    );
  }
}
