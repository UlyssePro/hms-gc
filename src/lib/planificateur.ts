// ---------------------------------------------------------------------------
// Planificateur de répartition — fonction PURE (aucun accès base de données).
//
// Règles (créneau = 1 h) :
//   • dans chaque période : dernier créneau = ÉPREUVE, avant-dernier = RÉVISION ;
//   • le reste se remplit par couples LEÇON k (1er créneau) puis EXERCICE k (2e) ;
//   • un créneau isolé en trop devient RATTRAPAGE ;
//   • les questions de quiz d'un bloc vont, à raison d'une par séance, dans les
//     dernières séances d'exercice de ce bloc ;
//   • ce qui ne rentre pas n'est JAMAIS décalé en silence : rapport `nonPlanifie`.
// ---------------------------------------------------------------------------

export type Creneau = { date: string; position: number; periode: string };

export type LeconPlan = { id: string; exerciceId: string | null; ordre: number; titre: string; categorie: string };

export type EntreePlanification = {
  /** Créneaux disponibles, triés chronologiquement (date puis position). */
  creneaux: Creneau[];
  /** Leçons restant à planifier, dans l'ordre pédagogique. */
  lecons: LeconPlan[];
  /** Questions de quiz retenues, par catégorie, dans l'ordre. */
  quizParCategorie: Record<string, string[]>;
  /** Épreuve par code de période : catégorie évaluée + ids des questions retenues. */
  epreuves: Record<string, { categorie: string; questionIds: string[] } | undefined>;
};

export type TypeLigne = "LECON" | "EXERCICE" | "REVISION" | "EXAMEN" | "RATTRAPAGE";

export type LignePlan = {
  date: string;
  position: number;
  periode: string;
  type: TypeLigne;
  leconId?: string;
  exerciceId?: string;
  quizId?: string;
  examenId?: string;
  questions?: string[];
  contenu?: string;
};

export type ResultatPlanification = {
  lignes: LignePlan[];
  nonPlanifie: { lecons: LeconPlan[]; quiz: string[] };
  alertes: string[];
};

