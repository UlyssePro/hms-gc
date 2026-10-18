import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getEleveActor } from "@/lib/eleve-auth";

export const dynamic = "force-dynamic";

const SELECT = {
  id: true,
  questionId: true,
  numeros: true,
  contenu: true,
  note: true,
  type: true,
  date: true,
  createdAt: true,
  updatedAt: true,
  question: {
    select: {
      id: true,
      label: true,
      classeTypeId: true,
      enseignantId: true,
      sessionId: true,
      date: true,
    },
  },
} as const;

/**
 * GET /api/eleves/me/expose-tp
 * Réalisations (exposés / TP) de l'élève connecté : pour chaque sujet où il
 * apparaît dans les participants (numeros), le contenu déjà produit — sert à
 * pré-remplir la modale de lot.
 *
 * Avec ?type&sujetIds : renvoie en plus `prisParLot`, les sujets du lot déjà
 * choisis par un autre groupe (thèmes exclusifs).
 */
export async function GET(req: NextRequest) {
  try {
    const actor = await getEleveActor();
    if (!actor) {
      return NextResponse.json({ error: "Accès réservé aux élèves." }, { status: 403 });
    }
    if (!actor.classeId) {
      return NextResponse.json({ error: "Aucune classe associée à votre compte." }, { status: 400 });
    }

    const sp = req.nextUrl.searchParams;
    const typeParam = sp.get("type");
    const sujetIds = (sp.get("sujetIds") ?? "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);

    const classe = await prisma.classe.findUnique({
      where: { id: actor.classeId },
      select: { classeTypeId: true },
    });
    if (!classe?.classeTypeId) return NextResponse.json({ miens: [], prisParLot: [] });

    // Les réalisations du niveau de l'élève (filtre sur les participants en
    // JS : `numeros` est un champ JSON, non filtrable en SQL sur SQLite)
    const where: any = { question: { classeTypeId: classe.classeTypeId } };
    if (typeParam === "EXPOS" || typeParam === "TP") where.type = typeParam;
    if (sujetIds.length > 0) where.questionId = { in: sujetIds };

    const items = await prisma.exposeTp.findMany({
      where,
      select: {
        id: true,
        questionId: true,
        numeros: true,
        contenu: true,
        note: true,
        type: true,
        date: true,
        createdAt: true,
      },
      orderBy: { createdAt: "desc" },
      take: 200,
    });

    const participant = (numeros: unknown, eleveId: string) =>
      Array.isArray(numeros) && numeros.map((n) => String(n)).includes(eleveId);

    // Mes réalisations (participant = moi)
    const mesRealisation = items
      .map((item) => ({
        id: item.id,
        questionId: item.questionId,
        contenu: item.contenu,
        note: item.note,
        type: item.type,
        date: item.date,
        createdAt: item.createdAt,
        numeros: Array.isArray(item.numeros)
          ? item.numeros.map((n) => String(n))
          : [],
        moiParticipant: participant(item.numeros, actor.eleveId),
      }))
      .filter((item) => item.moiParticipant);

    // Thèmes du lot déjà pris : une production existe, faite par un autre
    // groupe que celui de l'élève connecté.
    const monGroupe = new Set(mesRealisation.flatMap((r) => r.numeros));
    const prisParLot = [
      ...new Set(
        items
          .filter((item) => {
            const nums = Array.isArray(item.numeros)
              ? item.numeros.map((n) => String(n))
              : [];
            if (nums.length === 0) return false;
            // Pris par un autre groupe : aucun membre commun avec le mien
            return !nums.some((n) => monGroupe.has(n));
          })
          .map((item) => item.questionId),
      ),
    ];

    return NextResponse.json({ miens: mesRealisation, prisParLot });
  } catch (error) {
    console.error("Erreur GET /api/eleves/me/expose-tp:", error);
    return NextResponse.json(
      { error: "Erreur lors du chargement de vos exposés/TP." },
      { status: 500 },
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const actor = await getEleveActor();
    if (!actor) {
      return NextResponse.json({ error: "Accès réservé aux élèves." }, { status: 403 });
    }
    if (!actor.classeId) {
      return NextResponse.json(
        { error: "Aucune classe associée à votre compte." },
        { status: 400 },
      );
    }

    const body = await req.json();
    const questionId = String(body.questionId ?? "").trim();
    const type = String(body.type ?? "").trim();
    const contenu = String(body.contenu ?? "").trim();
    const numeros = Array.isArray(body.numeros) ? body.numeros.map(String) : [];

    if (!questionId || !type) {
      return NextResponse.json(
        { error: "Le sujet et le type sont requis." },
        { status: 400 },
      );
    }
    if (type !== "EXPOS" && type !== "TP") {
      return NextResponse.json({ error: "Type invalide." }, { status: 400 });
    }

    const sujet = await prisma.sujetExposeTp.findUnique({
      where: { id: questionId },
      select: {
        id: true,
        label: true,
        classeTypeId: true,
        date: true,
        exposesTp: {
          where: { type: type as "EXPOS" | "TP" },
          orderBy: [{ date: "asc" }],
          select: { date: true },
          take: 1,
        },
      },
    });
    if (!sujet) {
      return NextResponse.json({ error: "Sujet introuvable." }, { status: 404 });
    }

    // Vérifier que le sujet correspond à la classe de l'élève
    const classe = await prisma.classe.findUnique({
      where: { id: actor.classeId },
      select: { classeTypeId: true },
    });
    if (!classe?.classeTypeId || classe.classeTypeId !== sujet.classeTypeId) {
      return NextResponse.json(
        { error: "Ce sujet n'est pas destiné à votre classe." },
        { status: 403 },
      );
    }

    // Les participants doivent appartenir à la classe de l'élève
    const classeEleves = await prisma.eleve.findMany({
      where: { classeId: actor.classeId },
      select: { id: true },
    });
    const idsValides = new Set(classeEleves.map((e) => e.id));
    const participants = numeros.filter((id: string) => idsValides.has(id));

    const dateModele = sujet.exposesTp[0]?.date ?? null;
    const dateFinale = dateModele ?? sujet.date ?? null;

    const item = await prisma.exposeTp.create({
      data: {
        questionId: sujet.id,
        numeros: participants,
        contenu,
        note: null,
        type: type as "EXPOS" | "TP",
        date: dateFinale || undefined,
      },
      select: SELECT,
    });

    return NextResponse.json(item, { status: 201 });
  } catch (error) {
    console.error("Erreur POST /api/eleves/me/expose-tp:", error);
    return NextResponse.json(
      { error: "Erreur lors de la création de l'exposé/TP." },
      { status: 500 },
    );
  }
}