import { Chess, type Color, type Move, type Piece, type PieceSymbol, type Square } from "chess.js";
import { buildChess960Position, CLASSICAL_CHESS960_ID } from "./chess960-core";

export interface Castling960State {
  w: { k: boolean; q: boolean };
  b: { k: boolean; q: boolean };
}

export interface LegalMoveOption {
  from: Square;
  to: Square;
  san: string;
  promotion?: PieceSymbol;
  isCastle?: "k" | "q";
}

export interface UnifiedMove {
  from: Square;
  to: Square;
  san: string;
  uci: string;
  color: Color;
  piece: PieceSymbol;
  captured?: PieceSymbol;
  promotion?: PieceSymbol;
  isCastle?: "k" | "q";
  isCapture: boolean;
  isCheck: boolean;
  fenBefore: string;
  fenAfter: string;
}

interface Snapshot {
  /** Full FEN before the move (lightweight fallback when native undo history is unavailable) */
  fen: string;
  castling960: Castling960State;
  move: UnifiedMove;
  /** True when the move was executed through chess.js native move() (undoable natively) */
  native: boolean;
  /** Repetition key of the position before the move */
  keyBefore: string;
}

interface CastleCandidate {
  side: "k" | "q";
  from: Square;
  rookFrom: Square;
  kingTo: Square;
  rookTo: Square;
  san: "O-O" | "O-O-O";
}

const FILES = ["a", "b", "c", "d", "e", "f", "g", "h"] as const;

function fileIndex(sq: Square): number {
  return FILES.indexOf(sq[0] as (typeof FILES)[number]);
}

function makeSquare(fileIdx: number, rank: 1 | 8): Square {
  return `${FILES[fileIdx]}${rank}` as Square;
}

function rangeInclusive(a: number, b: number): number[] {
  const step = a <= b ? 1 : -1;
  const out: number[] = [];
  for (let i = a; step > 0 ? i <= b : i >= b; i += step) {
    out.push(i);
  }
  return out;
}

function copyRights(r: Castling960State): Castling960State {
  return { w: { ...r.w }, b: { ...r.b } };
}

