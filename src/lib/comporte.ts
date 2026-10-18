// États de comportement d'un élève (enum Prisma EtatComporte).

export const ETATS_COMPORTE = [
  "EXCELLENT",
  "TRES_BIEN",
  "BIEN",
  "SATISFAISANT",
  "MOYEN",
  "PASSABLE",
  "INSUFFISANT",
  "A_SURVEILLER",
] as const;

export type EtatComporte = (typeof ETATS_COMPORTE)[number];

export const ETATS_COMPORTE_LABEL: Record<EtatComporte, string> = {
  EXCELLENT: "Excellent",
  TRES_BIEN: "Très bien",
  BIEN: "Bien",
  SATISFAISANT: "Satisfaisant",
  MOYEN: "Moyen",
  PASSABLE: "Passable",
  INSUFFISANT: "Insuffisant",
  A_SURVEILLER: "À surveiller",
};

/** Couleur du badge selon l'état (vert = bon, rouge = à problème). */
export const ETATS_COMPORTE_CLASS: Record<EtatComporte, string> = {
  EXCELLENT: "bg-emerald-500/10 text-emerald-300 border-emerald-500/20",
  TRES_BIEN: "bg-emerald-500/10 text-emerald-300 border-emerald-500/20",
  BIEN: "bg-green-500/10 text-green-300 border-green-500/20",
  SATISFAISANT: "bg-lime-500/10 text-lime-300 border-lime-500/20",
  MOYEN: "bg-amber-500/10 text-amber-300 border-amber-500/20",
  PASSABLE: "bg-orange-500/10 text-orange-300 border-orange-500/20",
  INSUFFISANT: "bg-red-500/10 text-red-300 border-red-500/20",
  A_SURVEILLER: "bg-red-500/10 text-red-300 border-red-500/20",
};

export function classeEtatComporte(value: string | null | undefined): string {
  if (!value) return '';
  return ETATS_COMPORTE_CLASS[value as EtatComporte] ?? '';
}

export function libelleEtatComporte(
  value: string | null | undefined,
): string {
  if (!value) return "—";
  return (
    ETATS_COMPORTE_LABEL[value as EtatComporte] ?? value
  );
}

export function estEtatComporte(value: unknown): value is EtatComporte {
  return (
    typeof value === "string" &&
    (ETATS_COMPORTE as readonly string[]).includes(value)
  );
}
