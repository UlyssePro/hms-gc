import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getEleveActor } from "@/lib/eleve-auth";

export const dynamic = "force-dynamic";

/**
 * POST /api/eleves/me/expose-tp/lot/choisir
 * Réservation d'un sujet par un élève (travail de groupe) : le sujet est
 * immédiatement enregistré dans ExposeTp avec le numéro de l'élève, afin que
 *   • le choix survive à un rafraîchissement de la page,
 *   • aucun autre groupe ne puisse choisir ce sujet (thèmes exclusifs).
 *
 * Body : { type: "EXPOS" | "TP", sujetId: string, lotId?: string }
 */
export async function POST(req: NextRequest) {
  try {
    const actor = await getEleveActor();
    if (!actor) {
      return NextResponse.json(
        { error: "Accès réservé aux élèves." },
        { status: 403 },
      );
    }
    if (!actor.classeId) {
      return NextResponse.json(
        { error: "Aucune classe associée à votre compte." },
        { status: 400 },
      );
    }

    const body = await req.json();
    const type = String(body?.type ?? "").trim();
    const sujetId = String(body?.sujetId ?? "").trim();

    if (type !== "EXPOS" && type !== "TP") {
      return NextResponse.json({ error: "Type invalide." }, { status: 400 });
    }
    if (!sujetId) {
      return NextResponse.json(
        { error: "Aucun sujet sélectionné." },
        { status: 400 },
      );
    }

    const classe = await prisma.classe.findUnique({
      where: { id: actor.classeId },
      select: { classeTypeId: true },
    });
    if (!classe?.classeTypeId) {
      return NextResponse.json({ error: "Classe introuvable." }, { status: 404 });
    }

    const sujet = await prisma.sujetExposeTp.findFirst({
      where: { id: sujetId, classeTypeId: classe.classeTypeId },
      select: { id: true, date: true },
    });
    if (!sujet) {
      return NextResponse.json(
        { error: "Aucun sujet trouvé pour cet élève." },
        { status: 404 },
      );
    }

    // Sujets déjà pris pour ce lot (filtre JS : `numeros` est un champ JSON)
    const existantes = await prisma.exposeTp.findMany({
      where: { questionId: sujet.id, type },
      select: { id: true, numeros: true },
    });
    const dejaPris = existantes.find(
      (e) =>
        Array.isArray(e.numeros) &&
        e.numeros.map((n) => String(n)).length > 0,
    );
    if (dejaPris) {
      const mien = Array.isArray(dejaPris.numeros)
        ? dejaPris.numeros.map((n) => String(n)).includes(actor.eleveId)
        : false;
      if (!mien) {
        return NextResponse.json(
          { error: "Ce sujet a déjà été choisi par un autre groupe." },
          { status: 409 },
        );
      }
      // Déjà réservé par ce groupe : rien à faire
      return NextResponse.json({ ok: true, sujetId: sujet.id, deja: true });
    }

    await prisma.exposeTp.create({
      data: {
        questionId: sujet.id,
        numeros: [actor.eleveId],
        contenu: "",
        type,
        date: sujet.date ?? undefined,
      },
    });

    return NextResponse.json({ ok: true, sujetId: sujet.id }, { status: 201 });
  } catch (error) {
    console.error(
      "Erreur POST /api/eleves/me/expose-tp/lot/choisir :",
      error,
    );
    return NextResponse.json(
      { error: "Erreur lors de la réservation du sujet." },
      { status: 500 },
    );
  }
}
