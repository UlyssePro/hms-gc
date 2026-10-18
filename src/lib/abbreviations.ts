const VOWELS = new Set(["A", "E", "I", "O", "U", "Y"]);

function normalizeLetters(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toUpperCase();
}

export function computeAbbreviations(
  names: string[],
): Map<string, string> {
  const groups = new Map<string, string[]>();
  for (const name of names) {
    const key = normalizeLetters(name.slice(0, 2));
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(name);
  }
  const result = new Map<string, string>();
  for (const [base, group] of groups) {
    if (group.length === 1) {
      result.set(group[0], base);
      continue;
    }
    const used = new Set<string>();
    const sorted = [...group].sort((a, b) => a.length - b.length);
    for (const name of sorted) {
      let candidate = base;
      let i = 2;
      while (used.has(candidate) && i < name.length) {
        const ch = normalizeLetters(name[i]);
        if (ch && !VOWELS.has(ch)) {
          candidate += ch;
        }
        i++;
      }
      used.add(candidate);
      result.set(name, candidate);
    }
  }
  return result;
}
