// ---------------------------------------------------------------------------
// Helpers partagés pour la répartition (progression pédagogique + cahier de
// texte). Importables côté serveur (routes API) ET côté client (vues) : ce
// fichier ne doit contenir aucune dépendance à Prisma ni à Next.
//
// Une `Repartition` = une SÉANCE. Son contenu (leçons, exercices, modules)
// vit dans la jonction `RepartitionItem`.
//
// Le repère temporel — semaines S1…Sn, jours de cours, vacances, progression
// attendue — est porté par `./calendrier`, intégralement réexporté ici : les
// vues et les routes du cahier de texte n'ont qu'un seul module à connaître.
// ---------------------------------------------------------------------------

import {
  CALENDRIER_VIDE,
  formaterDate,
  libelleSemaine,
  type CalendrierScolaire,
} from "./calendrier";

export * from "./calendrier";

export type StatutRepartition = "NON_FAIT" | "FAIT" | "VERROUILLE";

export const STATUTS_REPARTITION = [
  { valeur: "NON_FAIT", label: "Prévu", badge: "secondary" },
  { valeur: "FAIT", label: "Fait", badge: "success" },
  { valeur: "VERROUILLE", label: "Verrouillé", badge: "warning" },
] as const;

export function libelleStatut(statut: string): string {
  return STATUTS_REPARTITION.find((s) => s.valeur === statut)?.label ?? statut;
}

/**
 * Numéro de semaine recevable. La borne haute n'est PAS une constante : elle
 * vaut le nombre de semaines de cours du calendrier — 38 en 2026-2027.
 */
export function semaineValide(semaine: number, nbSemaines: number): boolean {
  return Number.isInteger(semaine) && semaine >= 1 && semaine <= nbSemaines;
}

// ---------------------------------------------------------------------------
// Repère temporel
//
// Déplacé dans `./calendrier` : la numérotation des semaines ne se déduit plus
// d'une simple ancre (1er septembre) mais du calendrier réel — périodes
// d'enseignement et vacances. Une semaine S(n) est la n-ième semaine contenant
// au moins un jour de cours, dimanches et vacances exclus. Les helpers de date
// (`dateSeance`, `formaterDate`, `jourSemaineDe`…) y vivent aussi, et sont
// réexportés en tête de ce fichier.
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// Contenu d'une séance (jonction RepartitionItem)
// ---------------------------------------------------------------------------

export type ItemSaisi = {
  moduleId?: string | null;
  leconId?: string | null;
  exerciceId?: string | null;
  fait?: boolean;
  ordre?: number;
};

export type ItemValide = {
  moduleId: string | null;
  leconId: string | null;
  exerciceId: string | null;
  fait: boolean;
  ordre: number;
};

/**
 * Valide le contenu d'une séance : chaque item doit viser au moins une cible
 * (module, leçon ou exercice), et une même cible ne peut pas apparaître deux
 * fois — c'est aussi ce qu'exigent les contraintes uniques du schéma.
 */
export function validerItems(
  items: unknown,
): { ok: true; valeur: ItemValide[] } | { ok: false; erreur: string } {
  if (items === undefined || items === null) return { ok: true, valeur: [] };
  if (!Array.isArray(items)) {
    return { ok: false, erreur: "Le contenu doit être une liste." };
  }

  const vus = new Set<string>();
  const valeur: ItemValide[] = [];

  for (const brut of items) {
    const o = (brut ?? {}) as Record<string, unknown>;
    const moduleId = lireId(o.moduleId);
    const leconId = lireId(o.leconId);
    const exerciceId = lireId(o.exerciceId);

    if (!moduleId && !leconId && !exerciceId) {
      return {
        ok: false,
        erreur:
          "Chaque élément de contenu doit viser un module, une leçon ou un exercice.",
      };
    }

    const cle = moduleId ?? leconId ?? exerciceId ?? "";
    const portee = moduleId ? "module" : leconId ? "leçon" : "exercice";
    if (vus.has(cle)) {
      return {
        ok: false,
        erreur: `Cette ${portee} est déjà présente dans la séance.`,
      };
    }
    vus.add(cle);

    const ordre = Number(o.ordre);
    valeur.push({
      moduleId,
      leconId,
      exerciceId,
      fait: o.fait === true || o.fait === "true",
      ordre: Number.isInteger(ordre) ? ordre : valeur.length,
    });
  }

  return { ok: true, valeur };
}

