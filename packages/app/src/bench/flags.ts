import { Array as Arr, Option, Result, Schema, String as Str } from "effect";

import type { FixtureFamily } from "./collectors.ts";

/** A `--name=value` reader over the argument vector; a bare flag is read from the vector. */
export type Flags = (name: string) => string | undefined;

export const flagsOf =
  (argv: readonly string[]): Flags =>
  (name) =>
    argv.find((argument) => Str.startsWith(argument, `--${name}=`))?.slice(name.length + 3);

/** What `measure:arms` reads from its argument vector. */
export type MeasureOptions = {
  readonly fixtures: readonly FixtureFamily[];
  readonly iterations: number | null;
  readonly build: boolean;
  readonly settleMs: number;
};

/** A whole number of at least `minimum`, or the refusal that names the flag. */
const wholeNumber = (flag: string, raw: string, minimum: number): Result.Result<number, string> => {
  // `FiniteFromString` reads `""` as `0`, the way `Number("")` does, so the
  // empty value is refused here: a dropped number is a typo, not a zero.
  if (raw === "") return Result.fail(`--${flag} needs a value`);
  const decoded = Schema.decodeOption(
    Schema.FiniteFromString.check(Schema.isInt(), Schema.isGreaterThanOrEqualTo(minimum)),
  )(raw);
  return Option.match(decoded, {
    onNone: () => Result.fail(`--${flag}=${raw} is not a whole number of at least ${minimum}`),
    onSome: (value) => Result.succeed(value),
  });
};

/** The same reading for a flag whose absence has a meaning of its own. */
const optionalWholeNumber = (
  flags: Flags,
  flag: string,
  minimum: number,
): Result.Result<number | null, string> => {
  const raw = flags(flag);
  return raw === undefined ? Result.succeed(null) : wholeNumber(flag, raw, minimum);
};

/** The families named, in the order given; a name no fixture answers to refuses the run. */
const chosenFamilies = (
  chosen: string,
  families: readonly FixtureFamily[],
): Result.Result<readonly FixtureFamily[], string> =>
  Result.all(
    Arr.map(Str.split(chosen, ","), (name) =>
      Option.match(
        Arr.findFirst(families, (family) => family === name),
        {
          onSome: (family) => Result.succeed<FixtureFamily>(family),
          onNone: () => Result.fail(`--fixtures=${name} is not one of ${Arr.join(families, ", ")}`),
        },
      ),
    ),
  );

/**
 * The bench flags: `--fixtures=` narrows the families, `--iterations=` bounds the
 * windows per condition and repeat, `--settle=` waits between them, and
 * `--no-build` reuses the built client. A value the schema cannot read refuses
 * the run, because a bench read on `NaN` measures nothing and still writes a
 * record. `--iterations=0` stays legal: it asks for the capture and warmup
 * windows alone.
 */
export const measureOptionsOf = (
  argv: readonly string[],
  families: readonly FixtureFamily[],
): Result.Result<MeasureOptions, string> =>
  Result.gen(function* () {
    const flags = flagsOf(argv);
    const named = flags("fixtures");
    // One refusal at a time, and the fields are read in the order the object
    // lists them, so the message answers the argument that comes first here.
    const fixtures = named === undefined ? families : yield* chosenFamilies(named, families);
    const iterations = yield* optionalWholeNumber(flags, "iterations", 0);
    const settleMs = yield* wholeNumber("settle", flags("settle") ?? "150", 0);
    return { fixtures, iterations, build: !argv.includes("--no-build"), settleMs };
  });
