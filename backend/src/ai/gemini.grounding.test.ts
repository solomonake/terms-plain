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

    expect(result.confidence).toBe("high");
    expect(result.basedOn).toHaveLength(2);
  });

  it("drops a quote that is not in the lease", async () => {
    reply({
      answer: "Rent is $1,000.",
      confidence: "high",
      basedOn: ["Rent is $1,000 per month.", "Rent is due on the first."],
    });

    const result = await generateLeaseQa({ question: "How much is rent?", text });

    expect(result.basedOn).toEqual(["Rent is $1,000 per month."]);
  });

  it("lowers confidence and shows no source when no quote is in the lease", async () => {
    reply({
      answer: "You must pay a deposit.",
      confidence: "high",
      basedOn: ["A deposit of $500 is required."],
    });

    const result = await generateLeaseQa({ question: "Is there a deposit?", text });

    expect(result).toEqual({
      answer: "You must pay a deposit.",
      confidence: "low",
      basedOn: [],
    });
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
