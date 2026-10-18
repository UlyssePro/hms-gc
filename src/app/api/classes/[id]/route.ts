import { prisma } from "@/lib/prisma";
import { NextRequest, NextResponse } from "next/server";

type Ctx = { params: Promise<{ id: string }> };

// Mise à jour d'une section (Classe)
export async function PATCH(req: NextRequest, ctx: Ctx) {
  try {
    const { id } = await ctx.params;
    const body = await req.json();

    const data: { label?: string; classeTypeId?: string | null } = {};

    if (body.label !== undefined) {
      const label = String(body.label).trim().toUpperCase();
      if (!label) {
        return NextResponse.json(
          { error: "Le nom de la section est requis." },
          { status: 400 },
        );
      }
      data.label = label;
    }
    if (body.classeTypeId !== undefined) {
      const classeTypeId = body.classeTypeId || null;
      if (classeTypeId) {
        const ct = await prisma.classeType.findUnique({
          where: { id: classeTypeId },
          select: { id: true },
        });
        if (!ct) {
          return NextResponse.json(
            { error: "Classe introuvable." },
            { status: 400 },
          );
        }
      }
      data.classeTypeId = classeTypeId;
    }

    const classe = await prisma.classe.update({
      where: { id },
      data,
      select: {
        id: true,
        label: true,
        classeType: { select: { label: true } },
      },
    });
    return NextResponse.json(classe);
  } catch (error) {
    console.error("Classe PATCH error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}

// Suppression d'une section (refusée si elle contient des élèves)
export async function DELETE(_req: NextRequest, ctx: Ctx) {
  try {
    const { id } = await ctx.params;

    const classe = await prisma.classe.findUnique({
      where: { id },
      select: { _count: { select: { eleves: true } } },
    });
    if (!classe) {
      return NextResponse.json(
        { error: "Section introuvable." },
        { status: 404 },
      );
    }
    if (classe._count.eleves > 0) {
      return NextResponse.json(
        {
          error:
            "Suppression impossible : cette section contient des élèves.",
        },
        { status: 409 },
      );
    }

    await prisma.classe.delete({ where: { id } });
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Classe DELETE error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}
