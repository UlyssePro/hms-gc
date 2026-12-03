import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getEdtActor } from "@/lib/enseignant-auth";
import { calendrierEtSemaineCourante } from "@/lib/repartition-queries";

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
    nComporte: true,
    nBrute: true,
    periode: true,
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
      photo: true,
      numero: true,
      libeleComporte: true,
      genre: { select: { id: true, label: true, gen: true } },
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

const TYPES_NOTE = [
  "tnExo",
  "tnET",
  "tnQuiz",
  "tnExam",
  "tnComporte",
  "tnBrute",
] as const;
type TypeNote = (typeof TYPES_NOTE)[number];

// GET /api/notes — liste des notes (filtrable par source, élève, scope prof)
export async function GET(req: NextRequest) {
  try {
    const actor = await getEdtActor();
    const sp = req.nextUrl.searchParams;
    const scope = sp.get("scope");
    if (scope === "mine" && (!actor || actor.role !== "prof")) {
      return NextResponse.json({ error: "Accès non autorisé." }, { status: 403 });
    }
    // Un prof interrogeant explicitement un élève (ex. la modale "Modifier
    // l'élève") est autorisé : la vue liste n'est ouverte qu'avec scope=mine.
    const requeteParEleve = !!sp.get("eleveId");
    if (
      actor?.role === "prof" &&
      scope !== "mine" &&
      !requeteParEleve
    ) {
      return NextResponse.json(
        { error: "Un enseignant ne peut consulter que ses propres notes." },
        { status: 403 },
      );
    }

    const typeNoteParam = sp.get("typeNote");

    const where: Record<string, unknown> = {
      ...(sp.get("exerciceId") ? { exerciceId: sp.get("exerciceId")! } : {}),
      ...(sp.get("quizId") ? { quizId: sp.get("quizId")! } : {}),
      ...(sp.get("examenId") ? { examenId: sp.get("examenId")! } : {}),
      ...(sp.get("exposeTpId") ? { exposeTpId: sp.get("exposeTpId")! } : {}),
      ...(sp.get("eleveId") ? { eleveId: sp.get("eleveId")! } : {}),
      ...(sp.get("periode") ? { periode: Number(sp.get("periode")) } : {}),
    };

    if (typeNoteParam) {
      // Une note de comportement n'appartient à aucun prof : visible par tous
      where.typeNote = typeNoteParam;
    } else if (actor?.role === "prof" && actor.enseignantId) {
      // Le prof voit ses notes + toutes les notes sans prof
      // (comportement et totaux de lot d'examen, calculés automatiquement)
      where.OR = [
        { profId: actor.enseignantId },
        { profId: null },
      ];
    }

    const [notes, { calendrier, semaine: semaineEnCours }] = await Promise.all([
      prisma.note.findMany({
        where,
        select: NOTE_SELECT,
        orderBy: [{ createdAt: "desc" }],
      }),
      calendrierEtSemaineCourante(),
    ]);

    return NextResponse.json({
      notes,
      calendrier,
      semaineCourante: semaineEnCours,
    });
  } catch (error) {
    console.error("Erreur GET notes:", error);
    return NextResponse.json(
      { error: "Erreur lors du chargement des notes." },
      { status: 500 },
    );
  }
}

