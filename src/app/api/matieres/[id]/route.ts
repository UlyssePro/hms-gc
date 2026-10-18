import { prisma } from "@/lib/prisma";
import { NextRequest, NextResponse } from "next/server";

type Ctx = { params: Promise<{ id: string }> };

// Mise à jour d'une matière
export async function PATCH(req: NextRequest, ctx: Ctx) {
  try {
    const { id } = await ctx.params;
    const body = await req.json();

    const data: {
      label?: string;
      abrev?: string | null;
      coeff?: string | null;
    } = {};
    if (body.label !== undefined) {
      const label = String(body.label).trim();
      if (!label) {
        return NextResponse.json(
          { error: "Le nom de la matière est requis." },
          { status: 400 },
        );
      }
      const dup = await prisma.matiere.findFirst({
        where: { label, NOT: { id } },
      });
      if (dup) {
        return NextResponse.json(
          { error: "Cette matière existe déjà." },
          { status: 409 },
        );
      }
      data.label = label;
    }
    if (body.abrev !== undefined) {
      data.abrev = body.abrev ? String(body.abrev).trim() : null;
    }
    if (body.coeff !== undefined) {
      data.coeff = body.coeff ? String(body.coeff).trim() : null;
    }

    const matiere = await prisma.matiere.update({
      where: { id },
      data,
      select: {
        id: true,
        label: true,
        abrev: true,
        coeff: true,
        _count: { select: { programmes: true, enseignants: true } },
      },
    });

    return NextResponse.json(matiere);
  } catch (error) {
    console.error("Matiere PATCH error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}

// Suppression d'une matière (refusée si rattachée à des programmes/enseignants)
export async function DELETE(_req: NextRequest, ctx: Ctx) {
  try {
    const { id } = await ctx.params;

    const matiere = await prisma.matiere.findUnique({
      where: { id },
      select: {
        _count: {
          select: { programmes: true, enseignants: true, notes: true },
        },
      },
    });
    if (!matiere) {
      return NextResponse.json(
        { error: "Matière introuvable." },
        { status: 404 },
      );
    }

    const { programmes, enseignants, notes } = matiere._count;
    if (programmes > 0 || enseignants > 0 || notes > 0) {
      return NextResponse.json(
        {
          error:
            "Suppression impossible : cette matière est utilisée (programmes, enseignants ou notes).",
        },
        { status: 409 },
      );
    }

    await prisma.matiere.delete({ where: { id } });
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Matiere DELETE error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}