function lireId(v: unknown): string | null {
  if (v === undefined || v === null) return null;
  const s = String(v).trim();
  return s === "" ? null : s;
}

// ---------------------------------------------------------------------------
// Couverture du programme
// ---------------------------------------------------------------------------

export type Couverture = {
  total: number;
  fait: number;
  pourcent: number;
};

export function calculerCouverture(total: number, fait: number): Couverture {
  if (total <= 0) return { total: 0, fait: 0, pourcent: 0 };
  const borne = Math.max(0, Math.min(fait, total));
  return {
    total,
    fait: borne,
    pourcent: Math.round((borne / total) * 100),
  };
}

// `progressionAttendue` et `ecartProgression` vivent dans `./calendrier` : un
// avancement juste se rapporte aux jours de cours réellement écoulés, pas à un
// étalement uniforme sur des semaines dont certaines sont des vacances.

// ---------------------------------------------------------------------------
// Répartition automatique du programme sur les jours de cours
//
// Le volume horaire n'est PAS codé en dur : il se déduit de la grille EDT (les
// créneaux de la matière) déroulée sur les semaines de cours du calendrier. Une
// leçon occupe un nombre de créneaux égal à son poids (`seancesEstimees`) : avec
// des créneaux d'1 h, une leçon de poids 2 s'étale sur les DEUX prochains
// créneaux de la matière (ex. mercredi puis vendredi), jamais sur deux jours
// calendaires. Toute la logique d'appariement est ici, pure ; la lecture de la
// grille et l'écriture des séances sont côté serveur.
// ---------------------------------------------------------------------------

/**
 * Un élément de contenu à répartir : une leçon ou un exercice, avec le nombre de
 * créneaux (séances d'1 h) qu'il nécessite. Exactement une des cibles
 * (`leconId` / `exerciceId`) est non nulle.
 */
export type ContenuARepartir = {
  leconId: string | null;
  exerciceId: string | null;
  moduleId: string | null;
  /** Id de la période de curriculum (`Periode`) — renseigne `Repartition.periodeId`. */
  periodeId: string;
  /** Code de la période (P1…P5) — sert à cantonner le contenu à ses semaines. */
  periodeCode: string;
  /** Nombre de créneaux consécutifs nécessaires (≥ 1). */
  poids: number;
  /** Libellé court, pour les messages et l'aperçu. */
  label: string;
};

/**
 * Un créneau de cours daté : une place réelle où poser une séance, obtenue en
 * déroulant la grille EDT d'une matière sur les semaines de cours d'une période.
 */
export type CreneauRepartition = {
  semaine: number;
  jour: number;
  position: number;
  /** Date réelle (midi UTC). Toujours présente : les jours fériés sont exclus. */
  date: Date;
  sourceGrilleId: string | null;
  enseignantId: string | null;
  lieuId: string | null;
  task: string | null;
  periodeCode: string;
};

/**
 * Un créneau et le contenu qu'on y pose. En régime « étalé » (le programme tient
 * dans les créneaux), un créneau porte un seul contenu et un contenu lourd peut
 * occuper plusieurs créneaux consécutifs. En régime « compressé » (plus de
 * contenu que de créneaux), un même créneau porte PLUSIEURS contenus : plusieurs
 * affectations partagent alors le même `creneau`.
 */
export type AffectationRepartition = {
  creneau: CreneauRepartition;
  contenu: ContenuARepartir;
};

