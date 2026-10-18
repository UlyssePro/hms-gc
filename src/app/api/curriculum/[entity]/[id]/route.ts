import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

function bad(msg: string) {
  return NextResponse.json({ error: msg }, { status: 400 });
}

export async function PATCH(req: NextRequest, ctx: { params: Promise<{ entity: string; id: string }> }) {
  try {
    const { entity, id } = await ctx.params;
    const body = await req.json();

    if (entity === "periodes") {
      const data: Record<string, unknown> = {};
      if (body.code !== undefined) data.code = String(body.code).trim();
      if (body.nom !== undefined) data.nom = String(body.nom).trim();
      if (body.dates !== undefined) data.dates = String(body.dates);
      if (body.orientation !== undefined)
        data.orientation = String(body.orientation);
      const periode = await prisma.periode.update({ where: { id }, data });
      return NextResponse.json(periode);
    }

    if (entity === "exercices") {
      const data: Record<string, unknown> = {};
      if (body.type !== undefined) data.type = String(body.type);
      if (body.titre !== undefined) data.titre = String(body.titre).trim();
      if (body.contenu !== undefined) data.contenu = String(body.contenu);
      if (body.duree !== undefined) data.duree = String(body.duree);
      if (body.periode !== undefined) data.periode = String(body.periode);
      if (body.classeTypeId !== undefined) data.classeTypeId = String(body.classeTypeId);
      if (body.ordre !== undefined) data.ordre = Number(body.ordre);
      await prisma.exercice.update({ where: { id }, data });
      const exercice = await prisma.exercice.findUnique({ where: { id } });
      return NextResponse.json(exercice);
    }

    return bad("Entité inconnue.");
  } catch (error) {
    console.error("Erreur PATCH curriculum:", error);
    return NextResponse.json(
      { error: "Erreur lors de la mise à jour." },
      { status: 500 },
    );
  }
}

export async function DELETE(_req: NextRequest, ctx: { params: Promise<{ entity: string; id: string }> }) {
  try {
    const { entity, id } = await ctx.params;

    if (entity === "periodes") {
      await prisma.periode.delete({ where: { id } });
      return NextResponse.json({ ok: true });
    }

    if (entity === "exercices") {
      await prisma.exercice.delete({ where: { id } });
      return NextResponse.json({ ok: true });
    }

    return bad("Entité inconnue.");
  } catch (error) {
    console.error("Erreur DELETE curriculum:", error);
    return NextResponse.json(
      { error: "Erreur lors de la suppression." },
      { status: 500 },
    );
  }
}
