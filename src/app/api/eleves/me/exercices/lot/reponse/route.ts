import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth.actions";
import { normalizeRole } from "@/lib/role";
import { noteExercice, scoreExercice, totalLot } from "@/lib/notation-lot";

export const dynamic = "force-dynamic";

async function getEleveId(req: NextRequest): Promise<string | null> {
  const token = req.headers.get("cookie")?.match(/auth_session=([^;]+)/)?.[1];
  const result = token ? await getCurrentUser(token) : null;
  if (!result) return null;

  const role = normalizeRole(result.user.role);
  if (role !== "eleve") return null;

  const email = result.user.email;
  return email.replace(/^eleve\./, "").split("@")[0].trim();
}

/**
 * POST /api/eleves/me/exercices/lot/reponse
 * Réception d'un lot d'exercices (les exercices d'une période) :
 *  1. enregistre dans ReponseExercice les réponses des exercices répondus,
 *  2. applique le détecteur à chaque exercice (score 0…1),
 *  3. enregistre la note totale du lot dans Note (somme sur 20,
 *     sans exerciceId : la note est identifiée par nExo + periode + tnExo).
 *
 * Body : { periode?: number, reponses: [{ exerciceId, reponseEleve }] }
 * Le lot est envoyé en entier : les exercices sans réponse comptent pour 0
 * dans la note sans être enregistrés dans ReponseExercice.
 */
export async function POST(req: NextRequest) {
  try {
    const eleveId = await getEleveId(req);
    if (!eleveId) {
      return NextResponse.json(
        { error: "Accès réservé aux élèves." },
        { status: 403 },
      );
    }

    const body = await req.json();
    const reponses: { exerciceId: string; reponseEleve?: string }[] = Array.isArray(
      body?.reponses,
    )
      ? body.reponses
      : [];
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
      return NextResponse.json(
        { error: "Élève introuvable." },
        { status: 404 },
      );
    }

    // Les exercices du lot (ceux que l'élève a réellement eus à traiter)
    const ids = reponses.map((r) => String(r.exerciceId ?? "")).filter(Boolean);
    const exercices = await prisma.exercice.findMany({
      where: { id: { in: ids } },
      select: { id: true, reponse: true, periode: true, titre: true },
    });
    if (exercices.length === 0) {
      return NextResponse.json(
        { error: "Aucun exercice trouvé pour cet élève." },
        { status: 404 },
      );
    }

    const parId = new Map(exercices.map((e) => [e.id, e] as const));
    const details: {
      exerciceId: string;
      score: number;
      note: number;
    }[] = [];

    // 1. enregistrement des réponses + 2. scan de chaque exercice
    for (const r of reponses) {
      const exercice = parId.get(String(r.exerciceId));
      if (!exercice) continue;
      const valeur = String(r.reponseEleve ?? "").trim();

      // Seuls les exercices répondus par l'élève sont enregistrés dans
      // ReponseExercice : une réponse vide ne crée pas de ligne et n'écrase
      // pas une réponse déjà enregistrée (elle compte simplement pour 0).
      if (valeur !== "") {
        await prisma.reponseExercice.upsert({
          where: {
            exerciceId_eleveId: { exerciceId: exercice.id, eleveId: eleve.id },
          },
          create: { exerciceId: exercice.id, eleveId: eleve.id, reponseEleve: valeur },
          update: { reponseEleve: valeur },
        });
      }

      const score = valeur === "" ? 0 : scoreExercice(exercice.reponse, valeur);
      details.push({
        exerciceId: exercice.id,
        score: Math.round(score * 100) / 100,
        note: 0,
      });
    }

    // 3. note totale du lot : chaque exercice vaut 20 / nbExercices
    const nbExercices = details.length;
    for (const d of details) {
      d.note = noteExercice(d.score, nbExercices);
    }
    const total = totalLot(details.map((d) => d.score));

    const periode =
      body?.periode !== undefined && body.periode !== null
        ? Number(body.periode)
        : (exercices[0]?.periode ?? null);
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
        typeNote: "tnExo",
        periode,
      },
      select: { id: true },
    });

    const dataNote = {
      typeNote: "tnExo" as const,
      date: new Date(),
      eleveId: eleve.id,
      periode,
      nExo: total,
      // une seule des colonnes est remplie
      nET: null,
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
      total,
      exercices: details,
    });
  } catch (error) {
    console.error(
      "Erreur POST /api/eleves/me/exercices/lot/reponse :",
      error,
    );
    return NextResponse.json(
      { error: "Erreur lors de l'enregistrement des réponses." },
      { status: 500 },
    );
  }
}