export type ResultatRepartition = {
  /** Paires créneau/contenu à écrire. Un créneau de 2 h (ou partagé) apparaît plusieurs fois. */
  affectations: AffectationRepartition[];
  /** Contenu ayant obtenu au moins un créneau. */
  places: ContenuARepartir[];
  /** Contenu placé sur moins de créneaux que son poids (fin de période, régime étalé). */
  tronques: ContenuARepartir[];
  /** Contenu qu'aucun créneau ne peut accueillir (aucun créneau libre du tout). */
  restants: ContenuARepartir[];
  /** Créneaux restés sans contenu. */
  creneauxLibres: number;
  /** Total de créneaux qu'exigerait tout le contenu passé en entrée (somme des poids). */
  creneauxRequis: number;
  /** Nombre de créneaux libres disponibles en entrée. */
  creneauxDisponibles: number;
};

/**
 * Aplatit le programme en une file ordonnée et pondérée : modules par `numero`,
 * puis leçons par `numero`, puis exercices par `numero` — on enseigne avant
 * d'appliquer. `periodeCode` cantonne la file à une période ; `null` = toutes
 * (mais l'appelant répartit période par période pour ne pas déborder d'une
 * période sur l'autre).
 */
export function construireFileContenu(
  contenus: ContenuPeriode[],
  periodeCode: string | null,
): ContenuARepartir[] {
  const file: ContenuARepartir[] = [];
  for (const per of contenus) {
    if (periodeCode && per.code !== periodeCode) continue;
    for (const mod of per.modules) {
      for (const l of mod.lecons) {
        file.push({
          leconId: l.id,
          exerciceId: null,
          moduleId: mod.id,
          periodeId: per.id,
          periodeCode: per.code,
          poids: Math.max(1, Math.round(l.seancesEstimees) || 1),
          label: `Leçon ${l.numero} — ${l.titre}`,
        });
      }
      for (const e of mod.exercices) {
        file.push({
          leconId: null,
          exerciceId: e.id,
          moduleId: mod.id,
          periodeId: per.id,
          periodeCode: per.code,
          poids: Math.max(1, Math.round(e.seancesEstimees) || 1),
          label: `Exercice ${e.numero}`,
        });
      }
    }
  }
  return file;
}

/**
 * Répartit une file de contenu pondérée sur une liste ordonnée de créneaux (qui
 * suit la chronologie des cours de la matière). Deux régimes, selon que le
 * programme tient ou non dans le volume horaire disponible :
 *
 * 1. ÉTALÉ (somme des poids ≤ nombre de créneaux) — chaque élément consomme
 *    `poids` créneaux CONSÉCUTIFS : une leçon de 2 h s'étale sur les deux
 *    prochains cours (ex. mercredi puis vendredi). Les créneaux surnuméraires en
 *    fin de période restent libres. C'est le cas nominal, celui où l'estimation
 *    en séances prend tout son sens.
 *
 * 2. COMPRESSÉ (somme des poids > nombre de créneaux) — le programme est plus
 *    long que les heures de cours. Chaque créneau reçoit au plus un élément ;
 *    le surplus reste dans `restants` au lieu de mélanger plusieurs éléments
 *    dans une même séance.
 *
 * Le contenu et les créneaux doivent avoir été PRÉ-FILTRÉS par l'appelant (on ne
 * passe que du contenu pas encore placé et des créneaux encore libres) : c'est ce
 * qui rend l'opération rejouable sans jamais doublonner.
 */