// PUT /api/notes — upsert d'une note selon sa branche (typeNote + source).
// Si `note` est vide, la note existante est supprimée.
export async function PUT(req: NextRequest) {
  try {
    const actor = await getEdtActor();
    if (!actor || (actor.role !== "prof" && actor.role !== "admin")) {
      return NextResponse.json({ error: "Accès non autorisé." }, { status: 403 });
    }
    // Matière du prof qui note (null pour un admin ou une note de comportement)
    const enseignant = actor.enseignantId
      ? await prisma.enseignant.findUnique({
          where: { id: actor.enseignantId },
          select: { matiereId: true },
        })
      : null;
    const profId = actor.enseignantId;
    let matiereId: string | null = enseignant?.matiereId ?? null;

    const body = await req.json();
    const typeNote = String(body.typeNote ?? "").trim() as TypeNote;
    if (!TYPES_NOTE.includes(typeNote)) {
      return NextResponse.json({ error: "typeNote invalide." }, { status: 400 });
    }

    // ---- tnComporte : note de comportement, une seule par élève ----
    if (typeNote === "tnComporte") {
      const eleveComporte = String(body.eleveId ?? "").trim();
      if (!eleveComporte) {
        return NextResponse.json(
          { error: "L'élève est requis." },
          { status: 400 },
        );
      }
      const eleveExiste = await prisma.eleve.findUnique({
        where: { id: eleveComporte },
        select: { id: true },
      });
      if (!eleveExiste) {
        return NextResponse.json({ error: "Élève introuvable." }, { status: 404 });
      }

      const raw = body.note;
      const vide =
        raw === undefined || raw === null || String(raw).trim() === "";
      const valeur = vide
        ? null
        : Number(String(raw).replace(",", "."));
      if (
        valeur !== null &&
        (!Number.isFinite(valeur) || valeur < 0 || valeur > 20)
      ) {
        return NextResponse.json(
          { error: "La note doit être un nombre entre 0 et 20." },
          { status: 400 },
        );
      }

      const dateComporte = body.date ? new Date(body.date) : new Date();

      // Note vidée => suppression de la note de comportement
      if (vide) {
        await prisma.note.deleteMany({
          where: { typeNote: "tnComporte", eleveId: eleveComporte },
        });
        return NextResponse.json({ ok: true, deleted: true });
      }

      const existante = await prisma.note.findFirst({
        where: { typeNote: "tnComporte", eleveId: eleveComporte },
        select: { id: true },
      });
      const dataComporte = {
        typeNote: "tnComporte" as const,
        date: dateComporte,
        profId,
        matiereId,
        eleveId: eleveComporte,
        nComporte: valeur,
      };
      const savedComporte = existante
        ? await prisma.note.update({
            where: { id: existante.id },
            data: dataComporte,
            select: NOTE_SELECT,
          })
        : await prisma.note.create({
            data: dataComporte,
            select: NOTE_SELECT,
          });
      return NextResponse.json(savedComporte);
    }

    if (!profId && typeNote !== "tnBrute") {
      return NextResponse.json(
        { error: "Accès réservé aux enseignants pour cette note." },
        { status: 403 },
      );
    }
    if (!matiereId && typeNote !== "tnBrute") {
      return NextResponse.json(
        { error: "Aucune matière associée à votre compte enseignant." },
        { status: 400 },
      );
    }

    const sourceIds = {
      tnExo: { exerciceId: String(body.exerciceId ?? "").trim() || null },
      tnET: { exposeTpId: String(body.exposeTpId ?? "").trim() || null },
      tnQuiz: { quizId: String(body.quizId ?? "").trim() || null },
      tnExam: { examenId: String(body.examenId ?? "").trim() || null },
      tnBrute: {},
    }[typeNote];

    const sourceId = Object.values(sourceIds)[0];
    if (!sourceId && typeNote !== "tnBrute") {
      return NextResponse.json(
        { error: "La source de la note est requise." },
        { status: 400 },
      );
    }

    // Note vide => suppression (l'élève n'est pas noté)
    const rawNote = body.note;
    const noteVide =
      rawNote === undefined ||
      rawNote === null ||
      String(rawNote).trim() === "";
    const note = noteVide ? null : Number(String(rawNote).replace(",", "."));

    if (note !== null && (!Number.isFinite(note) || note < 0 || note > 20)) {
      return NextResponse.json(
        { error: "La note doit être un nombre entre 0 et 20." },
        { status: 400 },
      );
    }

    const noteField = {
      tnExo: "nExo",
      tnET: "nET",
      tnQuiz: "nQuiz",
      tnExam: "nExam",
      tnBrute: "nBrute",
    }[typeNote] as "nExo" | "nET" | "nQuiz" | "nExam" | "nBrute";
    const date = body.date ? new Date(body.date) : new Date();

    // ---- tnET : note collective, les élèves sont dans `numeros` ----
    if (typeNote === "tnET") {
      const numeros: string[] = Array.isArray(body.numeros)
        ? body.numeros.map((v: unknown) => String(v)).filter(Boolean)
        : [];
      if (noteVide) {
        await prisma.note.deleteMany({ where: { exposeTpId: sourceId } });
        return NextResponse.json({ ok: true, deleted: true });
      }
      const existing = await prisma.note.findUnique({
        where: { exposeTpId: sourceId },
        select: { id: true },
      });
      const data = {
        typeNote,
        date,
        profId,
        matiereId,
        eleveId: null,
        numeros,
        nExo: null,
        nET: note,
        nQuiz: null,
        nExam: null,
        exerciceId: null,
        quizId: null,
        examenId: null,
        exposeTpId: sourceId,
      };
      const saved = existing
        ? await prisma.note.update({ where: { id: existing.id }, data, select: NOTE_SELECT })
        : await prisma.note.create({ data, select: NOTE_SELECT });
      return NextResponse.json(saved);
    }

    // ---- tnBrute : note brute par élève et par période (saisie manuelle) ----
    if (typeNote === "tnBrute") {
      const eleveId = String(body.eleveId ?? "").trim();
      if (!eleveId) {
        return NextResponse.json({ error: "L'élève est requis." }, { status: 400 });
      }
      const periode = body.periode != null ? Number(body.periode) : null;
      if (periode === null || !Number.isFinite(periode)) {
        return NextResponse.json(
          { error: "La période est requise." },
          { status: 400 },
        );
      }
      const noteVideBrute =
        rawNote === undefined ||
        rawNote === null ||
        String(rawNote).trim() === "";
      const noteBrute = noteVideBrute
        ? null
        : Number(String(rawNote).replace(",", "."));
      if (
        noteBrute !== null &&
        (!Number.isFinite(noteBrute) || noteBrute < 0 || noteBrute > 20)
      ) {
        return NextResponse.json(
          { error: "La note doit être un nombre entre 0 et 20." },
          { status: 400 },
        );
      }
      if (noteBrute === null) {
        await prisma.note.deleteMany({
          where: { eleveId, typeNote: "tnBrute", periode },
        });
        return NextResponse.json({ ok: true, deleted: true });
      }
      const savedBrute = await prisma.note.upsert({
        where: {
          eleveId_typeNote_periode: { eleveId, typeNote: "tnBrute", periode },
        },
        create: {
          typeNote: "tnBrute",
          date,
          profId,
          matiereId,
          eleveId,
          numeros: [],
          nBrute: noteBrute,
          periode,
        },
        update: {
          date,
          profId,
          matiereId,
          nBrute: noteBrute,
        },
        select: NOTE_SELECT,
      });
      return NextResponse.json(savedBrute);
    }

    // ---- tnExo / tnQuiz / tnExam : note par élève ----
    const eleveId = String(body.eleveId ?? "").trim();
    if (!eleveId) {
      return NextResponse.json({ error: "L'élève est requis." }, { status: 400 });
    }
    const eleve = await prisma.eleve.findUnique({
      where: { id: eleveId },
      select: { id: true },
    });
    if (!eleve) {
      return NextResponse.json({ error: "Élève introuvable." }, { status: 404 });
    }

    if (noteVide) {
      await prisma.note.deleteMany({
        where: { eleveId, ...sourceIds },
      });
      return NextResponse.json({ ok: true, deleted: true });
    }

    const uniqueWhere = {
      tnExo: { eleveId_exerciceId: { eleveId, exerciceId: sourceId } },
      tnQuiz: { eleveId_quizId: { eleveId, quizId: sourceId } },
      tnExam: { eleveId_examenId: { eleveId, examenId: sourceId } },
    }[typeNote as "tnExo" | "tnQuiz" | "tnExam"];

    const saved = await prisma.note.upsert({
      where: uniqueWhere,
      create: {
        typeNote,
        date,
        profId,
        matiereId,
        eleveId,
        numeros: [],
        nExo: null,
        nET: null,
        nQuiz: null,
        nExam: null,
        ...sourceIds,
        [noteField]: note,
      },
      update: {
        date,
        profId,
        matiereId,
        [noteField]: note,
      },
      select: NOTE_SELECT,
    });
    return NextResponse.json(saved);
  } catch (error) {
    console.error("Erreur PUT notes:", error);
    return NextResponse.json(
      { error: "Erreur lors de l'enregistrement de la note." },
      { status: 500 },
    );
  }
}
