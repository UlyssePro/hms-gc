import { prisma } from "@/lib/prisma";
import { getEdtActor } from "@/lib/enseignant-auth";
import { NextRequest, NextResponse } from "next/server";

type Ctx = { params: Promise<{ id: string }> };

const SELECT = {
  id: true,
  questionId: true,
  numeros: true,
  contenu: true,
  note: true,
  type: true,
  date: true,
  createdAt: true,
  updatedAt: true,
  question: {
    select: {
      id: true,
      label: true,
      classeTypeId: true,
      enseignantId: true,
      sessionId: true,
      date: true,
    },
  },
} as const;

export const dynamic = "force-dynamic";

export async function GET(_req: NextRequest, ctx: Ctx) {
  try {
    const { id } = await ctx.params;
    const item = await prisma.exposeTp.findUnique({
      where: { id },
      select: SELECT,
    });
    if (!item) {
      return NextResponse.json({ error: "Exposé/TP introuvable." }, { status: 404 });
    }
    return NextResponse.json(item);
  } catch (error) {
    console.error("Erreur GET expose-tp:", error);
    return NextResponse.json({ error: "Erreur lors du chargement." }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest, ctx: Ctx) {
  try {
    const actor = await getEdtActor();
    if (!actor || actor.role !== "prof") {
      return NextResponse.json({ error: "Accès non autorisé." }, { status: 403 });
    }

    const { id } = await ctx.params;
    const body = await req.json();

    const existing = await prisma.exposeTp.findUnique({
      where: { id },
      select: {
        id: true,
        question: { select: { enseignantId: true, classeTypeId: true, sessionId: true } },
      },
    });
    if (!existing) {
      return NextResponse.json({ error: "Exposé/TP introuvable." }, { status: 404 });
    }
    if (existing.question.enseignantId !== actor.enseignantId) {
      return NextResponse.json(
        { error: "Vous ne pouvez modifier que vos propres éléments." },
        { status: 403 },
      );
    }

    const data: any = {};
    if (body.questionId !== undefined) {
      const questionId = String(body.questionId).trim();
      const sujet = await prisma.sujetExposeTp.findFirst({
        where: { id: questionId, enseignantId: actor.enseignantId! },
        select: { id: true },
      });
      if (!sujet) {
        return NextResponse.json({ error: "Sujet introuvable." }, { status: 400 });
      }
      data.questionId = sujet.id;
    } else if (body.question !== undefined) {
      const questionLabel = String(body.question).trim();
      if (!questionLabel) {
        return NextResponse.json({ error: "Le sujet est requis." }, { status: 400 });
      }
      // Find or create new SujetExposeTp
      let sujet = await prisma.sujetExposeTp.findFirst({
        where: {
          label: questionLabel,
          classeTypeId: existing.question.classeTypeId,
          enseignantId: actor.enseignantId!,
        },
        select: { id: true },
      });
      if (!sujet) {
        sujet = await prisma.sujetExposeTp.create({
          data: {
            label: questionLabel,
            classeTypeId: existing.question.classeTypeId,
            enseignantId: actor.enseignantId!,
            sessionId: existing.question.sessionId || undefined,
          },
          select: { id: true },
        });
      }
      data.questionId = sujet.id;
    }
    if (body.numeros !== undefined) data.numeros = Array.isArray(body.numeros) ? body.numeros : [];
    if (body.contenu !== undefined) data.contenu = String(body.contenu).trim();
    // Handle note as a numeric note value
    let noteValue = null;
    if (body.note !== undefined && body.note !== null && body.note !== "") {
      const numericValue = Number(body.note);
      if (!isNaN(numericValue)) {
        noteValue = numericValue;
      }
    }
    if (body.note !== undefined) data.note = noteValue;
    if (body.type !== undefined) {
      const t = String(body.type).trim();
      if (t !== "EXPOS" && t !== "TP") {
        return NextResponse.json({ error: "Type invalide." }, { status: 400 });
      }
      data.type = t;
    }
    if (body.date !== undefined) {
      const dateStr = String(body.date).trim();
      const parsed = dateStr ? new Date(dateStr) : null;
      if (dateStr && !parsed) {
        return NextResponse.json({ error: "Date invalide." }, { status: 400 });
      }
      data.date = parsed || undefined;
    }

    if (data.sessionId !== undefined && data.sessionId) {
      const session = await prisma.session.findUnique({ where: { id: data.sessionId }, select: { id: true } });
      if (!session) {
        return NextResponse.json({ error: "Session scolaire introuvable." }, { status: 400 });
      }
    }

    const item = await prisma.exposeTp.update({
      where: { id },
      data,
      select: SELECT,
    });

    return NextResponse.json(item);
  } catch (error) {
    console.error("Erreur PATCH expose-tp:", error);
    return NextResponse.json({ error: "Erreur lors de la mise à jour." }, { status: 500 });
  }
}

export async function DELETE(_req: NextRequest, ctx: Ctx) {
  try {
    const actor = await getEdtActor();
    if (!actor || actor.role !== "prof") {
      return NextResponse.json({ error: "Accès non autorisé." }, { status: 403 });
    }

    const { id } = await ctx.params;
    const existing = await prisma.exposeTp.findUnique({
      where: { id },
      select: { id: true, question: { select: { enseignantId: true } } },
    });
    if (!existing) {
      return NextResponse.json({ error: "Exposé/TP introuvable." }, { status: 404 });
    }
    if (existing.question.enseignantId !== actor.enseignantId) {
      return NextResponse.json({ error: "Vous ne pouvez supprimer que vos propres éléments." }, { status: 403 });
    }

    await prisma.exposeTp.delete({ where: { id } });
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Erreur DELETE expose-tp:", error);
    return NextResponse.json({ error: "Erreur lors de la suppression." }, { status: 500 });
  }
}