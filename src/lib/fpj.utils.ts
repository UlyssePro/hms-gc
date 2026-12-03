export const ListMonth = [
  { id: "1", label: "Janvier" },
  { id: "2", label: "Février" },
  { id: "3", label: "Mars" },
  { id: "4", label: "Avril" },
  { id: "5", label: "Mai" },
  { id: "6", label: "Juin" },
  { id: "7", label: "Juillet" },
  { id: "8", label: "Août" },
  { id: "9", label: "Septembre" },
  { id: "10", label: "Octobre" },
  { id: "11", label: "Novembre" },
  { id: "12", label: "Décembre" },
];

export const convertDateToFr = (d: Date | string | undefined): string => {
  if (d) {
    const date = new Date(d);
    const day = date.getDate() < 10 ? "0" + date.getDate() : date.getDate();
    const month =
      date.getMonth() + 1 < 10
        ? "0" + (date.getMonth() + 1)
        : date.getMonth() + 1;
    const year = date.getFullYear();
    return day + "-" + month + "-" + year;
  }
  return "";
};

export const convertDayToLetter = (d: number): string => {
  if (d === 1) return "Lundi";
  if (d === 2) return "Mardi";
  if (d === 3) return "Mercredi";
  if (d === 4) return "Jeudi";
  if (d === 5) return "Vendredi";
  if (d === 6) return "Samedi";
  if (d === 7) return "Dimanche";
  return "";
};

export type HoraireBrutFpj = {
  debut: string;
  fin: string;
  debutMinutes: number;
  finMinutes: number;
  dureeMinutes: number;
};

export function parserHoraireBrutFpj(value: string): HoraireBrutFpj | null {
  const match = /^\s*(\d{1,2})h([0-5]\d)\s*-\s*(\d{1,2})h([0-5]\d)\s*$/i.exec(
    value,
  );
  if (!match) return null;

  const heureDebut = Number(match[1]);
  const minuteDebut = Number(match[2]);
  const heureFin = Number(match[3]);
  const minuteFin = Number(match[4]);
  if (heureDebut > 23 || heureFin > 23) return null;

  const debutMinutes = heureDebut * 60 + minuteDebut;
  const finMinutes = heureFin * 60 + minuteFin;
  if (finMinutes <= debutMinutes) return null;

  return {
    debut: `${String(heureDebut).padStart(2, "0")}:${String(minuteDebut).padStart(2, "0")}`,
    fin: `${String(heureFin).padStart(2, "0")}:${String(minuteFin).padStart(2, "0")}`,
    debutMinutes,
    finMinutes,
    dureeMinutes: finMinutes - debutMinutes,
  };
}

export function nombreEnLettresFrancais(
  value: number,
  feminin = false,
): string {
  if (!Number.isSafeInteger(value) || value < 0 || value > 999_999) {
    throw new RangeError("Le nombre doit être un entier compris entre 0 et 999999.");
  }

  const unites = [
    "zéro",
    "un",
    "deux",
    "trois",
    "quatre",
    "cinq",
    "six",
    "sept",
    "huit",
    "neuf",
    "dix",
    "onze",
    "douze",
    "treize",
    "quatorze",
    "quinze",
    "seize",
  ];
  const dizaines: Record<number, string> = {
    20: "vingt",
    30: "trente",
    40: "quarante",
    50: "cinquante",
    60: "soixante",
  };

  const sousCent = (nombre: number, estFeminin: boolean): string => {
    if (nombre <= 16) {
      return nombre === 1 && estFeminin ? "une" : unites[nombre];
    }
    if (nombre < 20) return `dix-${unites[nombre - 10]}`;
    if (nombre < 70) {
      const dizaine = Math.floor(nombre / 10) * 10;
      const unite = nombre % 10;
      if (unite === 0) return dizaines[dizaine];
      if (unite === 1) {
        return `${dizaines[dizaine]} et ${estFeminin ? "une" : "un"}`;
      }
      return `${dizaines[dizaine]}-${sousCent(unite, estFeminin)}`;
    }
    if (nombre < 80) {
      const reste = nombre - 60;
      if (reste === 11) return "soixante et onze";
      return `soixante-${sousCent(reste, estFeminin)}`;
    }
    const reste = nombre - 80;
    return reste === 0
      ? "quatre-vingts"
      : `quatre-vingt-${sousCent(reste, estFeminin)}`;
  };

  const sousMille = (nombre: number, estFeminin: boolean): string => {
    if (nombre < 100) return sousCent(nombre, estFeminin);
    const centaines = Math.floor(nombre / 100);
    const reste = nombre % 100;
    const prefixe = centaines === 1 ? "cent" : `${sousCent(centaines, false)}-cent`;
    if (reste === 0) {
      return centaines > 1 ? `${prefixe}s` : prefixe;
    }
    return `${prefixe}-${sousCent(reste, estFeminin)}`;
  };

  if (value < 1_000) return sousMille(value, feminin);
  const milliers = Math.floor(value / 1_000);
  const reste = value % 1_000;
  const prefixe = milliers === 1 ? "mille" : `${sousMille(milliers, false)}-mille`;
  return reste === 0
    ? prefixe
    : `${prefixe}-${sousMille(reste, feminin)}`;
}

