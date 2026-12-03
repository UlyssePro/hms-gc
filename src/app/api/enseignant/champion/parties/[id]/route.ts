import { prisma } from "@/lib/prisma";
import { getEdtActor } from "@/lib/enseignant-auth";
import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const actor = await getEdtActor();
    if (!actor || actor.role !== "prof") {
      return NextResponse.json(
        { error: "Accès non autorisé." },
        { status: 403 },
      );
    }
    const { id } = await context.params;
    const partie = await (prisma as any).championPartie.findUnique({
      where: { id },
      include: { joueurs: true },
    });
    if (!partie)
      return NextResponse.json({ error: "Introuvable." }, { status: 404 });
    if (partie.enseignantId !== actor.enseignantId) {
      return NextResponse.json(
        { error: "Accès non autorisé." },
        { status: 403 },
      );
    }

    let currentQuestion = null;
    if (partie.currentSourceId && partie.currentSourceType) {
      currentQuestion = {
        sourceType: partie.currentSourceType,
        sourceId: partie.currentSourceId,
      };
    }

    return NextResponse.json({ partie, currentQuestion });
  } catch (error) {
    console.error("Erreur GET champion partie:", error);
    return NextResponse.json({ error: "Erreur serveur." }, { status: 500 });
  }
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const actor = await getEdtActor();
    if (!actor || actor.role !== "prof") {
      return NextResponse.json(
        { error: "Accès non autorisé." },
        { status: 403 },
      );
    }
    const { id } = await context.params;
    const partie = await (prisma as any).championPartie.findUnique({
      where: { id },
    });
    if (!partie || partie.enseignantId !== actor.enseignantId) {
      return NextResponse.json(
        { error: "Accès non autorisé." },
        { status: 403 },
      );
    }

    const body = await req.json();
    const data: Record<string, unknown> = {};
    if (body?.status !== undefined) data.status = String(body.status);
    if (body?.currentRound !== undefined)
      data.currentRound = String(body.currentRound);
    if (body?.currentSourceType !== undefined)
      data.currentSourceType = body.currentSourceType
        ? String(body.currentSourceType)
        : null;
    if (body?.currentSourceId !== undefined)
      data.currentSourceId = body.currentSourceId
        ? String(body.currentSourceId)
        : null;
    if (body?.winnerId !== undefined)
      data.winnerId = body.winnerId ? String(body.winnerId) : null;
    if (body?.qualifiedIdsJson !== undefined)
      data.qualifiedIdsJson = body.qualifiedIdsJson
        ? String(body.qualifiedIdsJson)
        : null;
    if (body?.endedAt !== undefined)
      data.endedAt = body.endedAt ? new Date(body.endedAt) : null;
    if (body?.status === "TERMINEE" && !data.endedAt) data.endedAt = new Date();

    const updated = await (prisma as any).championPartie.update({
      where: { id },
      data,
    });
    return NextResponse.json({ partie: updated });
  } catch (error) {
    console.error("Erreur PATCH champion partie:", error);
    return NextResponse.json(
      { error: "Erreur lors de la mise à jour." },
      { status: 500 },
    );
  }
}
