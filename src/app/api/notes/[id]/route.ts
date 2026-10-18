import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getEdtActor } from "@/lib/enseignant-auth";

type Ctx = { params: Promise<{ id: string }> };

const NOTE_SELECT = {
  id: true,
  typeNote: true,
  date: true,
  profId: true,
  matiereId: true,
  eleveId: true,
  numeros: true,
  nExo: true,
  nET: true,
  nQuiz: true,
  nExam: true,
  exerciceId: true,
  quizId: true,
  examenId: true,
  exposeTpId: true,
  createdAt: true,
  updatedAt: true,
  eleve: {
    select: {
      id: true,
      firstname: true,
      lastname: true,
      classe: { select: { id: true, label: true } },
    },
  },
  prof: { select: { id: true, nom: true, prenom: true } },
  matiere: { select: { id: true, label: true, abrev: true } },
  exercice: { select: { id: true, titre: true, categorie: true } },
  quiz: { select: { id: true, titre: true, categorie: true } },
  examen: { select: { id: true, titre: true, categorie: true } },
  exposeTp: { select: { id: true, contenu: true, note: true } },
} as const;

// PATCH /api/notes/:id — mise à jour de la valeur (nExo/nET/nQuiz/nExam) ou de la date
export async function PATCH(req: NextRequest, ctx: Ctx) {
  try {
    const actor = await getEdtActor();
    if (!actor || (actor.role !== "admin" && actor.role !== "prof")) {
      return NextResponse.json({ error: "Accès non autorisé." }, { status: 403 });
    }
    const { id } = await ctx.params;
    const body = await req.json();

    const existing = await prisma.note.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Note introuvable." }, { status: 404 });
    }
    if (actor.enseignantId && existing.profId !== actor.enseignantId) {
      return NextResponse.json(
        { error: "Vous ne pouvez modifier que vos propres notes." },
        { status: 403 },
      );
    }

    const parseNote = (v: unknown) => {
      const s = String(v ?? "").trim();
      if (s === "") return null;
      const n = Number(s.replace(",", "."));
      if (!Number.isFinite(n) || n < 0 || n > 20) {
        throw new Error("La note doit être un nombre entre 0 et 20.");
      }
      return n;
    };

    let data: Record<string, unknown> = {};
    if (body.date !== undefined) {
      data.date = body.date ? new Date(body.date) : null;
    }
    for (const field of ["nExo", "nET", "nQuiz", "nExam"] as const) {
      if (body[field] !== undefined) {
        data[field] = parseNote(body[field]);
      }
    }

    const note = await prisma.note.update({
      where: { id },
      data,
      select: NOTE_SELECT,
    });
    return NextResponse.json(note);
  } catch (error) {
    console.error("Erreur PATCH note:", error);
    const message =
      error instanceof Error && error.message.includes("0 et 20")
        ? error.message
        : "Erreur lors de la mise à jour de la note.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

// DELETE /api/notes/:id
export async function DELETE(_req: NextRequest, ctx: Ctx) {
  try {
    const actor = await getEdtActor();
    if (!actor || actor.role !== "admin") {
      return NextResponse.json({ error: "Accès réservé à l'administration." }, { status: 403 });
    }
    const { id } = await ctx.params;
    const existing = await prisma.note.findUnique({
      where: { id },
      select: { id: true },
    });
    if (!existing) {
      return NextResponse.json({ error: "Note introuvable." }, { status: 404 });
    }

    await prisma.note.delete({ where: { id } });
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Erreur DELETE note:", error);
    return NextResponse.json(
      { error: "Erreur lors de la suppression de la note." },
      { status: 500 },
    );
  }
}
