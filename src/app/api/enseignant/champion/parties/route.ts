import { prisma } from "@/lib/prisma";
import { getEdtActor } from "@/lib/enseignant-auth";
import {
  getFaceoffClueIssues,
  getQuestionMinimumIssues,
  normalizeQuestions,
  REQUIRED_CANDIDATS,
  type QuestionQpc,
} from "@/lib/champion-engine";
import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const actor = await getEdtActor();
    if (!actor || actor.role !== "prof") {
      return NextResponse.json({ error: "Accès non autorisé." }, { status: 403 });
    }

    const parties = await (prisma as any).championPartie.findMany({
      where: { enseignantId: actor.enseignantId },
      include: { joueurs: true },
      orderBy: { createdAt: "desc" },
      take: 50,
    });

    return NextResponse.json({ parties });
  } catch (error) {
    console.error("Erreur GET champion parties:", error);
    return NextResponse.json({ error: "Erreur serveur." }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const actor = await getEdtActor();
    if (!actor || actor.role !== "prof") {
      return NextResponse.json({ error: "Accès non autorisé." }, { status: 403 });
    }

    const body = await req.json();
    const classeId = body?.classeId ? String(body.classeId) : null;

    let eleveIds: string[] = Array.isArray(body?.eleveIds) ? body.eleveIds.map(String) : [];
    if (eleveIds.length === 0 && classeId) {
      const eleves = await prisma.eleve.findMany({
        where: { classeId },
        select: { id: true },
      });
      eleveIds = eleves.map((e) => e.id);
    }

    // Le format officiel télévisé QPC requiert exactement 4 pupitres
    if (eleveIds.length !== REQUIRED_CANDIDATS) {
      return NextResponse.json(
        { error: `Questions pour un champion nécessite exactement ${REQUIRED_CANDIDATS} candidats sur le plateau.` },
        { status: 400 },
      );
    }

    // Vérifier l'appartenance des élèves à la classe choisie si classeId spécifiée
    if (classeId) {
      const validEleves = await prisma.eleve.findMany({
        where: { id: { in: eleveIds }, classeId },
        select: { id: true },
      });
      if (validEleves.length !== eleveIds.length) {
        return NextResponse.json(
          { error: "Certains candidats n'appartiennent pas à la classe sélectionnée." },
          { status: 400 },
        );
      }
    }

    if (!Array.isArray(body?.questions)) {
      return NextResponse.json(
        { error: "Sélectionnez et répartissez les questions avant de lancer la partie." },
        { status: 400 },
      );
    }

    let normalizedQuestions: QuestionQpc[];
    try {
      normalizedQuestions = normalizeQuestions(body.questions);
    } catch (err: any) {
      return NextResponse.json(
        { error: err?.message || "Questions invalides." },
        { status: 400 },
      );
    }
    const questionIssues = getQuestionMinimumIssues(normalizedQuestions);
    if (questionIssues.length > 0) {
      return NextResponse.json(
        { error: `Répartition insuffisante : ${questionIssues.join(" ")}` },
        { status: 400 },
      );
    }
    const clueIssues = getFaceoffClueIssues(normalizedQuestions);
    if (clueIssues.length > 0) {
      return NextResponse.json(
        { error: `Indices du Face-à-face incomplets : ${clueIssues.join(" ")}` },
        { status: 400 },
      );
    }
    const questionsJson = JSON.stringify(normalizedQuestions);

    const partie = await (prisma as any).championPartie.create({
      data: {
        enseignantId: actor.enseignantId!,
        classeId,
        status: "EN_ATTENTE",
        currentRound: "m1",
        questionsJson,
        joueurs: {
          create: eleveIds.map((eleveId) => ({ eleveId, score: 0 })),
        },
      },
      include: { joueurs: true },
    });

    const eleves = await prisma.eleve.findMany({
      where: { id: { in: eleveIds } },
      select: { id: true, firstname: true, lastname: true, numero: true },
    });
    const joueurs = partie.joueurs.map((j: any) => ({ ...j, eleve: eleves.find((e) => e.id === j.eleveId) ?? null }));

    return NextResponse.json({ partie: { ...partie, joueurs } }, { status: 201 });
  } catch (error) {
    console.error("Erreur POST champion partie:", error);
    return NextResponse.json({ error: "Erreur lors de la création de la partie." }, { status: 500 });
  }
}
