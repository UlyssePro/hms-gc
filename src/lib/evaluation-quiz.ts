export type EvaluationChoice = {
  texte: string;
  estCorrecte: boolean;
};

export function parseEvaluationChoices(raw: unknown): EvaluationChoice[] {
  let value = raw;
  if (typeof value === "string") {
    try {
      value = JSON.parse(value);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(value)) return [];

  return value.map((choice) => {
    if (typeof choice === "string") {
      return { texte: choice, estCorrecte: false };
    }
    if (typeof choice !== "object" || choice === null) {
      return { texte: String(choice ?? ""), estCorrecte: false };
    }
    const item = choice as Record<string, unknown>;
    return {
      texte: typeof item.texte === "string" ? item.texte : "",
      estCorrecte: item.estCorrecte === true,
    };
  });
}
