import { prisma } from "@/lib/prisma";
import { getEdtActor } from "@/lib/enseignant-auth";
import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";

type RepartitionRow = {
  id: string;
  date: string;
  enseignantId: string;
  classeId: string;
  position: number;
  leconId: string | null;
  exerciceId: string | null;
  quizId: string | null;
  examenId: string | null;
  contenu: string | null;
};

export async function GET(req: NextRequest) {
  try {
    const actor = await getEdtActor();
    if (!actor || actor.role !== "prof") {
      return NextResponse.json({ error: "Accès non autorisé." }, { status: 403 });
    }

    const sp = req.nextUrl.searchParams;
    const classeId = sp.get("classeId") || undefined;
    const dateFrom = sp.get("dateFrom") || undefined;
    const dateTo = sp.get("dateTo") || undefined;
    const positionParam = sp.get("position");

    const where: any = { enseignantId: actor.enseignantId! };
    if (classeId) where.classeId = classeId;
    if (positionParam && !Number.isNaN(Number(positionParam))) {
      where.position = Number(positionParam);
    }
    if (dateFrom || dateTo) {
      where.date = {};
      if (dateFrom) where.date.gte = dateFrom;
      if (dateTo) where.date.lte = dateTo;
    }

    const repartitions = await prisma.repartition.findMany({
      where,
      orderBy: { date: "asc" },
    });

    return NextResponse.json(repartitions);
  } catch (error) {
    console.error("Erreur GET /api/repartitions :", error);
    return NextResponse.json({ error: "Erreur lors du chargement des répartitions." }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const actor = await getEdtActor();
    if (!actor || actor.role !== "prof") {
      return NextResponse.json({ error: "Accès non autorisé." }, { status: 403 });
    }

    const body = await req.json();
    const date = String(body.date ?? "").trim();
    const classeId = String(body.classeId ?? "").trim();
    const position = Number.isInteger(Number(body.position)) ? Number(body.position) : null;
    const leconId = body.leconId || null;
    const exerciceId = body.exerciceId || null;
    const quizId = body.quizId || null;
    const examenId = body.examenId || null;
    const contenu = body.contenu ? String(body.contenu).trim() : null;

    if (!date || !classeId) {
      return NextResponse.json(
        { error: "La date et la classe sont requises." },
        { status: 400 },
      );
    }

    const repartition = await prisma.repartition.create({
      data: {
        date,
        enseignantId: actor.enseignantId!,
        classeId,
        position,
        leconId,
        exerciceId,
        quizId,
        examenId,
        contenu,
      },
    });

    return NextResponse.json(repartition, { status: 201 });
  } catch (error) {
    console.error("Erreur POST /api/repartitions :", error);
    return NextResponse.json({ error: "Erreur lors de la création de la répartition." }, { status: 500 });
  }
}
