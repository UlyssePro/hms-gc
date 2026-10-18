import { prisma } from "@/lib/prisma";
import { getEdtActor } from "@/lib/enseignant-auth";
import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";

type FichePresenceRow = {
  id: string;
  eleveId: string;
  classeId: string;
  enseignantId: string;
  sessionId: string | null;
  date: string;
  statut: string;
  remarque: string | null;
  eleve: {
    id: string;
    firstname: string;
    lastname: string;
    photo: string | null;
    genre: { id: string; label: string; gen: string } | null;
    classe: { id: string; label: string } | null;
  };
  classe: { id: string; label: string };
  enseignant: { id: string; nom: string; prenom: string };
};

const SELECT = {
  id: true,
  eleveId: true,
  classeId: true,
  enseignantId: true,
  sessionId: true,
  date: true,
  statut: true,
  remarque: true,
  eleve: {
    select: {
      id: true,
      firstname: true,
      lastname: true,
      photo: true,
      genre: { select: { id: true, label: true, gen: true } },
      classe: { select: { id: true, label: true } },
    },
  },
  classe: { select: { id: true, label: true } },
  enseignant: { select: { id: true, nom: true, prenom: true } },
} as const;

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

    const where: any = { enseignantId: actor.enseignantId! };
    if (classeId) where.classeId = classeId;
    if (dateFrom || dateTo) {
      where.date = {};
      if (dateFrom) where.date.gte = new Date(dateFrom);
      if (dateTo) where.date.lte = new Date(dateTo);
    }

    const fiches = await prisma.fichePresence.findMany({
      where,
      select: SELECT,
      orderBy: [{ date: "desc" }, { eleve: { lastname: "asc" } }, { eleve: { firstname: "asc" } }],
    });

    return NextResponse.json(fiches);
  } catch (error) {
    console.error("Erreur GET fiches-presence:", error);
    return NextResponse.json({ error: "Erreur lors du chargement des fiches de présence." }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const actor = await getEdtActor();
    if (!actor || actor.role !== "prof") {
      return NextResponse.json({ error: "Accès non autorisé." }, { status: 403 });
    }

    const body = await req.json();
    const eleveId = String(body.eleveId ?? "").trim();
    const classeId = String(body.classeId ?? "").trim();
    const dateStr = String(body.date ?? "").trim();
    const statut = String(body.statut ?? "").trim();
    const remarque = body.remarque ? String(body.remarque).trim() : null;
    const sessionId = body.sessionId ? String(body.sessionId).trim() : null;

    if (!eleveId || !classeId || !dateStr || !statut) {
      return NextResponse.json(
        { error: "L'élève, la classe, la date et le statut sont requis." },
        { status: 400 },
      );
    }

    const date = new Date(dateStr);
    if (Number.isNaN(date.getTime())) {
      return NextResponse.json({ error: "Date invalide." }, { status: 400 });
    }

    const eleve = await prisma.eleve.findUnique({
      where: { id: eleveId },
      select: { id: true, classeId: true },
    });
    if (!eleve) {
      return NextResponse.json({ error: "Élève introuvable." }, { status: 404 });
    }
    if (eleve.classeId !== classeId) {
      return NextResponse.json({ error: "Cette classe ne correspond pas à l'élève." }, { status: 400 });
    }

    const fiche = await prisma.fichePresence.create({
      data: {
        eleveId,
        classeId,
        enseignantId: actor.enseignantId!,
        sessionId: sessionId || null,
        date,
        statut,
        remarque: remarque || null,
      },
      select: SELECT,
    });

    return NextResponse.json(fiche, { status: 201 });
  } catch (error) {
    console.error("Erreur POST fiches-presence:", error);
    return NextResponse.json({ error: "Erreur lors de la création de la fiche de présence." }, { status: 500 });
  }
}
