import { Request, Response } from "express";
import { ExplainResponse } from "../types";
import { isEmpty } from "../utils/validation";
import { safeTrim } from "../utils/safeTrim";
import { generateExplainClause } from "../ai/gemini";
import { answerUnavailable } from "./unavailable";

const MAX_CLAUSE_CHARS = 8000;

export async function explainHandler(req: Request, res: Response) {
  const { clause } = req.body ?? {};

  if (isEmpty(clause)) {
    return res.status(400).json({ error: "Clause text is required." });
  }

  const trimmedClause = safeTrim(clause, MAX_CLAUSE_CHARS);

  let response: ExplainResponse;
  try {
    response = await generateExplainClause({ clause: trimmedClause });
  } catch (err) {
    return answerUnavailable(res, "/explain", err);
  }

  return res.status(200).json(response);
}
