// ---------------------------------------------------------------------------
// Calendrier scolaire — périodes d'enseignement et vacances.
//
// Ce fichier est la source de vérité du repère temporel du cahier de texte :
// la numérotation des semaines (S1…Sn) en découle directement. Il ne dépend ni
// de Prisma ni de Next, et n'importe aucun autre module du projet, afin d'être
// utilisable aussi bien côté client que côté serveur.
//
// RÈGLE FONDATRICE : une semaine scolaire S(n) est la n-ième semaine contenant
// au moins un jour de cours. Les dimanches et les jours de vacances ne comptent
// pas. Le nombre de semaines d'une année n'est donc PAS une constante : il se
// calcule — 38 pour l'année 2026-2027, dont 4 semaines écourtées.
//
// Toutes les dates sont ancrées à MIDI UTC. Un ancrage à minuit ferait basculer
// la journée selon le fuseau du navigateur ; à midi, le jour affiché est le même
// partout. Le calendrier scolaire est une réalité locale, indépendante du fuseau
// dans lequel on le consulte.
// ---------------------------------------------------------------------------

/** Millisecondes dans un jour. Sans changement d'heure : tout est en UTC. */
export const JOUR_MS = 86_400_000;

/** Jour de la semaine non travaillé. L'EDT s'arrête au samedi (cf. JOURS_EDT). */
const DIMANCHE = 0;

// ---------------------------------------------------------------------------
// Normalisation et formatage des dates
// ---------------------------------------------------------------------------

/** Construit une date à midi UTC. */
export function midiUtc(annee: number, mois: number, jour: number): Date {
  return new Date(Date.UTC(annee, mois - 1, jour, 12));
}

/**
 * Normalise une valeur reçue (ISO, `Date`, timestamp ou `jj/mm/aaaa`) en
 * timestamp à MIDI UTC. Renvoie `null` si la valeur est vide ou illisible.
 *
 * Accepter les trois formats évite les conversions parasites entre l'API, les
 * `<input type="date">` et l'affichage.
 */
/**
 * Numéro de période scolaire (1, 2, 3…) auquel appartient une date.
 * `null` si la date tombe hors de toutes les périodes (vacances, hors année).
 * Sert à rattacher exercices, quiz et examens à une période.
 */
export function periodeDeDate(
  date: Date | string | null | undefined,
  calendrier: Pick<CalendrierScolaire, "periodes"> | null | undefined,
): number | null {
  if (!date || !calendrier) return null;
  const d = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(d.getTime())) return null;
  for (const periode of calendrier.periodes) {
    const debut = instant(periode.debut);
    const fin = instant(periode.fin);
    if (debut === null || fin === null) continue;
    if (d.getTime() >= debut && d.getTime() <= fin) {
      const n = Number(String(periode.code).replace(/[^0-9]/g, ""));
      return Number.isFinite(n) && n > 0 ? n : null;
    }
  }
  return null;
}

export function instant(valeur: unknown): number | null {
  if (valeur === undefined || valeur === null) return null;

  if (typeof valeur === "number") {
    return Number.isFinite(valeur) ? normaliserMidi(valeur) : null;
  }
  if (valeur instanceof Date) {
    return Number.isNaN(valeur.getTime())
      ? null
      : normaliserMidi(valeur.getTime());
  }

  const s = String(valeur).trim();
  if (s === "") return null;

  // « 14/09/2026 » — le format d'affichage, parfois recollé tel quel.
  const fr = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s);
  if (fr) {
    const d = midiUtc(Number(fr[3]), Number(fr[2]), Number(fr[1]));
    return Number.isNaN(d.getTime()) ? null : d.getTime();
  }

  // « 2026-09-14 » ou « 2026-09-14T12:00:00.000Z » : on ne retient que le jour.
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (iso) {
    const d = midiUtc(Number(iso[1]), Number(iso[2]), Number(iso[3]));
    return Number.isNaN(d.getTime()) ? null : d.getTime();
  }

  const brut = Date.parse(s);
  return Number.isNaN(brut) ? null : normaliserMidi(brut);
}

