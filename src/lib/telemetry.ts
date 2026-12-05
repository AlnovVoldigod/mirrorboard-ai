import { Chess } from "chess.js";
import type {
  ChessMode,
  MoveTelemetry,
  PlayerSide,
  PsychologicalMetrics,
  RiskLevel,
  SelfBaselineComparison,
  SessionRecord,
} from "@/types/mirrorboard";
import { CLASSICAL_CHESS960_ID, getChess960BackRank } from "./chess960-core";
import { MirrorChessGame, type UnifiedMove } from "./chess960-game";
import { estimateComplexityScore, evaluatePositionForSideCp } from "./silent-engine";

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, Math.round(val)));
}

function getRankNumber(square: string): number {
  return Number(square[1]);
}

function isCentralSquare(square: string): boolean {
  const file = square[0];
  const rank = Number(square[1]);
  return ["c", "d", "e", "f"].includes(file) && rank >= 3 && rank <= 6;
}

export type PaceProfile = "bullet" | "blitz" | "rapid" | "classical" | "untimed";

interface PaceThresholds {
  rushAfterErrorMaxMs: number;
  rushComplexMaxMs: number;
  hesitationAbsMs: number;
  hesitationRelMinMs: number;
}

const PACE_THRESHOLDS: Record<PaceProfile, PaceThresholds> = {
  bullet: {
    rushAfterErrorMaxMs: 900,
    rushComplexMaxMs: 500,
    hesitationAbsMs: 8000,
    hesitationRelMinMs: 6000,
  },
  blitz: {
    rushAfterErrorMaxMs: 1800,
    rushComplexMaxMs: 900,
    hesitationAbsMs: 14000,
    hesitationRelMinMs: 11000,
  },
  rapid: {
    rushAfterErrorMaxMs: 2600,
    rushComplexMaxMs: 1250,
    hesitationAbsMs: 15000,
    hesitationRelMinMs: 12000,
  },
  classical: {
    rushAfterErrorMaxMs: 3500,
    rushComplexMaxMs: 1500,
    hesitationAbsMs: 25000,
    hesitationRelMinMs: 20000,
  },
  untimed: {
    rushAfterErrorMaxMs: 2400,
    rushComplexMaxMs: 1100,
    hesitationAbsMs: 22000,
    hesitationRelMinMs: 18000,
  },
};

export function detectPaceProfileFromPgn(pgnText: string): PaceProfile {
  const tcMatch = pgnText.match(/\[TimeControl\s+"([^"]+)"\]/i);
  if (!tcMatch) return "rapid";
  const raw = tcMatch[1].trim();
  if (raw === "-" || raw === "?" || raw === "*") return "untimed";

  const baseMatch = raw.match(/^(\d+)(?:\+(\d+(?:\.\d+)?))?/);
  if (!baseMatch) return "rapid";

  const baseSec = Number(baseMatch[1]);
  const incSec = baseMatch[2] ? Number(baseMatch[2]) : 0;
  if (!Number.isFinite(baseSec)) return "rapid";

  const estimatedTotalSec = baseSec + incSec * 40;
  if (estimatedTotalSec < 180) return "bullet";
  if (estimatedTotalSec < 480) return "blitz";
  if (estimatedTotalSec < 1500) return "rapid";
  return "classical";
}

export function findChess960IdByBackRank(backRankUpper: string): number | null {
  const normalized = backRankUpper.trim().toUpperCase();
  if (normalized.length !== 8) return null;
  for (let id = 0; id < 960; id++) {
    if (getChess960BackRank(id).join("") === normalized) {
      return id;
    }
  }
  return null;
}

/**
 * Analyzes a single move in context of the board before the move, time spent thinking,
 * and prior moves by the same player (to detect post-error rushing / hesitation spikes).
 */
