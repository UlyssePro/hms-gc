import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth.actions";
import { normalizeRole } from "@/lib/role";
import { calendrierEtSemaineCourante } from "@/lib/repartition-queries";

export const dynamic = "force-dynamic";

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
      return NextResponse.json({ examens: [], calendrier: null, semaineCourante: 1 });
    }

    const classe = await prisma.classe.findUnique({
      where: { id: eleve.classeId },
      select: { id: true, label: true, classeTypeId: true },
    });

    const semaineParam = _req.nextUrl.searchParams.get("semaine");
    const classeTypeParam = _req.nextUrl.searchParams.get("classeTypeId");
    const classeTypeFilter =
      classeTypeParam && classeTypeParam !== "__none__"
        ? classeTypeParam
        : undefined;

    const [{ calendrier, semaine: semaineEnCours }] =
      await Promise.all([calendrierEtSemaineCourante()]);

    const semaineSelectionnee = semaineParam
      ? Number(semaineParam)
      : semaineEnCours;
    const lundiSemaine = calendrier?.semaines.find(
      (s) => s.n === semaineSelectionnee,
    )?.lundi;
    const lundiDate = lundiSemaine ? new Date(lundiSemaine) : null;
    const dimancheDate = lundiDate
      ? new Date(lundiDate.getTime() + 6 * 24 * 60 * 60 * 1000)
      : null;

    const where: Record<string, unknown> = {};
    if (classe?.classeTypeId) {
      where.classeTypeId = classeTypeFilter ?? classe.classeTypeId;
    }
    if (lundiDate && dimancheDate) {
      where.date = {
        gte: lundiDate,
        lte: dimancheDate,
      };
    }

    const [examens, classeTypes, reponsesEleve] = await Promise.all([
      prisma.examen.findMany({
        where,
        select: {
          id: true,
          ordre: true,
          niveau: true,
          classeTypeId: true,
          periode: true,
          categorie: true,
          titre: true,
          reponse: true,
          date: true,
          createdAt: true,
          updatedAt: true,
        },
        orderBy: [{ ordre: "asc" }],
      }),
      prisma.classeType.findMany({
        where: {
          id: classeTypeFilter ?? classe?.classeTypeId ?? "",
        },
        select: { id: true, label: true, order: true },
        orderBy: { order: "asc" },
      }),
      prisma.reponseExamen.findMany({
        where: { eleveId: eleve.id },
        select: { examenId: true, reponseEleve: true },
      }),
    ]);

    const reponseParExamen = new Map(
      reponsesEleve.map((r) => [r.examenId, r.reponseEleve]),
    );

    const examensAvecReponses = examens.map((e) => ({
      ...e,
      reponseEleve: reponseParExamen.get(e.id) ?? null,
    }));

    return NextResponse.json({ classeTypes, examens: examensAvecReponses, calendrier, semaineCourante: semaineEnCours });
  } catch (error) {
    console.error("Erreur GET /api/eleves/me/examens :", error);
    return NextResponse.json(
      { error: "Erreur lors du chargement des examens." },
      { status: 500 },
    );
  }
}
