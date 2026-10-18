import { prisma } from "@/lib/prisma";
import { getEdtActor } from "@/lib/enseignant-auth";
import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

const SELECT = {
  id: true,
  label: true,
  expo: true,
  periode: true,
  classeTypeId: true,
  enseignantId: true,
  sessionId: true,
  date: true,
  createdAt: true,
  updatedAt: true,
  classeType: { select: { id: true, label: true } },
  _count: { select: { exposesTp: true } },
} as const;

export async function GET(_req: NextRequest, ctx: Ctx) {
  try {
    const { id } = await ctx.params;
    const item = await prisma.sujetExposeTp.findUnique({
      where: { id },
      select: SELECT,
    });
    if (!item) {
      return NextResponse.json({ error: "Sujet introuvable." }, { status: 404 });
    }
    return NextResponse.json(item);
  } catch (error) {
    console.error("Erreur GET sujet-expose-tp:", error);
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

    const existing = await prisma.sujetExposeTp.findUnique({
      where: { id },
      select: { id: true, enseignantId: true },
    });
    if (!existing) {
      return NextResponse.json({ error: "Sujet introuvable." }, { status: 404 });
    }
    if (existing.enseignantId !== actor.enseignantId) {
      return NextResponse.json(
        { error: "Vous ne pouvez modifier que vos propres sujets." },
        { status: 403 },
      );
    }

    const data: any = {};
    if (body.label !== undefined) {
      const label = String(body.label).trim();
      if (!label) {
        return NextResponse.json({ error: "Le label est requis." }, { status: 400 });
      }
      data.label = label;
    }
    if (body.classeTypeId !== undefined) {
      const classeTypeId = String(body.classeTypeId).trim();
      if (!classeTypeId) {
        return NextResponse.json({ error: "Le type de classe est requis." }, { status: 400 });
      }
      const classeType = await prisma.classeType.findUnique({
        where: { id: classeTypeId },
        select: { id: true },
      });
      if (!classeType) {
        return NextResponse.json({ error: "Type de classe introuvable." }, { status: 400 });
      }
      data.classeTypeId = classeTypeId;
    }
    if (body.sessionId !== undefined) {
      const sessionId = body.sessionId ? String(body.sessionId).trim() : null;
      if (sessionId) {
        const session = await prisma.session.findUnique({
          where: { id: sessionId },
          select: { id: true },
        });
        if (!session) {
          return NextResponse.json({ error: "Session scolaire introuvable." }, { status: 400 });
        }
        data.sessionId = sessionId;
      } else {
        data.sessionId = null;
      }
    }
    if (body.date !== undefined) {
      const dateStr = String(body.date).trim();
      if (!dateStr) {
        data.date = null;
      } else {
        const parsed = new Date(dateStr);
        if (!parsed) {
          return NextResponse.json({ error: "Date invalide." }, { status: 400 });
        }
        data.date = parsed;
      }
    }
    if (body.expo !== undefined) {
      const expo = String(body.expo).trim();
      data.expo = expo === "" ? null : expo;
    }
    if (body.periode !== undefined) {
      if (body.periode === null || body.periode === "") {
        data.periode = null;
      } else {
        const periode = Number(body.periode);
        if (!Number.isFinite(periode)) {
          return NextResponse.json({ error: "Période invalide." }, { status: 400 });
        }
        data.periode = periode;
      }
    }

    const item = await prisma.sujetExposeTp.update({
      where: { id },
      data,
      select: SELECT,
    });

    return NextResponse.json(item);
  } catch (error) {
    console.error("Erreur PATCH sujet-expose-tp:", error);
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
    const existing = await prisma.sujetExposeTp.findUnique({
      where: { id },
      select: { id: true, enseignantId: true },
    });
    if (!existing) {
      return NextResponse.json({ error: "Sujet introuvable." }, { status: 404 });
    }
    if (existing.enseignantId !== actor.enseignantId) {
      return NextResponse.json(
        { error: "Vous ne pouvez supprimer que vos propres sujets." },
        { status: 403 },
      );
    }

    await prisma.sujetExposeTp.delete({ where: { id } });
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Erreur DELETE sujet-expose-tp:", error);
    return NextResponse.json({ error: "Erreur lors de la suppression." }, { status: 500 });
  }
}