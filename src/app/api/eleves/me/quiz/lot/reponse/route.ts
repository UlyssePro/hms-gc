import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth.actions";
import { normalizeRole } from "@/lib/role";
import { noteExercice, totalLot } from "@/lib/notation-lot";

export const dynamic = "force-dynamic";

/**
 * POST /api/eleves/me/quiz/lot/reponse
 * Réception d'un lot de quiz (les quiz d'une période) :
 *  1. enregistre dans ReponseQuiz les réponses choisies,
 *  2. calcule le score de chaque quiz (bonne réponse = 1, sinon 0),
 *  3. enregistre la note totale du lot dans Note (somme sur 20,
 *     sans quizId : la note est identifiée par nQuiz + periode + tnQuiz).
 *
 * Body : { periode?: number, reponses: [{ quizId, selectedIndex, isCorrect }] }
 * Le lot est envoyé en entier : un quiz sans réponse compte pour 0 dans la
 * note sans être enregistré dans ReponseQuiz.
 */
export async function POST(req: NextRequest) {
  try {
    const token = req.headers
      .get("cookie")
      ?.match(/auth_session=([^;]+)/)?.[1];
    const result = token ? await getCurrentUser(token) : null;

    if (!result) {
      return NextResponse.json({ error: "Non authentifié." }, { status: 401 });
    }

    const role = normalizeRole(result.user.role);
    if (role !== "eleve") {
      return NextResponse.json(
        { error: "Accès réservé aux élèves." },
        { status: 403 },
      );
    }

    const email = result.user.email;
    const eleveId = email.replace(/^eleve\./, "").split("@")[0].trim();

    const body = await req.json().catch(() => ({}));
    const reponses: {
      quizId: string;
      selectedIndex?: number | null;
      isCorrect?: boolean;
    }[] = Array.isArray(body?.reponses) ? body.reponses : [];

    if (reponses.length === 0) {
      return NextResponse.json(
        { error: "Aucune réponse à enregistrer." },
        { status: 400 },
      );
    }

    const eleve = await prisma.eleve.findUnique({
      where: { id: eleveId },
      select: { id: true },
    });
    if (!eleve) {
      return NextResponse.json({ error: "Élève introuvable." }, { status: 404 });
    }

    // Les quiz du lot (ceux que l'élève a réellement eus à traiter)
    const ids = reponses.map((r) => String(r.quizId ?? "")).filter(Boolean);
    const quiz = await prisma.quiz.findMany({
      where: { id: { in: ids } },
      select: { id: true, periode: true, titre: true },
    });
    if (quiz.length === 0) {
      return NextResponse.json(
        { error: "Aucun quiz trouvé pour cet élève." },
        { status: 404 },
      );
    }

    const parId = new Map(quiz.map((q) => [q.id, q] as const));
    const details: { quizId: string; score: number; note: number }[] = [];

    // 1. enregistrement des réponses + 2. score de chaque quiz
    for (const r of reponses) {
      const item = parId.get(String(r.quizId));
      if (!item) continue;

      // Seuls les quiz réellement répondus sont enregistrés : une réponse
      // vide ne crée pas de ligne et n'écrase pas une réponse existante.
      if (typeof r.selectedIndex === "number") {
        await prisma.reponseQuiz.upsert({
          where: {
            quizId_eleveId: { quizId: item.id, eleveId: eleve.id },
          },
          create: {
            quizId: item.id,
            eleveId: eleve.id,
            selectedIndex: r.selectedIndex,
            isCorrect: r.isCorrect === true,
          },
          update: {
            selectedIndex: r.selectedIndex,
            isCorrect: r.isCorrect === true,
          },
        });
      }

      const score = r.isCorrect === true ? 1 : 0;
      details.push({
        quizId: item.id,
        score: Math.round(score * 100) / 100,
        note: 0,
      });
    }

    // 3. note totale du lot : chaque quiz vaut 20 / nbQuiz
    const nbQuiz = details.length;
    for (const d of details) d.note = noteExercice(d.score, nbQuiz);
    const total = totalLot(details.map((d) => d.score));

    const periode =
      body?.periode !== undefined && body.periode !== null
        ? Number(body.periode)
        : (quiz[0]?.periode ?? null);
    if (periode === null || Number.isNaN(periode)) {
      return NextResponse.json(
        { error: "La période du lot est requise." },
        { status: 400 },
      );
    }

    // Clé composée avec colonne nullable : Prisma ne l'expose pas dans
    // findUnique, on passe donc par findFirst.
    const noteExistante = await prisma.note.findFirst({
      where: {
        eleveId: eleve.id,
        typeNote: "tnQuiz",
        periode,
      },
      select: { id: true },
    });

    const dataNote = {
      typeNote: "tnQuiz" as const,
      date: new Date(),
      eleveId: eleve.id,
      periode,
      nQuiz: total,
      // une seule des colonnes est remplie
      nExo: null,
      nET: null,
      nExam: null,
      nComporte: null,
    };

    await (noteExistante
      ? prisma.note.update({ where: { id: noteExistante.id }, data: dataNote })
      : prisma.note.create({ data: dataNote }));

    return NextResponse.json({
      ok: true,
      periode,
      total,
      nbQuiz,
      quiz: details,
    });
  } catch (error) {
    console.error(
      "Erreur POST /api/eleves/me/quiz/lot/reponse :",
      error,
    );
    return NextResponse.json(
      { error: "Erreur lors de l'enregistrement des réponses." },
      { status: 500 },
    );
  }
}
