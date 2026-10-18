// ---------------------------------------------------------------------------
// Requêtes partagées côté serveur pour l'emploi du temps.
// Ce fichier importe Prisma : il ne doit JAMAIS être importé par un composant
// client ("use client").
// ---------------------------------------------------------------------------
import { prisma } from "@/lib/prisma";
import type { Prisma } from "@/generated/prisma/client";
import {
  verifierParite,
  type HoraireLike,
  type TypeHoraire,
} from "@/lib/edt";

/** Projection commune d'une ligne de grille, avec ses libellés d'affichage. */
export const GRILLE_SELECT = {
  id: true,
  edtSemaineId: true,
  jour: true,
  position: true,
  statut: true,
  task: true,
  annee: true,
  date: true,
  horaireId: true,
  classeId: true,
  classe: {
    select: {
      id: true,
      label: true,
      classeType: { select: { id: true, label: true } },
    },
  },
  enseignantId: true,
  enseignant: { select: { id: true, nom: true, prenom: true } },
  matiereId: true,
  matiere: { select: { id: true, label: true, abrev: true } },
  lieuId: true,
  lieuEcole: { select: { id: true, label: true, taux: true } },
} satisfies Prisma.GrilleEmploiTempsSelect;

/**
 * Alertes de parité entre les jeux de créneaux. Si les saisons ne décrivent
 * pas la même structure, certains cours deviennent invisibles dans une saison.
 */
export async function alertesParite(): Promise<string[]> {
  const [saisons, horaires] = await Promise.all([
    prisma.saisonHoraire.findMany({ select: { id: true, label: true } }),
    prisma.horaire.findMany({
      select: { position: true, type: true, saisonId: true },
    }),
  ]);
  return verifierParite(
    saisons,
    horaires as unknown as Pick<
      HoraireLike,
      "position" | "type" | "saisonId"
    >[],
  );
}

/** Nombre d'élèves par classe, pour les alertes de capacité des salles. */
export async function effectifsParClasse(): Promise<Record<string, number>> {
  const eleves = await prisma.eleve.findMany({
    select: { classeId: true },
    where: { classeId: { not: null } },
  });
  const out: Record<string, number> = {};
  for (const e of eleves) {
    if (!e.classeId) continue;
    out[e.classeId] = (out[e.classeId] ?? 0) + 1;
  }
  return out;
}

/**
 * La position est-elle exploitable pour un cours ?
 * Renvoie un message d'erreur, ou null si la position est utilisable.
 */
export async function positionInexploitable(
  position: number,
): Promise<string | null> {
  const horaires = await prisma.horaire.findMany({
    where: { position },
    select: { type: true, saison: { select: { label: true } } },
  });
  if (horaires.length === 0) {
    return `Aucun créneau n'est défini à la position ${position}. Ajoutez-le d'abord dans les créneaux horaires.`;
  }
  const pauses = horaires.filter((h) => h.type === "PAUSE");
  if (pauses.length === horaires.length) {
    return `La position ${position} est réservée à la récréation, aucun cours ne peut y être placé.`;
  }
  return null;
}

/**
 * Contrôle de disponibilité d'un créneau AVANT écriture : donne des messages
 * explicites plutôt que de laisser la base rejeter via ses contraintes uniques.
 * `saufId` exclut la ligne en cours d'édition.
 */
export async function verifierCreneauLibre(args: {
  edtSemaineId: string;
  jour: number;
  position: number;
  classeId: string;
  enseignantId: string;
  lieuId: string | null;
  saufId?: string;
}): Promise<{ conflits: string[]; avertissements: string[] }> {
  const voisines = await prisma.grilleEmploiTemps.findMany({
    where: {
      edtSemaineId: args.edtSemaineId,
      jour: args.jour,
      position: args.position,
      ...(args.saufId ? { id: { not: args.saufId } } : {}),
    },
    select: {
      id: true,
      classeId: true,
      enseignantId: true,
      lieuId: true,
      classe: { select: { label: true } },
      enseignant: { select: { nom: true, prenom: true } },
      lieuEcole: { select: { label: true } },
    },
  });

  const conflits: string[] = [];
  for (const v of voisines) {
    const autreClasse = v.classe?.label ?? "une autre classe";
    if (v.enseignantId === args.enseignantId) {
      conflits.push(
        `Cet enseignant est déjà mobilisé pour ${autreClasse} sur ce créneau.`,
      );
    }
    if (v.classeId === args.classeId) {
      const autreCours = v.enseignant
        ? `${v.enseignant.prenom} ${v.enseignant.nom}`
        : "une autre matière";
      conflits.push(
        `Cette classe a déjà cours sur ce créneau (${autreCours}).`,
      );
    }
    if (args.lieuId && v.lieuId === args.lieuId) {
      conflits.push(
        `La salle « ${v.lieuEcole?.label ?? "choisie"} » est déjà occupée par ${autreClasse}.`,
      );
    }
  }

  const avertissements: string[] = [];
  if (args.lieuId) {
    const [lieu, effectif] = await Promise.all([
      prisma.lieuEcole.findUnique({
        where: { id: args.lieuId },
        select: { label: true, taux: true },
      }),
      prisma.eleve.count({ where: { classeId: args.classeId } }),
    ]);
    if (lieu && lieu.taux !== null && effectif > lieu.taux) {
      avertissements.push(
        `La salle « ${lieu.label} » est prévue pour ${lieu.taux} places, mais la classe compte ${effectif} élèves.`,
      );
    }
  }

  return { conflits, avertissements };
}

/** Libellé d'un type de créneau, pour les messages d'erreur. */
export function libelleType(type: TypeHoraire): string {
  return type === "PAUSE" ? "récréation" : "cours";
}
