import { prisma } from "@/lib/prisma";
import { getEdtActor } from "@/lib/enseignant-auth";
import { NextRequest, NextResponse } from "next/server";

type Ctx = { params: Promise<{ id: string }> };

const SELECT = {
  id: true,
  eleveId: true,
  classeId: true,
  enseignantId: true,
  sessionId: true,
  date: true,
  statut: true,
  remarque: true,
  eleve: {
    select: {
      id: true,
      firstname: true,
      lastname: true,
      photo: true,
      genre: { select: { id: true, label: true, gen: true } },
      classe: { select: { id: true, label: true } },
    },
  },
  classe: { select: { id: true, label: true } },
  enseignant: { select: { id: true, nom: true, prenom: true } },
} as const;

export async function PATCH(req: NextRequest, ctx: Ctx) {
  try {
    const actor = await getEdtActor();
    if (!actor || actor.role !== "prof") {
      return NextResponse.json({ error: "Accès non autorisé." }, { status: 403 });
    }

    const { id } = await ctx.params;
    const body = await req.json();

    const existing = await prisma.fichePresence.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Fiche de présence introuvable." }, { status: 404 });
    }
    if (existing.enseignantId !== actor.enseignantId) {
      return NextResponse.json({ error: "Vous ne pouvez modifier que vos propres fiches." }, { status: 403 });
    }

    const dateStr = body.date !== undefined ? String(body.date).trim() : undefined;
    let date = existing.date;
    if (dateStr) {
      const parsed = new Date(dateStr);
      if (Number.isNaN(parsed.getTime())) {
        return NextResponse.json({ error: "Date invalide." }, { status: 400 });
      }
      date = parsed;
    }

    const fiche = await prisma.fichePresence.update({
      where: { id },
      data: {
        ...(body.statut !== undefined && { statut: String(body.statut).trim() }),
        ...(body.remarque !== undefined && { remarque: body.remarque ? String(body.remarque).trim() : null }),
        ...(body.date !== undefined && { date }),
      },
      select: SELECT,
    });

    return NextResponse.json(fiche);
  } catch (error) {
    console.error("Erreur PATCH fiches-presence:", error);
    return NextResponse.json({ error: "Erreur lors de la mise à jour de la fiche de présence." }, { status: 500 });
  }
}

export async function DELETE(_req: NextRequest, ctx: Ctx) {
  try {
    const actor = await getEdtActor();
    if (!actor || actor.role !== "prof") {
      return NextResponse.json({ error: "Accès non autorisé." }, { status: 403 });
    }

    const { id } = await ctx.params;
    const existing = await prisma.fichePresence.findUnique({
      where: { id },
      select: { id: true, enseignantId: true },
    });
    if (!existing) {
      return NextResponse.json({ error: "Fiche de présence introuvable." }, { status: 404 });
    }
    if (existing.enseignantId !== actor.enseignantId) {
      return NextResponse.json({ error: "Vous ne pouvez supprimer que vos propres fiches." }, { status: 403 });
    }

    await prisma.fichePresence.delete({ where: { id } });
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Erreur DELETE fiches-presence:", error);
    return NextResponse.json({ error: "Erreur lors de la suppression de la fiche de présence." }, { status: 500 });
  }
}
