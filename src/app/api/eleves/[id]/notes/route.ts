import { prisma } from "@/lib/prisma";
import { getEdtActor } from "@/lib/enseignant-auth";
import { NextRequest, NextResponse } from "next/server";
import { libelleSourceNote, libelleTypeNote, valeurNote } from "@/lib/note-value";

type Ctx = { params: Promise<{ id: string }> };

const NOTE_SELECT = {
  id: true,
  typeNote: true,
  date: true,
  periode: true,
  nExo: true,
  nET: true,
  nQuiz: true,
  nExam: true,
  nComporte: true,
  eleveId: true,
  numeros: true,
  prof: { select: { id: true, nom: true, prenom: true } },
  matiere: { select: { id: true, label: true, abrev: true } },
  exercice: { select: { id: true, titre: true } },
  quiz: { select: { id: true, titre: true } },
  examen: { select: { id: true, titre: true } },
  exposeTp: { select: { id: true, contenu: true } },
} as const;

export async function GET(_req: NextRequest, ctx: Ctx) {
  try {
    const actor = await getEdtActor();
    const { id } = await ctx.params;
    const all = _req.nextUrl.searchParams.get("all") === "true";

    // Notes individuelles de l'élève + notes collectives (tnET) le concernant
    const [notesIndividuelles, notesCollectives] = await Promise.all([
      prisma.note.findMany({
        where: {
          eleveId: id,
          ...(!all && actor?.enseignantId ? { profId: actor.enseignantId } : {}),
        },
        select: NOTE_SELECT,
      }),
      prisma.note.findMany({
        where: {
          typeNote: "tnET",
          eleveId: null,
          ...(!all && actor?.enseignantId ? { profId: actor.enseignantId } : {}),
        },
        select: NOTE_SELECT,
      }),
    ]);

    const numerosDe = (n: { numeros: unknown }) =>
      Array.isArray(n.numeros) ? n.numeros.map((v) => String(v)) : [];

    const notes = [...notesIndividuelles, ...notesCollectives]
      .filter((n) => n.typeNote !== "tnET" || numerosDe(n).includes(id))
      .sort((a, b) => {
        const la = a.matiere?.label ?? "";
        const lb = b.matiere?.label ?? "";
        return la.localeCompare(lb);
      });

    const notesAvecMoyenne = notes.map((note) => {
      const valeur = valeurNote(note);
      const source = libelleSourceNote(note);
      return {
        id: note.id,
        typeNote: note.typeNote,
        typeNoteLabel: libelleTypeNote(note.typeNote),
        date: note.date ? note.date.toISOString() : null,
        matiere: note.matiere,
        prof: note.prof,
        // « — » signifie « aucune source » : on ne l'affiche pas
        source: source === "—" ? null : source,
        valeur,
        notes: valeur !== null ? [valeur] : [],
        moyenne: valeur,
      };
    });

    return NextResponse.json(notesAvecMoyenne);
  } catch (error) {
    console.error("Erreur GET eleve notes:", error);
    return NextResponse.json(
      { error: "Erreur lors du chargement des notes." },
      { status: 500 },
    );
  }
}
