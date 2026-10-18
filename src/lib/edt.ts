// ---------------------------------------------------------------------------
// Helpers partagés pour l'emploi du temps.
// Importables côté serveur (routes API) ET côté client (grille) : ce fichier
// ne doit donc contenir aucune dépendance à Prisma ni à Next.
//
// Principe retenu : la grille est COMMUNE, identifiée par (jour, position).
// Les heures affichées proviennent du jeu de créneaux de la saison active.
// ---------------------------------------------------------------------------

export type SectionHoraire = "MATIN" | "APRES_MIDI";
export type TypeHoraire = "COURS" | "PAUSE";

export type SaisonLike = {
  id: string;
  label: string;
  code: string;
  moisDebut: number;
  jourDebut: number;
  ordre: number;
};

export type HoraireLike = {
  id: string;
  debut: string;
  fin: string;
  position: number;
  section: SectionHoraire;
  type: TypeHoraire;
  saisonId: string;
};

// Jours ouvrés : lundi (1) → samedi (6). Le dimanche n'est pas travaillé.
export const JOURS_EDT = [
  { valeur: 1, label: "Lundi", court: "Lun" },
  { valeur: 2, label: "Mardi", court: "Mar" },
  { valeur: 3, label: "Mercredi", court: "Mer" },
  { valeur: 4, label: "Jeudi", court: "Jeu" },
  { valeur: 5, label: "Vendredi", court: "Ven" },
  { valeur: 6, label: "Samedi", court: "Sam" },
] as const;

export const SECTIONS_EDT = [
  { valeur: "MATIN", label: "Matin" },
  { valeur: "APRES_MIDI", label: "Après-midi" },
] as const;

export const TYPES_HORAIRE = [
  { valeur: "COURS", label: "Cours" },
  { valeur: "PAUSE", label: "Récréation" },
] as const;

export const HEURE_REGEXP = /^([01]\d|2[0-3]):([0-5]\d)$/;

export function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

/** « 07:45 » → 465 minutes. Renvoie null si le format est invalide. */
export function minutesDepuisMinuit(hhmm: string): number | null {
  if (!HEURE_REGEXP.test(hhmm)) return null;
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
}

/** Libellé d'un créneau : « 06:45 – 07:45 ». */
export function libelleHoraire(debut: string, fin: string): string {
  return `${debut} – ${fin}`;
}

/** Mois compris entre 1 (janvier) et 12 (décembre). */
export function moisValide(mois: number): boolean {
  return Number.isInteger(mois) && mois >= 1 && mois <= 12;
}

/** Le jour existe-t-il dans ce mois ? (année bissextile de référence : 2000) */
export function jourValide(mois: number, jour: number): boolean {
  if (!Number.isInteger(jour) || jour < 1) return false;
  const d = new Date(2000, mois - 1, jour);
  return d.getMonth() === mois - 1 && d.getDate() === jour;
}

export type CreneauValide = {
  debut: string;
  fin: string;
  position: number;
  section: SectionHoraire;
  type: TypeHoraire;
};

/**
 * Valide et normalise un créneau horaire saisi (heures, position, section,
 * nature). Utilisé par les routes de création et de mise à jour.
 */
export function validerCreneau(input: {
  debut: unknown;
  fin: unknown;
  position: unknown;
  section: unknown;
  type: unknown;
}): { ok: true; valeur: CreneauValide } | { ok: false; erreur: string } {
  const debut = String(input.debut ?? "").trim();
  const fin = String(input.fin ?? "").trim();
  const position = Number(input.position);
  const section = String(input.section ?? "MATIN")
    .trim()
    .toUpperCase();
  const type = String(input.type ?? "COURS")
    .trim()
    .toUpperCase();

  const mDebut = minutesDepuisMinuit(debut);
  if (mDebut === null) {
    return {
      ok: false,
      erreur: "Heure de début invalide (format attendu : HH:MM).",
    };
  }
  const mFin = minutesDepuisMinuit(fin);
  if (mFin === null) {
    return {
      ok: false,
      erreur: "Heure de fin invalide (format attendu : HH:MM).",
    };
  }
  if (mFin <= mDebut) {
    return {
      ok: false,
      erreur: "L'heure de fin doit être postérieure à l'heure de début.",
    };
  }
  if (!Number.isInteger(position) || position < 1) {
    return {
      ok: false,
      erreur: "La position doit être un entier supérieur ou égal à 1.",
    };
  }
  if (section !== "MATIN" && section !== "APRES_MIDI") {
    return { ok: false, erreur: "Section invalide : MATIN ou APRES_MIDI." };
  }
  if (type !== "COURS" && type !== "PAUSE") {
    return { ok: false, erreur: "Type invalide : COURS ou PAUSE." };
  }

  return { ok: true, valeur: { debut, fin, position, section, type } };
}

