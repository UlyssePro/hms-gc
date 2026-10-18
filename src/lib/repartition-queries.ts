// ---------------------------------------------------------------------------
// Requêtes partagées côté serveur pour le calendrier scolaire.
// Les fonctionnalités de répartition / cahier de texte / progression ont été
// supprimées ; seules les fonctions de calendrier sont conservées.
// ---------------------------------------------------------------------------
import { prisma } from "@/lib/prisma";
import {
  CALENDRIER_VIDE,
  construireCalendrier,
  semaineCourante as semaineCouranteDuCalendrier,
  type CalendrierScolaire,
} from "@/lib/calendrier";

export async function calendrierScolaire(): Promise<CalendrierScolaire> {
  const session = await prisma.session.findFirst({
    where: { isCurrent: true },
    orderBy: { label: "asc" },
    select: { id: true },
  });
  if (!session) return CALENDRIER_VIDE;

  const [periodes, vacances] = await Promise.all([
    prisma.periodeScolaire.findMany({
      where: { sessionId: session.id },
      orderBy: { ordre: "asc" },
      select: { code: true, nom: true, debut: true, fin: true, ordre: true },
    }),
    prisma.vacanceScolaire.findMany({
      where: { sessionId: session.id },
      orderBy: { ordre: "asc" },
      select: { label: true, debut: true, fin: true },
    }),
  ]);

  return construireCalendrier(periodes, vacances);
}

export async function calendrierEtSemaineCourante(): Promise<{
  calendrier: CalendrierScolaire;
  semaine: number;
}> {
  const calendrier = await calendrierScolaire();
  return { calendrier, semaine: semaineCouranteDuCalendrier(calendrier) };
}

// Les fonctions de répartition / cahier de texte / progression ont été
// supprimées. Les stubs ci-dessous évitent des erreurs d'import, mais ils ne
// renvoient plus de données métier.

export const REPARTITION_SELECT = {
  id: true,
  numItem: true,
  semaine: true,
  date: true,
  jour: true,
  position: true,
  taux: true,
  statut: true,
  task: true,
  devoir: true,
  observation: true,
  lieuId: true,
  lieuEcole: { select: { id: true, label: true, taux: true } },
  enseignantId: true,
  enseignant: { select: { id: true, nom: true, prenom: true } },
  classeId: true,
  classe: { select: { id: true, label: true } },
  matiereId: true,
  matiere: { select: { id: true, label: true, abrev: true } },
  sessionId: true,
  createdAt: true,
  updatedAt: true,
} as const;

export async function verifierSeanceLibre(_args: never): Promise<string | null> {
  return null;
}

export async function contenusDisponibles(_args: never): Promise<never[]> {
  return [];
}

export async function creneauxDeMatiere(_args: never): Promise<never[]> {
  return [];
}

export async function etatSeancesExistantes(_args: never): Promise<{
  creneauxOccupes: Set<number>;
  seancesVides: Set<number>;
  leconsPlacees: Set<string>;
  exercicesPlaces: Set<string>;
}> {
  return {
    creneauxOccupes: new Set(),
    seancesVides: new Set(),
    leconsPlacees: new Set(),
    exercicesPlaces: new Set(),
  };
}

export async function couvertureParPeriode(_args: never) {
  return [];
}

export async function findGrilleEmploiTempsByRepartition(date: string, classeId: string) {
  const start = new Date(date);
  start.setHours(0, 0, 0, 0);
  const end = new Date(date);
  end.setHours(23, 59, 59, 999);

  return prisma.grilleEmploiTemps.findMany({
    where: {
      classeId,
      date: {
        gte: start,
        lte: end,
      },
    },
    orderBy: { position: "asc" },
  });
}