/** Ramène un timestamp quelconque à midi UTC du même jour. */
function normaliserMidi(t: number): number {
  const d = new Date(t);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 12);
}

/** Timestamp ou date → `Date` à midi UTC, ou `null`. */
export function dateDe(valeur: unknown): Date | null {
  const t = instant(valeur);
  return t === null ? null : new Date(t);
}

/** Chaîne reçue de l'API ou d'un `<input type="date">` → `Date` à midi UTC. */
export function dateSeance(valeur: unknown): Date | null {
  return dateDe(valeur);
}

/** → « 14/09/2026 ». Chaîne vide si la valeur est absente ou illisible. */
export function formaterDate(valeur: unknown): string {
  const t = instant(valeur);
  if (t === null) return "";
  const d = new Date(t);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(d.getUTCDate())}/${p(d.getUTCMonth() + 1)}/${d.getUTCFullYear()}`;
}

/** → « 2026-09-14 », format attendu par `<input type="date">`. */
export function dateVersInput(valeur: unknown): string {
  const t = instant(valeur);
  if (t === null) return "";
  const d = new Date(t);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())}`;
}

/**
 * Jour d'emploi du temps d'une date : 1 = lundi … 6 = samedi, 7 = dimanche.
 * Sert à renseigner `Repartition.jour` depuis la date de la séance.
 */
export function jourSemaineDe(valeur: unknown): number {
  const t = instant(valeur);
  if (t === null) return 0;
  return ((new Date(t).getUTCDay() + 6) % 7) + 1;
}

/** `jour` recevable dans une répartition : lundi (1) à samedi (6). */
export function jourValide(jour: number): boolean {
  return Number.isInteger(jour) && jour >= 1 && jour <= 6;
}

/** Lundi (midi UTC) de la semaine contenant cette date. */
export function lundiDe(valeur: unknown): number | null {
  const t = instant(valeur);
  if (t === null) return null;
  const dow = new Date(t).getUTCDay();
  return t - ((dow + 6) % 7) * JOUR_MS;
}

// ---------------------------------------------------------------------------
// Modèle du calendrier
// ---------------------------------------------------------------------------

/** Période d'enseignement : un intervalle de jours de cours. */
export type PeriodeCalendrier = {
  code: string;
  nom: string;
  debut: string | Date;
  fin: string | Date;
  ordre?: number;
};

/**
 * Vacances : un intervalle de jours NON travaillés, bornes comprises.
 *
 * Les vacances ne sont pas toujours situées après une période : elles peuvent
 * tomber au milieu (mars 2027, dans P4) ou avant (mai 2027, entre P4 et P5).
 * Elles forment donc une liste indépendante, et non un attribut de période.
 */
export type VacancesCalendrier = {
  label: string;
  debut: string | Date;
  fin: string | Date;
};

/** Une semaine scolaire : la n-ième semaine contenant au moins un jour de cours. */
export type SemaineScolaire = {
  /** Numéro, 1…nbSemaines. C'est le « S12 » affiché partout. */
  n: number;
  /** Lundi réel de la semaine, à midi UTC. */
  lundi: string;
  /** Nombre de jours de cours (1 à 6). Inférieur à 6 pour une semaine écourtée. */
  jours: number;
  /** Codes des périodes couvertes — une semaine peut chevaucher deux périodes. */
  periodes: string[];
  /** Jours de cours présents, en numérotation EDT (1 = lundi … 6 = samedi). */
  joursOuvres: number[];
};

export type CalendrierScolaire = {
  periodes: { code: string; nom: string; debut: string; fin: string }[];
  vacances: { label: string; debut: string; fin: string }[];
  semaines: SemaineScolaire[];
  nbSemaines: number;
  /** Premier jour de cours de l'année, ou `null` si le calendrier est vide. */
  debut: string | null;
  /** Dernier jour de cours de l'année, ou `null`. */
  fin: string | null;
  /** Nombre total de jours de cours de l'année. */
  joursDeCours: number;
  /** Nombre de jours de cours par période. */
  joursParPeriode: Record<string, number>;
};

