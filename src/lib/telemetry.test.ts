import { describe, expect, it } from "vitest";
import { DEMO_SCENARIOS } from "./demo-scenarios";
import {
  analyzeMoveTelemetry,
  compareWithSelfBaseline,
  computeSessionMetrics,
  detectPaceProfileFromPgn,
  parsePgnToTelemetry,
} from "./telemetry";
import { CLASSICAL_CHESS960_ID } from "./chess960-core";
import { MirrorChessGame } from "./chess960-game";
import { estimateComplexityScore } from "./silent-engine";
import type { SessionRecord } from "@/types/mirrorboard";

describe("Telemetry & Mental Flow Engine", () => {
  it("replays all 3 built-in demo scenarios cleanly and reveals distinct psychological signals", () => {
    const fischer = parsePgnToTelemetry(
      DEMO_SCENARIOS[0].pgn,
      DEMO_SCENARIOS[0].playerSide,
      DEMO_SCENARIOS[0].thinkTimesMs
    );
    expect(fischer.playerMoves.length).toBe(10);
    expect(fischer.metrics.hesitationSpikesCount).toBeGreaterThanOrEqual(3);
    expect(fischer.metrics.burnoutSignalScore).toBeGreaterThanOrEqual(35);

    const nakamura = parsePgnToTelemetry(
      DEMO_SCENARIOS[1].pgn,
      DEMO_SCENARIOS[1].playerSide,
      DEMO_SCENARIOS[1].thinkTimesMs
    );
    expect(nakamura.playerMoves.length).toBe(12);
    // Should detect passive drift / defensive retreats (Nb3 -> Nd2 -> Nb1) or rush signals
    expect(
      nakamura.metrics.shadowFixationScore + nakamura.metrics.tiltRiskScore
    ).toBeGreaterThan(20);

    const freestyle = parsePgnToTelemetry(
      DEMO_SCENARIOS[2].pgn,
      DEMO_SCENARIOS[2].playerSide,
      DEMO_SCENARIOS[2].thinkTimesMs
    );
    expect(freestyle.isChess960).toBe(true);
    expect(freestyle.spId).toBe(0);
    expect(freestyle.playerMoves.length).toBe(8);
    expect(freestyle.metrics.burnoutSignalScore).toBeLessThan(20);
    expect(freestyle.metrics.composureScore).toBeGreaterThan(70);
  });

  it("detects post-error rushing when a player blunders and responds in under 1.5s", () => {
    const game = new MirrorChessGame();
    game.move("e4");
    game.move("e5");
    game.move("Nf3");
    game.move("Nc6");

    // Simulate a blunder by White: Nxe5?? (loses knight on e5? Wait Nc6 doesn't defend e5! Play Qh5? No, play Nxe5 Nxe5 is knight for pawn = ~220cp loss!)
    const g1 = game.clone();
    const blunder = game.move("Nxe5")!;
    const t1 = analyzeMoveTelemetry(g1, blunder, 4000, [], 2);
    expect(t1.centipawnLoss).toBeGreaterThanOrEqual(120);

    game.move("Nxe5"); // Black captures knight

    // White immediately rushes next move in 900ms
    const g2 = game.clone();
    const rushedReply = game.move("d4")!;
    const t2 = analyzeMoveTelemetry(g2, rushedReply, 900, [t1], 2);
    expect(t2.behavioralFlag).toBe("rush-tilt");

    const summary = computeSessionMetrics([t1, t2]);
    expect(summary.rushAfterErrorCount).toBe(1);
    expect(summary.tiltRiskScore).toBeGreaterThan(25);
  });

  it("parses Lichess-style [%clk] tags into real per-move think times", () => {
    const lichessPgn = `[White "Alice"]
[Black "Bob"]
1. e4 { [%clk 0:05:00] } 1... e5 { [%clk 0:05:00] } 2. Nf3 { [%clk 0:04:42] } 2... Nc6 { [%clk 0:04:55] }`;
    const parsed = parsePgnToTelemetry(lichessPgn, "w");
    expect(parsed.hasClockData).toBe(true);
    expect(parsed.playerMoves).toHaveLength(2);
    expect(parsed.playerMoves[1].thinkTimeMs).toBe(18000);
  });

  it("compares current metrics strictly against prior self sessions", () => {
    const current = computeSessionMetrics([]);
    const emptyBaseline = compareWithSelfBaseline(current, []);
    expect(emptyBaseline.priorSessionsCount).toBe(0);

    const prior: SessionRecord = {
      id: "prev-1",
      createdAt: "2026-12-01T10:00:00Z",
      title: "Earlier session",
      mode: "chess960",
      playerSide: "w",
      resultLabel: "Completed",
      totalPlayerMoves: 10,
      metrics: {
        ...current,
        composureScore: 60,
        creativityScore: 40,
        tiltRiskScore: 40,
        burnoutSignalScore: 30,
      },
    };
    const delta = compareWithSelfBaseline(
      { ...current, composureScore: 80, creativityScore: 65, tiltRiskScore: 15 },
      [prior]
    );
    expect(delta.composureDelta).toBe(20);
    expect(delta.creativityDelta).toBe(25);
    expect(delta.tiltRiskDelta).toBe(-25);
  });

  it("accounts for Lichess TimeControl increment on 3+2 (180+2) and 10+5 (600+5) games", () => {
    // 3+2: Move 1 clock 3:00, Move 2 clock 3:01 => player took 1.0s and received +2s increment
    const blitzIncPgn = `[TimeControl "180+2"]
[White "FastPlayer"]
[Black "Opp"]
1. e4 { [%clk 0:03:00] } 1... e5 { [%clk 0:03:00] } 2. Nf3 { [%clk 0:03:01] } 2... Nc6 { [%clk 0:02:59] }`;
    const blitzParsed = parsePgnToTelemetry(blitzIncPgn, "w");
    expect(blitzParsed.hasClockData).toBe(true);
    expect(blitzParsed.playerMoves[1].thinkTimeMs).toBe(1000);

    // 10+5: Move 1 clock 10:00, Move 2 clock 10:02 => player took 3.0s and received +5s increment
    const rapidIncPgn = `[TimeControl "600+5"]
[White "SteadyPlayer"]
[Black "Opp"]
1. d4 { [%clk 0:10:00] } 1... d5 { [%clk 0:10:00] } 2. c4 { [%clk 0:10:02] } 2... e6 { [%clk 0:09:58] }`;
    const rapidParsed = parsePgnToTelemetry(rapidIncPgn, "w");
    expect(rapidParsed.hasClockData).toBe(true);
    expect(rapidParsed.playerMoves[1].thinkTimeMs).toBe(3000);
  });

  it("strips nested (...) variations and NAG annotations ($1, $2, $14) in Chess960 PGNs", () => {
    const annotated960Pgn = `[Variant "Chess960"]
[FEN "bbqnnrkr/pppppppp/8/8/8/8/PPPPPPPP/BBQNNRKR w HFhf - 0 1"]
[TimeControl "300+3"]
1. d4! $1 { [%clk 0:05:00] } (1. e4 $2 (1. c4 c5) 1... e5) 1... d5 $14 { [%clk 0:05:00] } 2. c4?! $6 { [%clk 0:04:58] } 2... c5 { [%clk 0:04:59] }`;
    const parsed = parsePgnToTelemetry(annotated960Pgn, "w");
    expect(parsed.isChess960).toBe(true);
    expect(parsed.spId).toBe(0);
    expect(parsed.allMoves.map((m) => m.san)).toEqual(["d4", "d5", "c4", "c5"]);
    // 300 - 298 + 3 = 5.0s
    expect(parsed.playerMoves[1].thinkTimeMs).toBe(5000);
  });

  it("applies sample-size confidence damping so 2 slow opening moves do not saturate to 100/100 elevated risk", () => {
    const g1 = new MirrorChessGame();
    const m1 = g1.move("e4")!;
    const t1 = analyzeMoveTelemetry(new MirrorChessGame(), m1, 18000, [], 1, "rapid");

    const g2 = g1.clone();
    g1.move("e5");
    const g2Before = g1.clone();
    const m2 = g1.move("Nf3")!;
    const t2 = analyzeMoveTelemetry(g2Before, m2, 19000, [t1], 1, "rapid");
    void g2;

    const metrics = computeSessionMetrics([t1, t2]);
    expect(metrics.burnoutSignalScore).toBeLessThan(60);
    expect(metrics.riskLevel).not.toBe("elevated");
  });

  it("adapts pace profile thresholds from TimeControl headers (bullet vs blitz vs rapid vs classical)", () => {
    expect(detectPaceProfileFromPgn('[TimeControl "60+0"]')).toBe("bullet");
    expect(detectPaceProfileFromPgn('[TimeControl "180+2"]')).toBe("blitz");
    expect(detectPaceProfileFromPgn('[TimeControl "600+5"]')).toBe("rapid");
    expect(detectPaceProfileFromPgn('[TimeControl "1800+30"]')).toBe("classical");

    // In a 1+0 bullet game, routine ~1.1s moves should not be flagged as rush-tilt
    const bulletPgn = `[TimeControl "60+0"]
1. e4 { [%clk 0:01:00] } 1... e5 { [%clk 0:01:00] } 2. Nf3 { [%clk 0:00:58.9] } 2... Nc6 { [%clk 0:00:58.8] } 3. Bc4 { [%clk 0:00:57.8] } 3... Bc5 { [%clk 0:00:57.7] }`;
    const parsed = parsePgnToTelemetry(bulletPgn, "w");
    expect(parsed.metrics.rushAfterErrorCount).toBe(0);
  });

  it("adds endgame criticality bonus to complexity score when <=10 pieces remain", () => {
    const endgame = MirrorChessGame.fromFen(
      CLASSICAL_CHESS960_ID,
      "8/5pk1/6p1/8/3P4/5K2/5P2/8 w - - 0 45",
      { w: { k: false, q: false }, b: { k: false, q: false } }
    );
    const complexity = estimateComplexityScore(endgame);
    expect(complexity).toBeGreaterThanOrEqual(28);
  });

  it("uses 1-ply capture quiescence so a balanced exchange (1. e4 d5 2. exd5) avoids false huge blunder loss", () => {
    const game = new MirrorChessGame();
    game.move("e4");
    game.move("d5");
    const beforeExchange = game.clone();
    const exd5 = game.move("exd5")!;
    const tel = analyzeMoveTelemetry(beforeExchange, exd5, 3000, [], 1, "rapid");
    expect(tel.centipawnLoss).toBeLessThan(120);
  });

  it("ignores short <4-move test sessions and weights same-mode sessions in Self-vs-Self baseline", () => {
    const baseMetrics = computeSessionMetrics([]);
    const shortNoise: SessionRecord = {
      id: "short-1",
      createdAt: "2026-12-01T00:00:00Z",
      title: "Quick 2-move test",
      mode: "chess960",
      playerSide: "w",
      resultLabel: "Saved",
      totalPlayerMoves: 2,
      metrics: { ...baseMetrics, composureScore: 10, creativityScore: 10 },
    };
    const ignored = compareWithSelfBaseline(baseMetrics, [shortNoise], "chess960");
    expect(ignored.priorSessionsCount).toBe(0);

    const validChess960: SessionRecord = {
      id: "valid-960",
      createdAt: "2026-12-02T00:00:00Z",
      title: "Real 960 session",
      mode: "chess960",
      playerSide: "w",
      resultLabel: "Saved",
      totalPlayerMoves: 20,
      metrics: { ...baseMetrics, composureScore: 70, creativityScore: 60 },
    };
    const validClassical: SessionRecord = {
      id: "valid-cl",
      createdAt: "2026-12-03T00:00:00Z",
      title: "Classical session",
      mode: "classical",
      playerSide: "w",
      resultLabel: "Saved",
      totalPlayerMoves: 20,
      metrics: { ...baseMetrics, composureScore: 95, creativityScore: 90 },
    };

    const vs960 = compareWithSelfBaseline(
      { ...baseMetrics, composureScore: 80, creativityScore: 65 },
      [shortNoise, validChess960, validClassical],
      "chess960"
    );
    expect(vs960.priorSessionsCount).toBe(1);
    expect(vs960.composureDelta).toBe(10);
  });
});
