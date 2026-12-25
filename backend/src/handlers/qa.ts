import { Request, Response } from "express";
import { QaResponse } from "../types";
import { isEmpty } from "../utils/validation";
import { safeTrim } from "../utils/safeTrim";
import { generateLeaseQa } from "../ai/gemini";
import { answerUnavailable } from "./unavailable";

const MAX_QUESTION_CHARS = 500;
const MAX_LEASE_CHARS = 20000;

export async function qaHandler(req: Request, res: Response) {
  const { question, text } = req.body ?? {};

  if (isEmpty(question)) {
    return res.status(400).json({ error: "Question is required." });
  }

  if (isEmpty(text)) {
    return res.status(400).json({ error: "Lease text is required." });
  }

  const trimmedQuestion = safeTrim(question, MAX_QUESTION_CHARS);
  const trimmedText = safeTrim(text, MAX_LEASE_CHARS);

  let response: QaResponse;
  try {
    response = await generateLeaseQa({
      question: trimmedQuestion,
      text: trimmedText,
    });
  } catch (err) {
    return answerUnavailable(res, "/qa", err);
  }

  return res.status(200).json(response);
}
