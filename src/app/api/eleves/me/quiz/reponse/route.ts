import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth.actions";
import { normalizeRole } from "@/lib/role";

export const dynamic = "force-dynamic";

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

    const body = (await req.json()) as {
      quizId: string;
      selectedIndex: number;
      isCorrect: boolean;
    };

    if (!body.quizId || body.selectedIndex == null || body.isCorrect == null) {
      return NextResponse.json(
        { error: "quizId, selectedIndex et isCorrect sont requis." },
        { status: 400 },
      );
    }

    const reponse = await prisma.reponseQuiz.create({
      data: {
        quizId: body.quizId,
        eleveId,
        selectedIndex: body.selectedIndex,
        isCorrect: body.isCorrect,
      },
    });

    return NextResponse.json({ reponse }, { status: 201 });
  } catch (error) {
    console.error("Erreur POST /api/eleves/me/quiz/reponse :", error);
    return NextResponse.json(
      { error: "Erreur lors de l'enregistrement de la réponse." },
      { status: 500 },
    );
  }
}
