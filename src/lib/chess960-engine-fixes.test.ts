import { describe, expect, it } from "vitest";
import { getChess960BackRank } from "./chess960-core";
import { MirrorChessGame } from "./chess960-game";
import { evaluatePositionForSideCp } from "./silent-engine";
import { analyzeMoveTelemetry } from "./telemetry";

function findSpId(predicate: (rank: string[]) => boolean): number {
  for (let id = 0; id < 960; id++) {
    if (predicate(getChess960BackRank(id))) return id;
  }
  throw new Error("No matching SP-ID");
}

/** Deterministic PRNG (mulberry32) so stress games are reproducible */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function playRandomGame(spId: number, targetPlies: number, seed: number): MirrorChessGame | null {
  const rand = mulberry32(seed);
  const game = new MirrorChessGame(spId);
  for (let i = 0; i < targetPlies; i++) {
    const moves = game.moves();
    if (moves.length === 0) return null;
    const m = moves[Math.floor(rand() * moves.length)];
    const played = game.move(
      m.isCastle && game.isChess960 ? m.san : { from: m.from, to: m.to, promotion: m.promotion }
    );
    if (!played) throw new Error(`Generated move rejected: ${m.san}`);
  }
  return game;
}

function playLongGame(spId: number, targetPlies: number): MirrorChessGame {
  for (let seed = 1; seed < 200; seed++) {
    const g = playRandomGame(spId, targetPlies, seed);
    if (g) return g;
  }
  throw new Error("Could not generate a long game");
}

describe("Bug 1: Chess960 castling must not rely on the castling Rook shielding the King", () => {
  // Queenside rook on b1 and King on d1 => O-O-O moves King d1->c1 and Rook b1->d1
  const spId = findSpId((r) => r[1] === "R" && r[3] === "K");

  it("rejects O-O-O when a Black Rook on a1 is only blocked by the castling Rook on b1", () => {
    const game = MirrorChessGame.fromFen(spId, "4k3/8/8/8/8/8/8/rR1K4 w - - 0 1", {
      w: { k: false, q: true },
      b: { k: false, q: false },
    });
    expect(game.inCheck()).toBe(false);
    expect(game.moves("d1").some((m) => m.isCastle)).toBe(false);
    expect(game.move("O-O-O")).toBeNull();
    expect(game.move({ from: "d1", to: "b1" })).toBeNull();
    // Board unchanged
    expect(game.get("d1")?.type).toBe("k");
    expect(game.get("b1")?.type).toBe("r");
  });

  it("still allows the same O-O-O when no attacker hides behind the castling Rook", () => {
    const game = MirrorChessGame.fromFen(spId, "4k3/8/8/8/8/8/8/1R1K4 w - - 0 1", {
      w: { k: false, q: true },
      b: { k: false, q: false },
    });
    expect(game.moves("d1").some((m) => m.isCastle === "q" && m.to === "b1")).toBe(true);
    const res = game.move("O-O-O");
    expect(res?.isCastle).toBe("q");
    expect(game.get("c1")?.type).toBe("k");
    expect(game.get("d1")?.type).toBe("r");
    expect(game.get("b1")).toBeUndefined();
  });

  it("rejects castling whose final position leaves the King in check", () => {
    // King b1, kingside Rook h1? Use King f1 / Rook h1 with Black Rook on g8 attacking g1
    const kSide = findSpId((r) => r[5] === "K" && r[7] === "R");
    const game = MirrorChessGame.fromFen(kSide, "4k1r1/8/8/8/8/8/8/5K1R w - - 0 1", {
      w: { k: true, q: false },
      b: { k: false, q: false },
    });
    expect(game.moves("f1").some((m) => m.isCastle)).toBe(false);
    expect(game.move("O-O")).toBeNull();
  });
});

describe("Bug 2: King one-step move vs Chess960 castling (King -> own Rook convention)", () => {
  const spId = findSpId((r) => r[5] === "K" && r[7] === "R");
  const fen = "4k3/8/8/8/8/8/8/5K1R w - - 0 1";
  const rights = { w: { k: true, q: false }, b: { k: false, q: false } };

  it("treats f1->g1 as a normal King move", () => {
    const game = MirrorChessGame.fromFen(spId, fen, rights);
    const toG1 = game.moves("f1").filter((m) => m.to === "g1");
    expect(toG1).toHaveLength(1);
    expect(toG1[0].isCastle).toBeUndefined();

    const res = game.move({ from: "f1", to: "g1" });
    expect(res?.san).toBe("Kg1");
    expect(res?.isCastle).toBeUndefined();
    expect(game.get("g1")?.type).toBe("k");
    expect(game.get("h1")?.type).toBe("r");
    expect(game.get("f1")).toBeUndefined();
    // King moved => castling rights lost
    expect(game.getCastlingRights().w).toEqual({ k: false, q: false });
  });

  it("treats f1->h1 (King onto own Rook) as O-O", () => {
    const game = MirrorChessGame.fromFen(spId, fen, rights);
    const castle = game.moves("f1").find((m) => m.to === "h1");
    expect(castle?.isCastle).toBe("k");
    expect(castle?.san).toBe("O-O");

    const res = game.move({ from: "f1", to: "h1" });
    expect(res?.isCastle).toBe("k");
    expect(res?.san).toBe("O-O");
    expect(game.get("g1")?.type).toBe("k");
    expect(game.get("f1")?.type).toBe("r");
    expect(game.get("h1")).toBeUndefined();

    // Undo restores exact pre-castle state and rights
    expect(game.undo()?.san).toBe("O-O");
    expect(game.get("f1")?.type).toBe("k");
    expect(game.get("h1")?.type).toBe("r");
    expect(game.getCastlingRights().w).toEqual({ k: true, q: false });
  });
});

