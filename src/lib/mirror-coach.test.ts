import { describe, expect, it } from "vitest";
import { DEMO_SCENARIOS } from "./demo-scenarios";
import {
  buildLocalCreativeSparks,
  buildLocalHeuristicReflection,
  generateMirrorReflection,
  sampleMovesForPrompt,
  type MirrorReflectionMoveSummary,
} from "./mirror-coach";
import { parsePgnToTelemetry } from "./telemetry";

describe("Mirror Coach & Creative Spark Engine", () => {
  it("produces distinct local heuristic reflections across the 3 historical demo scenarios", () => {
    const fischerParsed = parsePgnToTelemetry(
      DEMO_SCENARIOS[0].pgn,
      DEMO_SCENARIOS[0].playerSide,
      DEMO_SCENARIOS[0].thinkTimesMs
    );
    const fischerReflection = buildLocalHeuristicReflection({
      title: DEMO_SCENARIOS[0].label,
      mode: "analysis",
      metrics: fischerParsed.metrics,
      moves: fischerParsed.playerMoves,
    });
    expect(fischerReflection.source).toBe("local-heuristic");
    expect(fischerReflection.reflectionTitle).toContain("Perfection");
    expect(fischerReflection.manVsHimselfTakeaway).toContain("Fischer");
    expect(fischerReflection.transparencyNote).toContain("heuristic");

    const nakamuraParsed = parsePgnToTelemetry(
      DEMO_SCENARIOS[1].pgn,
      DEMO_SCENARIOS[1].playerSide,
      DEMO_SCENARIOS[1].thinkTimesMs
    );
    const nakamuraReflection = buildLocalHeuristicReflection({
      title: DEMO_SCENARIOS[1].label,
      mode: "analysis",
      metrics: nakamuraParsed.metrics,
      moves: nakamuraParsed.playerMoves,
    });
    expect(nakamuraReflection.source).toBe("local-heuristic");
    expect(nakamuraReflection.reflectionTitle).not.toBe(fischerReflection.reflectionTitle);

    const freestyleParsed = parsePgnToTelemetry(
      DEMO_SCENARIOS[2].pgn,
      DEMO_SCENARIOS[2].playerSide,
      DEMO_SCENARIOS[2].thinkTimesMs
    );
    const freestyleReflection = buildLocalHeuristicReflection({
      title: DEMO_SCENARIOS[2].label,
      mode: "chess960",
      chess960Id: freestyleParsed.spId,
      metrics: freestyleParsed.metrics,
      moves: freestyleParsed.playerMoves,
    });
    expect(freestyleReflection.source).toBe("local-heuristic");
    expect(freestyleReflection.reflectionTitle).toContain("Curiosity");
    expect(freestyleReflection.empatheticSummary).toContain("SP-ID #0");
  });

  it("falls back gracefully to local-heuristic when no Gemini API key is configured", async () => {
    const parsed = parsePgnToTelemetry(
      DEMO_SCENARIOS[2].pgn,
      DEMO_SCENARIOS[2].playerSide,
      DEMO_SCENARIOS[2].thinkTimesMs
    );
    const res = await generateMirrorReflection(
      {
        title: "Test Session",
        mode: "chess960",
        chess960Id: 0,
        metrics: parsed.metrics,
        moves: parsed.playerMoves,
      },
      { apiKey: "" }
    );
    expect(res.source).toBe("local-heuristic");
    expect(res.creativeHighlights.length).toBeGreaterThanOrEqual(1);
    expect(res.nextSessionExperiment.length).toBeGreaterThan(10);
  });

  it("generates 3 joy-first Creative Spark ideas without engine evaluation decimals", () => {
    const sparks = buildLocalCreativeSparks({
      fen: "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1",
      mode: "classical",
      turn: "b",
      recentSans: ["e4"],
      legalMoveSamples: [
        { from: "e7", to: "e5", san: "e5" },
        { from: "c7", to: "c5", san: "c5" },
        { from: "g8", to: "f6", san: "Nf6" },
        { from: "d7", to: "d5", san: "d5" },
      ],
    });
    expect(sparks.source).toBe("local-heuristic");
    expect(sparks.ideas).toHaveLength(3);
    for (const idea of sparks.ideas) {
      expect(idea.candidateFocusSquares.length).toBeGreaterThanOrEqual(1);
      expect(idea.humanIdea).not.toMatch(/[+-]\d+\.\d+/);
    }
  });

  it("samples a 70-move game preserving opening, midgame anomalies, and the full endgame window", () => {
    const seventyMoves: MirrorReflectionMoveSummary[] = Array.from({ length: 70 }, (_, idx) => {
      const moveNumber = idx + 1;
      let behavioralFlag: MirrorReflectionMoveSummary["behavioralFlag"] = "flow";
      let thinkTimeMs = 4500;
      if (moveNumber === 25) {
        behavioralFlag = "rush-tilt";
        thinkTimeMs = 900;
      } else if (moveNumber === 38) {
        behavioralFlag = "hesitation";
        thinkTimeMs = 19500;
      }
      return {
        moveNumber,
        san: moveNumber % 2 === 0 ? "Nf3" : "e4",
        thinkTimeMs,
        creativityScore: 55,
        behavioralFlag,
      };
    });

    const sampled = sampleMovesForPrompt(seventyMoves);
    expect(sampled.totalMoves).toBe(70);
    expect(sampled.wasSampled).toBe(true);
    expect(sampled.moves.length).toBeLessThan(70);

    const nums = sampled.moves.map((m) => m.moveNumber);
    // Opening moves 1..7 kept
    for (let m = 1; m <= 7; m++) expect(nums).toContain(m);
    // Midgame anomaly moves 25 (rush-tilt) & 38 (hesitation) kept
    expect(nums).toContain(25);
    expect(nums).toContain(38);
    // Full last 22 endgame moves (49..70) kept through the final move
    for (let m = 49; m <= 70; m++) expect(nums).toContain(m);
    // Chronologically ordered
    for (let i = 1; i < nums.length; i++) {
      expect(nums[i]).toBeGreaterThan(nums[i - 1]);
    }
  });
});
