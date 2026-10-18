// ---------------------------------------------------------------------------
// Planification service — orchestre la génération des dates pour les 4
// tables (Leçon, Exercice, Quiz, Examen) sur les périodes scolaires.
//
// Utilise le planificateur pur (planificateur.ts) pour assigner les dates
// et crée les écritures dans la table Repartition.
// ---------------------------------------------------------------------------

import { prisma } from "@/lib/prisma";
import { construireCalendrier, type CalendrierScolaire } from "@/lib/calendrier";
import {
  planifier,
  type EntreePlanification,
  type LignePlan,
  type LeconPlan,
} from "@/lib/planificateur";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type ResultatPlanificationService = {
  ok: true;
  lignes: LignePlan[];
  /** Nombre de séances créées dans Repartition */
  seancesCrees: number;
  /** Leçons dont la date a été mise à jour */
  leconsDatees: number;
  /** Exercices dont la date a été mise à jour */
  exercicesDatees: number;
  /** Quiz dont la date a été mise à jour */
  quizDatees: number;
  /** Examens dont la date a été mise à jour */
  examensDatees: number;
  /** Contenu non planifié */
  nonPlanifie: { lecons: number; quiz: number };
  alertes: string[];
} | {
  ok: false;
  error: string;
};

// ---------------------------------------------------------------------------
// Service principal
// ---------------------------------------------------------------------------

/**
 * Génère la planification complète pour une session donnée.
 * 
 * @param sessionId - ID de la session scolaire (null = session courante)
 * @param classeTypeId - ID du type de classe (null = tous)
 * @param enseignantId - ID de l'enseignant (null = tous)
 */
export async function genererPlanification(
  sessionId?: string,
  classeTypeId?: string,
  enseignantId?: string,
): Promise<ResultatPlanificationService> {
  try {
    // 1. Récupérer la session
    const session = sessionId
      ? await prisma.session.findUnique({ where: { id: sessionId } })
      : await prisma.session.findFirst({ where: { isCurrent: true } });

    if (!session) {
      return { ok: false, error: "Aucune session trouvée." };
    }

    // 2. Récupérer les périodes et vacances
    const [periodes, vacances] = await Promise.all([
      prisma.periodeScolaire.findMany({
        where: { sessionId: session.id },
        orderBy: { ordre: "asc" },
        select: { code: true, nom: true, debut: true, fin: true },
      }),
      prisma.vacanceScolaire.findMany({
        where: { sessionId: session.id },
        orderBy: { ordre: "asc" },
        select: { label: true, debut: true, fin: true },
      }),
    ]);

    if (periodes.length === 0) {
      return { ok: false, error: "Aucune période scolaire définie pour cette session." };
    }

    // 3. Construire le calendrier
    const calendrier = construireCalendrier(periodes, vacances);

    // 4. Déterminer les classeTypes concernés
    const whereClasseType: Record<string, unknown> = {};
    if (classeTypeId) whereClasseType.id = classeTypeId;

    const classeTypes = await prisma.classeType.findMany({
      where: whereClasseType,
      orderBy: { order: "asc" },
      select: { id: true, label: true },
    });

    if (classeTypes.length === 0) {
      return { ok: false, error: "Aucun type de classe trouvé." };
    }

    // 5. Pour chaque classeType, générer la planification
    let totalSeances = 0;
    let totalLeconsDatees = 0;
    let totalExercicesDatees = 0;
    let totalQuizDatees = 0;
    let totalExamensDatees = 0;
    let totalNonPlanifieLecons = 0;
    let totalNonPlanifieQuiz = 0;
    const toutesAlertes: string[] = [];

    for (const ct of classeTypes) {
      const resultat = await planifierClasseType(
        ct.id,
        calendrier,
        session.id,
        enseignantId,
      );

      totalSeances += resultat.seancesCrees;
      totalLeconsDatees += resultat.leconsDatees;
      totalExercicesDatees += resultat.exercicesDatees;
      totalQuizDatees += resultat.quizDatees;
      totalExamensDatees += resultat.examensDatees;
      totalNonPlanifieLecons += resultat.nonPlanifie.lecons;
      totalNonPlanifieQuiz += resultat.nonPlanifie.quiz;
      toutesAlertes.push(...resultat.alertes.map(a => `[${ct.label}] ${a}`));
    }

    return {
      ok: true,
      lignes: [],
      seancesCrees: totalSeances,
      leconsDatees: totalLeconsDatees,
      exercicesDatees: totalExercicesDatees,
      quizDatees: totalQuizDatees,
      examensDatees: totalExamensDatees,
      nonPlanifie: {
        lecons: totalNonPlanifieLecons,
        quiz: totalNonPlanifieQuiz,
      },
      alertes: toutesAlertes,
    };
  } catch (error) {
    console.error("Erreur genererPlanification:", error);
    return {
      ok: false,
      error: error instanceof Error ? error.message : "Erreur inconnue",
    };
  }
}

