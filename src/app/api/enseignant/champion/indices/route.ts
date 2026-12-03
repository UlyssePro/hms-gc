import { getEdtActor } from "@/lib/enseignant-auth";
import { prisma } from "@/lib/prisma";
import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const actor = await getEdtActor();
    if (!actor || actor.role !== "prof" || !actor.enseignantId) {
      return NextResponse.json({ error: "Accès non autorisé." }, { status: 403 });
    }

    const body = await req.json();
    const sourceType = body?.sourceType;
    const sourceId = typeof body?.sourceId === "string" ? body.sourceId.trim() : "";
    if (
      (sourceType !== "exercice" && sourceType !== "quiz") ||
      !sourceId ||
      !Array.isArray(body?.indices) ||
      body.indices.length !== 4 ||
      body.indices.some(
        (indice: unknown) =>
          typeof indice !== "string" || indice.length > 500,
      )
    ) {
      return NextResponse.json(
        { error: "La question et ses quatre indices sont requis." },
        { status: 400 },
      );
    }

    const allowedClassTypes = await prisma.classeType.findMany({
      where: {
        classes: {
          some: {
            grillesEmploiTemps: {
              some: { enseignantId: actor.enseignantId },
            },
          },
        },
      },
      select: { id: true },
    });
    const classeTypeIds = allowedClassTypes.map((classeType) => classeType.id);
    if (classeTypeIds.length === 0) {
      return NextResponse.json({ error: "Aucune question accessible." }, { status: 404 });
    }

    const data = {
      championIndicesJson: JSON.stringify(
        body.indices.map((indice: string) => indice.trim()),
      ),
    };
    const result =
      sourceType === "exercice"
        ? await prisma.exercice.updateMany({
            where: { id: sourceId, classeTypeId: { in: classeTypeIds } },
            data,
          })
        : await prisma.quiz.updateMany({
            where: { id: sourceId, classeTypeId: { in: classeTypeIds } },
            data,
          });

    if (result.count !== 1) {
      return NextResponse.json(
        { error: "Question inaccessible ou introuvable." },
        { status: 404 },
      );
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Erreur POST champion indices:", error);
    return NextResponse.json({ error: "Erreur serveur." }, { status: 500 });
  }
}
