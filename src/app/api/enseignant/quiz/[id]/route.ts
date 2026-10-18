import { prisma } from "@/lib/prisma";
import { getEdtActor } from "@/lib/enseignant-auth";
import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const actor = await getEdtActor();
    if (!actor || actor.role !== "prof") {
      return NextResponse.json({ error: "Accès non autorisé." }, { status: 403 });
    }

    const { id } = await params;
    const body = (await req.json()) as { date?: string };
    if (!body.date) {
      return NextResponse.json({ error: "Date requise." }, { status: 400 });
    }

    const quiz = await prisma.quiz.findUnique({
      where: { id },
      select: { id: true },
    });
    if (!quiz) {
      return NextResponse.json({ error: "Quiz introuvable." }, { status: 404 });
    }

    const updated = await prisma.quiz.update({
      where: { id },
      data: { date: new Date(body.date) },
      select: { id: true, date: true },
    });

    return NextResponse.json({
      id: updated.id,
      date: updated.date ? updated.date.toISOString().slice(0, 10) : null,
    });
  } catch (error) {
    console.error("Erreur PATCH /api/enseignant/quiz/[id] :", error);
    return NextResponse.json({ error: "Erreur lors de la mise à jour." }, { status: 500 });
  }
}
