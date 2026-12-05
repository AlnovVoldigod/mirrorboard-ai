import type { Color, PieceSymbol, Square } from "chess.js";
import type { PersonaId } from "@/types/mirrorboard";
import { MirrorChessGame, type LegalMoveOption } from "./chess960-game";

const PIECE_VALUES: Record<PieceSymbol, number> = {
  p: 100,
  n: 320,
  b: 330,
  r: 500,
  q: 900,
  k: 20000,
};

// Simplified centered piece-square bonuses (white perspective, rank 8 at row 0 -> rank 1 at row 7)
const CENTER_BONUS_TABLE: number[][] = [
  [0, 0, 0, 0, 0, 0, 0, 0],
  [5, 10, 10, 15, 15, 10, 10, 5],
  [5, 10, 20, 25, 25, 20, 10, 5],
  [5, 15, 25, 35, 35, 25, 15, 5],
  [5, 15, 25, 35, 35, 25, 15, 5],
  [5, 10, 20, 25, 25, 20, 10, 5],
  [5, 10, 10, 5, 5, 10, 10, 5],
  [0, 0, 0, 0, 0, 0, 0, 0],
];

const FILES = ["a", "b", "c", "d", "e", "f", "g", "h"] as const;

function squareToIndices(sq: Square): [number, number] {
  const file = FILES.indexOf(sq[0] as (typeof FILES)[number]);
  const rank = Number(sq[1]); // 1..8
  const row = 8 - rank; // 0..7
  return [row, file];
}

/**
 * Static material + positional evaluation in centipawns from White's perspective.
 */
export function evaluateStaticWhiteCp(game: MirrorChessGame): number {
  if (game.isCheckmate()) {
    return game.turn() === "w" ? -100000 : 100000;
  }
  if (game.isDraw()) {
    return 0;
  }

  const board = game.board();
  let score = 0;

  for (let row = 0; row < 8; row++) {
    for (let col = 0; col < 8; col++) {
      const cell = board[row][col];
      if (!cell) continue;
      const base = PIECE_VALUES[cell.type];
      let positional = 0;

      if (cell.type === "p" || cell.type === "n" || cell.type === "b") {
        positional = CENTER_BONUS_TABLE[row][col];
      } else if (cell.type === "q") {
        positional = Math.round(CENTER_BONUS_TABLE[row][col] * 0.35);
      } else if (cell.type === "r") {
        // Slight bonus for 7th/2nd rank or central files
        const onSeventh =
          (cell.color === "w" && row === 1) || (cell.color === "b" && row === 6);
        positional = onSeventh ? 22 : col >= 2 && col <= 5 ? 8 : 0;
      }

      const pieceScore = base + positional;
      score += cell.color === "w" ? pieceScore : -pieceScore;
    }
  }

  if (game.inCheck()) {
    score += game.turn() === "w" ? -25 : 25;
  }

  return score;
}

function orderMoves(moves: LegalMoveOption[]): LegalMoveOption[] {
  return [...moves].sort((a, b) => {
    const scoreA = (a.san.includes("x") ? 4 : 0) + (a.san.includes("+") ? 3 : 0) + (a.promotion ? 5 : 0);
    const scoreB = (b.san.includes("x") ? 4 : 0) + (b.san.includes("+") ? 3 : 0) + (b.promotion ? 5 : 0);
    return scoreB - scoreA;
  });
}

/**
 * Strictly 1-ply, non-recursive capture check at negamax leaf nodes after captures so
 * mid-exchange positions resolve cleanly while skipping quiet leaves and alpha-beta cutoffs.
 */
