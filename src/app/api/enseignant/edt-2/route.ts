import { prisma } from "@/lib/prisma";
import { getEdtActor } from "@/lib/enseignant-auth";
import { NextRequest, NextResponse } from "next/server";
import { assurerSemainesEdt } from "@/lib/edt-semaines";
import { JOURS_EDT, libellePeriode, saisonActiveId } from "@/lib/edt";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const actor = await getEdtActor();
    if (!actor || actor.role !== "prof") {
      return NextResponse.json({ error: "Accès non autorisé." }, { status: 403 });
    }

    const { searchParams } = new URL(req.url);
    const edtSemaineId = searchParams.get("edtSemaineId");
    const saisonIdParam = searchParams.get("saisonId");

    const semainesEdt = await assurerSemainesEdt();
    let targetSemaineId = edtSemaineId ?? semainesEdt.find((s) => s.reference)?.id ?? semainesEdt[0]?.id ?? null;

    if (!targetSemaineId) {
      return NextResponse.json({ error: "Aucune semaine EDT disponible." }, { status: 404 });
    }

    const semaine = semainesEdt.find((s) => s.id === targetSemaineId);
    if (!semaine) {
      return NextResponse.json({ error: "Semaine introuvable." }, { status: 404 });
    }

    const debutSemaine = new Date(semaine.debut);
    const finSemaine = new Date(semaine.fin);
    debutSemaine.setHours(0, 0, 0, 0);
    finSemaine.setHours(23, 59, 59, 999);

    const [edtPrimitifItems, saisons, tousHoraires, lieux, classes, matieres, enseignants] = await Promise.all([
      prisma.edtPrimitif.findMany({
        where: { edtSemaineId: targetSemaineId },
        select: {
          id: true,
          edtSemaineId: true,
          jour: true,
          position: true,
          classeId: true,
          matiereId: true,
          enseignantId: true,
          lieuId: true,
          horaireId: true,
          classe: { select: { id: true, label: true, classeTypeId: true } },
          matiere: { select: { id: true, label: true, abrev: true } },
          enseignant: { select: { id: true, nom: true, prenom: true } },
          lieuEcole: { select: { id: true, label: true, taux: true } },
          horaire: { select: { id: true, debut: true, fin: true, position: true, saisonId: true } },
        },
        orderBy: { position: "asc" },
      }),
      prisma.saisonHoraire.findMany({ orderBy: [{ ordre: "asc" }, { moisDebut: "asc" }] }),
      prisma.horaire.findMany({ orderBy: [{ saisonId: "asc" }, { position: "asc" }] }),
      prisma.lieuEcole.findMany({ select: { id: true, label: true, taux: true }, orderBy: { label: "asc" } }),
      prisma.classe.findMany({
        select: {
          id: true,
          label: true,
          lieuId: true,
          classeType: { select: { id: true, label: true, order: true, levelClasse: { select: { id: true, label: true } } } },
          _count: { select: { eleves: true } },
        },
        orderBy: { label: "asc" },
      }),
      prisma.matiere.findMany({ select: { id: true, label: true, abrev: true, coeff: true }, orderBy: { label: "asc" } }),
      prisma.enseignant.findMany({
        select: { id: true, nom: true, prenom: true, contact: true, matiere: { select: { id: true, label: true, abrev: true } } },
        orderBy: [{ nom: "asc" }, { prenom: "asc" }],
      }),
    ]);

    const classeTypeIds = Array.from(
      new Set(
        edtPrimitifItems
          .map((item) => item.classe?.classeTypeId)
          .filter((id): id is string => Boolean(id)),
      ),
    );

    const [lecons, exercices, quiz, examens] = await Promise.all([
      prisma.lecon.findMany({
        where: { classeTypeId: { in: classeTypeIds }, date: { gte: debutSemaine, lte: finSemaine }, retenu: true },
        select: { id: true, ordre: true, niveau: true, classeTypeId: true, categorie: true, titre: true, explication: true, date: true },
        orderBy: [{ date: "asc" }, { ordre: "asc" }],
      }),
      prisma.exercice.findMany({
        where: { classeTypeId: { in: classeTypeIds }, date: { gte: debutSemaine, lte: finSemaine }, retenu: true },
        select: { id: true, ordre: true, niveau: true, classeTypeId: true, categorie: true, titre: true, reponse: true, date: true },
        orderBy: [{ date: "asc" }, { ordre: "asc" }],
      }),
      prisma.quiz.findMany({
        where: { classeTypeId: { in: classeTypeIds }, date: { gte: debutSemaine, lte: finSemaine }, retenu: true },
        select: { id: true, ordre: true, niveau: true, classeTypeId: true, categorie: true, titre: true, reponse: true, choix: true, date: true },
        orderBy: [{ date: "asc" }, { ordre: "asc" }],
      }),
      prisma.examen.findMany({
        where: { classeTypeId: { in: classeTypeIds }, date: { gte: debutSemaine, lte: finSemaine }, retenu: true },
        select: { id: true, ordre: true, niveau: true, classeTypeId: true, periode: true, categorie: true, titre: true, reponse: true, date: true, createdAt: true, updatedAt: true },
        orderBy: [{ date: "asc" }, { ordre: "asc" }],
      }),
    ]);

    const curriculumByDateAndType = new Map<string, any[]>();
    const addCurriculum = (items: any[], type: string) => {
      for (const item of items) {
        if (!item.date) continue;
        const key = `${item.date}:${item.classeTypeId}`;
        const list = curriculumByDateAndType.get(key) ?? [];
        list.push({ ...item, type });
        curriculumByDateAndType.set(key, list);
      }
    };
    addCurriculum(lecons, "lecon");
    addCurriculum(exercices, "exercice");
    addCurriculum(quiz, "quiz");
    addCurriculum(examens, "examen");

    const grilles = edtPrimitifItems.map((cell) => {
      const cellDate = new Date(debutSemaine);
      cellDate.setDate(cellDate.getDate() + (cell.jour - 1));
      const dateStr = cellDate.toISOString().slice(0, 10);
      const classeTypeId = cell.classe?.classeTypeId ?? null;
      const key = `${dateStr}:${classeTypeId}`;
      const items = classeTypeId ? (curriculumByDateAndType.get(key) ?? []) : [];

      return {
        id: cell.id,
        edtSemaineId: cell.edtSemaineId,
        jour: cell.jour,
        position: cell.position,
        statut: "",
        task: null,
        annee: null,
        date: dateStr,
        horaireId: cell.horaireId,
        classeId: cell.classeId,
        classe: cell.classe
          ? {
              id: cell.classe.id,
              label: cell.classe.label,
              classeType: cell.classe.classeTypeId
                ? { id: cell.classe.classeTypeId, label: classes.find((c) => c.classeType?.id === cell.classe!.classeTypeId)?.classeType?.label ?? "" }
                : null,
            }
          : null,
        enseignantId: cell.enseignantId,
        enseignant: cell.enseignant,
        matiereId: cell.matiereId,
        matiere: cell.matiere,
        lieuId: cell.lieuId,
        lieuEcole: cell.lieuEcole,
        items,
      };
    });

    const activeSaisonId = saisonActiveId(
      saisons.map((s) => ({ id: s.id, moisDebut: s.moisDebut, jourDebut: s.jourDebut })),
    );
    const saisonId = saisonIdParam ?? activeSaisonId ?? saisons[0]?.id ?? null;

    return NextResponse.json({
      edtSemaineId: targetSemaineId,
      semainesEdt,
      saisonId,
      saisons: saisons.map((s) => ({
        id: s.id,
        code: s.code,
        label: s.label,
        moisDebut: s.moisDebut,
        jourDebut: s.jourDebut,
        ordre: s.ordre,
        periode: libellePeriode(
          { moisDebut: s.moisDebut, jourDebut: s.jourDebut },
          saisons.map((ss) => ({ moisDebut: ss.moisDebut, jourDebut: ss.jourDebut })),
        ),
      })),
      horaires: saisonId ? tousHoraires.filter((h) => h.saisonId === saisonId) : [],
      tousHoraires,
      jours: JOURS_EDT.map((j) => ({ valeur: j.valeur, label: j.label, court: j.court })),
      classes,
      enseignants,
      matieres,
      lieux,
      grilles,
      edtPrimitif: edtPrimitifItems,
      lecons: lecons.map((l) => ({ ...l, date: l.date ? l.date.toISOString() : null })),
      exercices: exercices.map((e) => ({ ...e, date: e.date ? e.date.toISOString() : null })),
      quiz: quiz.map((q) => ({ ...q, date: q.date ? q.date.toISOString() : null })),
      examens: examens.map((e) => ({ ...e, date: e.date ? e.date.toISOString() : null })),
    });
  } catch (error) {
    console.error("Erreur GET edt-2 :", error);
    return NextResponse.json({ error: "Erreur lors du chargement de l'emploi du temps 2." }, { status: 500 });
  }
}
