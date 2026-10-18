/**
 * Transforme ce que Whisper a « entendu » en valeur de champ, pour la dictée
 * épelée : « j e a n arobase gmail point com » → jean@gmail.com.
 *
 * Fonctions pures (pas de React) : facile à tester et à faire évoluer.
 */

export type SpellKind =
  | "nom" // prénom : Jean, Jean-Pierre
  | "nom-maj" // nom de famille : RASOA, MONJAVELO Andriamihaja
  | "texte" // libellé libre : conserve la casse (Salle A)
  | "code" // code : P1, 25F, 6EME (majuscules, sans espaces)
  | "email"
  | "phone"
  | "number"
  | "date" // 12/12/2009
  | "date-iso" // 2009-12-12 (input type="date")
  | "date-range" // 07/09/2026 – 30/10/2026
  | "time"; // 07:30

/** Aide affichée pendant l'enregistrement. */
export const SPELL_HINTS: Record<SpellKind, string> = {
  nom: "Épelez ou dites le prénom : « j, e, a, n ».",
  "nom-maj": "Épelez ou dites le nom : « r, a, s, o, a ».",
  texte: "Dites le texte ; pour une lettre seule, épelez-la.",
  code: "Épelez : « p, un » → P1 ; « vingt-cinq, f » → 25F.",
  email: "« j, e, a, n, arobase, gmail, point, com ».",
  phone: "Dites les chiffres : « zéro, trente-quatre, douze… ».",
  number: "Dites le nombre : « quinze virgule cinq ».",
  date: "Dites la date : « douze décembre deux mille neuf ».",
  "date-iso": "Dites la date : « douze décembre deux mille neuf ».",
  "date-range": "« sept septembre 2026 au trente octobre 2026 ».",
  time: "Dites l'heure : « sept heures trente ».",
};

// ───────────────────────── Hallucinations de Whisper ─────────────────────────

const HALLUCINATIONS = [
  /sous-?titr/i,
  /merci d['’]avoir regard/i,
  /amara\.org/i,
  /abonnez-vous/i,
  /^[\s.…,!?-]*$/,
];

/** Whisper invente parfois du texte sur un enregistrement vide/très court. */
export function isHallucination(text: string): boolean {
  return HALLUCINATIONS.some((re) => re.test(text.trim()));
}

// ───────────────────────────── Vocabulaire français ──────────────────────────

const strip = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "");
const norm = (s: string) => strip(s.toLowerCase());

const UNITS: Record<string, number> = {
  zero: 0, un: 1, une: 1, deux: 2, trois: 3, quatre: 4,
  cinq: 5, six: 6, sept: 7, huit: 8, neuf: 9,
};
const TEENS: Record<string, number> = {
  dix: 10, onze: 11, douze: 12, treize: 13, quatorze: 14, quinze: 15, seize: 16,
};
const TENS: Record<string, number> = {
  vingt: 20, vingts: 20, trente: 30, quarante: 40, cinquante: 50, soixante: 60,
};
const isNumWord = (w: string) =>
  w in UNITS || w in TEENS || w in TENS || w === "cent" || w === "cents" || w === "mille";

const MONTHS: Record<string, number> = {
  janvier: 1, fevrier: 2, mars: 3, avril: 4, mai: 5, juin: 6, juillet: 7,
  aout: 8, septembre: 9, octobre: 10, novembre: 11, decembre: 12,
};

/** Noms de lettres sans ambiguïté (comparés sans accents, en minuscules). */
const LETTER_NAMES: Record<string, string> = {
  be: "b", bee: "b", cee: "c", dee: "d", gee: "g", vee: "v", pee: "p",
  effe: "f", ache: "h", hache: "h", ash: "h", ji: "j", ka: "k", emme: "m",
  enne: "n", ku: "q", cu: "q", erre: "r", esse: "s", iks: "x", ixe: "x",
  zede: "z", zed: "z", igrec: "y", doublevee: "w", doublev: "w",
};
// Accentuées à l'origine : bé, cé, dé, gé, té, vé, pé → comparées sans accent
const LETTER_NAMES_ACCENT: Record<string, string> = {
  "bé": "b", "cé": "c", "sé": "c", "dé": "d", "gé": "g", "té": "t", "vé": "v",
  "pé": "p", "zède": "z", "jî": "j", "kâ": "k",
};
/** Mots courants qui sont aussi des noms de lettres : acceptés seulement au milieu d'une épellation. */
const AMBIGUOUS: Record<string, string> = {
  de: "d", ce: "c", se: "c", te: "t", elle: "l", el: "l", em: "m", en: "n",
  er: "r", es: "s", ef: "f",
};