function normalizeCastleSan(input: string): string {
  return input.replace(/[+#!?]/g, "").replace(/0/g, "O").trim();
}

/**
 * Chess game engine supporting both Classical Chess and full FIDE Chess960 (Fischer Random),
 * including accurate Chess960 castling rules, explicit repetition tracking, and O(1) undo/clone.
 *
 * Chess960 castling UX (Lichess / Chess.com convention): castling is triggered by moving the
 * King onto its own castling Rook. Moving the King to an empty adjacent square is always a
 * normal King move.
 */
export class MirrorChessGame {
  private chess: Chess;
  public readonly spId: number;
  public readonly isChess960: boolean;
  private readonly initialKingFileIdx: number;
  private readonly initialQueenRookFileIdx: number;
  private readonly initialKingRookFileIdx: number;
  private castling960: Castling960State;
  private historyStack: Snapshot[] = [];
  /** Number of consecutive native chess.js moves on the current `this.chess` instance */
  private nativeStackDepth = 0;
  /** Explicit repetition tracking: key = placement + side to move + castling rights + en passant */
  private positionCounts: Map<string, number> = new Map();
  private currentKey: string;

  constructor(spId = CLASSICAL_CHESS960_ID) {
    this.spId = spId;
    this.isChess960 = spId !== CLASSICAL_CHESS960_ID;
    const meta = buildChess960Position(spId);

    this.initialKingFileIdx = FILES.indexOf(meta.kingFile as (typeof FILES)[number]);
    this.initialQueenRookFileIdx = FILES.indexOf(meta.rookFiles[0] as (typeof FILES)[number]);
    this.initialKingRookFileIdx = FILES.indexOf(meta.rookFiles[1] as (typeof FILES)[number]);

    // Chess960: load board without classical castling flags; castling is managed explicitly.
    this.chess = this.isChess960 ? new Chess(meta.standardFenNoCastle) : new Chess();

    this.castling960 = {
      w: { k: true, q: true },
      b: { k: true, q: true },
    };

    this.currentKey = this.computeKey(this.chess.fen());
    this.positionCounts.set(this.currentKey, 1);
  }

  /**
   * Creates a game from an arbitrary position. The Chess960 SP-ID defines the original
   * King/Rook files used by castling rules. For Chess960, the FEN castling field is ignored
   * in favor of `castlingRights`.
   */
  public static fromFen(
    spId: number,
    fen: string,
    castlingRights: Castling960State = { w: { k: true, q: true }, b: { k: true, q: true } }
  ): MirrorChessGame {
    const game = new MirrorChessGame(spId);
    let effectiveFen = fen.trim();
    if (game.isChess960) {
      const parts = effectiveFen.split(/\s+/);
      if (parts.length >= 3) parts[2] = "-";
      effectiveFen = parts.join(" ");
    }
    game.chess = new Chess(effectiveFen);
    game.castling960 = copyRights(castlingRights);
    game.historyStack = [];
    game.nativeStackDepth = 0;
    game.currentKey = game.computeKey(game.chess.fen());
    game.positionCounts = new Map([[game.currentKey, 1]]);
    return game;
  }

  private castleRightsString(): string {
    const r = this.castling960;
    const s = `${r.w.k ? "K" : ""}${r.w.q ? "Q" : ""}${r.b.k ? "k" : ""}${r.b.q ? "q" : ""}`;
    return s || "-";
  }

  /** Repetition key: first 4 FEN fields (with explicit Chess960 castling rights). */
  private computeKey(fen: string): string {
    const parts = fen.split(" ");
    const castle = this.isChess960 ? this.castleRightsString() : parts[2];
    return `${parts[0]} ${parts[1]} ${castle} ${parts[3]}`;
  }

  private incrementKey(key: string): void {
    this.positionCounts.set(key, (this.positionCounts.get(key) ?? 0) + 1);
  }

  private decrementKey(key: string): void {
    const count = this.positionCounts.get(key) ?? 0;
    if (count <= 1) {
      this.positionCounts.delete(key);
    } else {
      this.positionCounts.set(key, count - 1);
    }
  }

  public fen(): string {
    return this.chess.fen();
  }

  public turn(): Color {
    return this.chess.turn();
  }

  public board(): (ReturnType<Chess["board"]>[number][number])[][] {
    return this.chess.board();
  }

  public get(square: Square): Piece | undefined {
    return this.chess.get(square);
  }

  public inCheck(): boolean {
    return this.chess.inCheck();
  }

  public isCheckmate(): boolean {
    return this.chess.isCheckmate() && this.getCastleMovesForCurrentTurn().length === 0;
  }

  public isStalemate(): boolean {
    return this.chess.isStalemate() && this.getCastleMovesForCurrentTurn().length === 0;
  }

  /** How many times the current position (placement, side, castling, en passant) has occurred. */
  public repetitionCount(): number {
    return this.positionCounts.get(this.currentKey) ?? 0;
  }

  public isThreefoldRepetition(): boolean {
    return this.repetitionCount() >= 3;
  }

  public isDraw(): boolean {
    return (
      this.chess.isInsufficientMaterial() ||
      this.isThreefoldRepetition() ||
      this.chess.isDrawByFiftyMoves() ||
      this.isStalemate()
    );
  }

  public isGameOver(): boolean {
    return this.isCheckmate() || this.isDraw();
  }

  public moveNumber(): number {
    return this.chess.moveNumber();
  }

  public getHistory(): UnifiedMove[] {
    return this.historyStack.map((s) => s.move);
  }

  public getCastlingRights(): Castling960State {
    if (!this.isChess960) {
      return {
        w: this.chess.getCastlingRights("w"),
        b: this.chess.getCastlingRights("b"),
      };
    }
    return copyRights(this.castling960);
  }

  private getInitialSquares(color: Color): {
    rank: 1 | 8;
    kingSq: Square;
    kRookSq: Square;
    qRookSq: Square;
  } {
    const rank: 1 | 8 = color === "w" ? 1 : 8;
    return {
      rank,
      kingSq: makeSquare(this.initialKingFileIdx, rank),
      kRookSq: makeSquare(this.initialKingRookFileIdx, rank),
      qRookSq: makeSquare(this.initialQueenRookFileIdx, rank),
    };
  }

  private buildCastleCandidate(color: Color, side: "k" | "q"): CastleCandidate {
    const { rank, kingSq, kRookSq, qRookSq } = this.getInitialSquares(color);
    return {
      side,
      from: kingSq,
      rookFrom: side === "k" ? kRookSq : qRookSq,
      kingTo: makeSquare(side === "k" ? 6 : 2, rank),
      rookTo: makeSquare(side === "k" ? 5 : 3, rank),
      san: side === "k" ? "O-O" : "O-O-O",
    };
  }

  private canCastle960(color: Color, side: "k" | "q"): boolean {
    if (!this.isChess960) return false;
    if (!this.castling960[color][side]) return false;
    if (this.chess.inCheck()) return false;

    const cand = this.buildCastleCandidate(color, side);
    const rank: 1 | 8 = color === "w" ? 1 : 8;
    const kingFrom = this.initialKingFileIdx;
    const rookFromIdx = side === "k" ? this.initialKingRookFileIdx : this.initialQueenRookFileIdx;
    const kingToIdx = fileIndex(cand.kingTo);
    const rookToIdx = fileIndex(cand.rookTo);

    const kingPiece = this.chess.get(cand.from);
    const rookPiece = this.chess.get(cand.rookFrom);
    if (!kingPiece || kingPiece.type !== "k" || kingPiece.color !== color) return false;
    if (!rookPiece || rookPiece.type !== "r" || rookPiece.color !== color) return false;

    // 1. Every square on the King path and Rook path must be vacant, except the castling King & Rook.
    const kingPath = rangeInclusive(kingFrom, kingToIdx);
    const rookPath = rangeInclusive(rookFromIdx, rookToIdx);
    for (const f of new Set([...kingPath, ...rookPath])) {
      if (f === kingFrom || f === rookFromIdx) continue;
      if (this.chess.get(makeSquare(f, rank))) return false;
    }

    // 2. Simulate lifting BOTH the King and the castling Rook before testing attacks,
    //    so a Rook that currently shields the King's path cannot hide an attack.
    const enemy: Color = color === "w" ? "b" : "w";
    const sim = new Chess(this.chess.fen(), { skipValidation: true });
    sim.remove(cand.from);
    sim.remove(cand.rookFrom);

    for (const f of kingPath) {
      if (f === kingFrom) continue; // origin already verified via inCheck() on the real board
      if (sim.isAttacked(makeSquare(f, rank), enemy)) return false;
    }

    // 3. The final position after castling must not leave the King in check.
    sim.put({ type: "k", color }, cand.kingTo);
    sim.put({ type: "r", color }, cand.rookTo);
    if (sim.isAttacked(cand.kingTo, enemy)) return false;

    return true;
  }

  private getCastleMovesForCurrentTurn(): CastleCandidate[] {
    if (!this.isChess960) return [];
    const color = this.chess.turn();
    const out: CastleCandidate[] = [];
    if (this.canCastle960(color, "k")) out.push(this.buildCastleCandidate(color, "k"));
    if (this.canCastle960(color, "q")) out.push(this.buildCastleCandidate(color, "q"));
    return out;
  }

  /**
   * Returns all legal moves for the current position (optionally filtered by origin square).
   * In Chess960, castling is exposed ONLY as King -> own castling Rook square.
   */
  public moves(square?: Square): LegalMoveOption[] {
    const baseMoves: LegalMoveOption[] = (
      this.chess.moves({ verbose: true, square }) as Move[]
    ).map((m) => ({
      from: m.from,
      to: m.to,
      san: m.san,
      promotion: m.promotion,
      isCastle: m.isKingsideCastle()
        ? ("k" as const)
        : m.isQueensideCastle()
          ? ("q" as const)
          : undefined,
    }));

    if (!this.isChess960) {
      return baseMoves;
    }

    for (const cm of this.getCastleMovesForCurrentTurn()) {
      if (square && square !== cm.from) continue;
      baseMoves.push({
        from: cm.from,
        to: cm.rookFrom,
        san: cm.san,
        isCastle: cm.side,
      });
    }

    return baseMoves;
  }

  private update960CastlingRightsAfterMove(from: Square, to: Square, mover: Color): void {
    const wSq = this.getInitialSquares("w");
    const bSq = this.getInitialSquares("b");

    if (mover === "w") {
      if (from === wSq.kingSq) {
        this.castling960.w.k = false;
        this.castling960.w.q = false;
      }
      if (from === wSq.kRookSq) this.castling960.w.k = false;
      if (from === wSq.qRookSq) this.castling960.w.q = false;
    } else {
      if (from === bSq.kingSq) {
        this.castling960.b.k = false;
        this.castling960.b.q = false;
      }
      if (from === bSq.kRookSq) this.castling960.b.k = false;
      if (from === bSq.qRookSq) this.castling960.b.q = false;
    }

    // A rook captured on its home square loses that castling right
    if (to === wSq.kRookSq) this.castling960.w.k = false;
    if (to === wSq.qRookSq) this.castling960.w.q = false;
    if (to === bSq.kRookSq) this.castling960.b.k = false;
    if (to === bSq.qRookSq) this.castling960.b.q = false;
  }

  public move(
    input: string | { from: Square; to: Square; promotion?: PieceSymbol }
  ): UnifiedMove | null {
    const fenBefore = this.chess.fen();
    const keyBefore = this.currentKey;
    const prevCastling = copyRights(this.castling960);
    const mover = this.chess.turn();

    // Chess960 castling: SAN "O-O"/"O-O-O" or King dropped onto its own castling Rook.
    if (this.isChess960) {
      const castles = this.getCastleMovesForCurrentTurn();
      const matchedCastle = castles.find((cm) => {
        if (typeof input === "string") {
          return normalizeCastleSan(input) === cm.san;
        }
        return input.from === cm.from && input.to === cm.rookFrom;
      });

      if (matchedCastle) {
        const nextChess = new Chess(fenBefore, { skipValidation: true });
        nextChess.remove(matchedCastle.from);
        nextChess.remove(matchedCastle.rookFrom);
        nextChess.put({ type: "k", color: mover }, matchedCastle.kingTo);
        nextChess.put({ type: "r", color: mover }, matchedCastle.rookTo);

        // Toggle turn, clear en passant, advance clocks
        const parts = nextChess.fen().split(" ");
        const nextTurn = mover === "w" ? "b" : "w";
        const halfMoves = Number(parts[4]) + 1;
        const fullMoves = mover === "b" ? Number(parts[5]) + 1 : Number(parts[5]);
        const updatedFen = `${parts[0]} ${nextTurn} - - ${halfMoves} ${fullMoves}`;

        this.chess = new Chess(updatedFen);
        this.nativeStackDepth = 0;
        this.castling960[mover].k = false;
        this.castling960[mover].q = false;

        const fenAfter = this.chess.fen();
        this.currentKey = this.computeKey(fenAfter);
        this.incrementKey(this.currentKey);

        const isCheck = this.chess.inCheck();
        const sanSuffix = this.isCheckmate() ? "#" : isCheck ? "+" : "";

        const unified: UnifiedMove = {
          from: matchedCastle.from,
          to: matchedCastle.kingTo,
          san: `${matchedCastle.san}${sanSuffix}`,
          uci: `${matchedCastle.from}${matchedCastle.rookFrom}`,
          color: mover,
          piece: "k",
          isCastle: matchedCastle.side,
          isCapture: false,
          isCheck,
          fenBefore,
          fenAfter,
        };

        this.historyStack.push({
          fen: fenBefore,
          castling960: prevCastling,
          move: unified,
          native: false,
          keyBefore,
        });
        return unified;
      }
    }

    let res: Move;
    try {
      res = this.chess.move(input);
    } catch {
      return null;
    }
    if (!res) return null;
    this.nativeStackDepth++;

    if (this.isChess960) {
      this.update960CastlingRightsAfterMove(res.from, res.to, mover);
    }

    const fenAfter = res.after;
    this.currentKey = this.computeKey(fenAfter);
    this.incrementKey(this.currentKey);

    const unified: UnifiedMove = {
      from: res.from,
      to: res.to,
      san: res.san,
      uci: `${res.from}${res.to}${res.promotion ?? ""}`,
      color: res.color,
      piece: res.piece,
      captured: res.captured,
      promotion: res.promotion,
      isCastle: res.isKingsideCastle() ? "k" : res.isQueensideCastle() ? "q" : undefined,
      isCapture: res.isCapture(),
      isCheck: res.san.includes("+") || res.san.includes("#"),
      fenBefore,
      fenAfter,
    };

    this.historyStack.push({
      fen: fenBefore,
      castling960: prevCastling,
      move: unified,
      native: true,
      keyBefore,
    });
    return unified;
  }

  /**
   * Undo the last move. Normal moves use chess.js native undo (O(1));
   * Chess960 castles (or moves made before a clone/castle boundary) restore a lightweight snapshot.
   */
  public undo(): UnifiedMove | null {
    const snap = this.historyStack.pop();
    if (!snap) return null;

    this.decrementKey(this.currentKey);

    let restoredNatively = false;
    if (snap.native && this.nativeStackDepth > 0) {
      const undone = this.chess.undo();
      if (undone) {
        this.nativeStackDepth--;
        restoredNatively = true;
      }
    }
    if (!restoredNatively) {
      this.chess = new Chess(snap.fen);
      this.nativeStackDepth = 0;
    }

    this.castling960 = copyRights(snap.castling960);
    this.currentKey = snap.keyBefore;
    return snap.move;
  }

  /**
   * Copies the current state without replaying history from move 1:
   * FEN, Chess960 castling rights, repetition counts, and a shallow copy of immutable snapshots.
   */
  public clone(): MirrorChessGame {
    const copy = new MirrorChessGame(this.spId);
    copy.chess = new Chess(this.chess.fen());
    copy.castling960 = copyRights(this.castling960);
    copy.historyStack = this.historyStack.slice();
    copy.nativeStackDepth = 0;
    copy.positionCounts = new Map(this.positionCounts);
    copy.currentKey = this.currentKey;
    return copy;
  }
}

export function getSquareFileIndex(sq: Square): number {
  return fileIndex(sq);
}
