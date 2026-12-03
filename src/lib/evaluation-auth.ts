import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth.actions";
import { normalizeRole } from "@/lib/role";
import { prisma } from "@/lib/prisma";

export async function getEvaluationStudent(req: NextRequest) {
  const token = req.cookies.get("auth_session")?.value;
  const result = token ? await getCurrentUser(token) : null;
  if (!result) {
    return {
      error: NextResponse.json({ error: "Non authentifié." }, { status: 401 }),
    };
  }
  if (normalizeRole(result.user.role) !== "eleve") {
    return {
      error: NextResponse.json(
        { error: "Accès réservé aux élèves." },
        { status: 403 },
      ),
    };
  }

  const match = result.user.email.match(/^eleve\.([^@]+)@/i);
  if (!match) {
    return {
      error: NextResponse.json({ error: "Profil élève introuvable." }, { status: 404 }),
    };
  }
  const eleve = await prisma.eleve.findUnique({
    where: { id: match[1] },
    select: {
      id: true,
      classeId: true,
      classe: { select: { label: true, classeTypeId: true } },
    },
  });
  if (!eleve) {
    return {
      error: NextResponse.json({ error: "Élève introuvable." }, { status: 404 }),
    };
  }
  if (!eleve.classeId) {
    return {
      error: NextResponse.json(
        { error: "Aucune classe n'est associée à cet élève." },
        { status: 409 },
      ),
    };
  }
  const classeTypeId = eleve.classe?.classeTypeId ?? null;
  if (!classeTypeId) {
    return {
      error: NextResponse.json(
        { error: "Aucun type n'est associé à la classe de cet élève." },
        { status: 409 },
      ),
    };
  }
  return { eleve: { ...eleve, classeTypeId } };
}
