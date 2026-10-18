import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { validerCreneau } from "@/lib/edt";
import { alertesParite } from "@/lib/edt-queries";

const HORAIRE_SELECT = {
  id: true,
  debut: true,
  fin: true,
  position: true,
  section: true,
  type: true,
  saisonId: true,
} as const;

// POST /api/edt/horaires — ajouter un créneau à un jeu de saison
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();

    const saisonId = String(body.saisonId ?? "").trim();
    if (!saisonId) {
      return NextResponse.json(
        { error: "La saison est requise." },
        { status: 400 },
      );
    }

    const saison = await prisma.saisonHoraire.findUnique({ where: { id: saisonId } });
    if (!saison) {
      return NextResponse.json(
        { error: "Saison introuvable." },
        { status: 404 },
      );
    }

    const validation = validerCreneau(body);
    if (!validation.ok) {
      return NextResponse.json({ error: validation.erreur }, { status: 400 });
    }
    const creneau = validation.valeur;

    const doublon = await prisma.horaire.findUnique({
      where: { saisonId_position: { saisonId, position: creneau.position } },
    });
    if (doublon) {
      return NextResponse.json(
        {
          error: `La position ${creneau.position} est déjà occupée dans « ${saison.label} » par ${doublon.debut} – ${doublon.fin}.`,
        },
        { status: 409 },
      );
    }

    const cree = await prisma.horaire.create({
      data: { ...creneau, saisonId },
      select: HORAIRE_SELECT,
    });

    return NextResponse.json(
      { ...cree, alertesParite: await alertesParite() },
      { status: 201 },
    );
  } catch (error) {
    console.error("Erreur POST horaire :", error);
    return NextResponse.json(
      { error: "Erreur lors de la création du créneau." },
      { status: 500 },
    );
  }
}