// ---------------------------------------------------------------------------
// Résolution de la saison active
// ---------------------------------------------------------------------------

// Ancre du calendrier scolaire : le 1er août. Une saison qui commence en
// septembre est donc « avant » une saison qui commence en février dans
// l'année scolaire, ce qui permet une résolution cyclique sans trou.
const ANCRE_MOIS = 8;
const ANCRE_JOUR = 1;

function joursDansMois(mois: number): number {
  // Année bissextile de référence : février = 29 jours.
  return [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][mois - 1];
}

/**
 * Rang cyclique (0..365) d'une date depuis le 1er août, sans notion d'année.
 * Permet de comparer des dates qui chevauchent le nouvel an.
 */
export function rangScolaire(mois: number, jour: number): number {
  let total = 0;
  let m = ANCRE_MOIS;
  let garde = 0;
  while (m !== mois && garde < 12) {
    total += joursDansMois(m);
    m = (m % 12) + 1;
    garde += 1;
  }
  return total + (jour - ANCRE_JOUR);
}

/**
 * Saison applicable à une date donnée : la dernière dont le début est atteint.
 * Si aucune n'est encore atteinte (ex. en août), on retombe sur la plus
 * tardive de l'année scolaire précédente — donc jamais de trou ni de doublon.
 */
export function saisonActiveId(
  saisons: Pick<SaisonLike, "id" | "moisDebut" | "jourDebut">[],
  date: Date = new Date(),
): string | null {
  if (saisons.length === 0) return null;
  if (saisons.length === 1) return saisons[0].id;

  const rang = rangScolaire(date.getMonth() + 1, date.getDate());
  const triees = saisons
    .map((s) => ({ s, rang: rangScolaire(s.moisDebut, s.jourDebut) }))
    .sort((a, b) => a.rang - b.rang);

  const atteintes = triees.filter((x) => x.rang <= rang);
  const elue =
    atteintes.length > 0
      ? atteintes[atteintes.length - 1]
      : triees[triees.length - 1];
  return elue.s.id;
}

/**
 * Période affichée d'une saison : son début, et la veille du début de la
 * saison suivante. La fin n'est PAS stockée en base : elle est déduite, ce
 * qui interdit tout chevauchement ou trou entre deux saisons.
 */
export function periodeSaison(
  saison: Pick<SaisonLike, "moisDebut" | "jourDebut">,
  saisons: Pick<SaisonLike, "moisDebut" | "jourDebut">[],
): { debut: string; fin: string | null } {
  const debut = `${pad2(saison.jourDebut)}/${pad2(saison.moisDebut)}`;
  const monRang = rangScolaire(saison.moisDebut, saison.jourDebut);

  const apres = saisons
    .filter((s) => s !== saison)
    .map((s) => ({ s, rang: rangScolaire(s.moisDebut, s.jourDebut) }))
    .sort((a, b) => a.rang - b.rang);

  if (apres.length === 0) return { debut, fin: null };

  const suivante = apres.find((x) => x.rang > monRang) ?? apres[0];
  const fin = new Date(2000, suivante.s.moisDebut - 1, suivante.s.jourDebut);
  fin.setDate(fin.getDate() - 1);
  return { debut, fin: `${pad2(fin.getDate())}/${pad2(fin.getMonth() + 1)}` };
}

