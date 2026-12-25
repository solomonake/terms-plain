import { GoogleGenAI } from "@google/genai";
import type { Flag } from "../types";
import { parsePossiblyFencedJson } from "./parseJson";
import { getCache, makeKey, setCache } from "../utils/cache";

type AnalyzeSummaryArgs = {
  text: string;
  flags: Flag[];
};

type ExplainClauseArgs = {
  clause: string;
};

type LeaseQaArgs = {
  question: string;
  text: string;
};

type Confidence = "low" | "medium" | "high";

const asConfidence = (value: unknown): Confidence =>
  value === "low" || value === "medium" || value === "high" ? value : "low";

let cachedClient: GoogleGenAI | null = null;

export function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error("Missing GEMINI_API_KEY");
  }
  if (!cachedClient) {
    cachedClient = new GoogleGenAI({ apiKey });
  }
  return cachedClient;
}

const summarySchema = {
  type: "object",
  properties: {
    summaryBullets: {
      type: "array",
      items: { type: "string" },
      minItems: 1,
      maxItems: 6,
    },
  },
  required: ["summaryBullets"],
  additionalProperties: false,
} as const;

const explainSchema = {
  type: "object",
  properties: {
    explanation: { type: "string" },
    keyPoints: {
      type: "array",
      items: { type: "string" },
      minItems: 1,
      maxItems: 6,
    },
    questionsToAsk: {
      type: "array",
      items: { type: "string" },
      maxItems: 6,
    },
  },
  required: ["explanation", "keyPoints", "questionsToAsk"],
  additionalProperties: false,
} as const;

const qaSchema = {
  type: "object",
  properties: {
    answer: { type: "string" },
    confidence: { type: "string", enum: ["low", "medium", "high"] },
    basedOn: {
      type: "array",
      items: { type: "string" },
      maxItems: 5,
    },
  },
  required: ["answer", "confidence", "basedOn"],
  additionalProperties: false,
} as const;

const buildUserPrompt = (text: string, flags: Flag[]) => {
  const flagLines = flags.length
    ? flags
        .map(
          (flag) =>
            `- ${flag.id} | ${flag.label} | ${flag.severity} | ${flag.whyItMatters}`
        )
        .join("\n")
    : "- None";

  return `You are Termsplain, a renter-friendly lease explainer.
You are not a lawyer and you do not give legal advice.
Only use the provided lease text.
If something is not specified in the text, say: "Not specified in the text provided."

LEASE TEXT:
${text}

DETECTED FLAGS:
${flagLines}

TASK:
Generate up to 6 short summary bullets (max 140 chars each) explaining the most important points for a renter.
Return JSON only.`;
};

const buildExplainPrompt = (clause: string) => {
  return `You are Termsplain, a renter-friendly lease explainer.
You are not a lawyer and you do not give legal advice.
Only use the provided clause text.
If something is not specified in the text, say: "Not specified in the text provided."
Do not mention AI or tools.
keyPoints: up to 6 short points that the clause itself states. Do not add terms it does not state.
questionsToAsk: up to 6 practical questions a renter could ask the landlord about this clause.

CLAUSE:
${clause}

TASK:
Explain the clause in plain English for a renter. Provide key points and questions to ask.
Return JSON only.`;
};

const buildQaPrompt = (question: string, text: string) => {
  return `You are Termsplain, a renter-friendly lease explainer.
You are not a lawyer and you do not give legal advice.
Only use the provided lease text.
If something is not specified in the text, say: "Not specified in the text provided."
Do not mention AI or tools.
Answer using ONLY the provided lease text.
If the lease text explicitly answers the question, confidence MUST be "high".
If partially answered, "medium".
If not answered, answer must be "Not specified in the text provided." and confidence "low".
basedOn MUST contain 1-3 snippets copied word for word from the lease text (at least 4 words, at most 120 characters each).
If not answered, basedOn MUST be an empty list.

LEASE TEXT:
${text}

QUESTION:
${question}

TASK:
Answer the question using only the lease text. Provide confidence and short supporting snippets.
Return JSON only.`;
};

