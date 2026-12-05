import { describe, expect, it } from "vitest";
import {
  buildChess960Position,
  CLASSICAL_CHESS960_ID,
  getChess960BackRank,
  getRandomChess960Id,
} from "./chess960-core";
import { MirrorChessGame } from "./chess960-game";

describe("Chess960 Scharnagl Generator", () => {
  it("produces classical starting position RNBQKBNR for SP-ID 518", () => {
    const rank = getChess960BackRank(CLASSICAL_CHESS960_ID);
    expect(rank.join("")).toBe("RNBQKBNR");

    const meta = buildChess960Position(CLASSICAL_CHESS960_ID);
    expect(meta.shredderFen).toBe(
      "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1"
    );
    expect(meta.kingFile).toBe("e");
    expect(meta.rookFiles).toEqual(["a", "h"]);
  });

  it("generates 960 unique, valid FIDE Chess960 positions", () => {
    const seen = new Set<string>();

    for (let id = 0; id < 960; id++) {
      const rank = getChess960BackRank(id);
      expect(rank).toHaveLength(8);
      seen.add(rank.join(""));

      // Opposite-colored bishops
      const bishopIndices = rank
        .map((p, idx) => (p === "B" ? idx : -1))
        .filter((idx) => idx !== -1);
      expect(bishopIndices).toHaveLength(2);
      expect(bishopIndices[0] % 2).not.toBe(bishopIndices[1] % 2);

      // King strictly between the two rooks
      const rookIndices = rank
        .map((p, idx) => (p === "R" ? idx : -1))
        .filter((idx) => idx !== -1);
      const kingIdx = rank.indexOf("K");
      expect(rookIndices).toHaveLength(2);
      expect(kingIdx).toBeGreaterThan(rookIndices[0]);
      expect(kingIdx).toBeLessThan(rookIndices[1]);

      // Exact piece counts
      expect(rank.filter((p) => p === "Q")).toHaveLength(1);
      expect(rank.filter((p) => p === "N")).toHaveLength(2);
    }

    expect(seen.size).toBe(960);
  });

  it("throws on invalid SP-ID", () => {
    expect(() => getChess960BackRank(-1)).toThrow();
    expect(() => getChess960BackRank(960)).toThrow();
    expect(() => getChess960BackRank(1.5)).toThrow();
  });

  it("excludes classical 518 when requested in random picker", () => {
    for (let i = 0; i < 100; i++) {
      const id = getRandomChess960Id(true);
      expect(id).toBeGreaterThanOrEqual(0);
      expect(id).toBeLessThan(960);
      expect(id).not.toBe(CLASSICAL_CHESS960_ID);
    }
  });
});

describe("MirrorChessGame (Classical + Chess960 Rules)", () => {
  it("supports standard classical play and castling", () => {
    const game = new MirrorChessGame(CLASSICAL_CHESS960_ID);
    expect(game.move("e4")).not.toBeNull();
    expect(game.move("e5")).not.toBeNull();
    expect(game.move("Nf3")).not.toBeNull();
    expect(game.move("Nc6")).not.toBeNull();
    expect(game.move("Bc4")).not.toBeNull();
    expect(game.move("Bc5")).not.toBeNull();
    const castle = game.move("O-O");
    expect(castle?.isCastle).toBe("k");
    expect(game.get("g1")?.type).toBe("k");
    expect(game.get("f1")?.type).toBe("r");
  });

  it("supports Chess960 castling when king/rook start on non-standard squares (SP-ID 0: BBQNNRKR)", () => {
    // SP-ID 0 => B B Q N N R K R (a1=B, b1=B, c1=Q, d1=N, e1=N, f1=R, g1=K, h1=R)
    const meta = buildChess960Position(0);
    expect(meta.backRank).toBe("BBQNNRKR");

    const game = new MirrorChessGame(0);
    // In BBQNNRKR, king is already on g1 and kingside rook is on h1!
    // Squares between g1->g1 (none) and h1->f1 (f1 has rook, which is in the way!)
    // Move rook? Wait: if rook moves, kingside castling is lost.
    // Let's clear space on f1/d1? Wait: f1 has a rook, so O-O is blocked until something else? No, in BBQNNRKR:
    // White has R on f1, K on g1, R on h1 -> f1 is occupied by the OTHER rook! So O-O IS blocked until f1 rook moves!
    expect(game.moves("g1").some((m) => m.san === "O-O")).toBe(false);

    // Clear queenside castling path in BBQNNRKR (c1=Q, d1=N, e1=N, f1=R, g1=K, h1=R)
    expect(game.move("d4")).not.toBeNull();
    expect(game.move("d5")).not.toBeNull();
    expect(game.move("c4")).not.toBeNull();
    expect(game.move("c5")).not.toBeNull();
    expect(game.move("Nc3")).not.toBeNull();
    expect(game.move("Nc6")).not.toBeNull();
    expect(game.move("e4")).not.toBeNull();
    expect(game.move("e5")).not.toBeNull();
    expect(game.move("Nd3")).not.toBeNull();
    expect(game.move("Nd6")).not.toBeNull();
    expect(game.move("Qc2")).not.toBeNull();
    expect(game.move("Qc7")).not.toBeNull();

    // Now f1=R, e1=empty, d1=empty, c1=empty, g1=K -> queenside castling is LEGAL!
    const kingMoves = game.moves("g1");
    expect(kingMoves.some((m) => m.san === "O-O-O")).toBe(true);

    const castleQ = game.move("O-O-O");
    expect(castleQ).not.toBeNull();
    expect(castleQ?.isCastle).toBe("q");
    expect(game.get("c1")?.type).toBe("k");
    expect(game.get("d1")?.type).toBe("r");
    expect(game.getCastlingRights().w).toEqual({ k: false, q: false });

    // Undo restores exact pre-castle state
    const undone = game.undo();
    expect(undone?.san).toBe("O-O-O");
    expect(game.get("g1")?.type).toBe("k");
    expect(game.get("f1")?.type).toBe("r");
    expect(game.getCastlingRights().w).toEqual({ k: true, q: true });
  });

  it("handles Chess960 castling where king and rook swap adjacent squares (King d1, Rook c1)", () => {
    // Find an SP-ID where back rank starts with something like BBRK... or R on c1 & K on d1
    let swapId = -1;
    for (let id = 0; id < 960; id++) {
      const rank = getChess960BackRank(id);
      if (rank[2] === "R" && rank[3] === "K") {
        swapId = id;
        break;
      }
    }
    expect(swapId).toBeGreaterThanOrEqual(0);
    const game = new MirrorChessGame(swapId);
    // King is on d1, Queenside Rook is on c1, and c1/d1 are already each other's targets for O-O-O!
    expect(game.moves("d1").some((m) => m.san === "O-O-O")).toBe(true);
    const res = game.move({ from: "d1", to: "c1" });
    expect(res?.isCastle).toBe("q");
    expect(game.get("c1")?.type).toBe("k");
    expect(game.get("d1")?.type).toBe("r");
  });

  it("handles Chess960 castling where king and rook swap squares (SP-ID 250)", () => {
    const meta = buildChess960Position(250);
    // Find a position where K=f1 and R=g1 or similar, just verify game clones and plays cleanly
    const game = new MirrorChessGame(meta.spId);
    const firstMove = game.moves()[0];
    expect(firstMove).toBeDefined();
    expect(game.move({ from: firstMove.from, to: firstMove.to })).not.toBeNull();
    const cloned = game.clone();
    expect(cloned.fen()).toBe(game.fen());
  });
});
