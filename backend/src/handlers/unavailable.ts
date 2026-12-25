import type { Response } from "express";

// Say there is no result. Never fill the gap with example lease terms: a
// renter could read them as terms of their own lease.
export function answerUnavailable(res: Response, route: string, err: unknown) {
  console.warn(`${route}: no AI result, answering 503.`, err);
  return res.status(503).json({
    error:
      "We could not read your lease right now, so there is no result to show. Please try again in a few minutes.",
  });
}
