import { prisma } from "@/lib/prisma";
import { getEleveActor } from "@/lib/eleve-auth";
import { parseJson, QuestionQpc } from "@/lib/champion-engine";
import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function GET(_req: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const actor = await getEleveActor();
    if (!actor) {
      return NextResponse.json({ error: "Accès non autorisé." }, { status: 403 });
    }
    const { id } = await context.params;
    const partie = await (prisma as any).championPartie.findUnique({
      where: { id },
      include: { joueurs: true },
    });
    if (!partie) return NextResponse.json({ error: "Introuvable." }, { status: 404 });

    // Isolation par classe : empêcher un élève d'une autre classe d'espionner la partie
    if (partie.classeId && actor.classeId && partie.classeId !== actor.classeId) {
      return NextResponse.json({ error: "Cette partie ne concerne pas votre classe." }, { status: 403 });
    }

    let currentQuestion = null;
    if (partie.currentSourceId && partie.currentSourceType) {
      currentQuestion = {
        sourceType: partie.currentSourceType,
        sourceId: partie.currentSourceId,
      };
    }

    const monJoueur = partie.joueurs.find((j: any) => j.eleveId === actor.eleveId) ?? null;

    // Suppression stricte des réponses attendues pour éviter toute fuite côté élève
    const sanitizedPartie = { ...partie };
    if (sanitizedPartie.questionsJson) {
      const parsed = parseJson<QuestionQpc[]>(sanitizedPartie.questionsJson, []);
      sanitizedPartie.questionsJson = JSON.stringify(
        parsed.map(({ reponse, ...rest }) => rest),
      );
    }

    return NextResponse.json({ partie: sanitizedPartie, currentQuestion, monJoueur });
  } catch (error) {
    console.error("Erreur GET eleve champion partie:", error);
    return NextResponse.json({ error: "Erreur serveur." }, { status: 500 });
  }
}
