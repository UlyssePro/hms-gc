import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth.actions";
import { normalizeRole } from "@/lib/role";
import { scoreQuestion, totalLot } from "@/lib/notation-examen";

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
 * POST /api/eleves/me/examens/lot/reponse
 * Réception d'un lot d'examen (les questions d'une période) :
 *  1. enregistre chaque réponse de l'élève,
 *  2. applique le détecteur à chaque question (score 0…1),
 *  3. enregistre la note totale du lot (2 points par question).
 *
 * Body : { periode?: number, reponses: [{ examenId, reponseEleve }] }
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
    const reponses: { examenId: string; reponseEleve?: string }[] = Array.isArray(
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
      select: { id: true, classe: { select: { classeTypeId: true } } },
    });
    if (!eleve) {
      return NextResponse.json(
        { error: "Élève introuvable." },
        { status: 404 },
      );
    }
    const classeTypeId = eleve.classe?.classeTypeId;

    // Les questions du lot, réservées à la classe de l'élève
    const ids = reponses.map((r) => String(r.examenId ?? "")).filter(Boolean);
    const examens = await prisma.examen.findMany({
      where: {
        id: { in: ids },
        ...(classeTypeId ? { classeTypeId } : {}),
      },
      select: { id: true, reponse: true, periode: true, titre: true },
    });
    if (examens.length === 0) {
      return NextResponse.json(
        { error: "Aucun examen trouvé pour cet élève." },
        { status: 404 },
      );
    }

    const parId = new Map(examens.map((e) => [e.id, e] as const));
    const details: {
      examenId: string;
      score: number;
      note: number;
      attendu: boolean;
    }[] = [];

    // 1. enregistrement des réponses + 2. scan de chaque question
    for (const r of reponses) {
      const examen = parId.get(String(r.examenId));
      if (!examen) continue;
      const valeur = String(r.reponseEleve ?? "").trim();

      await prisma.reponseExamen.upsert({
        where: {
          examenId_eleveId: { examenId: examen.id, eleveId: eleve.id },
        },
        create: { examenId: examen.id, eleveId: eleve.id, reponseEleve: valeur },
        update: { reponseEleve: valeur },
      });

      const score = valeur === "" ? 0 : scoreQuestion(examen.reponse, valeur);
      details.push({
        examenId: examen.id,
        score: Math.round(score * 100) / 100,
        note: 0,
        attendu: true,
      });
    }

    // 3. note totale du lot
    const total = totalLot(details.map((d) => d.score));
    for (const d of details) {
      d.note = Math.round((d.score * 2) * 2) / 2;
    }

    const periode =
      body?.periode !== undefined && body.periode !== null
        ? Number(body.periode)
        : (examens[0]?.periode ?? null);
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
        typeNote: "tnExam",
        periode,
      },
      select: { id: true },
    });

    const dataNote = {
      typeNote: "tnExam" as const,
      date: new Date(),
      eleveId: eleve.id,
      periode,
      nExam: total,
      // une seule des colonnes est remplie
      nExo: null,
      nET: null,
      nQuiz: null,
      nComporte: null,
    };

    await (noteExistante
      ? prisma.note.update({ where: { id: noteExistante.id }, data: dataNote })
      : prisma.note.create({ data: dataNote }));

    return NextResponse.json({
      ok: true,
      periode,
      total,
      questions: details,
    });
  } catch (error) {
    console.error(
      "Erreur POST /api/eleves/me/examens/lot/reponse :",
      error,
    );
    return NextResponse.json(
      { error: "Erreur lors de l'enregistrement des réponses." },
      { status: 500 },
    );
  }
}