/** Symboles parlés. `kinds` = types de champs où ils sont acceptés. */
const SYMBOLS: { words: string; v: string; kinds: SpellKind[] | "all" }[] = [
  { words: "arobase", v: "@", kinds: ["email"] },
  { words: "a commercial", v: "@", kinds: ["email"] },
  { words: "at", v: "@", kinds: ["email"] },
  { words: "point", v: ".", kinds: ["email", "code", "number"] },
  { words: "virgule", v: ".", kinds: ["number"] },
  { words: "tiret du bas", v: "_", kinds: ["email", "code"] },
  { words: "tiret bas", v: "_", kinds: ["email", "code"] },
  { words: "underscore", v: "_", kinds: ["email", "code"] },
  { words: "souligne", v: "_", kinds: ["email", "code"] },
  { words: "tiret", v: "-", kinds: ["email", "code", "nom", "nom-maj", "texte"] },
  { words: "trait d union", v: "-", kinds: ["nom", "nom-maj", "texte"] },
  { words: "apostrophe", v: "'", kinds: ["nom", "nom-maj", "texte"] },
  { words: "slash", v: "/", kinds: ["email", "code"] },
  { words: "plus", v: "+", kinds: ["email"] },
];
const CONNECTORS = new Set(["-", "'"]);

// ───────────────────────────────── Unités ────────────────────────────────────

type Unit =
  | { k: "char"; v: string } // une lettre épelée
  | { k: "digits"; v: string } // chiffres (littéraux ou mots-nombres convertis)
  | { k: "word"; v: string } // mot entier
  | { k: "sym"; v: string } // symbole parlé
  | { k: "space" }
  | { k: "month"; v: number }
  | { k: "hour" };

const allowLetterNames = (kind: SpellKind) =>
  kind !== "texte" && kind !== "number" && kind !== "date" && kind !== "date-iso" && kind !== "date-range" && kind !== "time" && kind !== "phone";
const allowNumberWords = (kind: SpellKind) => kind !== "nom" && kind !== "nom-maj" && kind !== "texte";
const allowMonths = (kind: SpellKind) => kind === "date" || kind === "date-iso" || kind === "date-range";

/** Lit un nombre français à partir de i. Renvoie la valeur et l'index suivant. */
function parseChunk(w: string[], i: number): { value: number; next: number } | null {
  if (!isNumWord(w[i])) return null;
  if (w[i] === "zero") return { value: 0, next: i + 1 };
  let j = i;
  let total = 0;
  let cur = 0;
  let thousands = false;
  let any = false;
  while (j < w.length) {
    const x = w[j];
    const r = cur % 100;
    if (x === "et") {
      const n = w[j + 1];
      if (any && (n === "un" || n === "une" || n === "onze") && (r === 20 || r === 30 || r === 40 || r === 50 || r === 60)) {
        j++;
        continue;
      }
      break;
    }
    if (x === "zero" || !isNumWord(x)) break;
    if (x in UNITS) {
      const u = UNITS[x];
      if (r === 0 && cur % 10 === 0) cur += u;
      else if (r >= 20 && r <= 60 && r % 10 === 0) cur += u;
      else if (r === 80) cur += u;
      else if (r === 10 && u >= 7) cur += u;
      else break;
    } else if (x in TEENS) {
      const t = TEENS[x];
      if (r === 0) cur += t;
      else if (r === 60 || r === 80) cur += t;
      else break;
    } else if (x in TENS) {
      const t = TENS[x];
      // quatre-vingt(s)
      if (x.startsWith("vingt") && cur % 100 === 4) cur = cur - 4 + 80;
      else if (r === 0) cur += t;
      else break;
    } else if (x === "cent" || x === "cents") {
      if (cur > 0 && cur < 10) cur *= 100;
      else if (cur === 0) cur = 100;
      else break;
    } else if (x === "mille") {
      if (thousands) break;
      total = Math.max(cur, 1) * 1000;
      cur = 0;
      thousands = true;
    }
    any = true;
    j++;
  }
  if (!any) return null;
  return { value: total + cur, next: j };
}

