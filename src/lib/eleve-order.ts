export type EleveOrderLike = {
  numero?: string | null;
  genre?: { gen?: string | null } | null;
  classe?: { label?: string | null } | null;
  lastname?: string | null;
  firstname?: string | null;
};

const CLASSE_ORDER = [
  "4A",
  "4B",
  "4C",
  "4D",
  "4E",
  "2L1",
  "2L2",
  "2OSE1",
  "2OSE2",
  "2S1",
  "2S2",
];

function classeRank(label?: string | null): number {
  if (!label) return CLASSE_ORDER.length;
  const idx = CLASSE_ORDER.indexOf(label.trim().toUpperCase());
  return idx === -1 ? CLASSE_ORDER.length : idx;
}

function genderRank(e: EleveOrderLike): number {
  const fromGen = (e.genre?.gen ?? "").toUpperCase();
  const fromNumero = (e.numero ?? "").match(/[FG]$/i)?.[0]?.toUpperCase() ?? "";
  const g = fromGen || fromNumero;
  if (g === "F") return 0;
  if (g === "M" || g === "G") return 1;
  return 2;
}

function numeroRank(num?: string | null): number {
  const m = (num ?? "").match(/^(\d+)/);
  return m ? parseInt(m[1], 10) : Number.MAX_SAFE_INTEGER;
}

export function compareElevesByNumeroGenre(
  a: EleveOrderLike,
  b: EleveOrderLike,
): number {
  const ca = classeRank(a.classe?.label);
  const cb = classeRank(b.classe?.label);
  if (ca !== cb) return ca - cb;
  const ga = genderRank(a);
  const gb = genderRank(b);
  if (ga !== gb) return ga - gb;
  const na = numeroRank(a.numero);
  const nb = numeroRank(b.numero);
  if (na !== nb) return na - nb;
  const ra = a.numero ?? "";
  const rb = b.numero ?? "";
  if (ra !== rb) {
    return ra.localeCompare(rb, undefined, { numeric: true, sensitivity: "base" });
  }
  const nameA = `${a.lastname ?? ""} ${a.firstname ?? ""}`.trim();
  const nameB = `${b.lastname ?? ""} ${b.firstname ?? ""}`.trim();
  return nameA.localeCompare(nameB, undefined, { sensitivity: "base" });
}
