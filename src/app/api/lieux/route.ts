import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

const LIEU_SELECT = {
  id: true,
  label: true,
  taux: true,
  sessionId: true,
  _count: {
    select: {
      classes: true,
      grillesEmploiTemps: true,
    },
  },
} as const;

/** Normalise un libellé pour la détection de doublons : « Salle  A » → « SALLEA ». */
function normaliser(value: string): string {
  return value
    .toUpperCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^A-Z0-9]/g, "");
}

/** `taux` = capacité de la salle. Vide/null → illimité (aucune alerte). */
function lireTaux(value: unknown): { ok: true; taux: number | null } | { ok: false } {
  if (value === undefined || value === null || value === "") {
    return { ok: true, taux: null };
  }
  const n = Number(value);
  if (!Number.isInteger(n) || n < 0) return { ok: false };
  return { ok: true, taux: n };
}

// GET /api/lieux — salles et lieux de cours
export async function GET() {
  try {
    const lieux = await prisma.lieuEcole.findMany({
      select: LIEU_SELECT,
      orderBy: { label: "asc" },
    });
    return NextResponse.json(lieux);
  } catch (error) {
    console.error("Erreur GET lieux :", error);
    return NextResponse.json(
      { error: "Erreur lors du chargement des salles." },
      { status: 500 },
    );
  }
}

// POST /api/lieux — créer une salle
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();

    const label = String(body.label ?? "").trim();
    if (!label) {
      return NextResponse.json(
        { error: "Le libellé de la salle est requis." },
        { status: 400 },
      );
    }

    const taux = lireTaux(body.taux);
    if (!taux.ok) {
      return NextResponse.json(
        { error: "La capacité doit être un entier positif ou vide." },
        { status: 400 },
      );
    }

    const existants = await prisma.lieuEcole.findMany({
      select: { id: true, label: true },
    });
    const doublon = existants.find(
      (l) => normaliser(l.label) === normaliser(label),
    );
    if (doublon) {
      return NextResponse.json(
        { error: `La salle « ${doublon.label} » existe déjà.` },
        { status: 409 },
      );
    }

    const sessionId = body.sessionId ? String(body.sessionId).trim() : null;

    const lieu = await prisma.lieuEcole.create({
      data: {
        label,
        taux: taux.taux,
        ...(sessionId ? { sessionId } : {}),
      },
      select: LIEU_SELECT,
    });

    return NextResponse.json(lieu, { status: 201 });
  } catch (error) {
    console.error("Erreur POST lieux :", error);
    return NextResponse.json(
      { error: "Erreur lors de la création de la salle." },
      { status: 500 },
    );
  }
}
