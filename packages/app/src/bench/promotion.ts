// The only place the three inputs meet. Nothing downstream can override the
// idiom veto, because nothing else produces a promotion outcome.
export type RubricScore = {
  readonly slice: number;
  readonly hard: { readonly purity: number; readonly commands: number };
};

export type PromotionInput = {
  readonly runtime: "win" | "loss" | "inconclusive" | "not-comparable";
  readonly rubrics: readonly RubricScore[];
  readonly bundle: "ok" | "fail";
};

export type Promotion =
  | { readonly promotion: "promote" }
  | {
      readonly promotion: "blocked-by-idiom";
      readonly detail: string;
      readonly escalateToDesign: boolean;
    }
  | { readonly promotion: "blocked-by-bundle"; readonly detail: string }
  | { readonly promotion: "react-stands"; readonly detail: string };

export const dimensions = ["purity", "commands"] as const;

export const promote = (input: PromotionInput): Promotion => {
  if (input.runtime !== "win") {
    return {
      promotion: "react-stands",
      detail:
        input.runtime === "inconclusive"
          ? "the runtime verdict is inconclusive, so React stands and nothing re-runs"
          : `the runtime verdict is ${input.runtime}, so React stands`,
    };
  }
  if (input.bundle === "fail") {
    return { promotion: "blocked-by-bundle", detail: "the ported entry exceeds the bundle guard" };
  }

  const zeroes = input.rubrics.flatMap((rubric) =>
    dimensions
      .filter((dimension) => rubric.hard[dimension] === 0)
      .map((dimension) => ({ slice: rubric.slice, dimension })),
  );
  if (zeroes.length === 0) return { promotion: "promote" };

  const first = zeroes[0]!;
  const repeated = zeroes.some(
    (zero) => zero.dimension === first.dimension && zero.slice !== first.slice,
  );
  return {
    promotion: "blocked-by-idiom",
    detail:
      `slice ${String(first.slice)} hard dimension ${first.dimension === "purity" ? "1" : "2"} = 0` +
      (repeated ? ", and the same dimension is 0 on another slice" : ""),
    escalateToDesign: repeated,
  };
};