/** Calendrier vide : évite qu'une vue plante avant le premier chargement. */
export const CALENDRIER_VIDE: CalendrierScolaire = {
  periodes: [],
  vacances: [],
  semaines: [],
  nbSemaines: 0,
  debut: null,
  fin: null,
  joursDeCours: 0,
  joursParPeriode: {},
};

function iso(t: number): string {
  return new Date(t).toISOString();
}

/**
 * Construit le calendrier : énumère les jours de cours, puis les regroupe en
 * semaines numérotées.
 *
 * Un jour est travaillé s'il appartient à une période, n'est pas un dimanche et
 * ne tombe pas dans un intervalle de vacances. Les bornes des périodes comme
 * celles des vacances sont INCLUSIVES — d'où l'arbitrage nécessaire quand une
 * période et des vacances se disputent le même jour (cf. le seed).
 */
export function construireCalendrier(
  periodes: PeriodeCalendrier[],
  vacances: VacancesCalendrier[],
): CalendrierScolaire {
  const intervalles = vacances
    .map((v) => ({
      label: v.label,
      debut: instant(v.debut),
      fin: instant(v.fin),
    }))
    .filter((v): v is { label: string; debut: number; fin: number } =>
      v.debut !== null && v.fin !== null ? v.debut <= v.fin : false,
    );

  const parLundi = new Map<
    number,
    { jours: number; periodes: Set<string>; ouvrables: Set<number> }
  >();
  const joursCours: number[] = [];
  const joursParPeriode: Record<string, number> = {};

  const triees = periodes
    .map((p) => ({
      code: p.code,
      nom: p.nom,
      debut: instant(p.debut),
      fin: instant(p.fin),
    }))
    .filter(
      (p): p is { code: string; nom: string; debut: number; fin: number } =>
        p.debut !== null && p.fin !== null ? p.debut <= p.fin : false,
    )
    .sort((a, b) => a.debut - b.debut);

  for (const p of triees) {
    for (let t = p.debut; t <= p.fin; t += JOUR_MS) {
      const date = new Date(t);
      if (date.getUTCDay() === DIMANCHE) continue;
      if (estDansVacances(t, intervalles)) continue;

      joursCours.push(t);
      joursParPeriode[p.code] = (joursParPeriode[p.code] || 0) + 1;
      const lundi = t - ((date.getUTCDay() + 6) % 7) * JOUR_MS;
      const entree = parLundi.get(lundi) ?? {
        jours: 0,
        periodes: new Set<string>(),
        ouvrables: new Set<number>(),
      };
      entree.jours += 1;
      entree.periodes.add(p.code);
      entree.ouvrables.add(((date.getUTCDay() + 6) % 7) + 1);
      parLundi.set(lundi, entree);
    }
  }

  joursCours.sort((a, b) => a - b);
  const lundis = [...parLundi.keys()].sort((a, b) => a - b);

  const semaines: SemaineScolaire[] = lundis.map((lundi, i) => {
    const e = parLundi.get(lundi)!;
    return {
      n: i + 1,
      lundi: iso(lundi),
      jours: e.jours,
      periodes: [...e.periodes].sort(),
      joursOuvres: [...e.ouvrables].sort((a, b) => a - b),
    };
  });

  return {
    periodes: triees.map((p) => ({
      code: p.code,
      nom: p.nom,
      debut: iso(p.debut),
      fin: iso(p.fin),
    })),
    vacances: intervalles
      .sort((a, b) => a.debut - b.debut)
      .map((v) => ({ label: v.label, debut: iso(v.debut), fin: iso(v.fin) })),
    semaines,
    nbSemaines: semaines.length,
    debut: joursCours.length ? iso(joursCours[0]) : null,
    fin: joursCours.length ? iso(joursCours[joursCours.length - 1]) : null,
    joursDeCours: joursCours.length,
    joursParPeriode,
  };
}

type Intervalle = { label: string; debut: number; fin: number };

function estDansVacances(t: number, intervalles: Intervalle[]): boolean {
  return intervalles.some((v) => t >= v.debut && t <= v.fin);
}

// ---------------------------------------------------------------------------
// Interrogation du calendrier
// ---------------------------------------------------------------------------

