import { prisma } from "@/lib/prisma";
import { getEdtActor } from "@/lib/enseignant-auth";
import { getEleveActor } from "@/lib/eleve-auth";
import { NextRequest, NextResponse } from "next/server";
import { calendrierEtSemaineCourante } from "@/lib/repartition-queries";

export const dynamic = "force-dynamic";

const SELECT = {
  id: true,
  label: true,
  expo: true,
  periode: true,
  classeTypeId: true,
  enseignantId: true,
  sessionId: true,
  date: true,
  createdAt: true,
  updatedAt: true,
  classeType: { select: { id: true, label: true } },
  enseignant: { select: { id: true, nom: true, prenom: true } },
  _count: { select: { exposesTp: true } },
} as const;

function jourDebut(dateStr: string): Date | null {
  const date = new Date(dateStr);
  if (!date || Number.isNaN(date.getTime())) return null;
  return new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()),
  );
}

function jourFin(dateStr: string): Date | null {
  const date = new Date(dateStr);
  if (!date || Number.isNaN(date.getTime())) return null;
  return new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate(), 23, 59, 59, 999),
  );
}

export async function GET(req: NextRequest) {
  try {
    const actor = await getEdtActor();
    const eleve = actor ? null : await getEleveActor();
    const sp = req.nextUrl.searchParams;
    const classeTypeId = sp.get("classeTypeId") || undefined;
    const enseignantId = sp.get("enseignantId") || undefined;
    const type = sp.get("type") || undefined;
    const dateStr = sp.get("date") || undefined;
    const periodeStr = sp.get("periode") || undefined;
    const semaineParam = sp.get("semaine");

    const [{ calendrier, semaine: semaineEnCours }] = await Promise.all([
      calendrierEtSemaineCourante(),
    ]);

    const semaineSelectionnee = semaineParam ? Number(semaineParam) : null;

    const where: any = {};
    if (actor?.role === "prof" && actor.enseignantId) {
      where.enseignantId = actor.enseignantId;
    }
    if (eleve) {
      // Pour l'élève, on filtre par sa classe -> classeType
      if (!eleve.classeId) {
        return NextResponse.json([]);
      }
      const classe = await prisma.classe.findUnique({
        where: { id: eleve.classeId },
        select: { classeTypeId: true },
      });
      if (!classe?.classeTypeId) return NextResponse.json([]);
      where.classeTypeId = classe.classeTypeId;
    }
    if (enseignantId) {
      where.enseignantId = enseignantId;
    }
    if (classeTypeId) {
      where.classeTypeId = classeTypeId;
    }
    // Filtre par période du programme (1…5) — utilisé pour lancer un lot
    if (periodeStr !== undefined) {
      const periode = Number(periodeStr);
      if (!Number.isFinite(periode)) {
        return NextResponse.json({ error: "Période invalide." }, { status: 400 });
      }
      where.periode = periode;
    }

    // Filtre par semaine : date du sujet comprise dans [lundi, dernier jour travaillé]
    if (semaineSelectionnee != null) {
      const semaineInfo = calendrier.semaines.find((s) => s.n === semaineSelectionnee);
      if (semaineInfo) {
        const lundi = new Date(semaineInfo.lundi);
        const dernier = semaineInfo.joursOuvres.length > 0
          ? semaineInfo.joursOuvres[semaineInfo.joursOuvres.length - 1]
          : 1;
        const dimanche = new Date(lundi.getTime() + (dernier - 1) * 24 * 60 * 60 * 1000);
        lundi.setUTCHours(0, 0, 0, 0);
        dimanche.setUTCHours(23, 59, 59, 999);
        where.date = { gte: lundi, lte: dimanche };
      }
    }

    const exposesFilter: any = {};
    if (type && (type === "EXPOS" || type === "TP")) {
      exposesFilter.type = type;
    }
    if (dateStr) {
      const debut = jourDebut(dateStr);
      const fin = jourFin(dateStr);
      if (!debut || !fin) {
        return NextResponse.json({ error: "Date invalide." }, { status: 400 });
      }
      // Filtre sur la date du sujet lui-même
      where.date = { gte: debut, lte: fin };
    }
    if (Object.keys(exposesFilter).length > 0) {
      where.exposesTp = { some: exposesFilter };
    }

    const items = await prisma.sujetExposeTp.findMany({
      where,
      select: SELECT,
      orderBy: [{ updatedAt: "desc" }],
    });

    return NextResponse.json({ items, calendrier, semaineCourante: semaineEnCours });
  } catch (error) {
    console.error("Erreur GET sujet-expose-tp:", error);
    return NextResponse.json({ error: "Erreur lors du chargement des sujets." }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const actor = await getEdtActor();
    if (!actor || actor.role !== "prof") {
      return NextResponse.json({ error: "Accès non autorisé." }, { status: 403 });
    }

    const body = await req.json();
    const label = String(body.label ?? "").trim();
    const classeTypeId = String(body.classeTypeId ?? "").trim();
    const sessionId = body.sessionId ? String(body.sessionId).trim() : null;
    const dateStr = body.date ? String(body.date).trim() : null;
    const expo = body.expo ? String(body.expo).trim() : null;
    const periode =
      body.periode !== undefined && body.periode !== null && body.periode !== ""
        ? Number(body.periode)
        : null;

    if (!label || !classeTypeId) {
      return NextResponse.json(
        { error: "Le label et le type de classe sont requis." },
        { status: 400 },
      );
    }
    if (periode !== null && !Number.isFinite(periode)) {
      return NextResponse.json(
        { error: "Période invalide." },
        { status: 400 },
      );
    }

    const date = dateStr ? new Date(dateStr) : null;
    if (dateStr && !date) {
      return NextResponse.json({ error: "Date invalide." }, { status: 400 });
    }

    if (sessionId) {
      const session = await prisma.session.findUnique({ where: { id: sessionId }, select: { id: true } });
      if (!session) {
        return NextResponse.json({ error: "Session scolaire introuvable." }, { status: 400 });
      }
    }

    const item = await prisma.sujetExposeTp.create({
      data: {
        label,
        expo,
        periode,
        classeTypeId,
        enseignantId: actor.enseignantId!,
        sessionId: sessionId || undefined,
        date: date || undefined,
      },
      select: SELECT,
    });

    return NextResponse.json(item, { status: 201 });
  } catch (error) {
    console.error("Erreur POST sujet-expose-tp:", error);
    return NextResponse.json({ error: "Erreur lors de la création du sujet." }, { status: 500 });
  }
}