// Notation d'un lot d'examen : chaque question vaut le même nombre de points,
// la note finale est la somme des notes par question.
// Le score par question vient du détecteur `similarite()` (voir notation-exercice).

import { similarite } from "@/lib/notation-exercice";

/** Points attribués à une question du lot. */
export const POINTS_PAR_QUESTION = 2;

/** Nombre de questions d'un lot complet (une période). */
export const QUESTIONS_PAR_LOT = 10;

/** Note d'une question : le score du détecteur ramené sur les points de la question. */
export function noteQuestion(score: number): number {
  const borne = Math.min(1, Math.max(0, score));
  return Math.round(borne * POINTS_PAR_QUESTION * 2) / 2; // arrondi au demi-point
}

/** Note totale : somme des notes des questions (uniquement celles répondues). */
export function totalLot(scores: number[]): number {
  const somme = scores.reduce((acc, s) => acc + noteQuestion(s), 0);
  return Math.round(somme * 100) / 100;
}

/** Score du détecteur pour une question (0…1), 0 si la réponse est vide. */
export function scoreQuestion(
  reponseAttendue: string | null | undefined,
  reponseEleve: string | null | undefined,
): number {
  if (!reponseAttendue || !reponseEleve || !reponseEleve.trim()) return 0;
  return similarite(reponseAttendue, reponseEleve);
}
