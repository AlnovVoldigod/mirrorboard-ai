"use client";

import { useState } from "react";
import type { Color, Piece, PieceSymbol, Square } from "chess.js";
import type { LegalMoveOption } from "@/lib/chess960-game";
import { ChessPieceSvg } from "./ChessPieces";

const FILES = ["a", "b", "c", "d", "e", "f", "g", "h"] as const;
const RANKS = [8, 7, 6, 5, 4, 3, 2, 1] as const;

interface PendingPromotion {
  from: Square;
  to: Square;
}

export type BoardTheme = "wood" | "sage";

export interface ChessBoardProps {
  board: (Piece | null)[][];
  turn: Color;
  orientation: Color;
  interactive: boolean;
  boardTheme?: BoardTheme;
  isChess960?: boolean;
  inCheck?: boolean;
  lastMove?: { from: Square; to: Square } | null;
  focusSquares?: string[];
  legalMoves: LegalMoveOption[];
  onMove: (move: { from: Square; to: Square; promotion?: PieceSymbol } | string) => void;
}

export function ChessBoard({
  board,
  turn,
  orientation,
  interactive,
  boardTheme = "wood",
  isChess960 = false,
  inCheck = false,
  lastMove = null,
  focusSquares = [],
  legalMoves,
  onMove,
}: ChessBoardProps) {
  const [selectedSquare, setSelectedSquare] = useState<Square | null>(null);
  const [dragFrom, setDragFrom] = useState<Square | null>(null);
  const [pendingPromotion, setPendingPromotion] = useState<PendingPromotion | null>(null);

  const displayRanks = orientation === "w" ? RANKS : [...RANKS].reverse();
  const displayFiles = orientation === "w" ? FILES : [...FILES].reverse();

  const activeOrigin = selectedSquare ?? dragFrom;
  const movesFromActive = activeOrigin
    ? legalMoves.filter((m) => m.from === activeOrigin)
    : [];
  const targetSet = new Set(movesFromActive.map((m) => m.to));
  // Chess960: castling is triggered by moving the King onto its own castling Rook
  const castleTargetSet = new Set(
    isChess960 ? movesFromActive.filter((m) => Boolean(m.isCastle)).map((m) => m.to) : []
  );
  const focusSet = new Set(focusSquares);

  const castleKingside = isChess960
    ? legalMoves.find((m) => m.isCastle === "k")
    : undefined;
  const castleQueenside = isChess960
    ? legalMoves.find((m) => m.isCastle === "q")
    : undefined;

  function getPieceAt(sq: Square): Piece | null {
    const fileIdx = FILES.indexOf(sq[0] as (typeof FILES)[number]);
    const rankNum = Number(sq[1]);
    const rowIdx = 8 - rankNum;
    return board[rowIdx]?.[fileIdx] ?? null;
  }

  function attemptMove(from: Square, to: Square) {
    const matching = legalMoves.filter((m) => m.from === from && m.to === to);
    if (matching.length === 0) return false;

    const hasPromotion = matching.some((m) => Boolean(m.promotion));
    if (hasPromotion) {
      setPendingPromotion({ from, to });
      setSelectedSquare(null);
      return true;
    }

    const castle = matching.find((m) => Boolean(m.isCastle));
    if (castle && isChess960) {
      onMove(castle.san.replace(/[+#]/g, ""));
    } else {
      onMove({ from, to });
    }
    setSelectedSquare(null);
    setDragFrom(null);
    return true;
  }

  function handleSquareClick(sq: Square) {
    if (!interactive) return;
    if (pendingPromotion) return;

    if (selectedSquare && selectedSquare !== sq) {
      if (attemptMove(selectedSquare, sq)) {
        return;
      }
    }

    const piece = getPieceAt(sq);
    if (piece && piece.color === turn) {
      setSelectedSquare((prev) => (prev === sq ? null : sq));
    } else {
      setSelectedSquare(null);
    }
  }

  const lightSquareColor = boardTheme === "sage" ? "#F2EFE6" : "#EAE1CF";
  const darkSquareColor = boardTheme === "sage" ? "#76907E" : "#9E8264";

  return (
    <div className="flex flex-col items-center gap-2.5 w-full">
      <div
        className="relative w-full aspect-square rounded-xl overflow-hidden border border-stone-300/80 shadow-sm"
        style={{ backgroundColor: lightSquareColor }}
      >
        <div className="grid grid-cols-8 grid-rows-8 w-full h-full">
          {displayRanks.map((rank) =>
            displayFiles.map((file) => {
              const sq = `${file}${rank}` as Square;
              const fileIdx = FILES.indexOf(file);
              const isDark = (fileIdx + rank) % 2 === 1;
              const piece = getPieceAt(sq);
              const isSelected = selectedSquare === sq;
              const isTarget = targetSet.has(sq);
              const isLast = lastMove && (lastMove.from === sq || lastMove.to === sq);
              const isFocused = focusSet.has(sq);
              const isCheckedKing =
                inCheck && piece && piece.type === "k" && piece.color === turn;

              const showRankLabel = file === displayFiles[0];
              const showFileLabel = rank === displayRanks[displayRanks.length - 1];

              return (
                <div
                  key={sq}
                  role="button"
                  tabIndex={interactive ? 0 : -1}
                  aria-label={`Square ${sq}${piece ? ` ${piece.color === "w" ? "white" : "black"} ${piece.type}` : ""}${castleTargetSet.has(sq) ? " (castling target)" : ""}`}
                  onClick={() => handleSquareClick(sq)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      handleSquareClick(sq);
                    }
                  }}
                  onDragOver={(e) => {
                    if (interactive) e.preventDefault();
                  }}
                  onDrop={(e) => {
                    if (!interactive) return;
                    e.preventDefault();
                    const origin = (e.dataTransfer.getData("text/plain") || dragFrom) as Square;
                    if (origin) {
                      attemptMove(origin, sq);
                    }
                    setDragFrom(null);
                  }}
                  className={`relative flex items-center justify-center transition-colors select-none ${
                    interactive ? "cursor-pointer" : "cursor-default"
                  }`}
                  style={{
                    backgroundColor: isDark ? darkSquareColor : lightSquareColor,
                  }}
                >
                  {/* Last move warm highlight */}
                  {isLast && (
                    <span className="absolute inset-0 bg-amber-300/35 pointer-events-none" />
                  )}

                  {/* Selected square highlight */}
                  {isSelected && (
                    <span className="absolute inset-0 bg-emerald-500/30 ring-2 ring-inset ring-emerald-700/70 pointer-events-none" />
                  )}

                  {/* Creative Spark focus square */}
                  {isFocused && (
                    <span className="absolute inset-0 bg-emerald-500/25 ring-2 ring-inset ring-emerald-700/80 pointer-events-none" />
                  )}

                  {/* Check halo */}
                  {isCheckedKing && (
                    <span className="absolute inset-0 bg-rose-600/35 pointer-events-none" />
                  )}

                  {/* Coordinates */}
                  {showRankLabel && (
                    <span
                      className="absolute top-0.5 left-1 text-[10px] font-semibold leading-none pointer-events-none select-none"
                      style={{
                        color: isDark ? lightSquareColor : darkSquareColor,
                        opacity: 0.9,
                      }}
                    >
                      {rank}
                    </span>
                  )}
                  {showFileLabel && (
                    <span
                      className="absolute bottom-0.5 right-1 text-[10px] font-semibold leading-none pointer-events-none select-none"
                      style={{
                        color: isDark ? lightSquareColor : darkSquareColor,
                        opacity: 0.9,
                      }}
                    >
                      {file}
                    </span>
                  )}

                  {/* Piece SVG */}
                  {piece && (
                    <div
                      draggable={interactive && piece.color === turn}
                      onDragStart={(e) => {
                        if (!interactive || piece.color !== turn) return;
                        e.dataTransfer.setData("text/plain", sq);
                        setDragFrom(sq);
                        setSelectedSquare(sq);
                      }}
                      onDragEnd={() => setDragFrom(null)}
                      className={`w-[82%] h-[82%] z-10 flex items-center justify-center select-none transition-transform duration-150 ${
                        interactive && piece.color === turn
                          ? "cursor-grab active:cursor-grabbing hover:scale-[1.04]"
                          : ""
                      }`}
                    >
                      <ChessPieceSvg type={piece.type} color={piece.color} />
                    </div>
                  )}

                  {/* Legal target indicator */}
                  {isTarget && !piece && (
                    <span className="w-3 h-3 rounded-full bg-stone-900/20 z-20 pointer-events-none" />
                  )}
                  {isTarget && piece && !castleTargetSet.has(sq) && (
                    <span className="absolute inset-1 rounded-full ring-4 ring-inset ring-stone-900/20 z-20 pointer-events-none" />
                  )}
                  {castleTargetSet.has(sq) && (
                    <>
                      <span className="absolute inset-0.5 rounded-md ring-2 ring-inset ring-emerald-700/70 bg-emerald-500/15 z-20 pointer-events-none" />
                      <span className="absolute top-0.5 right-0.5 z-30 px-1 rounded bg-emerald-800 text-[8px] font-semibold text-[#FCFBF7] leading-tight pointer-events-none">
                        {movesFromActive.find((m) => m.to === sq && m.isCastle)?.san ?? "O-O"}
                      </span>
                    </>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* Promotion Modal */}
        {pendingPromotion && (
          <div className="absolute inset-0 bg-[#1f1d1a]/55 backdrop-blur-[2px] z-30 flex items-center justify-center p-4">
            <div className="bg-[#fffdf9] border border-[#dfd7c8] rounded-xl p-4 shadow-xl text-center">
              <p className="text-xs font-medium uppercase tracking-wider text-[#5c554b] mb-3">
                Choose Promotion
              </p>
              <div className="flex items-center gap-2">
                {(["q", "r", "b", "n"] as PieceSymbol[]).map((promo) => (
                  <button
                    key={promo}
                    type="button"
                    onClick={() => {
                      onMove({
                        from: pendingPromotion.from,
                        to: pendingPromotion.to,
                        promotion: promo,
                      });
                      setPendingPromotion(null);
                    }}
                    className="w-12 h-12 rounded-lg border border-[#dfd7c8] bg-[#f6f3ec] hover:bg-[#eae1cf] p-1.5 transition-colors cursor-pointer"
                    aria-label={`Promote to ${promo}`}
                  >
                    <ChessPieceSvg type={promo} color={turn} />
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Explicit Chess960 Castling quick buttons whenever legal */}
      {interactive && isChess960 && (castleKingside || castleQueenside) && (
        <div className="flex flex-wrap items-center justify-center gap-2">
          <span className="text-xs text-[#5c554b]">Chess960 Castling available:</span>
          {castleKingside && (
            <button
              type="button"
              onClick={() => onMove("O-O")}
              className="px-2.5 py-1 text-xs font-medium rounded-md border border-[#1f6e54]/35 bg-[#1f6e54]/10 text-[#1f6e54] hover:bg-[#1f6e54]/20 transition-colors cursor-pointer"
            >
              Castle O-O (g-file)
            </button>
          )}
          {castleQueenside && (
            <button
              type="button"
              onClick={() => onMove("O-O-O")}
              className="px-2.5 py-1 text-xs font-medium rounded-md border border-[#1f6e54]/35 bg-[#1f6e54]/10 text-[#1f6e54] hover:bg-[#1f6e54]/20 transition-colors cursor-pointer"
            >
              Castle O-O-O (c-file)
            </button>
          )}
        </div>
      )}
    </div>
  );
}