/** « 01/09 → 31/01 », ou « 01/09 → toute l'année » s'il n'y a qu'une saison. */
export function libellePeriode(
  saison: Pick<SaisonLike, "moisDebut" | "jourDebut">,
  saisons: Pick<SaisonLike, "moisDebut" | "jourDebut">[],
): string {
  const { debut, fin } = periodeSaison(saison, saisons);
  return fin ? `${debut} → ${fin}` : `${debut} → toute l'année`;
}

// ---------------------------------------------------------------------------
// Parité des jeux de créneaux — la condition de validité de la grille commune
// ---------------------------------------------------------------------------

/**
 * Vérifie que tous les jeux de saison décrivent la MÊME structure : mêmes
 * positions, et même nature (cours / récréation) à chaque position.
 * Sans cela, un cours placé sur une position devient invisible dans la saison
 * qui ne la possède pas.
 */
export function verifierParite(
  saisons: Pick<SaisonLike, "id" | "label">[],
  horaires: Pick<HoraireLike, "position" | "type" | "saisonId">[],
): string[] {
  if (saisons.length < 2) return [];

  const parSaison = new Map<string, Map<number, TypeHoraire>>();
  for (const s of saisons) parSaison.set(s.id, new Map());
  for (const h of horaires) {
    parSaison.get(h.saisonId)?.set(h.position, h.type);
  }

  const label = (id: string) => saisons.find((s) => s.id === id)?.label ?? "?";
  const positions = Array.from(new Set(horaires.map((h) => h.position))).sort(
    (a, b) => a - b,
  );

  const alertes: string[] = [];
  for (const p of positions) {
    const manquantes = saisons.filter((s) => !parSaison.get(s.id)?.has(p));
    if (manquantes.length > 0) {
      alertes.push(
        `Le créneau P${p} est absent de ${manquantes.map((s) => s.label).join(", ")} — les cours placés sur cette position y seront invisibles.`,
      );
      continue;
    }
    const types = new Set(
      saisons.map((s) => parSaison.get(s.id)?.get(p)).filter(Boolean),
    );
    if (types.size > 1) {
      const detail = saisons
        .map(
          (s) =>
            `${label(s.id)} : ${parSaison.get(s.id)?.get(p) === "PAUSE" ? "récréation" : "cours"}`,
        )
        .join(", ");
      alertes.push(
        `Le créneau P${p} n'a pas la même nature selon la saison (${detail}).`,
      );
    }
  }
  return alertes;
}

/** Regroupe les créneaux d'un jeu par section (Matin, Après-midi), triés. */
export function creneauxParSection(
  horaires: HoraireLike[],
): { section: SectionHoraire; label: string; horaires: HoraireLike[] }[] {
  return SECTIONS_EDT.map(({ valeur, label }) => ({
    section: valeur,
    label,
    horaires: horaires
      .filter((h) => h.section === valeur)
      .sort((a, b) => a.position - b.position),
  })).filter((g) => g.horaires.length > 0);
}

// ---------------------------------------------------------------------------
// Détection de conflits — fonctions pures, utilisables côté serveur et client
// ---------------------------------------------------------------------------

export type GrilleLigne = {
  id: string;
  jour: number;
  position: number;
  classeId: string | null;
  enseignantId: string | null;
  lieuId: string | null;
  classe?: { id: string; label: string } | null;
  enseignant?: { id: string; nom: string; prenom: string } | null;
  lieuEcole?: { id: string; label: string } | null;
};

export function nomEnseignant(l: {
  enseignant?: { nom: string; prenom: string } | null;
  enseignantId?: string | null;
}): string {
  if (l.enseignant) return `${l.enseignant.prenom} ${l.enseignant.nom}`;
  return "un enseignant";
}

type AjoutRaison = (id: string, raison: string) => void;

function signalerDoublons(
  groupe: GrilleLigne[],
  clef: (l: GrilleLigne) => string | null,
  libelle: (l: GrilleLigne) => string,
  motif: (autres: string) => string,
  ajouter: AjoutRaison,
): void {
  const parClef = new Map<string, GrilleLigne[]>();
  for (const l of groupe) {
    const k = clef(l);
    if (!k) continue;
    const arr = parClef.get(k);
    if (arr) arr.push(l);
    else parClef.set(k, [l]);
  }
  for (const sousGroupe of parClef.values()) {
    if (sousGroupe.length < 2) continue;
    for (const l of sousGroupe) {
      const autres = sousGroupe.filter((x) => x.id !== l.id).map(libelle);
      ajouter(l.id, motif(autres.join(", ")));
    }
  }
}