/** Libellé des vacances couvrant cette date, ou `null` si l'on travaille. */
export function vacancesDe(
  date: unknown,
  calendrier: CalendrierScolaire,
): string | null {
  const t = instant(date);
  if (t === null) return null;
  const trouve = calendrier.vacances.find((v) => {
    const d = instant(v.debut);
    const f = instant(v.fin);
    return d !== null && f !== null && t >= d && t <= f;
  });
  return trouve ? trouve.label : null;
}

/** Ce jour est-il un jour de cours ? (dans une période, ni dimanche ni vacances) */
export function estJourDeCours(
  date: unknown,
  calendrier: CalendrierScolaire,
): boolean {
  const t = instant(date);
  if (t === null) return false;
  if (new Date(t).getUTCDay() === DIMANCHE) return false;
  if (vacancesDe(t, calendrier) !== null) return false;
  return calendrier.periodes.some((p) => {
    const d = instant(p.debut);
    const f = instant(p.fin);
    return d !== null && f !== null && t >= d && t <= f;
  });
}

/** Code de la période couvrant cette date, ou `null`. */
export function periodeDe(
  date: unknown,
  calendrier: CalendrierScolaire,
): string | null {
  const t = instant(date);
  if (t === null) return null;
  const trouve = calendrier.periodes.find((p) => {
    const d = instant(p.debut);
    const f = instant(p.fin);
    return d !== null && f !== null && t >= d && t <= f;
  });
  return trouve ? trouve.code : null;
}

/**
 * Numéro de semaine S(n) de cette date, ou `null` si ce n'est pas un jour de cours.
 *
 * La vérification « est un jour de cours » est indispensable : sans elle, un
 * dimanche ou un samedi férié se verrait rattacher à la semaine qui le contient
 * — le 04/07/2027 (dimanche) renverrait S38. Renvoyer `null` force alors la
 * saisie explicite d'un numéro, ce qui est le chemin prévu pour un rattrapage.
 */
export function semaineDeDate(
  date: unknown,
  calendrier: CalendrierScolaire,
): number | null {
  const t = instant(date);
  if (t === null) return null;
  if (!estJourDeCours(t, calendrier)) return null;
  const lundi = lundiDe(t);
  if (lundi === null) return null;
  return calendrier.semaines.find((s) => s.lundi === iso(lundi))?.n ?? null;
}

/** Semaine S(n), ou `null` si le numéro sort du calendrier. */
export function semaineDuCalendrier(
  n: number,
  calendrier: CalendrierScolaire,
): SemaineScolaire | null {
  return calendrier.semaines.find((s) => s.n === n) ?? null;
}

/**
 * Date d'un jour de semaine scolaire, ou `null` si ce jour n'est pas travaillé.
 *
 * `jour` suit la numérotation de l'EDT (1 = lundi … 6 = samedi). Renvoie `null`
 * pour un dimanche, pour un jour invalide, pour un jour de vacances et
 * pour un jour absent d'une semaine écourtée — le samedi de la dernière semaine
 * de P4, par exemple. C'est ce qui empêche la génération depuis l'EDT de créer
 * une séance un jour où personne n'est là.
 */
export function dateDeSemaine(
  n: number,
  jour: number,
  calendrier: CalendrierScolaire,
): Date | null {
  const s = semaineDuCalendrier(n, calendrier);
  if (!s || !jourValide(jour)) return null;
  if (!s.joursOuvres.includes(jour)) return null;
  const lundi = instant(s.lundi);
  if (lundi === null) return null;
  return new Date(lundi + (jour - 1) * JOUR_MS);
}

/**
 * Semaine « en cours » à une date donnée.
 *
 * Pendant les vacances (ou avant la rentrée, ou après la dernière période), il
 * n'existe pas de semaine courante : on retombe sur la dernière semaine de cours
 * déjà commencée, à défaut sur la première. Le bouton « Aujourd'hui » de
 * l'interface pointe ainsi sur la semaine la plus pertinente plutôt que sur rien.
 */
