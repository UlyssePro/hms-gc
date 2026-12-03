import { prisma } from "@/lib/prisma";
import { getEdtActor } from "@/lib/enseignant-auth";
import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const actor = await getEdtActor();
    if (!actor || actor.role !== "prof") {
      return NextResponse.json({ error: "Accès non autorisé." }, { status: 403 });
    }
    const { id } = await context.params;
    const partie = await (prisma as any).championPartie.findUnique({ where: { id } });
    if (!partie || partie.enseignantId !== actor.enseignantId) {
      return NextResponse.json({ error: "Accès non autorisé." }, { status: 403 });
    }

    if (partie.status === "TERMINEE") {
      return NextResponse.json({ error: "La partie est déjà terminée." }, { status: 400 });
    }

    const body = await req.json();
    const sourceType = String(body?.sourceType ?? "");
    const sourceId = String(body?.sourceId ?? "");
    const eleveId = String(body?.eleveId ?? "");
    const isCorrect = Boolean(body?.isCorrect);
    // Les points doivent être cohérents : 0 si incorrect, entre 1 et 4 si correct
    const rawPoints = Number(body?.points ?? 0);
    const points = isCorrect ? Math.max(1, Math.min(4, Math.floor(rawPoints))) : 0;
    const exactScore = body?.exactScore !== undefined && !isNaN(Number(body.exactScore)) ? Number(body.exactScore) : null;

    if (!sourceType || !sourceId || !eleveId) {
      return NextResponse.json({ error: "Données de validation incomplètes." }, { status: 400 });
    }

    // Transaction atomique pour enregistrer la réponse et aligner le score sans risque de doublon
    const result = await prisma.$transaction(async (tx) => {
      const joueur = await (tx as any).championJoueur.findUnique({
        where: { partieId_eleveId: { partieId: id, eleveId } },
      });

      if (!joueur) {
        throw new Error("Le candidat n'est pas inscrit dans cette partie.");
      }

      await (tx as any).championReponse.create({
        data: { partieId: id, sourceType, sourceId, eleveId, isCorrect, points },
      });

      // Alignement idempotent du score (soit score exact envoyé par le moteur, soit incrément)
      if (exactScore !== null) {
        await (tx as any).championJoueur.update({
          where: { id: joueur.id },
          data: { score: exactScore },
        });
      } else if (points > 0) {
        await (tx as any).championJoueur.update({
          where: { id: joueur.id },
          data: { score: joueur.score + points },
        });
      }

      const rows = await (tx as any).championJoueur.findMany({ where: { partieId: id } });
      return rows;
    });

    const eleves = await prisma.eleve.findMany({
      where: { id: { in: result.map((r: any) => r.eleveId) } },
      select: { id: true, firstname: true, lastname: true, numero: true },
    });
    const joueurs = result.map((r: any) => ({ ...r, eleve: eleves.find((e) => e.id === r.eleveId) ?? null }));

    return NextResponse.json({ joueurs });
  } catch (error: any) {
    console.error("Erreur validate champion:", error);
    return NextResponse.json({ error: error?.message || "Erreur lors de la validation." }, { status: 500 });
  }
}
