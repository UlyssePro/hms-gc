import { prisma } from "@/lib/prisma";
import { getEdtActor } from "@/lib/enseignant-auth";
import { NextRequest, NextResponse } from "next/server";
import { calendrierEtSemaineCourante } from "@/lib/repartition-queries";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const actor = await getEdtActor();
    if (!actor || actor.role !== "prof") {
      return NextResponse.json({ error: "Accès non autorisé." }, { status: 403 });
    }

    const sp = req.nextUrl.searchParams;
    const classeTypeParam = (sp.get("classeTypeId") ?? "").trim();
    const semaineParam = sp.get("semaine");
    const classeTypeId = classeTypeParam || undefined;
    const semaine = semaineParam ? Number(semaineParam) : null;

    const [{ calendrier, semaine: semaineEnCours }, classeTypesAutorisees, enseignant, matiere] =
      await Promise.all([
        calendrierEtSemaineCourante(),
        actor.enseignantId
          ? prisma.classeType.findMany({
              where: {
                OR: [
                  {
                    classes: {
                      some: {
                        grillesEmploiTemps: {
                          some: { enseignantId: actor.enseignantId },
                        },
                      },
                    },
                  },
                  {
                    classes: {
                      some: {
                        emploiDuTempsEleves: {
                          some: {
                            eleve: {
                              notes: {
                                some: { profId: actor.enseignantId },
                              },
                            },
                          },
                        },
                      },
                    },
                  },
                ],
              },
              select: { id: true, label: true, order: true },
              orderBy: { order: "asc" },
            })
          : Promise.resolve([]),
        actor.enseignantId
          ? prisma.enseignant.findUnique({
              where: { id: actor.enseignantId },
              select: { id: true, nom: true, prenom: true, matiereId: true },
            })
          : Promise.resolve(null),
        actor.enseignantId
          ? prisma.matiere.findFirst({
              where: { enseignants: { some: { id: actor.enseignantId } } },
              select: { id: true, label: true, abrev: true },
            })
          : Promise.resolve(null),
      ]);

    if (classeTypesAutorisees.length === 0) {
      return NextResponse.json({
        classeTypes: [],
        matiere: null,
        seances: [],
        classes: [],
        calendrier,
        semaineCourante: semaineEnCours,
      });
    }

    const filtreClasseTypeId = classeTypeId && classeTypesAutorisees.some((c) => c.id === classeTypeId)
      ? classeTypeId
      : undefined;

    let dateRange: { gte: Date; lte: Date } | undefined;
    if (semaine != null && calendrier.semaines.length > 0) {
      const semaineInfo = calendrier.semaines.find((s) => s.n === semaine);
      if (semaineInfo) {
        const debut = new Date(semaineInfo.lundi);
        debut.setUTCHours(0, 0, 0, 0);
        const fin = new Date(debut);
        fin.setDate(fin.getDate() + 6);
        fin.setUTCHours(23, 59, 59, 999);
        dateRange = { gte: debut, lte: fin };
      }
    }

    const [lecons, exercices, quizzes, examens] = await Promise.all([
      prisma.lecon.findMany({
        where: {
          ...(filtreClasseTypeId ? { classeTypeId: filtreClasseTypeId } : {}),
          ...(dateRange ? { date: dateRange } : {}),
        },
        select: {
          id: true,
          date: true,
          classeTypeId: true,
          ordre: true,
          titre: true,
          explication: true,
        },
        orderBy: { date: "asc" },
      }),
      prisma.exercice.findMany({
        where: {
          ...(filtreClasseTypeId ? { classeTypeId: filtreClasseTypeId } : {}),
          ...(dateRange ? { date: dateRange } : {}),
        },
        select: {
          id: true,
          date: true,
          classeTypeId: true,
          ordre: true,
          titre: true,
          reponse: true,
        },
        orderBy: { date: "asc" },
      }),
      prisma.quiz.findMany({
        where: {
          ...(filtreClasseTypeId ? { classeTypeId: filtreClasseTypeId } : {}),
          ...(dateRange ? { date: dateRange } : {}),
        },
        select: {
          id: true,
          date: true,
          classeTypeId: true,
          ordre: true,
          titre: true,
          reponse: true,
        },
        orderBy: { date: "asc" },
      }),
      prisma.examen.findMany({
        where: {
          ...(filtreClasseTypeId ? { classeTypeId: filtreClasseTypeId } : {}),
          ...(dateRange ? { date: dateRange } : {}),
        },
        select: {
          id: true,
          date: true,
          classeTypeId: true,
          ordre: true,
          periode: true,
          titre: true,
          reponse: true,
        },
        orderBy: { date: "asc" },
      }),
    ]);

    const classeTypesMap = new Map(
      classeTypesAutorisees.map((c) => [c.id, c]),
    );

    const seances = [
      ...lecons.map((l) => ({
        id: l.id,
        date: l.date,
        jour: l.date ? new Date(l.date).getDay() : null,
        position: null,
        type: "lecon",
        contenu: l.titre ?? l.explication ?? null,
        classeTypeId: l.classeTypeId,
        classeType: classeTypesMap.get(l.classeTypeId) ?? { id: l.classeTypeId, label: "" },
        matiereId: enseignant?.matiereId ?? null,
        matiere: matiere ?? null,
        enseignantId: actor.enseignantId ?? null,
        enseignant: enseignant
          ? { id: enseignant.id, nom: enseignant.nom, prenom: enseignant.prenom }
          : null,
        periodeId: null,
        objectifId: null,
        objectif: null,
        exerciceId: null,
      })),
      ...exercices.map((e) => ({
        id: e.id,
        date: e.date,
        jour: e.date ? new Date(e.date).getDay() : null,
        position: null,
        type: "exercice",
        contenu: e.titre ?? e.reponse ?? null,
        classeTypeId: e.classeTypeId,
        classeType: classeTypesMap.get(e.classeTypeId) ?? { id: e.classeTypeId, label: "" },
        matiereId: enseignant?.matiereId ?? null,
        matiere: matiere ?? null,
        enseignantId: actor.enseignantId ?? null,
        enseignant: enseignant
          ? { id: enseignant.id, nom: enseignant.nom, prenom: enseignant.prenom }
          : null,
        periodeId: null,
        objectifId: null,
        objectif: null,
        exerciceId: null,
      })),
      ...quizzes.map((q) => ({
        id: q.id,
        date: q.date,
        jour: q.date ? new Date(q.date).getDay() : null,
        position: null,
        type: "quiz",
        contenu: q.titre ?? q.reponse ?? null,
        classeTypeId: q.classeTypeId,
        classeType: classeTypesMap.get(q.classeTypeId) ?? { id: q.classeTypeId, label: "" },
        matiereId: enseignant?.matiereId ?? null,
        matiere: matiere ?? null,
        enseignantId: actor.enseignantId ?? null,
        enseignant: enseignant
          ? { id: enseignant.id, nom: enseignant.nom, prenom: enseignant.prenom }
          : null,
        periodeId: null,
        objectifId: null,
        objectif: null,
        exerciceId: null,
      })),
      ...examens.map((e) => ({
        id: e.id,
        date: e.date,
        jour: e.date ? new Date(e.date).getDay() : null,
        position: null,
        type: "examen",
        contenu: e.titre ?? e.reponse ?? null,
        classeTypeId: e.classeTypeId,
        classeType: classeTypesMap.get(e.classeTypeId) ?? { id: e.classeTypeId, label: "" },
        matiereId: enseignant?.matiereId ?? null,
        matiere: matiere ?? null,
        enseignantId: actor.enseignantId ?? null,
        enseignant: enseignant
          ? { id: enseignant.id, nom: enseignant.nom, prenom: enseignant.prenom }
          : null,
        periodeId: e.periode ? String(e.periode) : null,
        objectifId: null,
        objectif: null,
        exerciceId: null,
      })),
    ].filter((s) => s.date != null);

    seances.sort((a, b) => {
      const da = a.date ? new Date(a.date).getTime() : 0;
      const db = b.date ? new Date(b.date).getTime() : 0;
      return da - db;
    });

    const sliced = await Promise.all(
      seances.map((s) =>
        prisma.classeType.findUnique({
          where: { id: s.classeTypeId },
          select: { id: true, label: true },
        }),
      ),
    );

    const seancesWithClasseType = seances.map((s, idx) => ({
      ...s,
      classeType: sliced[idx] ?? s.classeType,
    }));

    return NextResponse.json({
      classeTypes: classeTypesAutorisees,
      matiere,
      seances: seancesWithClasseType,
      classes: [],
      calendrier,
      semaineCourante: semaineEnCours,
    });
  } catch (error) {
    console.error("Erreur GET /api/enseignant/programme-cours :", error);
    return NextResponse.json({ error: "Erreur lors du chargement." }, { status: 500 });
  }
}