export function semaineCourante(
  calendrier: CalendrierScolaire,
  aujourdhui: unknown = new Date(),
): number {
  if (calendrier.semaines.length === 0) return 1;
  const t = instant(aujourdhui);
  if (t === null) return 1;

  const enCours = semaineDeDate(t, calendrier);
  if (enCours !== null) return enCours;

  const lundi = lundiDe(t);
  if (lundi === null) return calendrier.semaines[0].n;
  const avant = calendrier.semaines.filter(
    (s) => (instant(s.lundi) ?? Number.POSITIVE_INFINITY) <= lundi,
  );
  return avant.length > 0
    ? avant[avant.length - 1].n
    : calendrier.semaines[0].n;
}

/**
 * Nombre de jours de cours déjà écoulés à la fin de la semaine `n`, et total de
 * l'année. Sert à un calcul de progression juste : on rapporte l'avancement au
 * temps réellement enseigné, pas au temps calendaire.
 */
export function joursEcoules(
  n: number,
  calendrier: CalendrierScolaire,
): { ecoules: number; total: number } {
  const total = calendrier.joursDeCours;
  const ecoules = calendrier.semaines
    .filter((s) => s.n <= n)
    .reduce((somme, s) => somme + s.jours, 0);
  return { ecoules, total };
}

/**
 * Progression attendue à la semaine `n`, exprimée en jours de cours écoulés.
 *
 * Remplace l'ancien étalement `semaine / 36`, qui supposait toutes les semaines
 * pleines et ignorait les vacances : il donnait un retard fictif dès la Toussaint.
 */
export function progressionAttendue(
  n: number,
  totalContenu: number,
  calendrier: CalendrierScolaire,
): number {
  const { ecoules, total } = joursEcoules(n, calendrier);
  if (totalContenu <= 0 || total <= 0) return 0;
  return Math.round((Math.min(ecoules, total) / total) * totalContenu);
}

/** Écart entre l'avancement attendu et le réel, en unités de contenu. */
export function ecartProgression(
  n: number,
  totalContenu: number,
  reel: number,
  calendrier: CalendrierScolaire,
): { attendu: number; ecart: number; enRetard: boolean } {
  const attendu = progressionAttendue(n, totalContenu, calendrier);
  const ecart = attendu - reel;
  return { attendu, ecart, enRetard: ecart > 0 };
}

/** « 12 » → « S12 ». */
export function libelleSemaine(n: number | null): string {
  return `S${n}`;
}

/** Nombre de jours travaillés dans une semaine pleine (lundi → samedi). */
export const JOURS_SEMAINE_PLEINE = 6;

/** Cette semaine est-elle écourtée par les vacances ou par une fin de période ? */
export function estSemaineEcourtee(s: SemaineScolaire): boolean {
  return s.jours < JOURS_SEMAINE_PLEINE;
}

/**
 * « S12 · 16/11 – 21/11/2026 » : numéro et intervalle RÉEL de la semaine.
 *
 * L'intervalle est borné au dernier jour effectivement travaillé : une semaine
 * écourtée par les vacances s'affiche donc sur sa vraie amplitude, au lieu de
 * laisser croire qu'il y a cours jusqu'au samedi.
 */
export function libelleSemaineEtendu(s: SemaineScolaire): string {
  const lundi = instant(s.lundi);
  if (lundi === null) return libelleSemaine(s.n);
  const dernier =
    s.joursOuvres.length > 0 ? s.joursOuvres[s.joursOuvres.length - 1] : 1;
  const p = (n: number) => String(n).padStart(2, "0");
  const d1 = new Date(lundi);
  const d2 = new Date(lundi + (dernier - 1) * JOUR_MS);
  const fin = `${p(d2.getUTCDate())}/${p(d2.getUTCMonth() + 1)}/${d2.getUTCFullYear()}`;
  return `${libelleSemaine(s.n)} · ${p(d1.getUTCDate())}/${p(d1.getUTCMonth() + 1)} – ${fin}`;
}

