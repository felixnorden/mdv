import { Option, Result, Schema } from "effect";

/**
 * JSON text for a value already in hand, encoded by a `Schema` rather than by
 * the `JSON` global. {@link jsonTextOf} matches `JSON.stringify(value)` and
 * {@link jsonTextPrettyOf} matches `JSON.stringify(value, null, 2)`, so a value
 * that cannot be encoded arrives as `undefined` instead of as `"undefined"`.
 */
const encodeCompact = Schema.encodeOption(Schema.fromJsonString(Schema.Unknown));

const encodePretty = Schema.encodeOption(Schema.fromJsonString(Schema.Unknown, { space: 2 }));

/**
 * The JSON text of `value`, as `JSON.stringify(value)` writes it.
 *
 * Every caller embeds the text in generated code or names a value in a
 * rejection message, so none parses and none waits: the encoded value is
 * synchronous by construction.
 */
export const jsonTextOf = (value: unknown): string | undefined =>
  Option.getOrUndefined(encodeCompact(value));

/** The JSON text of `value`, as `JSON.stringify(value, null, 2)` writes it. */
export const jsonTextPrettyOf = (value: unknown): string | undefined =>
  Option.getOrUndefined(encodePretty(value));

const decodeValue = Schema.decodeResult(Schema.fromJsonString(Schema.Unknown));

/**
 * The value a JSON text carries, as `JSON.parse(text)` reads it.
 *
 * A malformed text is a defect in the caller's fixture, so it throws the
 * schema's own error rather than returning `undefined`: a silent `undefined`
 * would pass the assertion that follows it. Only a test parses here, so this is
 * the inverse {@link jsonTextOf} needs to prove a round trip; production code
 * decodes with the schema its value has.
 */
export const jsonValueOf = (text: string): unknown => Result.getOrThrow(decodeValue(text));
