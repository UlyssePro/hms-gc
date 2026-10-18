import { prisma } from "@/lib/prisma";
import { getEdtActor } from "@/lib/enseignant-auth";
import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export async function PATCH(req: NextRequest, ctx: Ctx) {
  try {
    const actor = await getEdtActor();
    if (!actor || actor.role !== "prof") {
      return NextResponse.json({ error: "Accès non autorisé." }, { status: 403 });
    }

    const { id } = await ctx.params;
    const body = await req.json();
    const date = body.date ? String(body.date).trim() : undefined;
    const classeId = body.classeId ? String(body.classeId).trim() : undefined;
    const position = body.position != null && Number.isInteger(Number(body.position)) ? Number(body.position) : undefined;
    const leconId = body.leconId || null;
    const exerciceId = body.exerciceId || null;
    const quizId = body.quizId || null;
    const examenId = body.examenId || null;
    const contenu = body.contenu ? String(body.contenu).trim() : null;

    const repartition = await prisma.repartition.update({
      where: { id },
      data: {
        ...(date ? { date } : {}),
        ...(classeId ? { classeId } : {}),
        ...(position !== undefined ? { position } : {}),
        leconId,
        exerciceId,
        quizId,
        examenId,
        contenu,
      },
    });

    return NextResponse.json(repartition);
  } catch (error) {
    console.error("Erreur PATCH /api/repartitions/[id] :", error);
    return NextResponse.json({ error: "Erreur lors de la modification de la répartition." }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest, ctx: Ctx) {
  try {
    const actor = await getEdtActor();
    if (!actor || actor.role !== "prof") {
      return NextResponse.json({ error: "Accès non autorisé." }, { status: 403 });
    }

    const { id } = await ctx.params;

    await prisma.repartition.delete({
      where: { id },
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Erreur DELETE /api/repartitions/[id] :", error);
    return NextResponse.json({ error: "Erreur lors de la suppression de la répartition." }, { status: 500 });
  }
}
