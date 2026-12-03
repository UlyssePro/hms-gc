// Helpers partagés pour les notes multi-branches
// (exercice / exposé-TP / quiz / examen / comportement).

export const TYPE_NOTE_LABEL: Record<string, string> = {
  tnExo: "Exercice",
  tnET: "Exposé / TP",
  tnQuiz: "Quiz",
  tnExam: "Examen",
  tnComporte: "Comportement",
  tnBrute: "Note brute",
};

/** Libellé de la source d'une note (la période pour un lot d'exercices/examen). */
export function libelleSourceNote(note: {
  typeNote?: string | null;
  periode?: number | null;
  exercice?: { titre?: string | null } | null;
  quiz?: { titre?: string | null } | null;
  examen?: { titre?: string | null } | null;
  exposeTp?: { contenu?: string | null } | null;
}): string {
  if (note.typeNote === "tnExam" && note.periode != null) {
    return `Lot période ${note.periode}`;
  }
  if (note.typeNote === "tnExo" && note.periode != null) {
    return `Lot d'exercices période ${note.periode}`;
  }
  if (note.typeNote === "tnET" && note.periode != null) {
    return `Lot d'exposés période ${note.periode}`;
  }
  return (
    note.exercice?.titre ??
    note.quiz?.titre ??
    note.examen?.titre ??
    (note.typeNote === "tnET" ? note.exposeTp?.contenu : null) ??
    "—"
  );
}

export function libelleTypeNote(typeNote: string | null | undefined): string {
  if (!typeNote) return "Note";
  return TYPE_NOTE_LABEL[typeNote] ?? typeNote;
}

/** Valeur effective d'une note : une seule des colonnes est remplie selon typeNote. */
export function valeurNote(n: {
  typeNote?: string | null;
  nExo?: number | null;
  nET?: number | null;
  nQuiz?: number | null;
  nExam?: number | null;
  nComporte?: number | null;
  nBrute?: number | null;
}): number | null {
  switch (n.typeNote) {
    case "tnExo":
      return n.nExo ?? null;
    case "tnET":
      return n.nET ?? null;
    case "tnQuiz":
      return n.nQuiz ?? null;
    case "tnExam":
      return n.nExam ?? null;
    case "tnComporte":
      return n.nComporte ?? null;
    case "tnBrute":
      return n.nBrute ?? null;
    default:
      return null;
  }
}

/** Convertit une note en nombre (accepte "12,5"). */
export function nombreOuNull(valeur: unknown): number | null {
  if (valeur === undefined || valeur === null) return null;
  const s = String(valeur).trim().replace(",", ".");
  if (s === "") return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}
