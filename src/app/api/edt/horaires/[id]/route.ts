import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { validerCreneau } from "@/lib/edt";
import { alertesParite } from "@/lib/edt-queries";

type Ctx = { params: Promise<{ id: string }> };

const HORAIRE_SELECT = {
  id: true,
  debut: true,
  fin: true,
  position: true,
  section: true,
  type: true,
  saisonId: true,
} as const;

// PATCH /api/edt/horaires/:id — modifier les heures, la section, la nature
export async function PATCH(req: NextRequest, ctx: Ctx) {
  try {
    const { id } = await ctx.params;
    const body = await req.json();

    const existant = await prisma.horaire.findUnique({ where: { id } });
    if (!existant) {
      return NextResponse.json({ error: "Créneau introuvable." }, { status: 404 });
    }

    // Validation sur la valeur fusionnée : un champ absent garde sa valeur.
    const validation = validerCreneau({
      debut: body.debut !== undefined ? body.debut : existant.debut,
      fin: body.fin !== undefined ? body.fin : existant.fin,
      position: body.position !== undefined ? body.position : existant.position,
      section: body.section !== undefined ? body.section : existant.section,
      type: body.type !== undefined ? body.type : existant.type,
    });
    if (!validation.ok) {
      return NextResponse.json({ error: validation.erreur }, { status: 400 });
    }
    const creneau = validation.valeur;

    if (creneau.position !== existant.position) {
      const doublon = await prisma.horaire.findUnique({
        where: {
          saisonId_position: {
            saisonId: existant.saisonId,
            position: creneau.position,
          },
        },
      });
      if (doublon) {
        return NextResponse.json(
          {
            error: `La position ${creneau.position} est déjà occupée par ${doublon.debut} – ${doublon.fin}.`,
          },
          { status: 409 },
        );
      }
    }

    const maj = await prisma.horaire.update({
      where: { id },
      data: creneau,
      select: HORAIRE_SELECT,
    });

    return NextResponse.json({ ...maj, alertesParite: await alertesParite() });
  } catch (error) {
    console.error("Erreur PATCH horaire :", error);
    return NextResponse.json(
      { error: "Erreur lors de la mise à jour du créneau." },
      { status: 500 },
    );
  }
}

// DELETE /api/edt/horaires/:id
// La grille étant commune (jour + position), supprimer un créneau rendrait
// invisibles tous les cours placés sur cette position : on refuse s'il y en a.
export async function DELETE(_req: NextRequest, ctx: Ctx) {
  try {
    const { id } = await ctx.params;

    const existant = await prisma.horaire.findUnique({ where: { id } });
    if (!existant) {
      return NextResponse.json({ error: "Créneau introuvable." }, { status: 404 });
    }

    const [cours, publies] = await Promise.all([
      prisma.grilleEmploiTemps.count({ where: { position: existant.position } }),
      prisma.emploiDuTempsEleve.count({ where: { position: existant.position } }),
    ]);
    if (cours > 0 || publies > 0) {
      const detail = [
        cours > 0 ? `${cours} cours en grille` : null,
        publies > 0 ? `${publies} emplois du temps élèves publiés` : null,
      ]
        .filter(Boolean)
        .join(" et ");
      return NextResponse.json(
        {
          error: `Impossible de supprimer ce créneau : la position ${existant.position} est utilisée par ${detail}. Déplacez-les d'abord.`,
        },
        { status: 409 },
      );
    }

    await prisma.horaire.delete({ where: { id } });

    return NextResponse.json({
      ok: true,
      supprime: `${existant.debut} – ${existant.fin}`,
      alertesParite: await alertesParite(),
    });
  } catch (error) {
    console.error("Erreur DELETE horaire :", error);
    return NextResponse.json(
      { error: "Erreur lors de la suppression du créneau." },
      { status: 500 },
    );
  }
}
