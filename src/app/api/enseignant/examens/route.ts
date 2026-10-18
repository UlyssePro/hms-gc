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
      return NextResponse.json({ classeTypes: [], examens: [], calendrier, semaineCourante: semaineEnCours });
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

    const [examensRows] = await Promise.all([
      prisma.examen.findMany({
        where,
        select: {
          id: true,
          titre: true,
          classeTypeId: true,
          reponse: true,
          ordre: true,
          categorie: true,
          periode: true,
          niveau: true,
          date: true,
          createdAt: true,
          updatedAt: true,
        },
        orderBy: [{ date: "asc" }, { ordre: "asc" }],
      }),
    ]);

    const rows = examensRows.map((item) => ({
      id: item.id,
      titre: item.titre,
      reponse: item.reponse,
      ordre: item.ordre,
      categorie: item.categorie,
      periode: item.periode,
      classeTypeId: item.classeTypeId,
      niveau: item.niveau,
      date: item.date ? item.date.toISOString() : null,
      createdAt: item.createdAt ? item.createdAt.toISOString() : null,
      updatedAt: item.updatedAt ? item.updatedAt.toISOString() : null,
    }));

    return NextResponse.json({ classeTypes: classeTypesAutorisees, examens: rows, calendrier, semaineCourante: semaineEnCours });
  } catch (error) {
    console.error("Erreur GET /api/enseignant/examens :", error);
    return NextResponse.json({ error: "Erreur lors du chargement des examens." }, { status: 500 });
  }
}