describe("Bug 3: Explicit threefold repetition tracking survives undo() storms", () => {
  const shuffle = ["Nf3", "Nf6", "Ng1", "Ng8", "Nf3", "Nf6", "Ng1"];

  it("detects threefold after heavy move/undo exploration on the same instance", () => {
    const game = new MirrorChessGame();
    for (const san of shuffle) expect(game.move(san)).not.toBeNull();
    expect(game.isThreefoldRepetition()).toBe(false);
    const before = game.repetitionCount();

    // Simulate negamax-style exploration: hundreds of move/undo pairs, two plies deep
    for (let iter = 0; iter < 20; iter++) {
      for (const m of game.moves()) {
        expect(game.move({ from: m.from, to: m.to, promotion: m.promotion })).not.toBeNull();
        for (const reply of game.moves().slice(0, 6)) {
          game.move({ from: reply.from, to: reply.to, promotion: reply.promotion });
          game.undo();
        }
        game.undo();
      }
    }
    expect(game.repetitionCount()).toBe(before);
    expect(game.getHistory()).toHaveLength(shuffle.length);

    expect(game.move("Ng8")).not.toBeNull();
    expect(game.repetitionCount()).toBe(3);
    expect(game.isThreefoldRepetition()).toBe(true);
    expect(game.isDraw()).toBe(true);
    expect(game.isGameOver()).toBe(true);
    // Silent engine (negamax with internal undo) sees the draw
    expect(evaluatePositionForSideCp(game, "w", 2)).toBe(0);

    // Undo drops the count back
    game.undo();
    expect(game.isThreefoldRepetition()).toBe(false);
  });

  it("keeps repetition counts accurate across clone() and Chess960 castle undo", () => {
    const base = new MirrorChessGame();
    for (const san of shuffle) base.move(san);
    const cloned = base.clone();
    for (let i = 0; i < 50; i++) {
      evaluatePositionForSideCp(cloned, "w", 2);
    }
    expect(cloned.move("Ng8")).not.toBeNull();
    expect(cloned.isThreefoldRepetition()).toBe(true);
    // Original untouched by clone exploration
    expect(base.isThreefoldRepetition()).toBe(false);

    // Chess960: King d1 / Rook c1 => O-O-O available at the start position
    const swapId = findSpId((r) => r[2] === "R" && r[3] === "K");
    const g960 = new MirrorChessGame(swapId);
    expect(g960.repetitionCount()).toBe(1);
    for (let i = 0; i < 50; i++) {
      expect(g960.move({ from: "d1", to: "c1" })?.isCastle).toBe("q");
      g960.undo();
    }
    expect(g960.repetitionCount()).toBe(1);
    expect(g960.getCastlingRights().w).toEqual({ k: true, q: true });
  });
});

describe("Bug 4: clone()/undo() avoid quadratic replay on long games", () => {
  it("plays and analyzes a 130-ply Chess960 game quickly and undoes back to the start", () => {
    const spId = 42;
    const t0 = performance.now();
    const game = playLongGame(spId, 130);
    expect(game.getHistory()).toHaveLength(130);

    // Clone at the end of a long game must be cheap (no replay from move 1)
    const tClone = performance.now();
    let lastClone = game;
    for (let i = 0; i < 300; i++) lastClone = game.clone();
    const cloneMs = (performance.now() - tClone) / 300;
    expect(lastClone.fen()).toBe(game.fen());
    expect(lastClone.repetitionCount()).toBe(game.repetitionCount());
    expect(cloneMs).toBeLessThan(2);

    // Telemetry-style analysis of every ply (clone + silent eval per move)
    const replay = new MirrorChessGame(spId);
    for (const mv of game.getHistory()) {
      const before = replay.clone();
      const played = replay.move(
        mv.isCastle && replay.isChess960 ? mv.san : { from: mv.from, to: mv.to, promotion: mv.promotion }
      );
      expect(played).not.toBeNull();
      analyzeMoveTelemetry(before, played!, 3000, [], 1);
    }
    expect(replay.fen()).toBe(game.fen());

    // Undo everything (mix of native undo and snapshot fallback) back to the initial position
    const fresh = new MirrorChessGame(spId);
    const clonedLong = game.clone();
    while (clonedLong.undo()) {
      /* unwind */
    }
    expect(clonedLong.fen()).toBe(fresh.fen());
    expect(clonedLong.repetitionCount()).toBe(1);

    const totalMs = performance.now() - t0;
    expect(totalMs).toBeLessThan(15000);
  });

  it("clone cost does not grow with game length", () => {
    const short = playLongGame(518, 10);
    const long = playLongGame(518, 140);

    const time = (g: MirrorChessGame) => {
      const start = performance.now();
      for (let i = 0; i < 400; i++) g.clone();
      return (performance.now() - start) / 400;
    };
    time(short); // warm-up
    const shortMs = time(short);
    const longMs = time(long);
    // Old implementation replayed every ply (~14x slower at 140 vs 10 plies)
    expect(longMs).toBeLessThan(Math.max(shortMs * 4, 0.5));
  });
});
