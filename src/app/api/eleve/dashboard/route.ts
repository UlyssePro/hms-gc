import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth.actions";
import { normalizeRole } from "@/lib/role";
import { libelleSourceNote, valeurNote } from "@/lib/note-value";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";

const JOURS_LABELS: Record<number, string> = {
  1: "Lundi",
  2: "Mardi",
  3: "Mercredi",
  4: "Jeudi",
  5: "Vendredi",
  6: "Samedi",
};

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const token = (await cookies()).get("auth_session")?.value;
    const result = await getCurrentUser(token);
    if (!result) {
      return NextResponse.json(
        { error: "Accès non autorisé." },
        { status: 403 },
      );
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
      select: {
        id: true,
        firstname: true,
        lastname: true,
        photo: true,
        contact: true,
        numero: true,
        dob: true,
        sob: true,
        domic: true,
        genre: { select: { label: true, gen: true } },
        classe: { select: { id: true, label: true, classeTypeId: true } },
      },
    });

    if (!eleve) {
      return NextResponse.json({
        profile: {
          firstname: result.user.name.split(" ")[0] ?? "",
          lastname:
            (result.user.name.split(" ").slice(1).join(" ") || "").trim() ??
            "",
          photo: result.user.photo ?? null,
          classeLabel: null,
          genreLabel: null,
          contact: null,
          numero: null,
          dob: null,
          sob: null,
          adresse: null,
        },
        classe: null,
        kpis: {
          lecons: 0,
          exercices: 0,
          quiz: 0,
          examens: 0,
          notes: 0,
          eleves: 0,
          moyenne: null,
        },
        prochainCours: null,
        leconsRecentes: [],
        examensAvenir: [],
        quizStats: { totalQuiz: 0, reponses: 0, correctes: 0, tauxReussite: null },
        notesRecentes: [],
      });
    }

    const classeTypeId = eleve.classe?.classeTypeId ?? null;
    const filtreNiveau = classeTypeId
      ? { classeTypeId }
      : { classeTypeId: "" };

    const semainesReference = await prisma.edtSemaine.findMany({
      where: { reference: true },
      select: { id: true },
    });
    const semainesReferenceIds = semainesReference.map((s) => s.id);

    const aujourdhui = new Date();
    aujourdhui.setHours(0, 0, 0, 0);

    const [
      leconsCount,
      exercicesCount,
      quizCount,
      examensCount,
      notesCount,
      elevesCount,
      notes,
      creneauxClasse,
      leconsRecentes,
      examensAvenir,
      quizRows,
      reponses,
      notesRecentes,
    ] = await Promise.all([
      prisma.lecon.count({ where: filtreNiveau }),
      prisma.exercice.count({ where: filtreNiveau }),
      prisma.quiz.count({ where: filtreNiveau }),
      prisma.examen.count({ where: filtreNiveau }),
      prisma.note.count({ where: { eleveId: eleve.id } }),
      eleve.classe
        ? prisma.eleve.count({ where: { classeId: eleve.classe.id } })
        : Promise.resolve(0),
      prisma.note.findMany({
        where: { eleveId: eleve.id },
        select: {
          typeNote: true,
          nExo: true,
          nET: true,
          nQuiz: true,
          nExam: true,
        },
      }),
      prisma.edtPrimitif.findMany({
        where: {
          classeId: eleve.classe?.id ?? "",
          ...(semainesReferenceIds.length
            ? { edtSemaineId: { in: semainesReferenceIds } }
            : {}),
        },
        orderBy: [{ jour: "asc" }, { position: "asc" }],
        select: {
          id: true,
          jour: true,
          position: true,
          horaire: { select: { debut: true, fin: true } },
          matiere: { select: { id: true, label: true } },
          classe: { select: { id: true, label: true } },
          enseignant: { select: { id: true, nom: true, prenom: true } },
        },
      }),
      prisma.lecon.findMany({
        where: filtreNiveau,
        select: {
          id: true,
          titre: true,
          categorie: true,
          niveau: true,
          date: true,
          classeTypeId: true,
        },
        orderBy: [{ date: "desc" }, { ordre: "desc" }],
        take: 5,
      }),
      prisma.examen.findMany({
        where: { ...filtreNiveau, date: { gte: aujourdhui } },
        select: {
          id: true,
          titre: true,
          periode: true,
          niveau: true,
          date: true,
          classeTypeId: true,
        },
        orderBy: [{ date: "asc" }, { ordre: "asc" }],
        take: 5,
      }),
      prisma.quiz.findMany({
        where: filtreNiveau,
        select: { id: true, niveau: true },
      }),
      prisma.reponseQuiz.findMany({
        where: { eleveId: eleve.id },
        select: { isCorrect: true },
      }),
      prisma.note.findMany({
        where: { eleveId: eleve.id },
        select: {
          id: true,
          typeNote: true,
          periode: true,
          nExo: true,
          nET: true,
          nQuiz: true,
          nExam: true,
          nComporte: true,
          matiere: { select: { id: true, label: true, abrev: true } },
          prof: { select: { id: true, nom: true, prenom: true } },
          exercice: { select: { id: true, titre: true } },
          quiz: { select: { id: true, titre: true } },
          examen: { select: { id: true, titre: true } },
          exposeTp: { select: { id: true, contenu: true } },
        },
        orderBy: { matiereId: "asc" },
        take: 5,
      }),
    ]);

    const moyennes = notes
      .map((n) => valeurNote(n))
      .filter((v): v is number => v !== null);
    const moyenne = moyennes.length
      ? Math.round(
          (moyennes.reduce((a, b) => a + b, 0) / moyennes.length) * 100,
        ) / 100
      : null;

    const tauxReussite = reponses.length
      ? Math.round(
          (reponses.filter((r) => r.isCorrect).length / reponses.length) *
            100,
        )
      : null;

    const maintenant = new Date();
    const jourAujourdhui = maintenant.getDay();
    const heureActuelle = `${String(maintenant.getHours()).padStart(2, "0")}:${String(
      maintenant.getMinutes(),
    ).padStart(2, "0")}`;

    const creneauSuivant =
      creneauxClasse.find(
        (c) =>
          c.jour > jourAujourdhui ||
          (c.jour === jourAujourdhui &&
            (c.horaire?.fin ?? "") >= heureActuelle),
      ) ?? creneauxClasse[0];

    let deltaJours = 0;
    if (creneauSuivant) {
      deltaJours = (creneauSuivant.jour - jourAujourdhui + 7) % 7;
      if (
        deltaJours === 0 &&
        (creneauSuivant.horaire?.fin ?? "") < heureActuelle
      ) {
        deltaJours = 7;
      }
    }

    const dateProchainCours = creneauSuivant
      ? new Date(maintenant.getTime() + deltaJours * 86_400_000)
      : null;

    return NextResponse.json({
      profile: {
        firstname: eleve.firstname,
        lastname: eleve.lastname,
        photo: eleve.photo,
        classeLabel: eleve.classe?.label ?? null,
        genreLabel: eleve.genre?.label ?? null,
        contact: eleve.contact,
        numero: eleve.numero,
        dob: eleve.dob,
        sob: eleve.sob,
        adresse: eleve.domic,
        genre: eleve.genre,
        classe: eleve.classe
          ? { label: eleve.classe.label }
          : null,
      },
      classe: eleve.classe
        ? { id: eleve.classe.id, label: eleve.classe.label, elevesCount }
        : null,
      kpis: {
        lecons: leconsCount,
        exercices: exercicesCount,
        quiz: quizCount,
        examens: examensCount,
        notes: notesCount,
        eleves: elevesCount,
        moyenne,
      },
      prochainCours: creneauSuivant
        ? {
            id: creneauSuivant.id,
            jour: creneauSuivant.jour,
            jourLabel:
              JOURS_LABELS[creneauSuivant.jour] ??
              `Jour ${creneauSuivant.jour}`,
            position: creneauSuivant.position,
            date: dateProchainCours
              ? dateProchainCours.toISOString()
              : null,
            matiereLabel: creneauSuivant.matiere?.label ?? null,
            classeLabel: creneauSuivant.classe?.label ?? null,
            horaire: creneauSuivant.horaire
              ? `${creneauSuivant.horaire.debut} – ${creneauSuivant.horaire.fin}`
              : null,
          }
        : null,
      leconsRecentes: leconsRecentes.map((l) => ({
        id: l.id,
        titre: l.titre,
        categorie: l.categorie,
        niveau: l.niveau,
        date: l.date ? l.date.toISOString() : null,
      })),
      examensAvenir: examensAvenir.map((e) => ({
        id: e.id,
        titre: e.titre,
        periode: e.periode,
        niveau: e.niveau,
        date: e.date ? e.date.toISOString() : null,
      })),
      quizStats: {
        totalQuiz: quizCount,
        reponses: reponses.length,
        correctes: reponses.filter((r) => r.isCorrect).length,
        tauxReussite,
      },
      notesRecentes: notesRecentes.map((n) => {
        const valeur = valeurNote(n);
        const source = libelleSourceNote(n);
        return {
          id: n.id,
          typeNote: n.typeNote,
          matiereLabel: n.matiere?.label ?? null,
          matiereAbrev: n.matiere?.abrev ?? null,
          profLabel: n.prof
            ? `${n.prof.prenom} ${n.prof.nom}`
            : null,
          // Libellé de la source : le lot (ex. « Lot d'exercices
          // période 2 ») pour une note sans exercice/quiz/examen lié.
          source: source === "—" ? null : source,
          moyenne: valeur,
        };
      }),
    });
  } catch (error) {
    console.error("Erreur GET /api/eleve/dashboard :", error);
    return NextResponse.json(
      { error: "Erreur lors du chargement du tableau de bord." },
      { status: 500 },
    );
  }
}