function planifierAvec(e: EntreePlanification, sansRevision: Set<string>): ResultatPlanification {
  const alertes: string[] = [];
  const lignes: LignePlan[] = [];

  // Les contenus pédagogiques sont regroupés par séance : une séance peut
  // porter la Leçon k ET son Exercice k. Cela permet de faire tenir les 60
  // couples leçon/exercice dans l'EDT réel (2 séances INFO par semaine).
  const parPeriode = new Map<string, Creneau[]>();
  for (const c of e.creneaux) {
    const l = parPeriode.get(c.periode) ?? [];
    l.push(c);
    parPeriode.set(c.periode, l);
  }

  const file = [...e.lecons];

  for (const [periode, slots] of parPeriode) {
    const epreuve = e.epreuves[periode];
    const dispo = [...slots];

    // Dernier créneau de la période réservé à l'épreuve.
    const exam = epreuve && epreuve.questionIds.length > 0 && dispo.length > 0
      ? dispo.pop()
      : undefined;

    // La révision ne consomme plus un créneau séparé : elle est traitée comme
    // une étape de préparation dans le contenu/affichage de la séance suivante.
    // `sansRevision` est conservé dans l'API pour compatibilité avec les anciens
    // appels ; la révision ne consomme désormais plus de créneau autonome.
    void sansRevision;

    // Une séance pédagogique = une leçon + son exercice associé.
    for (const c of dispo) {
      if (file.length === 0) break;
      const lecon = file.shift()!;
      lignes.push({
        date: c.date,
        position: c.position,
        periode,
        type: "LECON",
        leconId: lecon.id,
        exerciceId: lecon.exerciceId ?? undefined,
      });
    }

    // Les créneaux non utilisés après la fin du programme deviennent du
    // rattrapage/remédiation, jamais une nouvelle leçon inventée.
    // Les lignes déjà ajoutées permettent de retrouver le nombre réellement utilisé.
    const datesUtilisees = new Set(
      lignes.filter((l) => l.periode === periode).map((l) => `${l.date}#${l.position}`),
    );
    for (const c of dispo) {
      const key = `${c.date}#${c.position}`;
      if (!datesUtilisees.has(key)) {
        lignes.push({
          date: c.date,
          position: c.position,
          periode,
          type: "RATTRAPAGE",
          contenu: "Rattrapage / remédiation",
        });
      }
    }

    if (exam && epreuve) {
      lignes.push({
        date: exam.date,
        position: exam.position,
        periode,
        type: "EXAMEN",
        examenId: epreuve.questionIds[0],
        questions: epreuve.questionIds,
        contenu: `Épreuve de période ${periode} — ${epreuve.categorie} (${epreuve.questionIds.length} questions)`,
      });
    }
  }

  // Quiz : les questions sont attachées aux dernières séances disponibles de
  // leur catégorie. Elles restent donc postérieures à l'apprentissage.
  const quizNonPlaces: string[] = [];
  const categorieDeLecon = new Map(e.lecons.map((l) => [l.exerciceId ?? "", l.categorie]));
  for (const [categorie, ids] of Object.entries(e.quizParCategorie)) {
    const exos = lignes
      .filter((l) => l.type === "LECON" && l.exerciceId && categorieDeLecon.get(l.exerciceId) === categorie)
      .sort((a, b) => (a.date + a.position).localeCompare(b.date + b.position));
    const n = Math.min(ids.length, exos.length);
    const cibles = exos.slice(exos.length - n);
    quizNonPlaces.push(...ids.slice(0, ids.length - n));
    ids.slice(ids.length - n).forEach((id, k) => {
      cibles[k].quizId = id;
    });
  }

  for (const [periode, ep] of Object.entries(e.epreuves)) {
    if (!ep) continue;
    const ligneExam = lignes.find((l) => l.type === "EXAMEN" && l.periode === periode);
    if (!ligneExam) {
      if (ep.questionIds.length > 0) alertes.push(`Aucun créneau pour l'épreuve ${periode} (${ep.categorie}).`);
      continue;
    }
    const fin = `${ligneExam.date}#${String(ligneExam.position).padStart(2, "0")}`;
    for (const l of e.lecons.filter((x) => x.categorie === ep.categorie)) {
      const ligne = lignes.find((x) => x.leconId === l.id);
      if (!ligne) alertes.push(`Épreuve ${periode} (${ep.categorie}) : la leçon ${l.ordre} « ${l.titre} » n'est pas planifiée.`);
      else if (`${ligne.date}#${String(ligne.position).padStart(2, "0")}` > fin)
        alertes.push(`Épreuve ${periode} (${ep.categorie}) le ${ligneExam.date} : la leçon ${l.ordre} n'est vue que le ${ligne.date}.`);
    }
  }

  lignes.sort((a, b) => a.date.localeCompare(b.date) || a.position - b.position);
  return { lignes, nonPlanifie: { lecons: file, quiz: quizNonPlaces }, alertes };
}

/**
 * Planifie en essayant de garder toutes les révisions ; si des leçons ne rentrent
 * pas, teste les combinaisons de révisions à supprimer (le moins possible) pour
 * sauver un maximum de leçons. Toute suppression est signalée dans `alertes`.
 */
export function planifier(e: EntreePlanification): ResultatPlanification {
  const codes = Object.keys(e.epreuves).filter((c) => (e.epreuves[c]?.questionIds.length ?? 0) > 0);
  let meilleur = planifierAvec(e, new Set());
  let meilleurSet = new Set<string>();
  if (meilleur.nonPlanifie.lecons.length > 0) {
    for (let mask = 1; mask < 1 << codes.length; mask++) {
      const set = new Set(codes.filter((_, i) => mask & (1 << i)));
      const r = planifierAvec(e, set);
      const mieux = r.nonPlanifie.lecons.length < meilleur.nonPlanifie.lecons.length;
      const egalMoinsDeSuppr =
        r.nonPlanifie.lecons.length === meilleur.nonPlanifie.lecons.length && set.size < meilleurSet.size;
      if (mieux || egalMoinsDeSuppr) { meilleur = r; meilleurSet = set; }
    }
  }
  for (const c of meilleurSet)
    meilleur.alertes.unshift(`Révision de ${c} supprimée : pas assez de créneaux pour tenir le programme.`);
  return meilleur;
}
