import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getEleveActor } from "@/lib/eleve-auth";
import { scoreExercice, totalLot } from "@/lib/notation-lot";

export const dynamic = "force-dynamic";

/**
 * POST /api/eleves/me/expose-tp/lot/reponse
 * Réception d'un exposé / TP choisi dans un lot (les sujets d'une période) :
 *  1. enregistre dans ExposeTp la production du groupe (numeros),
 *  2. applique le détecteur intelligent (similarité) face au modèle (expo)
 *     du sujet, comme pour les examens et les exercices,
 *  3. enregistre la note du lot dans Note (sur 20, sans exposeTpId : la note
 *     est identifiée par nET + periode + typeNote tnET).
 *
 * Body : { type, periode?, lotId?, sujetId, numeros: string[], contenu }
 * Le sujet est exclusif : un autre groupe ne peut plus le choisir.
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
    const contenu = String(body?.contenu ?? "").trim();
    const numeros: string[] = Array.isArray(body?.numeros)
      ? body.numeros.map((n: unknown) => String(n).trim()).filter(Boolean)
      : [];

    if (type !== "EXPOS" && type !== "TP") {
      return NextResponse.json({ error: "Type invalide." }, { status: 400 });
    }
    if (!sujetId) {
      return NextResponse.json(
        { error: "Aucun sujet sélectionné." },
        { status: 400 },
      );
    }
    if (numeros.length === 0) {
      return NextResponse.json(
        { error: "Insérez les numéros des membres du groupe." },
        { status: 400 },
      );
    }
    if (contenu === "") {
      return NextResponse.json(
        { error: "Saisissez votre production." },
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

    // Le sujet doit appartenir au lot et au niveau de l'élève
    const sujet = await prisma.sujetExposeTp.findFirst({
      where: { id: sujetId, classeTypeId: classe.classeTypeId },
      select: {
        id: true,
        label: true,
        expo: true,
        periode: true,
        date: true,
      },
    });
    if (!sujet) {
      return NextResponse.json(
        { error: "Aucun sujet trouvé pour cet élève." },
        { status: 404 },
      );
    }

    // Les membres du groupe doivent appartenir à la classe de l'élève
    const classeEleves = await prisma.eleve.findMany({
      where: { classeId: actor.classeId },
      select: { id: true },
    });
    const idsValides = new Set(classeEleves.map((e) => e.id));
    const groupe = numeros.filter((id) => idsValides.has(id));
    if (groupe.length === 0) {
      return NextResponse.json(
        { error: "Aucun membre valide pour cette classe." },
        { status: 400 },
      );
    }
    // L'élève connecté fait toujours partie de son groupe
    if (!groupe.includes(actor.eleveId)) groupe.push(actor.eleveId);

    // 1. enregistrement de la production dans ExposeTp. Réalisations du lot
    // déjà existantes (filtre JS : `numeros` est un champ JSON).
    const existantes = await prisma.exposeTp.findMany({
      where: { questionId: sujet.id, type },
      select: { id: true, questionId: true, numeros: true },
    });
    const existante = existantes.find(
      (e) =>
        Array.isArray(e.numeros) &&
        e.numeros.map((n) => String(n)).includes(actor.eleveId),
    );

    if (existante) {
      await prisma.exposeTp.update({
        where: { id: existante.id },
        data: { numeros: groupe, contenu },
      });
    } else {
      await prisma.exposeTp.create({
        data: {
          questionId: sujet.id,
          numeros: groupe,
          contenu,
          type,
          date: sujet.date ?? undefined,
        },
      });
    }

    // 2. note du détecteur intelligent : score 0…1, puis ramené sur 20
    const score = scoreExercice(sujet.expo, contenu);
    const total = totalLot([score]);

    const periode =
      body?.periode !== undefined && body?.periode !== null
        ? Number(body.periode)
        : (sujet.periode ?? null);
    if (periode === null || Number.isNaN(periode)) {
      return NextResponse.json(
        { error: "La période du lot est requise." },
        { status: 400 },
      );
    }

    // 3. note du lot. Clé composée avec colonne nullable : Prisma ne
    // l'expose pas dans findUnique, on passe donc par findFirst.
    // La note est collective (eleveId null + numeros du groupe) : tous les
    // membres du groupe la voient dans leurs notes.
    const toutes = await prisma.note.findMany({
      where: { typeNote: "tnET", periode },
      select: { id: true, eleveId: true, numeros: true },
    });
    const noteExistante =
      toutes.find(
        (n) =>
          Array.isArray(n.numeros) &&
          n.numeros.map((x) => String(x)).some((x) => groupe.includes(x)),
      ) ??
      toutes.find((n) => n.eleveId === actor.eleveId) ??
      null;

    const dataNote = {
      typeNote: "tnET" as const,
      date: new Date(),
      eleveId: null,
      periode,
      nET: total,
      numeros: groupe,
      // une seule des colonnes est remplie
      nExo: null,
      nQuiz: null,
      nExam: null,
      nComporte: null,
    };

    await (noteExistante
      ? prisma.note.update({ where: { id: noteExistante.id }, data: dataNote })
      : prisma.note.create({ data: dataNote }));

    return NextResponse.json({
      ok: true,
      periode,
      type,
      sujetId: sujet.id,
      total,
      score: Math.round(score * 100) / 100,
      groupe,
    });
  } catch (error) {
    console.error(
      "Erreur POST /api/eleves/me/expose-tp/lot/reponse :",
      error,
    );
    return NextResponse.json(
      { error: "Erreur lors de l'enregistrement de l'exposé/TP." },
      { status: 500 },
    );
  }
}