// ---------------------------------------------------------------------------
// Planification pour un classeType
// ---------------------------------------------------------------------------

type ResultatClasseType = {
  seancesCrees: number;
  leconsDatees: number;
  exercicesDatees: number;
  quizDatees: number;
  examensDatees: number;
  nonPlanifie: { lecons: number; quiz: number };
  alertes: string[];
};

async function planifierClasseType(
  classeTypeId: string,
  calendrier: CalendrierScolaire,
  sessionId: string,
  enseignantId?: string,
): Promise<ResultatClasseType> {
  // 1. Récupérer les leçons du programme pour ce classeType
  const lecons = await prisma.lecon.findMany({
    where: { classeTypeId, retenu: true },
    orderBy: { ordre: "asc" },
    select: {
      id: true,
      ordre: true,
      titre: true,
      categorie: true,
      date: true,
    },
  });

  // 2. Récupérer les exercices correspondants
  const exercices = await prisma.exercice.findMany({
    where: { classeTypeId, retenu: true },
    orderBy: { ordre: "asc" },
    select: {
      id: true,
      ordre: true,
      titre: true,
      categorie: true,
      date: true,
    },
  });

  // 3. Récupérer les quiz
  const quizRecords = await prisma.quiz.findMany({
    where: { classeTypeId, retenu: true },
    orderBy: { ordre: "asc" },
    select: {
      id: true,
      ordre: true,
      categorie: true,
      titre: true,
      date: true,
    },
  });

  // 4. Récupérer les examens
  const examens = await prisma.examen.findMany({
    where: { classeTypeId, retenu: true },
    orderBy: [{ periode: "asc" }, { ordre: "asc" }],
    select: {
      id: true,
      ordre: true,
      periode: true,
      categorie: true,
      titre: true,
      date: true,
    },
  });

  if (lecons.length === 0) {
    return {
      seancesCrees: 0,
      leconsDatees: 0,
      exercicesDatees: 0,
      quizDatees: 0,
      examensDatees: 0,
      nonPlanifie: { lecons: 0, quiz: 0 },
      alertes: [`Aucune leçon pour le classeType ${classeTypeId}`],
    };
  }

  // 5. Construire les créneaux disponibles par période
  const creneaux = construireCreneaux(calendrier, classeTypeId, sessionId);

  // 6. Grouper les leçons par catégorie pour faire correspondre aux périodes
  const leconsParCategorie = groupBy(lecons, (l) => l.categorie);
  const exercicesParCategorie = groupBy(exercices, (e) => e.categorie);
  const quizParCategorie = groupBy(quizRecords, (q) => q.categorie);

  // 7. Pour chaque période, préparer l'entrée de planification
  const periodesCalendrier = calendrier.periodes;
  const toutesLignes: LignePlan[] = [];

  for (const periode of periodesCalendrier) {
    const creneauxPeriode = creneaux.filter((c) => c.periode === periode.code);
    if (creneauxPeriode.length === 0) continue;

    // Déterminer la catégorie pour cette période (via les examens)
    const examenPeriode = examens.find((e) => e.periode === periodesCalendrier.indexOf(periode) + 1);
    const categoriePeriode = examenPeriode?.categorie ?? lecons[0]?.categorie ?? "Général";

    // Préparer les leçons planifiables pour cette période
    const leconsPeriode = (leconsParCategorie[categoriePeriode] ?? [])
      .filter((l) => !l.date) // seulement celles sans date
      .map((l) => ({
        id: l.id,
        exerciceId: null,
        ordre: l.ordre,
        titre: l.titre,
        categorie: l.categorie,
      }));

    // Associer les exercices aux leçons
    const leconsPlan: LeconPlan[] = leconsPeriode.map((l) => {
      const exo = (exercicesParCategorie[categoriePeriode] ?? [])
        .find((e) => e.ordre === l.ordre && !e.date);
      return {
        id: l.id,
        exerciceId: exo?.id ?? null,
        ordre: l.ordre,
        titre: l.titre,
        categorie: l.categorie,
      };
    });

    // Préparer les quiz par catégorie
    const quizCategorie: Record<string, string[]> = {};
    for (const [cat, qs] of Object.entries(quizParCategorie)) {
      quizCategorie[cat] = qs
        .filter((q) => !q.date)
        .map((q) => q.id);
    }

    // Préparer les épreuves
    const epreuves: Record<string, { categorie: string; questionIds: string[] } | undefined> = {};
    if (examenPeriode) {
      epreuves[periode.code] = {
        categorie: examenPeriode.categorie,
        questionIds: [examenPeriode.id],
      };
    }

    // Exécuter le planificateur
    const entree: EntreePlanification = {
      creneaux: creneauxPeriode,
      lecons: leconsPlan,
      quizParCategorie: quizCategorie,
      epreuves,
    };

    const resultat = planifier(entree);
    toutesLignes.push(...resultat.lignes);
  }

  // 8. Appliquer les dates aux entités
  const leconsDatees = new Set<string>();
  const exercicesDatees = new Set<string>();
  const quizDatees = new Set<string>();
  const examensDatees = new Set<string>();

  for (const ligne of toutesLignes) {
    const dateObj = new Date(ligne.date);

    if (ligne.type === "LECON" && ligne.leconId) {
      await prisma.lecon.update({
        where: { id: ligne.leconId },
        data: { date: dateObj },
      });
      leconsDatees.add(ligne.leconId);
    }

    if (ligne.type === "EXERCICE" && ligne.exerciceId) {
      await prisma.exercice.update({
        where: { id: ligne.exerciceId },
        data: { date: dateObj },
      });
      exercicesDatees.add(ligne.exerciceId);
    }

    if (ligne.type === "EXAMEN" && ligne.examenId) {
      await prisma.examen.update({
        where: { id: ligne.examenId },
        data: { date: dateObj },
      });
      examensDatees.add(ligne.examenId);
    }
  }

  // 9. Traiter les quiz (injectés dans les lignes EXERCICE)
  for (const ligne of toutesLignes) {
    if (ligne.quizId && ligne.date) {
      await prisma.quiz.update({
        where: { id: ligne.quizId },
        data: { date: new Date(ligne.date) },
      });
      quizDatees.add(ligne.quizId);
    }
  }

  // 10. Créer les écritures dans Repartition
  // Récupérer les classes liées à ce classeType
  const classes = await prisma.classe.findMany({
    where: { classeTypeId },
    select: { id: true },
  });

  // Récupérer les enseignants pour ces classes
  const enseignants = enseignantId
    ? [{ id: enseignantId }]
    : await prisma.enseignant.findMany({
        where: { sessionId },
        select: { id: true },
      });

  let seancesCrees = 0;

  if (classes.length > 0 && enseignants.length > 0) {
    for (const classe of classes) {
      for (const ens of enseignants) {
        for (const ligne of toutesLignes) {
          // Vérifier si une répartition existe déjà pour cette date/classe/position
          const existante = await prisma.repartition.findFirst({
            where: {
              date: ligne.date,
              classeId: classe.id,
              position: ligne.position,
            },
          });

          if (existante) continue; // déjà planifié

          await prisma.repartition.create({
            data: {
              date: ligne.date,
              enseignantId: ens.id,
              classeId: classe.id,
              position: ligne.position,
              leconId: ligne.leconId ?? null,
              exerciceId: ligne.exerciceId ?? null,
              quizId: ligne.quizId ?? null,
              examenId: ligne.examenId ?? null,
              contenu: ligne.contenu ?? null,
            },
          });
          seancesCrees++;
        }
      }
    }
  }

  return {
    seancesCrees,
    leconsDatees: leconsDatees.size,
    exercicesDatees: exercicesDatees.size,
    quizDatees: quizDatees.size,
    examensDatees: examensDatees.size,
    nonPlanifie: { lecons: 0, quiz: 0 },
    alertes: [],
  };
}

