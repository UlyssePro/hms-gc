import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

type Ctx = { params: Promise<{ id: string }> };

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

function normaliser(value: string): string {
  return value
    .toUpperCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^A-Z0-9]/g, "");
}

function lireTaux(value: unknown): { ok: true; taux: number | null } | { ok: false } {
  if (value === undefined || value === null || value === "") {
    return { ok: true, taux: null };
  }
  const n = Number(value);
  if (!Number.isInteger(n) || n < 0) return { ok: false };
  return { ok: true, taux: n };
}

// PATCH /api/lieux/:id — renommer, ajuster la capacité
export async function PATCH(req: NextRequest, ctx: Ctx) {
  try {
    const { id } = await ctx.params;
    const body = await req.json();

    const existant = await prisma.lieuEcole.findUnique({ where: { id } });
    if (!existant) {
      return NextResponse.json({ error: "Salle introuvable." }, { status: 404 });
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
      const autres = await prisma.lieuEcole.findMany({
        where: { id: { not: id } },
        select: { label: true },
      });
      if (autres.some((l) => normaliser(l.label) === normaliser(label))) {
        return NextResponse.json(
          { error: `Une salle « ${label} » existe déjà.` },
          { status: 409 },
        );
      }
      data.label = label;
    }

    if (body.taux !== undefined) {
      const taux = lireTaux(body.taux);
      if (!taux.ok) {
        return NextResponse.json(
          { error: "La capacité doit être un entier positif ou vide." },
          { status: 400 },
        );
      }
      data.taux = taux.taux;
    }

    if (body.sessionId !== undefined) {
      const s = String(body.sessionId).trim();
      data.sessionId = s === "" ? null : s;
    }

    const lieu = await prisma.lieuEcole.update({
      where: { id },
      data,
      select: LIEU_SELECT,
    });
    return NextResponse.json(lieu);
  } catch (error) {
    console.error("Erreur PATCH lieu :", error);
    return NextResponse.json(
      { error: "Erreur lors de la mise à jour de la salle." },
      { status: 500 },
    );
  }
}

// DELETE /api/lieux/:id — refusé si la salle est déjà utilisée
export async function DELETE(_req: NextRequest, ctx: Ctx) {
  try {
    const { id } = await ctx.params;

    const existant = await prisma.lieuEcole.findUnique({
      where: { id },
      include: {
        _count: {
          select: {
            classes: true,
            grillesEmploiTemps: true,
            repartitions: true,
            emploiDuTempsEleves: true,
          },
        },
      },
    });
    if (!existant) {
      return NextResponse.json({ error: "Salle introuvable." }, { status: 404 });
    }

    const c = existant._count;
    const usages: string[] = [];
    if (c.classes > 0) usages.push(`${c.classes} classe(s) rattachée(s)`);
    if (c.grillesEmploiTemps > 0) usages.push(`${c.grillesEmploiTemps} cours en grille`);
    if (c.emploiDuTempsEleves > 0) usages.push(`${c.emploiDuTempsEleves} emplois du temps élèves`);
    if (c.repartitions > 0) usages.push(`${c.repartitions} répartitions`);

    if (usages.length > 0) {
      return NextResponse.json(
        {
          error: `Impossible de supprimer « ${existant.label} » : utilisée par ${usages.join(", ")}.`,
        },
        { status: 409 },
      );
    }

    await prisma.lieuEcole.delete({ where: { id } });
    return NextResponse.json({ ok: true, supprime: existant.label });
  } catch (error) {
    console.error("Erreur DELETE lieu :", error);
    return NextResponse.json(
      { error: "Erreur lors de la suppression de la salle." },
      { status: 500 },
    );
  }
}
