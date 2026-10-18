import { NextRequest, NextResponse } from "next/server";
import { getEdtActor } from "@/lib/enseignant-auth";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const actor = await getEdtActor();
    if (!actor || actor.role !== "prof") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    if (!actor.enseignantId) {
      return NextResponse.json({ error: "No enseignantId" }, { status: 400 });
    }

    const enseignant = await prisma.enseignant.findUnique({
      where: { id: actor.enseignantId },
      select: {
        id: true,
        nom: true,
        prenom: true,
        contact: true,
        profSess: true,
        matiere: { select: { id: true, label: true } },
        session: { select: { id: true, label: true } },
      },
    });

    if (!enseignant) {
      return NextResponse.json({ error: "Enseignant introuvable" }, { status: 404 });
    }

    return NextResponse.json({
      id: enseignant.id,
      nom: enseignant.nom,
      prenom: enseignant.prenom,
      contact: enseignant.contact,
      profSess: enseignant.profSess,
      matiere: enseignant.matiere,
      sessionId: enseignant.session?.id ?? null,
      sessionLabel: enseignant.session?.label ?? null,
    });
  } catch (error) {
    console.error("Erreur GET /api/enseignant/me :", error);
    return NextResponse.json({ error: "Erreur lors du chargement du profil." }, { status: 500 });
  }
}
