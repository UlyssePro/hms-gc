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

type ClasseTypeRow = {
  id: string;
  label: string;
  order: number;
};

type ApiResponse = {
  classeTypes: ClasseTypeRow[];
  lecons: LeconRow[];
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
      return NextResponse.json({ classeTypes: [], lecons: [], calendrier, semaineCourante: semaineEnCours });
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

    if (dateFromParam && dateToParam) {
      const dateFrom = new Date(dateFromParam);
      const dateTo = new Date(dateToParam);
      dateFrom.setHours(0, 0, 0, 0);
      dateTo.setHours(23, 59, 59, 999);
      where.date = { gte: dateFrom, lte: dateTo };
    } else if (lundiDate && dimancheDate) {
      where.date = { gte: lundiDate, lte: dimancheDate };
    }

    const [lecons, classeTypes] = await Promise.all([
      prisma.lecon.findMany({
        where,
        select: {
          id: true,
          ordre: true,
          niveau: true,
          classeTypeId: true,
          categorie: true,
          titre: true,
          explication: true,
          date: true,
        },
        orderBy: [{ date: "asc" }, { ordre: "asc" }],
      }),
      prisma.classeType.findMany({
        where: {
          id: { in: Array.from(classeTypeIds) },
        },
        select: { id: true, label: true, order: true },
        orderBy: { order: "asc" },
      }),
    ]);

    return NextResponse.json({ classeTypes, lecons, calendrier, semaineCourante: semaineEnCours });
  } catch (error) {
    console.error("Erreur GET /api/enseignant/lecons :", error);
    return NextResponse.json({ error: "Erreur lors du chargement des leçons." }, { status: 500 });
  }
}