export function repartirContenu(
  contenu: ContenuARepartir[],
  creneaux: CreneauRepartition[],
): ResultatRepartition {
  const affectations: AffectationRepartition[] = [];
  const places: ContenuARepartir[] = [];
  const tronques: ContenuARepartir[] = [];
  const restants: ContenuARepartir[] = [];

  const K = creneaux.length;
  const requis = contenu.reduce((s, c) => s + Math.max(1, c.poids), 0);

  // Aucun créneau libre : tout le contenu est non placé.
  if (K === 0) {
    restants.push(...contenu);
    return {
      affectations,
      places,
      tronques,
      restants,
      creneauxLibres: 0,
      creneauxRequis: requis,
      creneauxDisponibles: 0,
    };
  }

  // Régime COMPRESSÉ : plus de contenu que de créneaux. Un créneau ne doit
  // jamais porter plusieurs éléments de programme : on conserve donc l'ordre,
  // affecte au plus un élément par créneau et laisse le surplus à répartir.
  if (requis > K) {
    const placesDisponibles = Math.min(K, contenu.length);
    for (let idx = 0; idx < placesDisponibles; idx++) {
      const item = contenu[idx];
      affectations.push({ creneau: creneaux[idx], contenu: item });
      places.push(item);
      if (item.poids > 1) tronques.push(item);
    }
    restants.push(...contenu.slice(placesDisponibles));
    return {
      affectations,
      places,
      tronques,
      restants,
      creneauxLibres: Math.max(0, K - placesDisponibles),
      creneauxRequis: requis,
      creneauxDisponibles: K,
    };
  }

  // Régime ÉTALÉ : chaque élément prend `poids` créneaux consécutifs.
  let i = 0;
  for (const item of contenu) {
    if (i >= K) {
      restants.push(item);
      continue;
    }
    const poids = Math.max(1, item.poids);
    const fin = Math.min(i + poids, K);
    const pris = creneaux.slice(i, fin);
    i = fin;
    for (const creneau of pris) {
      affectations.push({ creneau, contenu: item });
    }
    places.push(item);
    if (pris.length < poids) tronques.push(item);
  }

  return {
    affectations,
    places,
    tronques,
    restants,
    creneauxLibres: Math.max(0, K - i),
    creneauxRequis: requis,
    creneauxDisponibles: K,
  };
}

// ---------------------------------------------------------------------------
// Types d'affichage partagés entre l'API et les vues
// ---------------------------------------------------------------------------

export type ItemAffiche = {
  id: string;
  ordre: number;
  fait: boolean;
  moduleId: string | null;
  leconId: string | null;
  exerciceId: string | null;
  module: { id: string; numero: number; titre: string } | null;
  lecon: { id: string; numero: number; titre: string; explication: string | null } | null;
  exercice: {
    id: string;
    numero: number;
    question: string;
    type: string;
  } | null;
};

export type RepartitionAffichee = {
  id: string;
  numItem: string | null;
  semaine: number;
  date: string | null;
  jour: number;
  position: number;
  taux: number | null;
  statut: StatutRepartition;
  task: string | null;
  devoir: string | null;
  observation: string | null;
  other: string | null;
  classeId: string;
  matiereId: string;
  enseignantId: string | null;
  lieuId: string | null;
  periodeId: string | null;
  sourceGrilleId: string | null;
  classe: { id: string; label: string } | null;
  matiere: { id: string; label: string; abrev: string | null } | null;
  enseignant: { id: string; nom: string; prenom: string } | null;
  lieuEcole: { id: string; label: string } | null;
  periode: { id: string; code: string; nom: string } | null;
  items: ItemAffiche[];
};

/** Libellé court d'un item de contenu, pour les listes et les puces. */
export function libelleItem(item: ItemAffiche): string {
  if (item.lecon) return `Leçon ${item.lecon.numero} — ${item.lecon.titre}`;
  if (item.exercice) {
    const q = item.exercice.question;
    return `Exercice ${item.exercice.numero} — ${q.length > 60 ? `${q.slice(0, 60)}…` : q}`;
  }
  if (item.module) return `Module ${item.module.numero} — ${item.module.titre}`;
  return "Élément de contenu";
}

/** Libellé court d'une séance, pour les listes. */
export function libelleSeance(r: RepartitionAffichee): string {
  const quand = r.date ? formaterDate(r.date) : libelleSemaine(r.semaine);
  const quoi = r.matiere?.label ?? "matière";
  return `${quand} · ${quoi} · ${r.classe?.label ?? "classe"}`;
}

// ---------------------------------------------------------------------------
// Forme des données renvoyées par GET /api/repartitions
//
// Ces types vivent dans la lib pure (et non dans `repartition-queries.ts`, qui
// importe Prisma) pour que les vues clientes et les routes serveur partagent
// exactement la même description des données.
// ---------------------------------------------------------------------------

