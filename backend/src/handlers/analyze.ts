import { Request, Response } from "express";
import { AnalyzeResponse } from "../types";
import { isEmpty } from "../utils/validation";
import { safeTrim } from "../utils/safeTrim";
import { detectFlags } from "../detectFlags";
import { generateAnalyzeSummary } from "../ai/gemini";
import { answerUnavailable } from "./unavailable";

const MAX_LEASE_CHARS = 20000;

export async function analyzeHandler(req: Request, res: Response) {
  const { text } = req.body ?? {};

  if (isEmpty(text)) {
    return res.status(400).json({ error: "Lease text is required." });
  }

  const trimmedText = safeTrim(text, MAX_LEASE_CHARS);

  const flags = detectFlags(trimmedText);

  let summaryBullets: string[];
  try {
    summaryBullets = await generateAnalyzeSummary({
      text: trimmedText,
      flags,
    });
    console.log("Gemini summary OK (bullets):", summaryBullets.length);
  } catch (err) {
    return answerUnavailable(res, "/analyze", err);
  }

  const response: AnalyzeResponse = {
    summaryBullets,
    flags,
  };

  return res.status(200).json(response);
}
