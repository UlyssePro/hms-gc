import { prisma } from "@/lib/prisma";
import { NextRequest, NextResponse } from "next/server";

type Ctx = { params: Promise<{ id: string }> };

function normalizeLabel(raw: unknown): string {
  return String(raw ?? "")
    .trim()
    .toUpperCase()
    .replace(/[ÈÉÊË]/g, "E")
    .replace(/[^A-Z0-9]/g, "");
}

// Mise à jour d'une classe (ClasseType)
export async function PATCH(req: NextRequest, ctx: Ctx) {
  try {
    const { id } = await ctx.params;
    const body = await req.json();

    const data: {
      label?: string;
      order?: number;
      levelClasseId?: string | null;
    } = {};

    if (body.label !== undefined) {
      const label = normalizeLabel(body.label);
      if (!label) {
        return NextResponse.json(
          { error: "Le nom de la classe est requis." },
          { status: 400 },
        );
      }
      const dup = await prisma.classeType.findFirst({
        where: { label, NOT: { id } },
      });
      if (dup) {
        return NextResponse.json(
          { error: "Cette classe existe déjà." },
          { status: 409 },
        );
      }
      data.label = label;
    }
    if (body.order !== undefined) {
      data.order = Number.isFinite(Number(body.order)) ? Number(body.order) : 0;
    }
    if (body.levelClasseId !== undefined) {
      const levelClasseId = body.levelClasseId || null;
      if (levelClasseId) {
        const lvl = await prisma.levelClasse.findUnique({
          where: { id: levelClasseId },
          select: { id: true },
        });
        if (!lvl) {
          return NextResponse.json(
            { error: "Niveau introuvable." },
            { status: 400 },
          );
        }
      }
      data.levelClasseId = levelClasseId;
    }

    const classeType = await prisma.classeType.update({
      where: { id },
      data,
      select: {
        id: true,
        label: true,
        order: true,
        levelClasseId: true,
        levelClasse: { select: { id: true, label: true } },
        _count: { select: { classes: true } },
      },
    });
    return NextResponse.json(classeType);
  } catch (error) {
    console.error("ClasseType PATCH error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}

// Suppression d'une classe (refusée si elle a des sections ou un programme)
export async function DELETE(_req: NextRequest, ctx: Ctx) {
  try {
    const { id } = await ctx.params;

    const classeType = await prisma.classeType.findUnique({
      where: { id },
      select: {
        _count: { select: { classes: true, programmeClasses: true } },
      },
    });
    if (!classeType) {
      return NextResponse.json(
        { error: "Classe introuvable." },
        { status: 404 },
      );
    }

    const { classes, programmeClasses } = classeType._count;
    if (classes > 0 || programmeClasses > 0) {
      return NextResponse.json(
        {
          error:
            "Suppression impossible : cette classe contient des sections ou est liée à un programme.",
        },
        { status: 409 },
      );
    }

    await prisma.classeType.delete({ where: { id } });
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("ClasseType DELETE error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}
