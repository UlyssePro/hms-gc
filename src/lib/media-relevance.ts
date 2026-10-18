// Algorithme de pertinence média <-> leçon.
// Détection par mots : normalisation, tokenisation, stop-words français,
// racinisation légère, correspondance de préfixes et distance de Levenshtein.
// La sémantique de l'image elle-même est portée par son nom de fichier
// (convention médiathèque : NNN-Catégorie-Titre.ext) et sa catégorie.

const STOP_WORDS = new Set([
  "le", "la", "les", "l", "de", "du", "des", "d", "un", "une", "et", "ou",
  "en", "a", "au", "aux", "par", "pour", "avec", "dans", "sur", "sous",
  "entre", "chez", "vers", "sans", "que", "qui", "quoi", "ce", "cet",
  "cette", "ces", "mon", "ma", "mes", "ton", "ta", "tes", "son", "sa",
  "ses", "notre", "nos", "votre", "vos", "leur", "leurs", "je", "tu", "il",
  "elle", "nous", "vous", "ils", "elles", "ne", "pas", "plus", "tres",
  "peu", "tout", "tous", "toute", "toutes", "est", "ont", "ete", "etre",
  "avoir", "faire", "aller", "comme", "mais", "donc", "car", "si", "bien",
  "meme", "aussi", "deja", "encore", "toujours", "jamais", "ici", "ou",
  "y", "se", "es", "c", "j", "m", "n", "qu", "s", "z",
]);

export function normalizeForMatch(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

export function tokenize(text: string): string[] {
  return normalizeForMatch(text)
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length > 1 && !STOP_WORDS.has(t));
}

const STEM_SUFFIXES = [
  "issements",
  "issement",
  "ements",
  "ement",
  "eances",
  "ances",
  "ance",
  "ences",
  "ence",
  "euses",
  "euse",
  "eurs",
  "eur",
  "ations",
  "ation",
  "itions",
  "ition",
  "utions",
  "ution",
  "ments",
  "ment",
  "eux",
  "s",
];

export function stem(token: string): string {
  let s = token;
  if (s.endsWith("eaux") && s.length >= 4) {
    return s.slice(0, -4) + "eau";
  }
  if (s.endsWith("aux") && s.length > 4) {
    s = s.slice(0, -3) + "al";
  }
  for (const suffix of STEM_SUFFIXES) {
    if (s.endsWith(suffix) && s.length - suffix.length >= 3) {
      s = s.slice(0, -suffix.length);
      break;
    }
  }
  return s;
}

export function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  let prev = new Array<number>(n + 1);
  for (let j = 0; j <= n; j++) prev[j] = j;
  for (let i = 1; i <= m; i++) {
    const curr = new Array<number>(n + 1);
    curr[0] = i;
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
    }
    prev = curr;
  }
  return prev[n];
}

function tokenSimilarity(a: string, b: string): number {
  if (a === b) return 1;
  const minLen = Math.min(a.length, b.length);
  const maxLen = Math.max(a.length, b.length);
  if (
    minLen >= 3 &&
    maxLen - minLen >= 4 &&
    (a.startsWith(b) || b.startsWith(a))
  ) {
    return 0.8;
  }
  const dist = levenshtein(a, b);
  if (dist === 0) return 1;
  if (maxLen <= 3) return 0;
  if (dist === 1) return 0.9;
  if (dist === 2 && maxLen >= 6) return 0.7;
  return 0;
}

export type MediaLike = {
  src: string;
  title: string;
  type: "image" | "video";
  category?: string;
};

export type RankedMedia = MediaLike & { score: number };

export function computeMediaRelevance(
  mediaTitle: string,
  leconTitre: string,
  options?: { mediaCategory?: string; leconCategorie?: string },
): number {
  const normMedia = normalizeForMatch(mediaTitle);
  const normLecon = normalizeForMatch(leconTitre);
  if (!normMedia || !normLecon) return 0;

  if (normMedia === normLecon) return 1;

  const leconTokens = tokenize(leconTitre).map(stem);
  const mediaTokens = tokenize(mediaTitle).map(stem);
  if (leconTokens.length === 0 || mediaTokens.length === 0) return 0;

  let coverage = 0;
  for (const lt of leconTokens) {
    let best = 0;
    for (const mt of mediaTokens) {
      best = Math.max(best, tokenSimilarity(lt, mt));
    }
    coverage += best;
  }
  coverage /= leconTokens.length;

  let precision = 0;
  for (const mt of mediaTokens) {
    let best = 0;
    for (const lt of leconTokens) {
      best = Math.max(best, tokenSimilarity(mt, lt));
    }
    precision += best;
  }
  precision /= mediaTokens.length;

  let score = coverage * 0.7 + precision * 0.3;

  if (normMedia.includes(normLecon) || normLecon.includes(normMedia)) {
    score = Math.max(score, 0.85);
  }

  if (options?.mediaCategory && options?.leconCategorie) {
    if (
      normalizeForMatch(options.mediaCategory) ===
      normalizeForMatch(options.leconCategorie)
    ) {
      score = Math.min(1, score + 0.1);
    }
  }

  return score;
}

export function rankRelatedMedia(
  medias: MediaLike[],
  leconTitre: string,
  leconCategorie?: string,
  threshold = 0.5,
): RankedMedia[] {
  const result: RankedMedia[] = [];
  for (const media of medias) {
    const score = computeMediaRelevance(media.title, leconTitre, {
      mediaCategory: media.category,
      leconCategorie,
    });
    if (score >= threshold) {
      result.push({ ...media, score });
    }
  }
  return result.sort(
    (a, b) => b.score - a.score || a.title.localeCompare(b.title, "fr"),
  );
}