/** « 31/10 – 08/11/2026 » : affichage court d'un intervalle, bornes incluses. */
export function formaterIntervalle(debut: unknown, fin: unknown): string {
  const d = instant(debut);
  const f = instant(fin);
  if (d === null || f === null) return "";
  const p = (n: number) => String(n).padStart(2, "0");
  const a = new Date(d);
  const b = new Date(f);
  return `${p(a.getUTCDate())}/${p(a.getUTCMonth() + 1)} – ${p(b.getUTCDate())}/${p(b.getUTCMonth() + 1)}/${b.getUTCFullYear()}`;
}

/**
 * Vacances chevauchant la semaine `n` — y compris celles qui ne font que la
 * mordiller (un vendredi férié en fin de période). Sert à expliquer pourquoi une
 * semaine est écourtée, plutôt que de laisser l'utilisateur le déduire.
 */
export function vacancesDeSemaine(
  n: number,
  calendrier: CalendrierScolaire,
): { label: string; debut: string; fin: string }[] {
  const s = semaineDuCalendrier(n, calendrier);
  const lundi = s ? instant(s.lundi) : null;
  if (lundi === null) return [];
  const samedi = lundi + (JOURS_SEMAINE_PLEINE - 1) * JOUR_MS;
  return calendrier.vacances.filter((v) => {
    const d = instant(v.debut);
    const f = instant(v.fin);
    return d !== null && f !== null && f >= lundi && d <= samedi;
  });
}

/**
 * Semaine entière sans aucun jour de cours : elle ne porte pas de numéro S(n).
 *
 * `construireCalendrier` ne numérote que les semaines contenant au moins un jour
 * de cours. Un congé qui absorbe une semaine entière la fait donc disparaître de
 * S1…Sn sans laisser de trace : S14 (lundi 14/12/2026) jouxte directement S15
 * (lundi 04/01/2027), et les vacances de Noël deviennent invisibles. Les
 * réexposer ici rend la frise annuelle continue.
 */
export type SemaineHorsCalendrier = {
  /** Lundi de la semaine, ISO à midi UTC. */
  lundi: string;
  /** Congés qui la recouvrent, `null` si le trou ne vient pas de vacances. */
  vacances: { label: string; debut: string; fin: string } | null;
  /** Numéro de la semaine de cours qui précède, `null` si aucune. */
  avant: number | null;
  /** Numéro de la semaine de cours qui suit, `null` si aucune. */
  apres: number | null;
};

/**
 * Semaines entièrement sans cours, comprises entre la première et la dernière
 * semaine de l'année. 5 pour 2026-2027 — d'où 43 lundis pour 38 semaines
 * numérotées.
 */
export function semainesHorsCalendrier(
  calendrier: CalendrierScolaire,
): SemaineHorsCalendrier[] {
  if (calendrier.semaines.length === 0) return [];

  const premier = instant(calendrier.semaines[0].lundi);
  const dernier = instant(
    calendrier.semaines[calendrier.semaines.length - 1].lundi,
  );
  if (premier === null || dernier === null) return [];

  const connus = new Set(calendrier.semaines.map((s) => s.lundi));
  const lundis = calendrier.semaines
    .map((s) => ({ n: s.n, t: instant(s.lundi) }))
    .filter((s): s is { n: number; t: number } => s.t !== null);

  const sortie: SemaineHorsCalendrier[] = [];
  for (let t = premier; t < dernier; t += 7 * JOUR_MS) {
    if (connus.has(iso(t))) continue;

    // Le trou vient-il d'un congé ? On teste le milieu de la semaine : un
    // intervalle qui n'en mord qu'un jour ne suffit pas à la vider, et celui-là
    // est déjà signalé par `vacancesDeSemaine` sur la semaine concernée.
    const milieu = t + 2 * JOUR_MS;
    const vacances =
      calendrier.vacances.find((v) => {
        const d = instant(v.debut);
        const f = instant(v.fin);
        return d !== null && f !== null && milieu >= d && milieu <= f;
      }) ?? null;

    const avant = lundis.filter((s) => s.t < t);
    const apres = lundis.filter((s) => s.t > t);
    sortie.push({
      lundi: iso(t),
      vacances,
      avant: avant.length > 0 ? avant[avant.length - 1].n : null,
      apres: apres.length > 0 ? apres[0].n : null,
    });
  }
  return sortie;
}
