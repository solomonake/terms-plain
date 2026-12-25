import { beforeEach, describe, expect, it, vi } from "vitest";

// The Gemini SDK is replaced, so no request can reach the real API.
const { generateContent } = vi.hoisted(() => ({ generateContent: vi.fn() }));

vi.mock("@google/genai", () => ({
  GoogleGenAI: class {
    models = { generateContent };
  },
}));

import {
  generateAnalyzeSummary,
  generateExplainClause,
  generateLeaseQa,
  NOT_FOUND_ANSWER,
} from "./gemini";

const reply = (payload: unknown) =>
  generateContent.mockResolvedValueOnce({ text: JSON.stringify(payload) });

beforeEach(() => {
  vi.stubEnv("GEMINI_API_KEY", "fake-key-for-tests");
  generateContent.mockReset();
  vi.spyOn(console, "log").mockImplementation(() => {});
});

describe("generateExplainClause", () => {
  it("returns the AI answer about a parking clause without renewal terms", async () => {
    const answer = {
      explanation: "Your parking spot is number 12.",
      keyPoints: ["You have spot 12."],
      questionsToAsk: ["Is the spot covered?"],
    };
    reply(answer);

    const result = await generateExplainClause({
      clause: "The parking spot is number 12.",
    });

    expect(result).toEqual(answer);
  });

  it("does not tell the AI which terms the clause contains", async () => {
    reply({ explanation: "Pets are allowed.", keyPoints: ["Pets."], questionsToAsk: [] });

    await generateExplainClause({ clause: "Pets are allowed." });

    const prompt = generateContent.mock.calls[0][0].contents[0].parts[0].text;
    expect(prompt).not.toMatch(/60|12[ -]month|written notice/i);
  });

  it("fails when the AI gives no explanation", async () => {
    reply({ keyPoints: ["Something."], questionsToAsk: [] });

    await expect(
      generateExplainClause({ clause: "Quiet hours start at 10." })
    ).rejects.toThrow("no explanation");
  });
});

describe("generateAnalyzeSummary", () => {
  it("fails when the AI gives no bullets", async () => {
    reply({ summaryBullets: [] });

    await expect(
      generateAnalyzeSummary({ text: "Sample lease A.", flags: [] })
    ).rejects.toThrow("no summary");
  });
});

