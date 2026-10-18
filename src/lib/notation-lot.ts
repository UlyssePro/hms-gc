// Notation d'un lot (exercices, examens, exposés/TP...) : le score de chaque
// élément vient du détecteur `similarite()` (voir notation-exercice), comme
// pour les lots d'examen (voir notation-examen). La note du lot est la somme
// des scores, chaque élément valant sa part du barème (20 points).

import { similarite } from "@/lib/notation-exercice";

/** Barème d'un lot : la note est toujours exprimée sur 20. */
export const TOTAL_LOT = 20;

/** Score du détecteur pour un exercice (0…1), 0 si la réponse est vide. */
export function scoreExercice(
  reponseAttendue: string | null | undefined,
  reponseEleve: string | null | undefined,
): number {
  if (!reponseAttendue || !reponseEleve || !reponseEleve.trim()) return 0;
  return similarite(reponseAttendue, reponseEleve);
}

/** Barème d'un exercice : les 20 points du lot partagés à parts égales. */
export function pointsParExercice(nbExercices: number): number {
  return nbExercices > 0 ? TOTAL_LOT / nbExercices : 0;
}

/** Note d'un exercice : son score ramené sur ses points. */
export function noteExercice(score: number, nbExercices: number): number {
  const borne = Math.min(1, Math.max(0, score));
  return Math.round(borne * pointsParExercice(nbExercices) * 100) / 100;
}

/** Note totale du lot : somme des scores des exercices, ramenée sur 20. */
export function totalLot(scores: number[]): number {
  if (scores.length === 0) return 0;
  const points = pointsParExercice(scores.length);
  const somme = scores.reduce(
    (acc, s) => acc + Math.min(1, Math.max(0, s)) * points,
    0,
  );
  return Math.round(somme * 100) / 100;
}
