import { prisma } from "@/lib/prisma";
import { NextRequest, NextResponse } from "next/server";

type Ctx = { params: Promise<{ id: string }> };

// Mise à jour d'un niveau
export async function PATCH(req: NextRequest, ctx: Ctx) {
  try {
    const { id } = await ctx.params;
    const body = await req.json();
    const label = String(body.label ?? "").trim();
    if (!label) {
      return NextResponse.json(
        { error: "Le nom du niveau est requis." },
        { status: 400 },
      );
    }

    const dup = await prisma.levelClasse.findFirst({
      where: { label, NOT: { id } },
    });
    if (dup) {
      return NextResponse.json(
        { error: "Ce niveau existe déjà." },
        { status: 409 },
      );
    }

    const level = await prisma.levelClasse.update({
      where: { id },
      data: { label },
      select: { id: true, label: true },
    });
    return NextResponse.json(level);
  } catch (error) {
    console.error("LevelClasse PATCH error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}

// Suppression d'un niveau (refusée s'il contient des classes)
export async function DELETE(_req: NextRequest, ctx: Ctx) {
  try {
    const { id } = await ctx.params;

    const level = await prisma.levelClasse.findUnique({
      where: { id },
      select: { _count: { select: { classeTypes: true } } },
    });
    if (!level) {
      return NextResponse.json(
        { error: "Niveau introuvable." },
        { status: 404 },
      );
    }
    if (level._count.classeTypes > 0) {
      return NextResponse.json(
        {
          error:
            "Suppression impossible : ce niveau contient des classes. Déplacez-les ou supprimez-les d'abord.",
        },
        { status: 409 },
      );
    }

    await prisma.levelClasse.delete({ where: { id } });
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("LevelClasse DELETE error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}
