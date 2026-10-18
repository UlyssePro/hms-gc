import { prisma } from "@/lib/prisma";
import { getEdtActor } from "@/lib/enseignant-auth";
import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const actor = await getEdtActor();
    if (!actor || actor.role !== "prof") {
      return NextResponse.json(
        { error: "Accès non autorisé." },
        { status: 403 },
      );
    }

    const { id } = await params;

    const examen = await prisma.examen.findUnique({
      where: { id },
      select: { id: true, titre: true, reponse: true },
    });
    if (!examen) {
      return NextResponse.json(
        { error: "Examen introuvable." },
        { status: 404 },
      );
    }

    const reponses = await prisma.reponseExamen.findMany({
      where: { examenId: id },
      orderBy: { submittedAt: "asc" },
      select: { eleveId: true, reponseEleve: true, submittedAt: true },
    });

    const eleveIds = [...new Set(reponses.map((r) => r.eleveId))];
    const eleves =
      eleveIds.length > 0
        ? await prisma.eleve.findMany({
            where: { id: { in: eleveIds } },
            select: {
              id: true,
              firstname: true,
              numero: true,
              classe: { select: { label: true } },
            },
          })
        : [];
    const eleveMap = new Map(eleves.map((e) => [e.id, e]));

    const liste = reponses.map((r) => {
      const eleve = eleveMap.get(r.eleveId);
      return {
        eleveId: r.eleveId,
        firstname: eleve?.firstname ?? "",
        numero: eleve?.numero ?? "",
        classeLabel: eleve?.classe?.label ?? "",
        reponseEleve: r.reponseEleve,
        submittedAt: r.submittedAt.toISOString(),
      };
    });

    return NextResponse.json({
      examen: {
        id: examen.id,
        titre: examen.titre,
        reponse: examen.reponse,
      },
      reponses: liste,
    });
  } catch (error) {
    console.error(
      "Erreur GET /api/enseignant/examens/[id]/reponses :",
      error,
    );
    return NextResponse.json(
      { error: "Erreur lors du chargement des réponses." },
      { status: 500 },
    );
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const actor = await getEdtActor();
    if (!actor || actor.role !== "prof") {
      return NextResponse.json(
        { error: "Accès non autorisé." },
        { status: 403 },
      );
    }

    const { id } = await params;
    const eleveId = req.nextUrl.searchParams.get("eleveId");
    if (!eleveId) {
      return NextResponse.json(
        { error: "Élève requis." },
        { status: 400 },
      );
    }

    const deleted = await prisma.reponseExamen.deleteMany({
      where: { examenId: id, eleveId },
    });

    return NextResponse.json({ ok: true, deleted: deleted.count });
  } catch (error) {
    console.error(
      "Erreur DELETE /api/enseignant/examens/[id]/reponses :",
      error,
    );
    return NextResponse.json(
      { error: "Erreur lors de la suppression de la réponse." },
      { status: 500 },
    );
  }
}