export type FpjCourseLine = {
  dateKey: string;
  dateSort: number;
  jour: string;
  dateLabel: string;
  classeId: string;
  classeLabel: string;
  debutMinutes: number | null;
  finMinutes: number | null;
  debutLabel: string | null;
  finLabel: string | null;
  position: number;
  observations: string;
  statut: string;
};

export function fusionnerCreneauxFpj(
  lignes: FpjCourseLine[],
): FpjCourseLine[] {
  const groupes = new Map<string, FpjCourseLine[]>();
  for (const [index, ligne] of lignes.entries()) {
    const dateKey = ligne.dateKey || `sans-date-${index}`;
    const cle = JSON.stringify([dateKey, ligne.classeId, ligne.statut]);
    const groupe = groupes.get(cle) ?? [];
    groupe.push(ligne);
    groupes.set(cle, groupe);
  }

  const fusionnees: FpjCourseLine[] = [];
  for (const groupe of groupes.values()) {
    groupe.sort(
      (a, b) =>
        (a.debutMinutes ?? Number.POSITIVE_INFINITY) -
          (b.debutMinutes ?? Number.POSITIVE_INFINITY) ||
        a.position - b.position,
    );

    const lignesGroupe: FpjCourseLine[] = [];
    for (const ligne of groupe) {
      const precedente = lignesGroupe[lignesGroupe.length - 1];
      if (
        precedente &&
        precedente.finMinutes !== null &&
        precedente.finMinutes === ligne.debutMinutes &&
        ligne.finMinutes !== null
      ) {
        precedente.finMinutes = ligne.finMinutes;
        precedente.finLabel = ligne.finLabel;
        precedente.observations = [
          ...new Set(
            [precedente.observations, ligne.observations].filter(Boolean),
          ),
        ].join(" / ");
      } else {
        lignesGroupe.push({ ...ligne });
      }
    }
    fusionnees.push(...lignesGroupe);
  }

  return fusionnees.sort(
    (a, b) =>
      a.dateSort - b.dateSort ||
      (a.debutMinutes ?? Number.POSITIVE_INFINITY) -
        (b.debutMinutes ?? Number.POSITIVE_INFINITY) ||
      a.position - b.position,
  );
}

export const horaires = [
  { id: "00", hour: "" },
  { id: "1", hour: "06h45 - 07h45" },
  { id: "2", hour: "07h45 - 08h45" },
  { id: "3", hour: "08h45 - 09h45" },
  { id: "0", hour: "09h45 - 10h00" },
  { id: "4", hour: "10h00 - 11h00" },
  { id: "5", hour: "11h00 - 12h00" },
  { id: "6", hour: "14h30 - 15h30" },
  { id: "7", hour: "15h30 - 16h30" },
  { id: "8", hour: "16h30 - 17h30" },
];

export const lieuxEcoles = [
  { id: "1", labellieu: "Tanambao Centre" },
  { id: "2", labellieu: "Mosquée - Bazar be" },
  { id: "3", labellieu: "Tanambao Motombe" },
  { id: "4", labellieu: "Tous les lieux" },
];