/** Découpe le texte entendu en unités typées. */
function toUnits(text: string, kind: SpellKind): Unit[] {
  // « J. E. A. N. » → « J E A N » (point final d'un mot = ponctuation)
  const cleaned = text
    .replace(/\.(?=\s|$)/g, " ")
    // virgule et deux-points : séparateurs, sauf entre deux chiffres (15,5 · 07:30)
    .replace(/(?<!\d)[,:]|[,:](?!\d)/g, " ")
    .replace(/[;!?«»"“”()…]+/g, " ")
    .trim();
  if (!cleaned) return [];

  // 1) jetons bruts ; on sépare « J-E-A-N » et « trente-quatre »
  const raw: string[] = [];
  for (const tok of cleaned.split(/\s+/)) {
    if (!tok) continue;
    if (tok.includes("-") && !/^\d+(-\d+)+$/.test(tok)) {
      const parts = tok.split("-").filter(Boolean);
      const allSingle = parts.every((p) => p.length === 1);
      const allNum = allowNumberWords(kind) && parts.every((p) => isNumWord(norm(p)) || norm(p) === "et");
      if (allSingle || allNum) {
        raw.push(...parts);
        continue;
      }
    }
    raw.push(tok);
  }

  // 2) 7h30 → 7 h 30
  const toks: string[] = [];
  for (const tok of raw) {
    const m = /^(\d{1,2})h(\d{2})?$/i.exec(tok);
    if (m) {
      toks.push(m[1], "heures");
      if (m[2]) toks.push(m[2]);
    } else toks.push(tok);
  }

  const lower = toks.map((t) => t.toLowerCase());
  const n = toks.map((t) => norm(t));
  const units: Unit[] = [];
  const ambiguous: number[] = [];
  let forceCase: "upper" | "lower" | null = null;
  let i = 0;

  while (i < toks.length) {
    const tok = toks[i];
    const lw = lower[i];
    const nw = n[i];

    // modificateurs de casse
    if (nw === "majuscule" || nw === "capitale") { forceCase = "upper"; i++; continue; }
    if (nw === "minuscule") { forceCase = "lower"; i++; continue; }

    // symboles (expressions les plus longues d'abord : 3, 2 puis 1 mot)
    let matched = false;
    for (let len = 3; len >= 1 && !matched; len--) {
      if (i + len > toks.length) continue;
      const phrase = n.slice(i, i + len).join(" ").replace(/'/g, " ").replace(/\s+/g, " ");
      const sym = SYMBOLS.find(
        (s) => s.words === phrase && (s.kinds === "all" || s.kinds.includes(kind)),
      );
      if (sym) {
        units.push({ k: "sym", v: sym.v });
        i += len;
        matched = true;
      }
    }
    if (matched) continue;

    if (nw === "espace") { units.push({ k: "space" }); i++; continue; }

    // « i grec », « double vé » (deux mots)
    if (allowLetterNames(kind)) {
      const two = n.slice(i, i + 2).join("");
      if (two === "igrec") { units.push({ k: "char", v: "y" }); i += 2; continue; }
      if (two === "doublevee" || two === "doublev") { units.push({ k: "char", v: "w" }); i += 2; continue; }
    }

    // mois et heures (dates / heures)
    if (allowMonths(kind) && nw in MONTHS) { units.push({ k: "month", v: MONTHS[nw] }); i++; continue; }
    if (allowMonths(kind) && nw === "premier") { units.push({ k: "digits", v: "1" }); i++; continue; }
    if (kind === "time" && (nw === "heure" || nw === "heures" || nw === "h")) { units.push({ k: "hour" }); i++; continue; }

    // ordinaux : 1er, 2e, 4ème
    const ord = /^(\d+)(?:er|ere|e|eme)$/.exec(nw);
    if (ord) { units.push({ k: "digits", v: ord[1] }); i++; continue; }

    // nombres littéraux : 12, 07, 15,5, 12/12/2009, 07:30
    if (/^\d[\d.,/:-]*$/.test(tok)) { units.push({ k: "digits", v: tok }); i++; continue; }

    // mots-nombres : « trente-quatre », « deux mille vingt-six »
    if (allowNumberWords(kind) && isNumWord(nw)) {
      // les mots-nombres à partir de i (le tiret a déjà été séparé)
      const chunk = parseChunk(n, i);
      if (chunk) {
        units.push({ k: "digits", v: String(chunk.value) });
        i = chunk.next;
        continue;
      }
    }

    // lettre seule (« J », « e »)
    if (tok.length === 1 && /\p{L}/u.test(tok)) {
      const v = forceCase === "upper" ? tok.toUpperCase() : forceCase === "lower" ? tok.toLowerCase() : tok;
      forceCase = null;
      units.push({ k: "char", v: strip(v).length === 1 && kind !== "texte" ? strip(v) : v });
      i++;
      continue;
    }
    if (tok.length === 1 && /\d/.test(tok)) { units.push({ k: "digits", v: tok }); i++; continue; }

    // nom de lettre (« bé », « effe »…)
    if (allowLetterNames(kind)) {
      const l = LETTER_NAMES_ACCENT[lw] ?? LETTER_NAMES[nw];
      if (l) {
        units.push({ k: "char", v: forceCase === "upper" ? l.toUpperCase() : l });
        forceCase = null;
        i++;
        continue;
      }
      if (nw in AMBIGUOUS) {
        ambiguous.push(units.length);
        units.push({ k: "word", v: tok });
        i++;
        continue;
      }
    }

    units.push({ k: "word", v: tok });
    i++;
  }

  // 3) mots ambigus (« elle », « en »…) : lettre seulement au milieu d'une épellation
  const isSpelled = (u?: Unit) => !!u && (u.k === "char" || u.k === "digits");
  for (const idx of ambiguous) {
    if (isSpelled(units[idx - 1]) || isSpelled(units[idx + 1])) {
      const w = (units[idx] as { v: string }).v;
      units[idx] = { k: "char", v: AMBIGUOUS[norm(w)] };
    }
  }
  return units;
}

// ───────────────────────────────── Assemblage ────────────────────────────────

const unitText = (u: Unit): string =>
  u.k === "char" || u.k === "digits" || u.k === "word" || u.k === "sym" ? u.v : "";

const title = (w: string) =>
  w.toLowerCase().replace(/(^|[-'’])(\p{L})/gu, (_m, a: string, b: string) => a + b.toUpperCase());

/** Regroupe : une suite de lettres/chiffres épelés = un mot ; un mot entier = un mot. */
function toWords(units: Unit[]): string[] {
  const words: string[] = [];
  let cur = "";
  let run = false; // le dernier ajout était une unité épelée
  let join = false; // après un connecteur (-, ') : on continue le même mot
  const flush = () => {
    if (cur) words.push(cur);
    cur = "";
    run = false;
  };
  for (const u of units) {
    if (u.k === "space") { flush(); join = false; continue; }
    if (u.k === "sym" && CONNECTORS.has(u.v)) { cur += u.v; join = true; run = false; continue; }
    if (u.k === "char" || u.k === "digits") {
      if (cur && !run && !join) flush();
      cur += u.v;
      run = true;
      join = false;
      continue;
    }
    if (u.k === "word") {
      if (cur && !join) flush();
      cur += u.v;
      run = false;
      join = false;
      continue;
    }
  }
  flush();
  return words;
}

const joinAll = (units: Unit[]) => units.map(unitText).join("");

function pad(v: string | number, n = 2) {
  return String(v).replace(/\D/g, "").padStart(n, "0");
}

type Item = { t: "N"; v: string } | { t: "M"; v: number } | { t: "H" };

function toItems(units: Unit[]): Item[] {
  const items: Item[] = [];
  for (const u of units) {
    if (u.k === "digits") items.push({ t: "N", v: u.v });
    else if (u.k === "month") items.push({ t: "M", v: u.v });
    else if (u.k === "hour") items.push({ t: "H" });
  }
  return items;
}

function fmtDate(d: string, m: string | number, y: string): string {
  const yy = y.replace(/\D/g, "");
  const year = yy.length === 2 ? `20${yy}` : yy;
  return [pad(d), pad(m), year].filter(Boolean).join("/");
}

function parseDates(items: Item[]): string[] {
  const out: string[] = [];
  let i = 0;
  while (i < items.length) {
    const it = items[i];
    const next = items[i + 1];
    if (it.t === "N" && next?.t === "M") {
      const y = items[i + 2]?.t === "N" ? (items[i + 2] as { v: string }).v : "";
      out.push(fmtDate(it.v, next.v, y));
      i += y ? 3 : 2;
    } else if (it.t === "N" && /[./-]/.test(it.v)) {
      const p = it.v.split(/[./-]/).filter(Boolean);
      if (p.length >= 3) out.push(fmtDate(p[0], p[1], p[2]));
      else if (p.length === 2) out.push(fmtDate(p[0], p[1], ""));
      i++;
    } else if (it.t === "N") {
      let buf = "";
      let j = i;
      while (j < items.length && buf.length < 8) {
        const x = items[j];
        if (x.t !== "N" || /[./-]/.test(x.v)) break;
        buf += x.v.replace(/\D/g, "");
        j++;
      }
      if (buf.length >= 8) out.push(fmtDate(buf.slice(0, 2), buf.slice(2, 4), buf.slice(4, 8)));
      else if (buf.length === 6) out.push(fmtDate(buf.slice(0, 2), buf.slice(2, 4), buf.slice(4, 6)));
      i = Math.max(j, i + 1);
    } else i++;
  }
  return out;
}

function parseTime(items: Item[]): string {
  const first = items[0];
  if (!first || first.t !== "N") return "";
  // 07:30 / 07.30 littéral
  if (/[:.]/.test(first.v)) {
    const [h, m = "0"] = first.v.split(/[:.]/);
    return `${pad(h)}:${pad(m)}`;
  }
  if (items[1]?.t === "H") {
    const m = items[2]?.t === "N" ? (items[2] as { v: string }).v : "0";
    return `${pad(first.v)}:${pad(m)}`;
  }
  const digits = items.filter((x): x is { t: "N"; v: string } => x.t === "N").map((x) => x.v.replace(/\D/g, "")).join("");
  if (digits.length === 3) return `0${digits[0]}:${digits.slice(1)}`;
  if (digits.length >= 4) return `${digits.slice(0, 2)}:${digits.slice(2, 4)}`;
  if (digits.length > 0) return `${pad(digits)}:00`;
  return "";
}

/**
 * Convertit le texte entendu en valeur de champ selon `kind`.
 * Renvoie "" si rien d'exploitable n'a été reconnu.
 */
export function parseSpelled(text: string, kind: SpellKind): string {
  const units = toUnits(text, kind);
  if (!units.length) return "";

  switch (kind) {
    case "nom":
      return toWords(units).map(title).join(" ");
    case "nom-maj":
      return toWords(units)
        .map((w, i) => (i === 0 ? w.toUpperCase() : title(w)))
        .join(" ");
    case "texte":
      return toWords(units).join(" ");
    case "code":
      return strip(joinAll(units)).toUpperCase().replace(/\s+/g, "");
    case "email": {
      const s = strip(joinAll(units)).toLowerCase().replace(/\s+/g, "");
      return s;
    }
    case "phone": {
      let d = joinAll(units).replace(/\D/g, "");
      // +261 34 12 345 67 → 034 12 345 67
      if (d.startsWith("261") && d.length === 12) d = `0${d.slice(3)}`;
      return d.slice(0, 10);
    }
    case "number": {
      const s = units
        .filter((u) => u.k === "digits" || (u.k === "sym" && u.v === "."))
        .map((u) => unitText(u).replace(/,/g, "."))
        .join("")
        .replace(/\s+/g, "");
      const m = /^\d+(?:\.\d+)?/.exec(s.replace(/\.{2,}/g, "."));
      return m ? m[0] : "";
    }
    case "date":
      return parseDates(toItems(units))[0] ?? "";
    case "date-iso": {
      const d = parseDates(toItems(units))[0];
      if (!d) return "";
      const [dd, mm, yyyy] = d.split("/");
      return dd && mm && yyyy?.length === 4 ? `${yyyy}-${mm}-${dd}` : "";
    }
    case "date-range": {
      const ds = parseDates(toItems(units));
      return ds.length >= 2 ? `${ds[0]} – ${ds[1]}` : (ds[0] ?? "");
    }
    case "time":
      return parseTime(toItems(units));
  }
}
