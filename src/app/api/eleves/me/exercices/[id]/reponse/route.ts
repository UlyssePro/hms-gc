import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth.actions";
import { normalizeRole } from "@/lib/role";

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

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const eleveId = await getEleveId(req);
    if (!eleveId) {
      return NextResponse.json({ error: "Accès réservé aux élèves." }, { status: 403 });
    }

    const { id } = await params;
    const exercice = await prisma.exercice.findUnique({
      where: { id },
      select: { id: true, titre: true },
    });
    if (!exercice) {
      return NextResponse.json({ error: "Exercice introuvable." }, { status: 404 });
    }

    const reponse = await prisma.reponseExercice.findUnique({
      where: { exerciceId_eleveId: { exerciceId: id, eleveId } },
      select: { reponseEleve: true, submittedAt: true },
    });

    return NextResponse.json({
      exerciceId: id,
      reponseEleve: reponse?.reponseEleve ?? null,
      submittedAt: reponse?.submittedAt ? reponse.submittedAt.toISOString() : null,
    });
  } catch (error) {
    console.error("Erreur GET /api/eleves/me/exercices/[id]/reponse :", error);
    return NextResponse.json(
      { error: "Erreur lors du chargement de la réponse." },
      { status: 500 },
    );
  }
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const eleveId = await getEleveId(req);
    if (!eleveId) {
      return NextResponse.json({ error: "Accès réservé aux élèves." }, { status: 403 });
    }

    const { id } = await params;
    const exercice = await prisma.exercice.findUnique({
      where: { id },
      select: { id: true },
    });
    if (!exercice) {
      return NextResponse.json({ error: "Exercice introuvable." }, { status: 404 });
    }

    const body = (await req.json()) as { reponseEleve?: string };
    const reponseEleve = (body.reponseEleve ?? "").trim();

    const saved = await prisma.reponseExercice.upsert({
      where: { exerciceId_eleveId: { exerciceId: id, eleveId } },
      create: { exerciceId: id, eleveId, reponseEleve },
      update: { reponseEleve },
      select: { reponseEleve: true, submittedAt: true },
    });

    return NextResponse.json({
      exerciceId: id,
      reponseEleve: saved.reponseEleve,
      submittedAt: saved.submittedAt.toISOString(),
    });
  } catch (error) {
    console.error("Erreur POST /api/eleves/me/exercices/[id]/reponse :", error);
    return NextResponse.json(
      { error: "Erreur lors de l'enregistrement de la réponse." },
      { status: 500 },
    );
  }
}
