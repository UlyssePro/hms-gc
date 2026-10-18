import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { libellePeriode, moisValide, jourValide } from "@/lib/edt";

type Ctx = { params: Promise<{ id: string }> };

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

async function toutesLesSaisons() {
  return prisma.saisonHoraire.findMany({
    select: SAISON_SELECT,
    orderBy: [{ ordre: "asc" }, { moisDebut: "asc" }],
  });
}

// PATCH /api/edt/saisons/:id — renommer, déplacer le début, réordonner
export async function PATCH(req: NextRequest, ctx: Ctx) {
  try {
    const { id } = await ctx.params;
    const body = await req.json();

    const existante = await prisma.saisonHoraire.findUnique({ where: { id } });
    if (!existante) {
      return NextResponse.json(
        { error: "Saison introuvable." },
        { status: 404 },
      );
    }

    const data: Record<string, unknown> = {};

    if (body.label !== undefined) {
      const label = String(body.label).trim();
      if (!label) {
        return NextResponse.json(
          { error: "Le libellé ne peut pas être vide." },
          { status: 400 },
        );
      }
      data.label = label;
    }

    if (body.code !== undefined) {
      const code = String(body.code).trim().toUpperCase();
      if (!code) {
        return NextResponse.json(
          { error: "Le code ne peut pas être vide." },
          { status: 400 },
        );
      }
      const doublon = await prisma.saisonHoraire.findUnique({
        where: { code },
      });
      if (doublon && doublon.id !== id) {
        return NextResponse.json(
          {
            error: `Le code « ${code} » est déjà utilisé par « ${doublon.label} ».`,
          },
          { status: 409 },
        );
      }
      data.code = code;
    }

    const moisDebut =
      body.moisDebut !== undefined
        ? Number(body.moisDebut)
        : existante.moisDebut;
    const jourDebut =
      body.jourDebut !== undefined
        ? Number(body.jourDebut)
        : existante.jourDebut;

    if (body.moisDebut !== undefined || body.jourDebut !== undefined) {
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
      data.moisDebut = moisDebut;
      data.jourDebut = jourDebut;
    }

    if (body.ordre !== undefined && body.ordre !== null && body.ordre !== "") {
      data.ordre = Number(body.ordre);
    }
    if (body.sessionId !== undefined) {
      const s = String(body.sessionId).trim();
      data.sessionId = s === "" ? null : s;
    }

    await prisma.saisonHoraire.update({ where: { id }, data });

    const saisons = await toutesLesSaisons();
    const maj = saisons.find((s) => s.id === id);
    return NextResponse.json({
      ...maj,
      periode: maj ? libellePeriode(maj, saisons) : null,
    });
  } catch (error) {
    console.error("Erreur PATCH saison :", error);
    return NextResponse.json(
      { error: "Erreur lors de la mise à jour de la saison." },
      { status: 500 },
    );
  }
}

// DELETE /api/edt/saisons/:id — supprime le jeu et ses créneaux (cascade)
export async function DELETE(_req: NextRequest, ctx: Ctx) {
  try {
    const { id } = await ctx.params;

    const existante = await prisma.saisonHoraire.findUnique({
      where: { id },
      include: { _count: { select: { horaires: true } } },
    });
    if (!existante) {
      return NextResponse.json(
        { error: "Saison introuvable." },
        { status: 404 },
      );
    }

    const restantes = await prisma.saisonHoraire.count();
    if (restantes <= 1) {
      return NextResponse.json(
        {
          error:
            "Impossible de supprimer la dernière saison : la grille n'aurait plus aucun horaire.",
        },
        { status: 409 },
      );
    }

    await prisma.saisonHoraire.delete({ where: { id } });

    const saisons = await toutesLesSaisons();
    return NextResponse.json({
      ok: true,
      supprime: existante.label,
      creneauxSupprimes: existante._count.horaires,
      saisons: saisons.map((s) => ({
        ...s,
        periode: libellePeriode(s, saisons),
      })),
    });
  } catch (error) {
    console.error("Erreur DELETE saison :", error);
    return NextResponse.json(
      { error: "Erreur lors de la suppression de la saison." },
      { status: 500 },
    );
  }
}