export type StatutOption = {
  valeur: StatutRepartition;
  label: string;
  badge: "secondary" | "success" | "warning";
};

export type RefClasse = {
  id: string;
  label: string;
  classeTypeId: string | null;
  classeType: { id: string; label: string } | null;
  _count: { eleves: number };
};

export type RefMatiere = {
  id: string;
  label: string;
  abrev: string | null;
  coeff: string | null;
};

export type RefEnseignant = {
  id: string;
  nom: string;
  prenom: string;
  matiereId: string | null;
};

export type RefLieu = { id: string; label: string; taux: number | null };

export type RefSaison = {
  id: string;
  code: string;
  label: string;
  ordre: number;
  periode: string;
};

export type RefHoraire = {
  id: string;
  debut: string;
  fin: string;
  position: number;
  section: string;
  type: string;
};

/** Cours récurrent de la grille EDT, pour le périmètre (classe, matière). */
export type GrilleLigneEdt = {
  id: string;
  jour: number;
  position: number;
  task: string | null;
  classeId: string;
  matiereId: string | null;
  matiere: { id: string; label: string; abrev: string | null } | null;
  enseignantId: string;
  enseignant: { id: string; nom: string; prenom: string } | null;
  lieuId: string | null;
  lieuEcole: { id: string; label: string } | null;
};

/** Arbre du programme : période → module → leçons / exercices. */
export type ContenuModule = {
  id: string;
  numero: number;
  titre: string;
  sousTitre: string;
  lecons: {
    id: string;
    numero: number;
    titre: string;
    contenu: string | null;
    explication: string | null;
    seancesEstimees: number;
  }[];
  exercices: {
    id: string;
    numero: number;
    question: string;
    type: string;
    points: number;
    seancesEstimees: number;
  }[];
};

export type ContenuPeriode = {
  id: string;
  code: string;
  nom: string;
  dates: string;
  orientation: string;
  programmeTitre: string;
  modules: ContenuModule[];
};

export type CouverturePeriode = {
  periodeId: string;
  code: string;
  nom: string;
  lecons: Couverture;
  exercices: Couverture;
  seancesPrevues: number;
  seancesFaites: number;
};

/** Contenu déjà couvert par d'autres séances : évite de replacer un doublon. */
export type DejaCouverts = {
  modules: string[];
  lecons: string[];
  exercices: string[];
};

export type DonneesRepartitions = {
  /**
   * Calendrier de l'année scolaire courante : périodes, vacances et semaines de
   * cours numérotées. `calendrier.nbSemaines` est la seule borne valable pour
   * S1…Sn — il n'existe plus de constante 36.
   */
  calendrier: CalendrierScolaire;
  semaineCourante: number;
  statuts: readonly StatutOption[];
  filtres: {
    classeId: string;
    matiereId: string;
    statut: string;
    semaineMin: number | null;
    semaineMax: number | null;
  };
  classes: RefClasse[];
  matieres: RefMatiere[];
  enseignants: RefEnseignant[];
  lieux: RefLieu[];
  saisons: RefSaison[];
  saisonActiveId: string | null;
  horaires: RefHoraire[];
  seances: RepartitionAffichee[];
  contenus: ContenuPeriode[];
  couverture: CouverturePeriode[];
  grilles: GrilleLigneEdt[];
  dejaCouverts: DejaCouverts;
};

/** Même forme, vide : évite qu'une vue plante avant le premier chargement. */
export const DONNEES_VIDES: DonneesRepartitions = {
  calendrier: CALENDRIER_VIDE,
  semaineCourante: 1,
  statuts: STATUTS_REPARTITION,
  filtres: {
    classeId: "",
    matiereId: "",
    statut: "",
    semaineMin: null,
    semaineMax: null,
  },
  classes: [],
  matieres: [],
  enseignants: [],
  lieux: [],
  saisons: [],
  saisonActiveId: null,
  horaires: [],
  seances: [],
  contenus: [],
  couverture: [],
  grilles: [],
  dejaCouverts: { modules: [], lecons: [], exercices: [] },
};