function evaluateLeafWithCaptureCheck(
  game: MirrorChessGame,
  colorSign: 1 | -1,
  alpha: number,
  beta: number,
  lastMoveWasCapture: boolean
): number {
  const standPat = colorSign * evaluateStaticWhiteCp(game);
  if (!lastMoveWasCapture) return standPat;
  if (standPat >= beta) return standPat;
  if (standPat + 950 < alpha) return standPat;

  const captures = game
    .moves()
    .filter((m) => m.san.includes("x"))
    .sort((a, b) => {
      const valA =
        (PIECE_VALUES[game.get(a.to)?.type ?? "p"] ?? 100) + (a.promotion ? 500 : 0);
      const valB =
        (PIECE_VALUES[game.get(b.to)?.type ?? "p"] ?? 100) + (b.promotion ? 500 : 0);
      return valB - valA;
    })
    .slice(0, 2);

  if (captures.length === 0) {
    return standPat;
  }

  let best = standPat;
  for (const m of captures) {
    const played = game.move(
      m.isCastle ? m.san.replace(/[+#]/g, "") : { from: m.from, to: m.to, promotion: m.promotion }
    );
    if (!played) continue;

    // Strictly 1-ply non-recursive evaluation from original colorSign side
    const replyScore = colorSign * evaluateStaticWhiteCp(game);
    game.undo();

    if (replyScore > best) best = replyScore;
    if (best >= beta) break;
  }

  return best;
}

function negamax(
  game: MirrorChessGame,
  depth: number,
  alpha: number,
  beta: number,
  colorSign: 1 | -1,
  lastMoveWasCapture = false
): number {
  if (game.isCheckmate()) {
    return -90000 - depth * 100;
  }
  if (game.isDraw()) {
    return 0;
  }
  if (depth <= 0) {
    return evaluateLeafWithCaptureCheck(game, colorSign, alpha, beta, lastMoveWasCapture);
  }

  const moves = orderMoves(game.moves());
  // Cap branching slightly to guarantee <10ms latency in interactive UI
  const candidates = moves.slice(0, 28);
  let best = -Infinity;

  for (const m of candidates) {
    const played = game.move(m.isCastle ? m.san.replace(/[+#]/g, "") : { from: m.from, to: m.to, promotion: m.promotion });
    if (!played) continue;

    const val = -negamax(
      game,
      depth - 1,
      -beta,
      -alpha,
      (colorSign * -1) as 1 | -1,
      played.isCapture
    );
    game.undo();

    if (val > best) best = val;
    if (val > alpha) alpha = val;
    if (alpha >= beta) break;
  }

  return best === -Infinity ? colorSign * evaluateStaticWhiteCp(game) : best;
}

/**
 * Silent background evaluator used ONLY to measure position complexity & centipawn swing
 * behind the scenes. Never exposed as a stressful eval bar to the player.
 */
export function evaluatePositionForSideCp(
  game: MirrorChessGame,
  perspective: Color,
  depth = 2
): number {
  const copy = game.clone();
  const turnSign: 1 | -1 = copy.turn() === "w" ? 1 : -1;
  const lastHist = copy.getHistory();
  const lastWasCapture = lastHist.length > 0 && lastHist[lastHist.length - 1].isCapture;
  const scoreFromTurnPov = negamax(copy, depth, -1000000, 1000000, turnSign, lastWasCapture);
  return copy.turn() === perspective ? scoreFromTurnPov : -scoreFromTurnPov;
}

/**
 * Estimates tactical/positional complexity (0..100) from legal options, checks, and captures.
 */
export function estimateComplexityScore(game: MirrorChessGame): number {
  const moves = game.moves();
  if (moves.length === 0) return 0;

  let captures = 0;
  let checks = 0;
  for (const m of moves) {
    if (m.san.includes("x")) captures++;
    if (m.san.includes("+") || m.san.includes("#")) checks++;
  }

  let pieceCount = 0;
  const board = game.board();
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      if (board[r][c]) pieceCount++;
    }
  }

  const mobilityFactor = Math.min(45, Math.round((moves.length / 45) * 45));
  const captureFactor = Math.min(35, captures * 7);
  const checkFactor = Math.min(20, checks * 10);
  // Endgame criticality compensation: few legal moves in <=10-piece endgames still demand careful calculation
  const endgameCriticalityBonus = pieceCount <= 10 && moves.length >= 2 ? 22 : 0;

  return Math.min(100, mobilityFactor + captureFactor + checkFactor + endgameCriticalityBonus);
}

/**
 * Selects an AI sparring partner move tailored to the chosen human-centric persona.
 */
export function pickSparringMove(
  game: MirrorChessGame,
  persona: PersonaId
): LegalMoveOption | null {
  const moves = orderMoves(game.moves());
  if (moves.length === 0) return null;

  const copy = game.clone();
  const turnSign: 1 | -1 = copy.turn() === "w" ? 1 : -1;
  const searchDepth = persona === "tactical-explorer" ? 2 : 1;

  const scored: Array<{ move: LegalMoveOption; score: number }> = [];

  for (const m of moves.slice(0, 32)) {
    const played = copy.move(
      m.isCastle ? m.san.replace(/[+#]/g, "") : { from: m.from, to: m.to, promotion: m.promotion }
    );
    if (!played) continue;

    let score = -negamax(
      copy,
      searchDepth,
      -1000000,
      1000000,
      (turnSign * -1) as 1 | -1,
      played.isCapture
    );

    // Persona shaping
    const [toRow, toCol] = squareToIndices(m.to);
    const isCentral = toRow >= 2 && toRow <= 5 && toCol >= 2 && toCol <= 5;

    if (persona === "creative-sparring") {
      // Encourage asymmetrical / lively development & avoid instant repetitions
      if (isCentral) score += 12;
      if (m.san.includes("+") || m.isCastle) score += 10;
    } else if (persona === "calm-positional") {
      if (m.isCastle) score += 28;
      if (isCentral && !m.san.includes("x")) score += 14;
    } else if (persona === "tactical-explorer") {
      if (m.san.includes("x") || m.san.includes("+")) score += 20;
    }

    copy.undo();
    scored.push({ move: m, score });
  }

  scored.sort((a, b) => b.score - a.score);
  if (scored.length === 0) return moves[0];

  // Add controlled human-like variety so games don't feel robotic or identical every run
  const topScore = scored[0].score;
  const tolerance = persona === "creative-sparring" ? 45 : persona === "calm-positional" ? 30 : 18;
  const pool = scored.filter((item) => topScore - item.score <= tolerance).slice(0, 4);

  if (pool.length <= 1) return scored[0].move;
  const chosenIndex = Math.floor(Math.random() * pool.length);
  return pool[chosenIndex].move;
}