// ---------------------------------------------------------------------------
// Construction des créneaux disponibles à partir du calendrier
// ---------------------------------------------------------------------------

type CreneauDispo = {
  date: string;
  position: number;
  periode: string;
};

function construireCreneaux(
  calendrier: CalendrierScolaire,
  _classeTypeId: string,
  _sessionId: string,
): CreneauDispo[] {
  const creneaux: CreneauDispo[] = [];

  for (const semaine of calendrier.semaines) {
    const lundi = new Date(semaine.lundi).getTime();

    for (const jour of semaine.joursOuvres) {
      const date = new Date(lundi + (jour - 1) * 86_400_000);
      const dateStr = date.toISOString().split("T")[0];

      // Déterminer la période de cette date
      const periodeCode = semaine.periodes[0] ?? "P1";

      // Par défaut, on crée 1 créneau par jour (position 1)
      // On pourrait avoir plusieurs positions si la grille EDT le permet
      creneaux.push({
        date: dateStr,
        position: 1,
        periode: periodeCode,
      });
    }
  }

  return creneaux;
}

// ---------------------------------------------------------------------------
// Utilitaires
// ---------------------------------------------------------------------------

function groupBy<T>(items: T[], fn: (item: T) => string): Record<string, T[]> {
  const result: Record<string, T[]> = {};
  for (const item of items) {
    const key = fn(item);
    (result[key] ??= []).push(item);
  }
  return result;
}