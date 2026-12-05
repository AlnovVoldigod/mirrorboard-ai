/**
 * Pure FIDE Chess960 (Fischer Random) position generator using Scharnagl's algorithm (SP-ID 0..959).
 * SP-ID 518 always produces the standard classical back rank: RNBQKBNR.
 */

export type BackRankPiece = "R" | "N" | "B" | "Q" | "K";

const KNIGHT_PAIRS: ReadonlyArray<readonly [number, number]> = [
  [0, 1],
  [0, 2],
  [0, 3],
  [0, 4],
  [1, 2],
  [1, 3],
  [1, 4],
  [2, 3],
  [2, 4],
  [3, 4],
];

export const CLASSICAL_CHESS960_ID = 518;

export function getChess960BackRank(spId: number): BackRankPiece[] {
  if (!Number.isInteger(spId) || spId < 0 || spId > 959) {
    throw new RangeError(`Chess960 SP-ID must be an integer between 0 and 959 (got ${spId})`);
  }

  const rank: Array<BackRankPiece | null> = Array(8).fill(null);

  // 1. Light-squared bishop (indices 1, 3, 5, 7 -> b1, d1, f1, h1)
  const b1 = spId % 4;
  const n2 = Math.floor(spId / 4);
  rank[2 * b1 + 1] = "B";

  // 2. Dark-squared bishop (indices 0, 2, 4, 6 -> a1, c1, e1, g1)
  const b2 = n2 % 4;
  const n3 = Math.floor(n2 / 4);
  rank[2 * b2] = "B";

  // 3. Queen on one of the 6 remaining empty squares
  const q = n3 % 6;
  const n4 = Math.floor(n3 / 6);
  const emptyAfterBishops = rank
    .map((piece, idx) => (piece === null ? idx : -1))
    .filter((idx) => idx !== -1);
  rank[emptyAfterBishops[q]] = "Q";

  // 4. Two knights on 2 of the 5 remaining empty squares
  const emptyAfterQueen = rank
    .map((piece, idx) => (piece === null ? idx : -1))
    .filter((idx) => idx !== -1);
  const [kn1, kn2] = KNIGHT_PAIRS[n4];
  rank[emptyAfterQueen[kn1]] = "N";
  rank[emptyAfterQueen[kn2]] = "N";

  // 5. Remaining 3 empty squares are R, K, R in left-to-right order (king always between rooks)
  const remaining = rank
    .map((piece, idx) => (piece === null ? idx : -1))
    .filter((idx) => idx !== -1);
  rank[remaining[0]] = "R";
  rank[remaining[1]] = "K";
  rank[remaining[2]] = "R";

  return rank as BackRankPiece[];
}

export function getRandomChess960Id(excludeClassical = true): number {
  let id = Math.floor(Math.random() * 960);
  if (excludeClassical && id === CLASSICAL_CHESS960_ID) {
    id = (id + 1 + Math.floor(Math.random() * 959)) % 960;
  }
  return id;
}

export interface Chess960Metadata {
  spId: number;
  backRank: string;
  rookFiles: [string, string];
  kingFile: string;
  /** Standard FEN (uses Shredder-FEN castling files for non-standard positions, or KQkq for SP-ID 518) */
  shredderFen: string;
  /** Standard-style FEN without castling flags if standard KQkq doesn't apply */
  standardFenNoCastle: string;
}

const FILES = ["a", "b", "c", "d", "e", "f", "g", "h"] as const;

export function buildChess960Position(spId: number): Chess960Metadata {
  const pieces = getChess960BackRank(spId);
  const whiteRank = pieces.join("");
  const blackRank = whiteRank.toLowerCase();

  const rookIndices = pieces
    .map((p, idx) => (p === "R" ? idx : -1))
    .filter((idx) => idx !== -1);
  const kingIdx = pieces.indexOf("K");

  const rookFiles: [string, string] = [FILES[rookIndices[0]], FILES[rookIndices[1]]];
  const kingFile = FILES[kingIdx];

  const castlingShredder =
    spId === CLASSICAL_CHESS960_ID
      ? "KQkq"
      : `${rookFiles[1].toUpperCase()}${rookFiles[0].toUpperCase()}${rookFiles[1]}${rookFiles[0]}`;

  const boardPart = `${blackRank}/pppppppp/8/8/8/8/PPPPPPPP/${whiteRank}`;

  return {
    spId,
    backRank: whiteRank,
    rookFiles,
    kingFile,
    shredderFen: `${boardPart} w ${castlingShredder} - 0 1`,
    standardFenNoCastle: `${boardPart} w ${spId === CLASSICAL_CHESS960_ID ? "KQkq" : "-"} - 0 1`,
  };
}
