/** Join the class names that are present; the one helper every primitive uses. */
export const cx = (...parts: ReadonlyArray<string | false | null | undefined>): string =>
  parts.filter((part): part is string => typeof part === "string" && part.length > 0).join(" ");