const getResponseText = (response: unknown) => {
  const raw =
    (response as { text?: string | (() => string) }).text ??
    (response as { text?: () => string }).text?.() ??
    (response as any)?.candidates?.[0]?.content?.parts?.[0]?.text ??
    "";

  if (!raw) {
    throw new Error("Empty response from Gemini");
  }

  return raw;
};

const asTextList = (value: unknown, maxChars: number): string[] =>
  (Array.isArray(value) ? value : [])
    .map((item) => (typeof item === "string" ? item.trim() : ""))
    .filter(Boolean)
    .map((item) => (item.length > maxChars ? item.slice(0, maxChars).trim() : item));

const oneLine = (value: string) => value.replace(/\s+/g, " ").trim();

// Ignores case, quote style and dash style. Never changes the length, so a
// position in the result is the same position in the original.
const forComparison = (value: string) =>
  Array.from(value, (char) => {
    const lower = char.toLowerCase();
    return lower.length === char.length ? lower : char;
  })
    .join("")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/[\u2010-\u2015\u2212]/g, "-");

// "the" or "Rent" is in every lease, so a source that short proves nothing.
// "Security deposit: $500" is short too, but it has a number.
const isTooShort = (quote: string) =>
  quote.split(" ").length < (/\d/.test(quote) ? 2 : 4);

const CONTEXT_CHARS = 150;

/**
 * Finds a quote in the lease and returns the lease's own words: the whole
 * sentence, because a quote can leave out the "not" before it. A very long
 * sentence is cut around the quote. Returns null if the quote is not there.
 */
