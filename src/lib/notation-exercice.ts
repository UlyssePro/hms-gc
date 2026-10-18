export type Mention = {
  label: string;
  variant:
    | "destructive"
    | "warning"
    | "default"
    | "success"
    | "outline"
    | "secondary";
  pourcentage: number;
};

export function normaliserTexte(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function bigrammes(s: string): Set<string> {
  const set = new Set<string>();
  for (let i = 0; i < s.length - 1; i++) {
    set.add(s.slice(i, i + 2));
  }
  return set;
}

function diceBigrammes(a: string, b: string): number {
  if (a === b) return 1;
  const ba = bigrammes(a);
  const bb = bigrammes(b);
  if (ba.size === 0 || bb.size === 0) return a === b ? 1 : 0;
  let inter = 0;
  for (const bg of ba) {
    if (bb.has(bg)) inter++;
  }
  return (2 * inter) / (ba.size + bb.size);
}

function jaccardMots(a: string, b: string): number {
  const ma = new Set(a.split(" ").filter(Boolean));
  const mb = new Set(b.split(" ").filter(Boolean));
  if (ma.size === 0 && mb.size === 0) return 1;
  if (ma.size === 0 || mb.size === 0) return 0;
  let inter = 0;
  for (const m of ma) {
    if (mb.has(m)) inter++;
  }
  const union = ma.size + mb.size - inter;
  return union === 0 ? 0 : inter / union;
}

export function similarite(
  reponse: string,
  reponseEleve: string,
): number {
  const a = normaliserTexte(reponse);
  const b = normaliserTexte(reponseEleve);
  if (a === b) return 1;
  if (!a || !b) return 0;
  return Math.max(diceBigrammes(a, b), jaccardMots(a, b));
}

export function mentionPour(score: number): Mention {
  const pct = Math.round(Math.min(1, Math.max(0, score)) * 100);
  if (pct < 30)
    return { label: "Incorrect", variant: "destructive", pourcentage: pct };
  if (pct < 40)
    return { label: "Médiocre", variant: "destructive", pourcentage: pct };
  if (pct < 50)
    return { label: "Insuffisante", variant: "warning", pourcentage: pct };
  if (pct < 60)
    return { label: "Passable", variant: "warning", pourcentage: pct };
  if (pct < 75)
    return { label: "Suffisante", variant: "default", pourcentage: pct };
  if (pct < 90)
    return { label: "Bonne", variant: "success", pourcentage: pct };
  return { label: "Très bonne", variant: "success", pourcentage: pct };
}
