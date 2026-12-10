/**
 * One retry policy for the page's transport, so a test reads the same curve the
 * page does. Nothing here touches a socket: the transport owns the connection.
 */
export const RETRY_INITIAL_MS = 250;
export const RETRY_CAP_MS = 5_000;
/** ±10 % of the computed delay. */
export const RETRY_JITTER = 0.2;

/** Attempt 0 is the first retry. Pure: the schedule is a function, not state. */
export const retryDelay = (attempt: number, random: number): number => {
  const base = Math.min(RETRY_INITIAL_MS * 2 ** attempt, RETRY_CAP_MS);
  return Math.round(base * (1 - RETRY_JITTER / 2 + random * RETRY_JITTER));
};
