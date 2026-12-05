"use client";

import { useState } from "react";
import type { MoveTelemetry } from "@/types/mirrorboard";

interface MentalFlowChartProps {
  moves: MoveTelemetry[];
  activePly?: number | null;
  onSelectPly?: (ply: number) => void;
}

const FLAG_META: Record<
  MoveTelemetry["behavioralFlag"],
  { label: string; color: string }
> = {
  flow: { label: "Steady Flow", color: "#5c554b" },
  "creative-spark": { label: "Creative Spark", color: "#1f6e54" },
  hesitation: { label: "Hesitation Spike", color: "#c57b2a" },
  "rush-tilt": { label: "Post-Error Rush", color: "#b84a39" },
  "passive-drift": { label: "Shadow Drift", color: "#7b628c" },
};

export function MentalFlowChart({
  moves,
  activePly = null,
  onSelectPly,
}: MentalFlowChartProps) {
  const [hoveredPly, setHoveredPly] = useState<number | null>(null);

  if (moves.length === 0) {
    return (
      <div className="rounded-xl border border-[#dfd7c8] bg-[#fffdf9] p-4 text-center text-sm text-[#5c554b]">
        Make moves or load a game to chart your per-move behavioral tempo rhythm.
      </div>
    );
  }

  const width = 560;
  const height = 170;
  const padLeft = 38;
  const padRight = 18;
  const padTop = 18;
  const padBottom = 28;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const maxSec = Math.max(
    10,
    ...moves.map((m) => Math.ceil(m.thinkTimeMs / 1000))
  );

  const coords = moves.map((m, idx) => {
    const x =
      moves.length === 1
        ? padLeft + plotW / 2
        : padLeft + (idx / (moves.length - 1)) * plotW;
    const sec = m.thinkTimeMs / 1000;
    const y = padTop + plotH - (sec / maxSec) * plotH;
    return { x, y, move: m, sec };
  });

  const polylinePoints = coords.map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(" ");
  const inspected =
    coords.find((c) => c.move.ply === hoveredPly) ??
    coords.find((c) => c.move.ply === activePly) ??
    coords[coords.length - 1];

  return (
    <div className="rounded-xl border border-[#dfd7c8] bg-[#fffdf9] p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-[#1f1d1a]">
            Mental Flow &amp; Tempo Curve
          </h3>
          <p className="text-xs text-[#5c554b]">
            Click any node to jump the board to that exact decision moment.
          </p>
        </div>
        {inspected && (
          <div className="text-xs font-mono-telemetry px-2.5 py-1 rounded-md bg-[#f6f3ec] border border-[#dfd7c8] text-[#1f1d1a]">
            Move {inspected.move.moveNumber} ({inspected.move.san}) ·{" "}
            {inspected.sec.toFixed(1)}s · {FLAG_META[inspected.move.behavioralFlag].label}
          </div>
        )}
      </div>

      <div className="w-full overflow-x-auto">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full h-auto min-w-[320px]"
          role="img"
          aria-label="Mental flow and move think-time chart"
        >
          {/* Horizontal grid lines */}
          {[0, 0.5, 1].map((ratio) => {
            const y = padTop + plotH - ratio * plotH;
            const labelSec = Math.round(ratio * maxSec);
            return (
              <g key={ratio}>
                <line
                  x1={padLeft}
                  y1={y}
                  x2={width - padRight}
                  y2={y}
                  stroke="#e7dfd1"
                  strokeDasharray="3 3"
                />
                <text
                  x={padLeft - 6}
                  y={y + 3}
                  textAnchor="end"
                  fontSize="10"
                  fill="#5c554b"
                  className="font-mono-telemetry"
                >
                  {labelSec}s
                </text>
              </g>
            );
          })}

          {/* Connecting tempo line */}
          {coords.length > 1 && (
            <polyline
              fill="none"
              stroke="#9e8264"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              points={polylinePoints}
            />
          )}

          {/* Move nodes */}
          {(() => {
            const count = coords.length;
            const labelStep = count <= 15 ? 1 : count <= 50 ? 5 : 10;
            const lastX = coords[count - 1]?.x ?? 0;

            return coords.map(({ x, y, move }, idx) => {
              const meta = FLAG_META[move.behavioralFlag];
              const isSelected = move.ply === activePly || move.ply === hoveredPly;
              const isFirst = idx === 0;
              const isLast = idx === count - 1;
              const showLabel =
                isFirst ||
                isLast ||
                (idx % labelStep === 0 && lastX - x >= 24);

              return (
                <g
                  key={move.ply}
                  className={onSelectPly ? "cursor-pointer" : "cursor-default"}
                  onMouseEnter={() => setHoveredPly(move.ply)}
                  onMouseLeave={() => setHoveredPly(null)}
                  onClick={() => onSelectPly?.(move.ply)}
                >
                  {isSelected && (
                    <circle cx={x} cy={y} r={8.5} fill={meta.color} opacity={0.2} />
                  )}
                  <circle
                    cx={x}
                    cy={y}
                    r={isSelected ? 5.5 : 4.2}
                    fill={meta.color}
                    stroke="#fffdf9"
                    strokeWidth="1.5"
                  />
                  {showLabel && (
                    <text
                      x={x}
                      y={height - 8}
                      textAnchor="middle"
                      fontSize="9.5"
                      fill="#5c554b"
                      className="font-mono-telemetry"
                    >
                      {move.moveNumber}
                    </text>
                  )}
                </g>
              );
            });
          })()}
        </svg>
      </div>

      {/* Legend */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 pt-1 border-t border-[#efeae0] text-[11px] text-[#5c554b]">
        {(Object.keys(FLAG_META) as MoveTelemetry["behavioralFlag"][]).map((key) => (
          <span key={key} className="inline-flex items-center gap-1.5">
            <span
              className="w-2.5 h-2.5 rounded-full inline-block"
              style={{ backgroundColor: FLAG_META[key].color }}
            />
            {FLAG_META[key].label}
          </span>
        ))}
      </div>
    </div>
  );
}
