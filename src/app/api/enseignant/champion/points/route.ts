import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getEdtActor } from "@/lib/enseignant-auth";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const actor = await getEdtActor();
    if (!actor || actor.role !== "prof") {
      return NextResponse.json({ error: "Accès non autorisé." }, { status: 403 });
    }

    const body = await req.json();
    const items = Array.isArray(body?.items) ? body.items : [];
    for (const it of items) {
      const sourceType = String(it?.sourceType ?? "");
      const sourceId = String(it?.sourceId ?? "");
      const points = Number(it?.points);
      if (!sourceId || (sourceType !== "exercice" && sourceType !== "quiz")) continue;
      if (!Number.isFinite(points) || points < 1) continue;
      if (sourceType === "exercice") {
        await (prisma as any).exercice.update({ where: { id: sourceId }, data: { points } });
      } else {
        await (prisma as any).quiz.update({ where: { id: sourceId }, data: { points } });
      }
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Erreur POST champion points:", error);
    return NextResponse.json({ error: "Erreur serveur." }, { status: 500 });
  }
}
