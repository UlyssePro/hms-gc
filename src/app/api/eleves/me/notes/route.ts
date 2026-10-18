import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth.actions";
import { normalizeRole } from "@/lib/role";
import { libelleSourceNote, libelleTypeNote, valeurNote } from "@/lib/note-value";
import { calendrierEtSemaineCourante } from "@/lib/repartition-queries";

const NOTE_SELECT = {
  id: true,
  typeNote: true,
  date: true,
  nExo: true,
  nET: true,
  nQuiz: true,
  nExam: true,
  periode: true,
  eleveId: true,
  numeros: true,
  prof: { select: { id: true, nom: true, prenom: true } },
  matiere: { select: { id: true, label: true, abrev: true } },
  exercice: { select: { id: true, titre: true } },
  quiz: { select: { id: true, titre: true } },
  examen: { select: { id: true, titre: true } },
  exposeTp: { select: { id: true, contenu: true } },
} as const;

export async function GET(_req: NextRequest) {
  try {
    const token = _req.headers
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

    // Notes + données du niveau de l'élève : périodes et matières du
    // programme (filtres de la page Notes) + calendrier scolaire (codes
    // P1…P5 et période courante, comme côté enseignant)
    const [
      notesIndividuelles,
      notesCollectives,
      periodesProgramme,
      programmeClasses,
      { calendrier, semaine: semaineEnCours },
    ] = await Promise.all([
      prisma.note.findMany({
        where: { eleveId: eleve.id },
        select: NOTE_SELECT,
      }),
      prisma.note.findMany({
        where: { typeNote: "tnET", eleveId: null },
        select: NOTE_SELECT,
      }),
      eleve.classe?.classeTypeId
        ? prisma.periode.findMany({
            where: {
              programmeClasse: { classeTypeId: eleve.classe.classeTypeId },
            },
            select: { code: true, nom: true },
            orderBy: { code: "asc" },
          })
        : Promise.resolve([]),
      eleve.classe?.classeTypeId
        ? prisma.programmeClasse.findMany({
            where: { classeTypeId: eleve.classe.classeTypeId },
            select: {
              programme: { select: { matiere: { select: { id: true, label: true } } } },
            },
          })
        : Promise.resolve([]),
      calendrierEtSemaineCourante(),
    ]);

    // Matières enseignées au niveau de l'élève (select Matières)
    const matieresNiveau = [
      ...new Map(
        programmeClasses
          .map((pc) => pc.programme.matiere)
          .filter((m): m is { id: string; label: string } => Boolean(m))
          .map((m) => [m.id, m] as const),
      ).values(),
    ];

    const numerosDe = (n: { numeros: unknown }) =>
      Array.isArray(n.numeros) ? n.numeros.map((v) => String(v)) : [];

    const mesNotes = [...notesIndividuelles, ...notesCollectives]
      .filter((n) => n.typeNote !== "tnET" || numerosDe(n).includes(eleve.id))
      .sort((a, b) => {
        const la = a.matiere?.label ?? "";
        const lb = b.matiere?.label ?? "";
        return la.localeCompare(lb);
      });

    const notesFormatees = mesNotes.map((note) => {
      const valeur = valeurNote(note);
      const source = libelleSourceNote(note);
      return {
        id: note.id,
        typeNote: note.typeNote,
        typeNoteLabel: libelleTypeNote(note.typeNote),
        date: note.date ? note.date.toISOString() : null,
        periode: note.periode,
        matiere: note.matiere,
        prof: note.prof,
        // « — » signifie « aucune source » : on ne l'affiche pas
        source: source === "—" ? null : source,
        valeur,
        notes: valeur !== null ? [valeur] : [],
        moyenne: valeur,
      };
    });

    // Périodes proposées par le select Période : celles du programme du
    // niveau + celles déjà présentes dans les notes (lots notés). Le code
    // des périodes est « P1 »…« P5 » ; les notes stockent le numéro.
    const numeroPeriode = (code: string) =>
      Number(code.replace(/^\s*p/i, "").trim());
    const periodes = [
      ...new Set([
        ...periodesProgramme
          .map((p) => numeroPeriode(p.code))
          .filter((n) => Number.isFinite(n)),
        ...mesNotes
          .map((n) => n.periode)
          .filter((n): n is number => typeof n === "number"),
      ]),
    ].sort((a, b) => a - b);

    return NextResponse.json({
      notes: notesFormatees,
      periodes,
      matieres: matieresNiveau,
      calendrier,
      semaineCourante: semaineEnCours,
    });
  } catch (error) {
    console.error("Eleve me notes error:", error);
    return NextResponse.json(
      { error: "Erreur lors du chargement des notes." },
      { status: 500 },
    );
  }
}