describe("generateLeaseQa", () => {
  const text =
    "Rent is $1,000 per month.\nAn early termination fee of two months\nrent applies. Tenant\u2019s pets are allowed.";

  it("keeps quotes that are in the lease, across line breaks and quote marks", async () => {
    reply({
      answer: "Yes, for a fee.",
      confidence: "high",
      basedOn: ["early termination fee of two months rent applies", "\"Tenant's pets are allowed.\""],
    });

    const result = await generateLeaseQa({ question: "Can I leave early?", text });

    // A matching quote does not prove the answer, so the AI's "high" is not shown.
    expect(result.confidence).toBe("medium");
    // The lease is short, so both quotes are shown inside the same text.
    expect(result.basedOn).toHaveLength(1);
    expect(result.basedOn[0]).toContain("early termination fee of two months rent applies.");
    expect(result.basedOn[0]).toContain("Tenant\u2019s pets are allowed.");
  });

  it("drops a quote that is not in the lease", async () => {
    reply({
      answer: "Rent is $1,000.",
      confidence: "high",
      basedOn: ["Rent is $1,000 per month.", "Rent is due on the first."],
    });

    const result = await generateLeaseQa({ question: "How much is rent?", text });

    expect(result.basedOn).toHaveLength(1);
    expect(result.basedOn[0]).toContain("Rent is $1,000 per month.");
    expect(result.basedOn[0]).not.toContain("Rent is due on the first.");
  });

  it("does not show an answer when no quote is in the lease", async () => {
    reply({
      answer: "You must pay a deposit.",
      confidence: "high",
      basedOn: ["A deposit of $500 is required."],
    });

    const result = await generateLeaseQa({ question: "Is there a deposit?", text });

    expect(result).toEqual({
      answer: NOT_FOUND_ANSWER,
      confidence: "low",
      basedOn: [],
    });
  });

  it.each(["the", "Rent", "Rent is", "ent is $1,000 per month"])(
    "does not accept %j as a source",
    async (source) => {
      reply({ answer: "You can leave any time for free.", confidence: "high", basedOn: [source] });

      const result = await generateLeaseQa({ question: `Can I leave? ${source}`, text });

      expect(result).toEqual({ answer: NOT_FOUND_ANSWER, confidence: "low", basedOn: [] });
    }
  );

  it("accepts a real quote typed with a different dash", async () => {
    reply({ answer: "9 to 5.", confidence: "high", basedOn: ["Office hours are 9-5 daily"] });

    const result = await generateLeaseQa({
      question: "When is the office open?",
      text: "Office hours are 9\u20135 daily.",
    });

    expect(result.basedOn).toEqual(["Office hours are 9\u20135 daily."]);
  });

  it("shows the text around it, so a quote cannot leave out a \"not\"", async () => {
    reply({ answer: "Yes.", confidence: "high", basedOn: ["leave before the end of the lease term"] });

    const lease = "Rent is due monthly. Tenant must not leave before the end of the lease term. Pets are fine.";
    const result = await generateLeaseQa({ question: "Can I go early?", text: lease });

    expect(result.basedOn).toEqual([lease]);
  });

  it.each([
    "Tenant shall not, except under Sec. 4 below, leave before the end of the lease term.",
    "Under no circumstances may the tenant: 1. Leave before the end of the lease term 2. Sublet.",
  ])("keeps the words before the quote when a full stop is not a sentence end: %s", async (text) => {
    reply({ answer: "Yes.", confidence: "high", basedOn: ["leave before the end of the lease term"] });

    const result = await generateLeaseQa({ question: "May I go?", text });

    expect(result.basedOn).toEqual([text]);
  });

  it("accepts a real quote longer than 120 characters", async () => {
    const long =
      "The tenant shall give the landlord written notice of any intention to end this agreement at least thirty days before the final day of the month in question";
    reply({ answer: "Thirty days.", confidence: "medium", basedOn: [long] });

    const result = await generateLeaseQa({ question: "How much notice?", text: `${long}. Rent is due.` });

    expect(result.basedOn).toEqual([`${long}. Rent is due.`]);
  });

  it("shows only the nearby text in a long lease", async () => {
    reply({ answer: "Yes.", confidence: "medium", basedOn: ["cats are allowed inside the home"] });

    const filler = "and so on ".repeat(100);
    const result = await generateLeaseQa({
      question: "Are cats fine?",
      text: `${filler}cats are allowed inside the home ${filler}`,
    });

    expect(result.basedOn[0]).toContain("cats are allowed inside the home");
    expect(result.basedOn[0].length).toBeLessThan(400);
    expect(result.basedOn[0]).toMatch(/^\u2026(and|so|on) .* (and|so|on)\u2026$/);
  });

  it.each(["Security deposit: $500.", "Rent: $1,200/month"])("accepts the short quote %j", async (quote) => {
    reply({ answer: "See the lease.", confidence: "medium", basedOn: [quote] });

    const result = await generateLeaseQa({
      question: `Short ${quote}`,
      text: "Security deposit: $500. Rent: $1,200/month",
    });

    expect(result.basedOn).toEqual(["Security deposit: $500. Rent: $1,200/month"]);
  });

  it("does not raise the AI's confidence on questions about leaving early", async () => {
    reply({
      answer: "Not specified in the text provided.",
      confidence: "low",
      basedOn: [],
    });

    const result = await generateLeaseQa({
      question: "Can I leave early for a new job?",
      text,
    });

    expect(result.confidence).toBe("low");
    expect(result.basedOn).toEqual([]);
  });

  it("fails when the AI gives no answer", async () => {
    reply({ confidence: "high", basedOn: [] });

    await expect(
      generateLeaseQa({ question: "Who pays for water?", text })
    ).rejects.toThrow("no answer");
  });
});
