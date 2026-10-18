import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth.actions";
import { normalizeRole } from "@/lib/role";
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
      return NextResponse.json({ classeTypes: [], lecons: [] });
    }

    const classe = await prisma.classe.findUnique({
      where: { id: eleve.classeId },
      select: { id: true, label: true, classeTypeId: true },
    });

    const semaineParam = _req.nextUrl.searchParams.get("semaine");
    const semaine = semaineParam ? Number(semaineParam) : null;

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

    const semaineSelectionnee = semaine ?? semaineEnCours;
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

    const leconIds = Array.from(
      new Set(
        repartitionsFiltrees
          .map((r) => r.leconId)
          .filter((id): id is string => !!id),
      ),
    );

    const where: Record<string, unknown> = {};
    if (classe?.classeTypeId) {
      where.classeTypeId = classe.classeTypeId;
    }
    if (leconIds.length > 0) {
      where.id = { in: leconIds };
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
        orderBy: { ordre: "asc" },
      }),
      classe?.classeTypeId
        ? prisma.classeType.findMany({
            where: { id: classe.classeTypeId },
            select: { id: true, label: true, order: true },
            orderBy: { order: "asc" },
          })
        : Promise.resolve([]),
    ]);

    return NextResponse.json({ classeTypes, lecons, calendrier, semaineCourante: semaineEnCours });
  } catch (error) {
    console.error("Erreur GET /api/eleves/me/lecons :", error);
    return NextResponse.json(
      { error: "Erreur lors du chargement des leçons." },
      { status: 500 },
    );
  }
}