export function analyzeMoveTelemetry(
  gameBefore: MirrorChessGame,
  move: UnifiedMove,
  thinkTimeMs: number,
  priorPlayerMoves: MoveTelemetry[],
  evalDepth = 2,
  paceProfile: PaceProfile = "rapid"
): MoveTelemetry {
  const safeThinkMs = Math.max(100, Math.round(thinkTimeMs));
  const complexityScore = estimateComplexityScore(gameBefore);
  const evalBeforeCp = evaluatePositionForSideCp(gameBefore, move.color, evalDepth);

  const gameAfter = gameBefore.clone();
  gameAfter.move(
    move.isCastle && gameAfter.isChess960
      ? move.san.replace(/[+#]/g, "")
      : { from: move.from, to: move.to, promotion: move.promotion }
  );
  const evalAfterCp = evaluatePositionForSideCp(gameAfter, move.color, evalDepth);

  const centipawnLoss = Math.max(0, evalBeforeCp - evalAfterCp);

  const fromRank = getRankNumber(move.from);
  const toRank = getRankNumber(move.to);
  const isAdvancing = move.color === "w" ? toRank > fromRank : toRank < fromRank;
  const isRetreatToBack =
    !move.isCapture &&
    !move.isCheck &&
    !move.isCastle &&
    move.piece !== "p" &&
    move.piece !== "k" &&
    (move.color === "w" ? toRank < fromRank && toRank <= 2 : toRank > fromRank && toRank >= 7);

  const isPassiveRetreat = isRetreatToBack && evalBeforeCp >= -80;
  const isActiveOrSacrifice =
    move.isCheck ||
    move.isCapture ||
    Boolean(move.isCastle) ||
    (isAdvancing && isCentralSquare(move.to));

  // Creativity heuristic: rewards non-obvious initiative, central/flank breaks, and courageous play
  let creativity = 42;
  if (isAdvancing && isCentralSquare(move.to)) creativity += 14;
  if (move.isCheck) creativity += 15;
  if (move.isCastle) creativity += 8;
  if (
    move.piece === "p" &&
    ["a", "c", "f", "h"].includes(move.from[0]) &&
    Math.abs(toRank - fromRank) === 2
  ) {
    creativity += 16; // Bold wing/flank pawn thrust
  }
  if (move.piece === "n" && (move.color === "w" ? toRank >= 5 : toRank <= 4)) {
    creativity += 14; // Active knight outpost
  }
  if (centipawnLoss >= 35 && centipawnLoss <= 145 && (move.isCheck || isAdvancing)) {
    creativity += 18; // Dynamic/gambit spirit without complete collapse
  }
  if (isPassiveRetreat) creativity -= 18;
  if (centipawnLoss > 240) creativity -= 20;

  const creativityScore = clamp(creativity, 5, 99);

  // Prior player rhythm
  const prevMove = priorPlayerMoves[priorPlayerMoves.length - 1];
  const hadRecentError = Boolean(prevMove && prevMove.centipawnLoss >= 120);
  const meanPriorThinkMs =
    priorPlayerMoves.length > 0
      ? priorPlayerMoves.reduce((sum, m) => sum + m.thinkTimeMs, 0) / priorPlayerMoves.length
      : 6000;

  const thresholds = PACE_THRESHOLDS[paceProfile];
  let behavioralFlag: MoveTelemetry["behavioralFlag"] = "flow";

  if (
    (hadRecentError && safeThinkMs <= thresholds.rushAfterErrorMaxMs) ||
    (safeThinkMs <= thresholds.rushComplexMaxMs &&
      complexityScore >= 40 &&
      centipawnLoss >= 75)
  ) {
    behavioralFlag = "rush-tilt";
  } else if (
    (safeThinkMs >= thresholds.hesitationAbsMs && complexityScore < 58) ||
    (priorPlayerMoves.length >= 3 &&
      safeThinkMs > Math.max(thresholds.hesitationRelMinMs, meanPriorThinkMs * 2.15) &&
      complexityScore < 65)
  ) {
    behavioralFlag = "hesitation";
  } else if (isPassiveRetreat && centipawnLoss >= 15) {
    behavioralFlag = "passive-drift";
  } else if (creativityScore >= 68 && centipawnLoss <= 115) {
    behavioralFlag = "creative-spark";
  }

  const moveNumber = Math.floor(gameBefore.moveNumber());
  const ply = gameBefore.getHistory().length + 1;

  return {
    ply,
    moveNumber,
    side: move.color,
    san: move.san,
    uci: move.uci,
    from: move.from,
    to: move.to,
    fenBefore: move.fenBefore,
    fenAfter: move.fenAfter,
    thinkTimeMs: safeThinkMs,
    evalBeforeCp,
    evalAfterCp,
    centipawnLoss,
    complexityScore,
    creativityScore,
    isActiveOrSacrifice,
    behavioralFlag,
  };
}

export function computeSessionMetrics(playerMoves: MoveTelemetry[]): PsychologicalMetrics {
  const n = playerMoves.length;
  if (n === 0) {
    return {
      composureScore: 80,
      creativityScore: 50,
      tiltRiskScore: 0,
      burnoutSignalScore: 0,
      shadowFixationScore: 0,
      riskLevel: "calm",
      averageThinkTimeMs: 0,
      hesitationSpikesCount: 0,
      rushAfterErrorCount: 0,
      creativeMomentsCount: 0,
      headlineInsight: "Play or load a game to reveal your Man vs. Himself rhythm.",
      activeIntervention: null,
    };
  }

  const avgThink = playerMoves.reduce((s, m) => s + m.thinkTimeMs, 0) / n;
  const hesitationSpikesCount = playerMoves.filter((m) => m.behavioralFlag === "hesitation").length;
  const rushAfterErrorCount = playerMoves.filter((m) => m.behavioralFlag === "rush-tilt").length;
  const passiveCount = playerMoves.filter((m) => {
    if (m.behavioralFlag === "passive-drift") return true;
    const fromRank = getRankNumber(m.from);
    const toRank = getRankNumber(m.to);
    const isPieceRetreat =
      !m.isActiveOrSacrifice &&
      /^[NBRQ]/.test(m.san) &&
      (m.side === "w" ? toRank < fromRank && toRank <= 3 : toRank > fromRank && toRank >= 6);
    return isPieceRetreat && m.evalBeforeCp >= -100;
  }).length;
  const creativeMomentsCount = playerMoves.filter(
    (m) => m.behavioralFlag === "creative-spark"
  ).length;

  // Sample-size confidence damping prevents 1–3 early moves from saturating behavioral risk meters
  const sampleConfidence = Math.min(1, n / 6);

  // Tilt risk: driven by post-mistake rushing and consecutive rapid drops
  const rushRatio = rushAfterErrorCount / n;
  let consecutiveRapidDrops = 0;
  for (let i = 1; i < n; i++) {
    if (
      playerMoves[i].thinkTimeMs < 3500 &&
      playerMoves[i].centipawnLoss >= 100 &&
      playerMoves[i - 1].centipawnLoss >= 100
    ) {
      consecutiveRapidDrops++;
    }
  }
  const rawTilt = Math.min(
    100,
    rushRatio * 140 + rushAfterErrorCount * 14 + consecutiveRapidDrops * 12
  );
  const tiltRiskScore = clamp(rawTilt * sampleConfidence, 0, 100);

  // Fatigue / overthink signal: driven by overthinking calm positions and late-session sluggishness
  const hesitationRatio = hesitationSpikesCount / n;
  const avgSimpleThink =
    playerMoves
      .filter((m) => m.complexityScore < 58)
      .reduce((s, m, _, arr) => s + m.thinkTimeMs / arr.length, 0) || 0;
  const overthinkBonus = avgSimpleThink > 11000 ? (avgSimpleThink - 11000) / 350 : 0;
  const rawBurnout = Math.min(
    100,
    hesitationRatio * 145 + hesitationSpikesCount * 12 + overthinkBonus
  );
  const burnoutSignalScore = clamp(rawBurnout * sampleConfidence, 0, 100);

  // Shadow fixation: excessive defensive retreats when position was fine
  const passiveRatio = passiveCount / n;
  const rawShadow = Math.min(100, passiveRatio * 165 + passiveCount * 11);
  const shadowFixationScore = clamp(rawShadow * sampleConfidence, 0, 100);

  const composureScore = clamp(
    100 - (tiltRiskScore * 0.44 + burnoutSignalScore * 0.34 + shadowFixationScore * 0.22),
    8,
    99
  );

  const avgCreativity = playerMoves.reduce((s, m) => s + m.creativityScore, 0) / n;
  const creativityScore = clamp(avgCreativity + creativeMomentsCount * 3, 5, 99);

  let riskLevel: RiskLevel = "calm";
  if (
    n >= 5 &&
    (tiltRiskScore >= 55 || burnoutSignalScore >= 55 || shadowFixationScore >= 60)
  ) {
    riskLevel = "elevated";
  } else if (
    n >= 3 &&
    (tiltRiskScore >= 30 || burnoutSignalScore >= 30 || shadowFixationScore >= 35)
  ) {
    riskLevel = "watch";
  }

  let headlineInsight =
    "Steady self-paced rhythm — your decisions stayed grounded in curiosity rather than pressure.";
  let activeIntervention: string | null = null;

  if (tiltRiskScore >= burnoutSignalScore && tiltRiskScore >= shadowFixationScore && tiltRiskScore >= 30) {
    headlineInsight =
      "Post-mistake rushing detected: after an inaccuracy, your tempo sped up sharply instead of resetting.";
    activeIntervention =
      riskLevel === "elevated"
        ? "Pause for 10 seconds before your next move. Release the last mistake — you are playing yourself, not a rating clock."
        : "Notice your pulse quickening after sharp turns. Take one calm breath before committing.";
  } else if (burnoutSignalScore >= tiltRiskScore && burnoutSignalScore >= shadowFixationScore && burnoutSignalScore >= 30) {
    headlineInsight =
      "Fatigue / overthink signal: long pauses appeared on low-complexity moves, echoing theory-perfection pressure.";
    activeIntervention =
      riskLevel === "elevated"
        ? "Your mind is working overtime on routine squares. Switch to intuition-first mode or take a short break."
        : "Try trusting your first positional instinct on calmer moves to preserve mental energy.";
  } else if (shadowFixationScore >= 35) {
    headlineInsight =
      "Shadow fixation pattern: multiple defensive retreats in equal positions suggest playing not to lose rather than playing freely.";
    activeIntervention =
      "Step out of the shadow of perfection — allow yourself one bold, active idea without fearing an engine label.";
  } else if (creativeMomentsCount >= 2) {
    headlineInsight =
      "Freestyle flow state: calm tempo paired with imaginative, active piece play.";
  }

  return {
    composureScore,
    creativityScore,
    tiltRiskScore,
    burnoutSignalScore,
    shadowFixationScore,
    riskLevel,
    averageThinkTimeMs: Math.round(avgThink),
    hesitationSpikesCount,
    rushAfterErrorCount,
    creativeMomentsCount,
    headlineInsight,
    activeIntervention,
  };
}

export function compareWithSelfBaseline(
  current: PsychologicalMetrics,
  history: SessionRecord[],
  preferredMode?: ChessMode
): SelfBaselineComparison {
  const eligible = history.filter((s) => s.totalPlayerMoves >= 4);

  if (eligible.length === 0) {
    const summary =
      history.length === 0
        ? "This is your baseline session. Future sessions will measure growth strictly against yourself — never against Grandmasters or engines."
        : "Prior saved sessions had fewer than 4 moves; complete a 4+ move session to establish your personal baseline.";

    return {
      priorSessionsCount: 0,
      composureDelta: 0,
      creativityDelta: 0,
      tiltRiskDelta: 0,
      burnoutDelta: 0,
      summary,
    };
  }

  const sameMode = preferredMode
    ? eligible.filter((s) => s.mode === preferredMode)
    : [];
  const pool = sameMode.length > 0 ? sameMode : eligible;

  const weightedAvg = (picker: (s: SessionRecord) => number) => {
    let weightedSum = 0;
    let totalWeight = 0;
    for (const s of pool) {
      const weight = Math.min(60, Math.max(4, s.totalPlayerMoves));
      weightedSum += picker(s) * weight;
      totalWeight += weight;
    }
    return totalWeight > 0 ? weightedSum / totalWeight : 0;
  };

  const composureDelta = Math.round(
    current.composureScore - weightedAvg((s) => s.metrics.composureScore)
  );
  const creativityDelta = Math.round(
    current.creativityScore - weightedAvg((s) => s.metrics.creativityScore)
  );
  const tiltRiskDelta = Math.round(
    current.tiltRiskScore - weightedAvg((s) => s.metrics.tiltRiskScore)
  );
  const burnoutDelta = Math.round(
    current.burnoutSignalScore - weightedAvg((s) => s.metrics.burnoutSignalScore)
  );

  const parts: string[] = [];
  if (composureDelta >= 4) parts.push(`+${composureDelta} calmer composure`);
  else if (composureDelta <= -4) parts.push(`${composureDelta} composure dip`);

  if (creativityDelta >= 4) parts.push(`+${creativityDelta} bolder creativity`);
  else if (creativityDelta <= -4) parts.push(`${creativityDelta} creativity dip`);

  if (tiltRiskDelta <= -5) parts.push(`${Math.abs(tiltRiskDelta)} pts less tilt risk`);
  else if (tiltRiskDelta >= 5) parts.push(`+${tiltRiskDelta} pts higher tilt sensitivity`);

  const scopeLabel =
    sameMode.length > 0 && preferredMode ? ` (${preferredMode})` : "";
  const summary =
    parts.length > 0
      ? `Compared against your own ${pool.length} prior${scopeLabel} session(s): ${parts.join(", ")}.`
      : `Steady with your own ${pool.length}-session${scopeLabel} baseline — consistency without forcing perfection.`;

  return {
    priorSessionsCount: pool.length,
    composureDelta,
    creativityDelta,
    tiltRiskDelta,
    burnoutDelta,
    summary,
  };
}

export interface ParsedPgnAnalysis {
  title: string;
  spId: number;
  isChess960: boolean;
  playerSide: PlayerSide;
  hasClockData: boolean;
  allMoves: MoveTelemetry[];
  playerMoves: MoveTelemetry[];
  metrics: PsychologicalMetrics;
  finalFen: string;
}

function parseClockSeconds(comment: string | undefined): { kind: "clk" | "emt"; seconds: number } | null {
  if (!comment) return null;
  const emtMatch = comment.match(/\[%emt\s+(\d+):(\d+):(\d+(?:\.\d+)?)\]/);
  if (emtMatch) {
    const secs =
      Number(emtMatch[1]) * 3600 + Number(emtMatch[2]) * 60 + Number(emtMatch[3]);
    return { kind: "emt", seconds: secs };
  }
  const clkMatch = comment.match(/\[%clk\s+(\d+):(\d+):(\d+(?:\.\d+)?)\]/);
  if (clkMatch) {
    const secs =
      Number(clkMatch[1]) * 3600 + Number(clkMatch[2]) * 60 + Number(clkMatch[3]);
    return { kind: "clk", seconds: secs };
  }
  return null;
}

export function parseTimeControlIncrementSeconds(pgnText: string): number {
  const tcMatch = pgnText.match(/\[TimeControl\s+"([^"]+)"\]/i);
  if (!tcMatch) return 0;
  const incMatch = tcMatch[1].match(/\+(\d+(?:\.\d+)?)/);
  if (!incMatch) return 0;
  const inc = Number(incMatch[1]);
  return Number.isFinite(inc) && inc > 0 ? inc : 0;
}

/**
 * Strips nested parenthetical PGN variations `(...)` while preserving top-level `{...}` clock/text comments.
 */
export function stripPgnVariations(body: string): string {
  let out = "";
  let inBrace = false;
  let parenDepth = 0;

  for (let i = 0; i < body.length; i++) {
    const ch = body[i];
    if (inBrace) {
      if (parenDepth === 0) out += ch;
      if (ch === "}") inBrace = false;
      continue;
    }
    if (ch === "{") {
      inBrace = true;
      if (parenDepth === 0) out += ch;
      continue;
    }
    if (ch === "(") {
      parenDepth++;
      continue;
    }
    if (ch === ")") {
      if (parenDepth > 0) parenDepth--;
      if (parenDepth === 0) out += " ";
      continue;
    }
    if (parenDepth === 0) {
      out += ch;
    }
  }

  return out;
}

/**
 * Parses a standard or Chess960 PGN (including optional Lichess/Chess.com [%clk] or [%emt] tags)
 * into MoveTelemetry[] and PsychologicalMetrics.
 */
export function parsePgnToTelemetry(
  pgnText: string,
  playerSide: PlayerSide = "w",
  customThinkTimesMs?: number[],
  evalDepth = 1
): ParsedPgnAnalysis {
  const cleanPgn = pgnText.trim();
  if (!cleanPgn) {
    throw new Error("PGN text is empty.");
  }

  // Extract headers manually first to handle Chess960 FEN & TimeControl increment cleanly
  const fenMatch = cleanPgn.match(/\[FEN\s+"([^"]+)"\]/i);
  const variantMatch = cleanPgn.match(/\[Variant\s+"([^"]+)"\]/i);
  const whiteMatch = cleanPgn.match(/\[White\s+"([^"]+)"\]/i);
  const blackMatch = cleanPgn.match(/\[Black\s+"([^"]+)"\]/i);
  const incrementSec = parseTimeControlIncrementSeconds(cleanPgn);
  const paceProfile = detectPaceProfileFromPgn(cleanPgn);

  let spId = CLASSICAL_CHESS960_ID;
  if (fenMatch) {
    const boardPart = fenMatch[1].split(" ")[0];
    const ranks = boardPart.split("/");
    const bottomRank = ranks[7];
    const detected = findChess960IdByBackRank(bottomRank ?? "");
    if (detected !== null) {
      spId = detected;
    }
  }

  const isChess960 =
    spId !== CLASSICAL_CHESS960_ID ||
    Boolean(variantMatch && /960|freestyle|fischer/i.test(variantMatch[1]));

  // Use chess.js loadPgn when standard, or strip headers/variations/NAGs if Chess960 FEN
  let moveTokens: Array<{ san: string; comment?: string }> = [];

  if (!isChess960) {
    const loader = new Chess();
    loader.loadPgn(cleanPgn);
    const commentsMap = new Map(loader.getComments().map((c) => [c.fen, c.comment]));
    const verboseHistory = loader.history({ verbose: true });
    if (verboseHistory.length === 0) {
      throw new Error("No valid moves found in PGN.");
    }
    moveTokens = verboseHistory.map((m) => ({
      san: m.san,
      comment: commentsMap.get(m.after),
    }));
  } else {
    // Strip header lines, nested (...) variations, and extract SAN + {comment} pairs cleanly
    const rawBody = cleanPgn.replace(/^\[[^\]]*\]\s*$/gm, " ");
    const body = stripPgnVariations(rawBody).replace(/\s+/g, " ").trim();

    const tokenRegex = /\{([^}]*)\}|(\d+\.+)|([^\s{}]+)/g;
    let match: RegExpExecArray | null;
    while ((match = tokenRegex.exec(body)) !== null) {
      if (match[1] !== undefined) {
        if (moveTokens.length > 0) {
          moveTokens[moveTokens.length - 1].comment = match[1];
        }
      } else if (match[3] !== undefined) {
        const rawTok = match[3];
        if (["1-0", "0-1", "1/2-1/2", "*"].includes(rawTok)) continue;
        if (/^\$\d+$/.test(rawTok)) continue; // Strip NAG annotations ($1, $2, $14, ...)
        const san = rawTok.replace(/[!?]+$/g, "");
        if (!san) continue;
        moveTokens.push({ san });
      }
    }
    if (moveTokens.length === 0) {
      throw new Error("No valid moves found in Chess960 PGN.");
    }
  }

  const game = new MirrorChessGame(spId);
  const allMoves: MoveTelemetry[] = [];
  const playerMoves: MoveTelemetry[] = [];
  let hasClockData = Boolean(customThinkTimesMs && customThinkTimesMs.length > 0);
  const lastClkBySide: Record<PlayerSide, number | null> = { w: null, b: null };

  for (let i = 0; i < moveTokens.length; i++) {
    const token = moveTokens[i];
    const mover = game.turn();
    const gameBefore = game.clone();
    const played = game.move(token.san);
    if (!played) {
      throw new Error(`Illegal move "${token.san}" at ply ${i + 1}.`);
    }

    let thinkTimeMs = 4500;
    if (customThinkTimesMs && customThinkTimesMs[i] !== undefined) {
      thinkTimeMs = customThinkTimesMs[i];
    } else {
      const parsedClk = parseClockSeconds(token.comment);
      if (parsedClk) {
        hasClockData = true;
        if (parsedClk.kind === "emt") {
          thinkTimeMs = Math.max(250, Math.round(parsedClk.seconds * 1000));
        } else {
          const prev = lastClkBySide[mover];
          if (prev !== null) {
            const elapsedSec = prev - parsedClk.seconds + incrementSec;
            const diffSec = Math.max(0.3, elapsedSec);
            thinkTimeMs = Math.round(diffSec * 1000);
          } else {
            thinkTimeMs = 3000;
          }
          lastClkBySide[mover] = parsedClk.seconds;
        }
      }
    }

    const priorSameSide = mover === playerSide ? playerMoves : allMoves.filter((m) => m.side === mover);
    const telemetry = analyzeMoveTelemetry(
      gameBefore,
      played,
      thinkTimeMs,
      priorSameSide,
      evalDepth,
      paceProfile
    );
    allMoves.push(telemetry);
    if (mover === playerSide) {
      playerMoves.push(telemetry);
    }
  }

  const title =
    whiteMatch && blackMatch
      ? `${whiteMatch[1]} vs ${blackMatch[1]}`
      : isChess960
        ? `Freestyle Chess960 #${spId}`
        : "Imported PGN Reflection";

  return {
    title,
    spId,
    isChess960,
    playerSide,
    hasClockData,
    allMoves,
    playerMoves,
    metrics: computeSessionMetrics(playerMoves),
    finalFen: game.fen(),
  };
}