/**
 * Repère les collisions sur un même créneau (jour + position) : un enseignant,
 * une classe ou une salle affecté deux fois. Renvoie une Map idLigne → raisons.
 */
export function detecterConflits(lignes: GrilleLigne[]): Map<string, string[]> {
  const parCreneau = new Map<string, GrilleLigne[]>();
  for (const l of lignes) {
    const cle = `${l.jour}:${l.position}`;
    const groupe = parCreneau.get(cle);
    if (groupe) groupe.push(l);
    else parCreneau.set(cle, [l]);
  }

  const resultats = new Map<string, string[]>();
  const ajouter: AjoutRaison = (id, raison) => {
    const liste = resultats.get(id);
    if (!liste) resultats.set(id, [raison]);
    else if (!liste.includes(raison)) liste.push(raison);
  };

  for (const groupe of parCreneau.values()) {
    if (groupe.length < 2) continue;
    signalerDoublons(
      groupe,
      (l) => l.enseignantId,
      (l) => l.classe?.label ?? "une autre classe",
      (autres) => `Enseignant déjà mobilisé pour : ${autres}`,
      ajouter,
    );
    signalerDoublons(
      groupe,
      (l) => l.classeId,
      (l) => (l.enseignant ? nomEnseignant(l) : "un autre cours"),
      (autres) => `Cette classe a déjà cours ici (${autres})`,
      ajouter,
    );
    signalerDoublons(
      groupe,
      (l) => l.lieuId,
      (l) => l.classe?.label ?? "une autre classe",
      (autres) => `Salle occupée par : ${autres}`,
      ajouter,
    );
  }
  return resultats;
}

/**
 * Avertissements (non bloquants) : la salle choisie est trop petite pour
 * l'effectif de la classe. Renvoie une Map idLigne → raisons.
 */
export function detecterSurcapacite(
  lignes: GrilleLigne[],
  lieux: { id: string; label: string; taux: number | null }[],
  effectifs: Record<string, number>,
): Map<string, string[]> {
  const resultats = new Map<string, string[]>();
  for (const l of lignes) {
    if (!l.lieuId || !l.classeId) continue;
    const lieu = lieux.find((x) => x.id === l.lieuId);
    if (!lieu || lieu.taux === null || lieu.taux === undefined) continue;
    const eleves = effectifs[l.classeId] ?? 0;
    if (eleves <= lieu.taux) continue;
    resultats.set(l.id, [
      `Salle « ${lieu.label} » prévue pour ${lieu.taux}, mais la classe compte ${eleves} élèves.`,
    ]);
  }
  return resultats;
}

/** Sérialise une Map<string, string[]> en objet JSON-able. */
export function mapVersObjet(
  m: Map<string, string[]>,
): Record<string, string[]> {
  return Object.fromEntries(m.entries());
}

// ---------------------------------------------------------------------------
// Couleur déterministe par matière (pas de classe Tailwind dynamique possible)
// ---------------------------------------------------------------------------

/**
 * Couleur déterministe d'une matière. Tailwind ne peut pas générer de classe
 * dynamique : on produit donc des valeurs HSL inline, accordées au thème
 * sombre de l'administration (fond teinté sombre, texte clair).
 */
export function couleurMatiere(seed: string): {
  fond: string;
  texte: string;
  bordure: string;
  pastille: string;
} {
  let h = 0;
  for (let i = 0; i < seed.length; i++) {
    h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  }
  const teinte = h % 360;
  return {
    fond: `hsl(${teinte} 45% 15%)`,
    texte: `hsl(${teinte} 85% 82%)`,
    bordure: `hsl(${teinte} 38% 32%)`,
    pastille: `hsl(${teinte} 70% 58%)`,
  };
}
