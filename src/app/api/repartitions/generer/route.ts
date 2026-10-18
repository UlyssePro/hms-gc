import { NextRequest, NextResponse } from "next/server";
import { genererPlanification } from "@/lib/planification-service";
import { getEdtActor } from "@/lib/enseignant-auth";

export const dynamic = "force-dynamic";

/**
 * POST /api/repartitions/generer
 *
 * Génère la planification automatique des dates pour les 4 tables
 * (Leçon, Exercice, Quiz, Examen) sur les 5 périodes scolaires,
 * dimanches et vacances exclus.
 *
 * Body (optionnel) :
 *   { sessionId?: string, classeTypeId?: string, enseignantId?: string }
 */
export async function POST(req: NextRequest) {
  try {
    const actor = await getEdtActor();
    if (!actor || actor.role !== "prof") {
      return NextResponse.json({ error: "Accès non autorisé." }, { status: 403 });
    }

    const body = await req.json().catch(() => ({}));
    const sessionId = body.sessionId || undefined;
    const classeTypeId = body.classeTypeId || undefined;
    const enseignantId = body.enseignantId || actor.enseignantId || undefined;

    const resultat = await genererPlanification(sessionId, classeTypeId, enseignantId);

    if (!resultat.ok) {
      return NextResponse.json({ error: resultat.error }, { status: 400 });
    }

    return NextResponse.json({
      message: "Planification générée avec succès.",
      seancesCrees: resultat.seancesCrees,
      leconsDatees: resultat.leconsDatees,
      exercicesDatees: resultat.exercicesDatees,
      quizDatees: resultat.quizDatees,
      examensDatees: resultat.examensDatees,
      nonPlanifie: resultat.nonPlanifie,
      alertes: resultat.alertes,
    });
  } catch (error) {
    console.error("Erreur POST /api/repartitions/generer :", error);
    return NextResponse.json(
      { error: "Erreur lors de la génération de la planification." },
      { status: 500 },
    );
  }
}
