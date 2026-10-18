import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { libellePeriode, moisValide, jourValide } from "@/lib/edt";

const SAISON_SELECT = {
  id: true,
  code: true,
  label: true,
  moisDebut: true,
  jourDebut: true,
  ordre: true,
  sessionId: true,
  _count: { select: { horaires: true } },
} as const;

/**
 * Une saison = un jeu de créneaux horaires. La fin de période n'est pas
 * stockée : elle est déduite (veille du début de la saison suivante), ce qui
 * interdit tout trou ou chevauchement entre deux saisons.
 */
function avecPeriode<T extends { moisDebut: number; jourDebut: number }>(
  saison: T,
  toutes: T[],
): T & { periode: string } {
  return { ...saison, periode: libellePeriode(saison, toutes) };
}

// GET /api/edt/saisons — liste des jeux de créneaux avec leur période
export async function GET() {
  try {
    const saisons = await prisma.saisonHoraire.findMany({
      select: SAISON_SELECT,
      orderBy: [{ ordre: "asc" }, { moisDebut: "asc" }],
    });
    return NextResponse.json(saisons.map((s) => avecPeriode(s, saisons)));
  } catch (error) {
    console.error("Erreur GET saisons :", error);
    return NextResponse.json(
      { error: "Erreur lors du chargement des saisons." },
      { status: 500 },
    );
  }
}

// POST /api/edt/saisons — créer un jeu de créneaux
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();

    const label = String(body.label ?? "").trim();
    const code = String(body.code ?? "")
      .trim()
      .toUpperCase();
    const moisDebut = Number(body.moisDebut);
    const jourDebut = Number(body.jourDebut ?? 1);

    if (!label || !code) {
      return NextResponse.json(
        { error: "Le libellé et le code sont requis." },
        { status: 400 },
      );
    }
    if (!moisValide(moisDebut)) {
      return NextResponse.json(
        { error: "Le mois de début doit être compris entre 1 et 12." },
        { status: 400 },
      );
    }
    if (!jourValide(moisDebut, jourDebut)) {
      return NextResponse.json(
        { error: "Le jour de début n'existe pas dans ce mois." },
        { status: 400 },
      );
    }

    const doublon = await prisma.saisonHoraire.findUnique({ where: { code } });
    if (doublon) {
      return NextResponse.json(
        {
          error: `Le code « ${code} » est déjà utilisé par « ${doublon.label} ».`,
        },
        { status: 409 },
      );
    }

    const ordre =
      body.ordre === undefined || body.ordre === null || body.ordre === ""
        ? (await prisma.saisonHoraire.count()) + 1
        : Number(body.ordre);

    const sessionId = body.sessionId ? String(body.sessionId).trim() : null;

    const saison = await prisma.saisonHoraire.create({
      data: {
        label,
        code,
        moisDebut,
        jourDebut,
        ordre,
        ...(sessionId ? { sessionId } : {}),
      },
      select: SAISON_SELECT,
    });

    const toutes = await prisma.saisonHoraire.findMany({
      select: SAISON_SELECT,
    });
    return NextResponse.json(avecPeriode(saison, toutes), { status: 201 });
  } catch (error) {
    console.error("Erreur POST saisons :", error);
    return NextResponse.json(
      { error: "Erreur lors de la création de la saison." },
      { status: 500 },
    );
  }
}