const makeQuoteFinder = (text: string) => {
  const lease = oneLine(text);
  const source = forComparison(lease);
  return (quote: string): string | null => {
    const wanted = forComparison(oneLine(quote)).replace(/^[\s"'.\u2026]+|[\s"'.\u2026]+$/g, "");
    if (isTooShort(wanted)) return null;
    // Whole words only: "able to leave" is not a quote from "unable to leave".
    let at = source.indexOf(wanted);
    const isInsideWord = () =>
      /[\p{L}\p{N}]/u.test((source[at - 1] ?? "") + (source[at + wanted.length] ?? ""));
    while (at !== -1 && isInsideWord()) at = source.indexOf(wanted, at + 1);
    if (at === -1) return null;

    const quoteEnd = at + wanted.length;
    const lastStop = Math.max(...[". ", "! ", "? "].map((mark) => lease.slice(0, at).lastIndexOf(mark)));
    const start = lastStop === -1 ? 0 : lastStop + 2;
    const stop = lease.slice(quoteEnd).search(/[.!?](\s|$)/);
    const end = stop === -1 ? lease.length : quoteEnd + stop + 1;

    const from = Math.max(start, at - CONTEXT_CHARS);
    const to = Math.min(end, quoteEnd + CONTEXT_CHARS);
    return `${from > start ? "\u2026" : ""}${lease.slice(from, to).trim()}${to < end ? "\u2026" : ""}`;
  };
};

export async function generateAnalyzeSummary(
  args: AnalyzeSummaryArgs
): Promise<string[]> {
  const client = getGeminiClient();
  const cacheKey = makeKey([
    "generateAnalyzeSummary",
    "gemini-2.5-flash",
    args.text.trim(),
    JSON.stringify(args.flags),
  ]);
  const cached = getCache<string[]>(cacheKey);
  if (cached) {
    console.log("Gemini cache hit:", "generateAnalyzeSummary");
    return cached;
  }

  const response = await client.models.generateContent({
    model: "gemini-2.5-flash",
    contents: [
      {
        role: "user",
        parts: [{ text: buildUserPrompt(args.text, args.flags) }],
      },
    ],
    config: {
      responseMimeType: "application/json",
      responseSchema: summarySchema,
    },
  });

  const raw = getResponseText(response);

  const parsed = parsePossiblyFencedJson(raw) as { summaryBullets?: unknown };
  const finalBullets = asTextList(parsed.summaryBullets, 140).slice(0, 6);
  if (finalBullets.length === 0) {
    throw new Error("Gemini returned no summary");
  }

  setCache(cacheKey, finalBullets);
  return finalBullets;
}

export async function generateExplainClause(
  args: ExplainClauseArgs
): Promise<{ explanation: string; keyPoints: string[]; questionsToAsk: string[] }> {
  const client = getGeminiClient();
  const cacheKey = makeKey([
    "generateExplainClause",
    "gemini-2.5-flash",
    args.clause.trim(),
  ]);
  const cached = getCache<{
    explanation: string;
    keyPoints: string[];
    questionsToAsk: string[];
  }>(cacheKey);
  if (cached) {
    console.log("Gemini cache hit:", "generateExplainClause");
    return cached;
  }

  const response = await client.models.generateContent({
    model: "gemini-2.5-flash",
    contents: [
      {
        role: "user",
        parts: [{ text: buildExplainPrompt(args.clause) }],
      },
    ],
    config: {
      responseMimeType: "application/json",
      responseSchema: explainSchema,
    },
  });

  const raw = getResponseText(response);
  const parsed = parsePossiblyFencedJson(raw) as {
    explanation?: unknown;
    keyPoints?: unknown;
    questionsToAsk?: unknown;
  };

  const explanation =
    typeof parsed.explanation === "string" ? parsed.explanation.trim() : "";
  if (!explanation) {
    throw new Error("Gemini returned no explanation");
  }

  const normalized = {
    explanation: explanation.slice(0, 700).trim(),
    keyPoints: asTextList(parsed.keyPoints, 120).slice(0, 6),
    questionsToAsk: asTextList(parsed.questionsToAsk, 120).slice(0, 6),
  };

  setCache(cacheKey, normalized);
  return normalized;
}

export const NOT_FOUND_ANSWER =
  "We could not find an answer to this in the text you pasted.";

export async function generateLeaseQa(
  args: LeaseQaArgs
): Promise<{ answer: string; confidence: "low" | "medium" | "high"; basedOn: string[] }> {
  const client = getGeminiClient();
  const cacheKey = makeKey([
    "generateLeaseQa",
    "gemini-2.5-flash",
    args.question.trim(),
    args.text.trim(),
  ]);
  const cached = getCache<{
    answer: string;
    confidence: "low" | "medium" | "high";
    basedOn: string[];
  }>(cacheKey);
  if (cached) {
    console.log("Gemini cache hit:", "generateLeaseQa");
    return cached;
  }

  const response = await client.models.generateContent({
    model: "gemini-2.5-flash",
    contents: [
      {
        role: "user",
        parts: [{ text: buildQaPrompt(args.question, args.text) }],
      },
    ],
    config: {
      responseMimeType: "application/json",
      responseSchema: qaSchema,
    },
  });

  const raw = getResponseText(response);
  const parsed = parsePossiblyFencedJson(raw) as {
    answer?: unknown;
    confidence?: unknown;
    basedOn?: unknown;
  };

  const answer = typeof parsed.answer === "string" ? parsed.answer.trim() : "";
  if (!answer) {
    throw new Error("Gemini returned no answer");
  }

  // A source is shown to the renter as a quote from their lease, so it has to
  // be one. An answer with no real quote behind it is a guess: do not show it.
  const found = asTextList(parsed.basedOn, 600)
    .map(makeQuoteFinder(args.text))
    .filter((sentence): sentence is string => sentence !== null);
  const basedOn = [...new Set(found)].slice(0, 5);

  // A matching quote does not prove the answer, so the AI's "high" is not shown.
  const confidence = asConfidence(parsed.confidence);

  const finalResponse = {
    answer: basedOn.length > 0 ? answer.slice(0, 900).trim() : NOT_FOUND_ANSWER,
    confidence: basedOn.length === 0 ? ("low" as const) : confidence === "high" ? ("medium" as const) : confidence,
    basedOn,
  };
  setCache(cacheKey, finalResponse);
  return finalResponse;
}
