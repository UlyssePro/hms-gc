import { prisma } from "@/lib/prisma";
import { getEdtActor } from "@/lib/enseignant-auth";
import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const actor = await getEdtActor();
    if (!actor || actor.role !== "prof") {
      return NextResponse.json({ error: "Accès non autorisé." }, { status: 403 });
    }

    const session = await prisma.session.findFirst({
      where: { isCurrent: true },
      orderBy: { label: "asc" },
      select: { id: true },
    });
    if (!session) {
      return NextResponse.json({ periodes: [], items: [] });
    }

    const periodes = await prisma.periodeScolaire.findMany({
      where: { sessionId: session.id },
      orderBy: { ordre: "asc" },
      select: {
        id: true,
        code: true,
        nom: true,
        debut: true,
        fin: true,
        ordre: true,
      },
    });

    const dates = Array.from(
      new Set(
        periodes.flatMap((p) => {
          const dates = [];
          const d = new Date(p.debut);
          const end = new Date(p.fin);
          while (d <= end) {
            dates.push(new Date(d).toISOString().slice(0, 10));
            d.setDate(d.getDate() + 1);
          }
          return dates;
        }),
      ),
    );

    const periodeStart = periodes[0] ? new Date(periodes[0].debut) : null;
    const periodeEnd = periodes[periodes.length - 1] ? new Date(periodes[periodes.length - 1].fin) : null;
    const globalStart = periodeStart ? new Date(periodeStart.getTime()) : null;
    const globalEnd = periodeEnd ? new Date(periodeEnd.getTime() + 24 * 60 * 60 * 1000 - 1) : null;

    const [lecons, exercices, quiz, examens, edtPrimitifItems, semainesEdt] = await Promise.all([
      prisma.lecon.findMany({
        where: {
          ...(globalStart && globalEnd ? { date: { gte: globalStart, lte: globalEnd } } : {}),
          retenu: true,
        },
        select: { id: true, titre: true, categorie: true, ordre: true, classeTypeId: true },
        orderBy: [{ ordre: "asc" }],
      }),
      prisma.exercice.findMany({
        where: {
          ...(globalStart && globalEnd ? { date: { gte: globalStart, lte: globalEnd } } : {}),
          retenu: true,
        },
        select: { id: true, titre: true, categorie: true, ordre: true, classeTypeId: true },
        orderBy: [{ ordre: "asc" }],
      }),
      prisma.quiz.findMany({
        where: {
          ...(globalStart && globalEnd ? { date: { gte: globalStart, lte: globalEnd } } : {}),
          retenu: true,
        },
        select: { id: true, titre: true, categorie: true, ordre: true, classeTypeId: true },
        orderBy: [{ ordre: "asc" }],
      }),
      prisma.examen.findMany({
        where: {
          ...(globalStart && globalEnd ? { date: { gte: globalStart, lte: globalEnd } } : {}),
          retenu: true,
        },
        select: { id: true, titre: true, categorie: true, ordre: true, classeTypeId: true },
        orderBy: [{ ordre: "asc" }],
      }),
      prisma.edtPrimitif.findMany({
        select: {
          jour: true,
          classeId: true,
          classe: { select: { classeTypeId: true, classeType: { select: { label: true } } } },
        },
      }),
      prisma.edtSemaine.findMany({ orderBy: { debut: "asc" } }),
    ]);

    const leconMap = new Map(lecons.map((item) => [item.id, item]));
    const exerciceMap = new Map(exercices.map((item) => [item.id, item]));
    const quizMap = new Map(quiz.map((item) => [item.id, item]));
    const examenMap = new Map(examens.map((item) => [item.id, item]));

    const refSemaine = semainesEdt.find((s) => s.reference) ?? semainesEdt[0] ?? null;
    const refDebut = refSemaine ? new Date(refSemaine.debut) : null;

    const classesParJour = new Map<number, string[]>();
    for (const item of edtPrimitifItems) {
      const label = item.classe?.classeType?.label;
      if (!label || !refDebut) continue;
      const list = classesParJour.get(item.jour) ?? [];
      if (!list.includes(label)) list.push(label);
      classesParJour.set(item.jour, list);
    }

    const classeTypeIds = Array.from(
      new Set(
        [lecons, exercices, quiz, examens]
          .flat()
          .map((item) => item.classeTypeId)
          .filter((id): id is string => Boolean(id)),
      ),
    );

    const classeTypes = await prisma.classeType.findMany({
      where: { id: { in: classeTypeIds } },
      select: { id: true, label: true },
    });

    const classeTypeLabels = new Map(classeTypes.map((ct) => [ct.id, ct.label]));

    const classes = await prisma.classe.findMany({
      select: { id: true, classeTypeId: true, label: true },
    });
    const classeLabels = new Map(classes.map((c) => [c.id, c.label]));
    const classeTypeIdByClasseId = new Map(classes.map((c) => [c.id, c.classeTypeId]));

    const repartitions = await prisma.repartition.findMany({
      where: {
        ...(globalStart && globalEnd
          ? {
              date: {
                gte: globalStart.toISOString().slice(0, 10),
                lte: globalEnd.toISOString().slice(0, 10),
              },
            }
          : {}),
      },
      orderBy: [{ date: "asc" }, { position: "asc" }],
    });

    const items = repartitions.flatMap((repartition) => {
      const entries: { id: string; date: string; type: "lecon" | "exercice" | "quiz" | "examen"; titre: string; categorie: string; ordre: number; classeLabel: string | null }[] = [];
      const classeTypeId = classeTypeIdByClasseId.get(repartition.classeId) ?? null;
      const classeLabel = classeLabels.get(repartition.classeId) ?? null;
      if (repartition.leconId) {
        const lecon = leconMap.get(repartition.leconId);
        if (lecon) {
          entries.push({
            id: repartition.id,
            date: repartition.date,
            type: "lecon",
            titre: lecon.titre,
            categorie: lecon.categorie,
            ordre: lecon.ordre,
            classeLabel,
          });
        }
      }
      if (repartition.exerciceId) {
        const exercice = exerciceMap.get(repartition.exerciceId);
        if (exercice) {
          entries.push({
            id: repartition.id,
            date: repartition.date,
            type: "exercice",
            titre: exercice.titre,
            categorie: exercice.categorie,
            ordre: exercice.ordre,
            classeLabel,
          });
        }
      }
      if (repartition.quizId) {
        const quizItem = quizMap.get(repartition.quizId);
        if (quizItem) {
          entries.push({
            id: repartition.id,
            date: repartition.date,
            type: "quiz",
            titre: quizItem.titre,
            categorie: quizItem.categorie,
            ordre: quizItem.ordre,
            classeLabel,
          });
        }
      }
      if (repartition.examenId) {
        const examen = examenMap.get(repartition.examenId);
        if (examen) {
          entries.push({
            id: repartition.id,
            date: repartition.date,
            type: "examen",
            titre: examen.titre,
            categorie: examen.categorie,
            ordre: examen.ordre,
            classeLabel,
          });
        }
      }
      if (entries.length === 0 && repartition.contenu) {
        entries.push({
          id: repartition.id,
          date: repartition.date,
          type: "lecon",
          titre: repartition.contenu,
          categorie: "",
          ordre: 0,
          classeLabel,
        });
      }
      return entries;
    });

    return NextResponse.json({
      periodes: periodes.map((p) => ({
        id: p.id,
        code: p.code,
        nom: p.nom,
        debut: p.debut.toISOString().slice(0, 10),
        fin: p.fin.toISOString().slice(0, 10),
        ordre: p.ordre,
      })),
      items,
      classesParJour: Object.fromEntries(classesParJour),
    });
  } catch (error) {
    console.error("Erreur GET /api/enseignant/calendrier :", error);
    return NextResponse.json({ error: "Erreur lors du chargement du calendrier." }, { status: 500 });
  }
}
