"use client";

import { useState } from "react";
import {
  ChevronDown,
  ChevronUp,
  HeartHandshake,
  Sparkles,
  TrendingUp,
} from "lucide-react";
import type {
  MirrorCoachResponse,
  PsychologicalMetrics,
  SelfBaselineComparison,
} from "@/types/mirrorboard";

interface MirrorCoachPanelProps {
  metrics: PsychologicalMetrics;
  baseline: SelfBaselineComparison;
  reflection: MirrorCoachResponse | null;
  isLoadingReflection: boolean;
  playerNote: string;
  onPlayerNoteChange: (val: string) => void;
  onRequestReflection: () => void;
  canRequestReflection: boolean;
}

interface MeterSpec {
  label: string;
  value: number;
  barColor: string;
  helper: string;
}

export function MirrorCoachPanel({
  metrics,
  baseline,
  reflection,
  isLoadingReflection,
  playerNote,
  onPlayerNoteChange,
  onRequestReflection,
  canRequestReflection,
}: MirrorCoachPanelProps) {
  const [showTransparency, setShowTransparency] = useState(false);

  const meters: MeterSpec[] = [
    {
      label: "Composure",
      value: metrics.composureScore,
      barColor: "#1f6e54",
      helper: "Steady pacing & emotional equilibrium",
    },
    {
      label: "Creativity",
      value: metrics.creativityScore,
      barColor: "#2d7d63",
      helper: "Active, non-repetitive human ideas",
    },
    {
      label: "Tilt Risk",
      value: metrics.tiltRiskScore,
      barColor: "#b84a39",
      helper: "Post-mistake rushing impulses",
    },
    {
      label: "Fatigue / Overthink Signal",
      value: metrics.burnoutSignalScore,
      barColor: "#c57b2a",
      helper: "Overthinking calm routine positions",
    },
    {
      label: "Shadow Fixation",
      value: metrics.shadowFixationScore,
      barColor: "#7b628c",
      helper: "Fear-driven passive retreats",
    },
  ];

  return (
    <div className="space-y-4">
      {/* Gentle Mindful Check-In */}
      {metrics.activeIntervention && (
        <div
          className={`rounded-xl border p-4 flex items-start gap-3 ${
            metrics.riskLevel === "elevated"
              ? "border-[#b84a39]/40 bg-[#b84a39]/8"
              : "border-[#c57b2a]/40 bg-[#c57b2a]/10"
          }`}
        >
          <HeartHandshake
            className={`w-5 h-5 mt-0.5 shrink-0 ${
              metrics.riskLevel === "elevated" ? "text-[#b84a39]" : "text-[#c57b2a]"
            }`}
          />
          <div className="space-y-1">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#1f1d1a]">
              Mindful Check-In · Man vs. Himself
            </p>
            <p className="text-sm text-[#1f1d1a] leading-relaxed">
              {metrics.activeIntervention}
            </p>
          </div>
        </div>
      )}

      {/* 5 Behavioral Tempo Meters */}
      <div className="rounded-xl border border-[#dfd7c8] bg-[#fffdf9] p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-[#1f1d1a]">
              Behavioral Tempo Telemetry
            </h3>
            <p className="text-[11px] text-[#5c554b]">
              Non-clinical pacing proxies
            </p>
          </div>
          <span
            className={`text-[11px] font-medium px-2 py-0.5 rounded-full border ${
              metrics.riskLevel === "calm"
                ? "border-[#1f6e54]/30 bg-[#1f6e54]/10 text-[#1f6e54]"
                : metrics.riskLevel === "watch"
                  ? "border-[#c57b2a]/35 bg-[#c57b2a]/10 text-[#c57b2a]"
                  : "border-[#b84a39]/35 bg-[#b84a39]/10 text-[#b84a39]"
            }`}
          >
            {metrics.riskLevel === "calm"
              ? "Calm Rhythm"
              : metrics.riskLevel === "watch"
                ? "Tension Watch"
                : "Pause Recommended"}
          </span>
        </div>

        <p className="text-xs text-[#5c554b] leading-relaxed">
          {metrics.headlineInsight}
        </p>

        <div className="space-y-2.5 pt-1">
          {meters.map((m) => (
            <div key={m.label} className="space-y-1">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-[#1f1d1a]" title={m.helper}>
                  {m.label}
                </span>
                <span className="font-mono-telemetry text-[#5c554b]">{m.value}/100</span>
              </div>
              <div className="w-full h-2 rounded-full bg-[#efeae0] overflow-hidden">
                <div
                  className="h-full rounded-full transition-all duration-300"
                  style={{
                    width: `${m.value}%`,
                    backgroundColor: m.barColor,
                  }}
                />
              </div>
            </div>
          ))}
        </div>

        <div className="grid grid-cols-3 gap-2 pt-2 border-t border-[#efeae0] text-center">
          <div className="rounded-lg bg-[#f6f3ec] p-2">
            <div className="text-xs font-mono-telemetry font-semibold text-[#1f1d1a]">
              {(metrics.averageThinkTimeMs / 1000).toFixed(1)}s
            </div>
            <div className="text-[10px] text-[#5c554b]">Avg Tempo</div>
          </div>
          <div className="rounded-lg bg-[#f6f3ec] p-2">
            <div className="text-xs font-mono-telemetry font-semibold text-[#c57b2a]">
              {metrics.hesitationSpikesCount}
            </div>
            <div className="text-[10px] text-[#5c554b]">Hesitations</div>
          </div>
          <div className="rounded-lg bg-[#f6f3ec] p-2">
            <div className="text-xs font-mono-telemetry font-semibold text-[#b84a39]">
              {metrics.rushAfterErrorCount}
            </div>
            <div className="text-[10px] text-[#5c554b]">Rush Spikes</div>
          </div>
        </div>
      </div>

      {/* Self vs Self Baseline */}
      <div className="rounded-xl border border-[#dfd7c8] bg-[#fffdf9] p-4 space-y-2">
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#5c554b]">
          <TrendingUp className="w-4 h-4 text-[#1f6e54]" />
          Self-vs-Self Baseline
        </div>
        <p className="text-xs text-[#1f1d1a] leading-relaxed">{baseline.summary}</p>
      </div>

      {/* Mirror Coach Reflection */}
      <div className="rounded-xl border border-[#dfd7c8] bg-[#fffdf9] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-[#1f6e54]" />
            <h3 className="text-sm font-semibold text-[#1f1d1a]">Mirror Reflection</h3>
          </div>
          {reflection && (
            <span
              className={`text-[11px] font-medium px-2 py-0.5 rounded-full border ${
                reflection.source === "gemini"
                  ? "border-[#1f6e54]/35 bg-[#1f6e54]/10 text-[#1f6e54]"
                  : "border-[#dfd7c8] bg-[#f6f3ec] text-[#5c554b]"
              }`}
            >
              {reflection.source === "gemini"
                ? `Gemini AI (${reflection.modelUsed ?? "flash"})`
                : "Local Heuristic"}
            </span>
          )}
        </div>

        <div className="space-y-2">
          <label
            htmlFor="mirror-note-input"
            className="block text-xs text-[#5c554b]"
          >
            Optional reflection note (How did that game feel?):
          </label>
          <div className="flex gap-2">
            <input
              id="mirror-note-input"
              type="text"
              value={playerNote}
              onChange={(e) => onPlayerNoteChange(e.target.value)}
              placeholder="e.g., I felt tense after missing a tactic..."
              className="flex-1 rounded-lg border border-[#dfd7c8] bg-[#f6f3ec] px-3 py-1.5 text-xs text-[#1f1d1a] placeholder:text-[#5c554b]/60 focus:outline-none focus:ring-2 focus:ring-[#1f6e54]/35"
            />
            <button
              type="button"
              disabled={!canRequestReflection || isLoadingReflection}
              onClick={onRequestReflection}
              className="px-3 py-1.5 rounded-lg bg-[#1f6e54] text-[#fffdf9] text-xs font-medium hover:bg-[#195a45] disabled:opacity-45 transition-colors cursor-pointer"
            >
              {isLoadingReflection ? "Reflecting..." : reflection ? "Refresh" : "Reflect"}
            </button>
          </div>
        </div>

        {reflection ? (
          <div className="space-y-3 pt-2 border-t border-[#efeae0]">
            <h4 className="font-editorial text-base font-semibold text-[#1f1d1a]">
              {reflection.reflectionTitle}
            </h4>
            <p className="text-xs text-[#1f1d1a] leading-relaxed">
              {reflection.empatheticSummary}
            </p>

            <div className="space-y-1">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#1f6e54]">
                Creative &amp; Human Highlights
              </p>
              <ul className="space-y-1 text-xs text-[#1f1d1a] list-disc pl-4">
                {reflection.creativeHighlights.map((item, idx) => (
                  <li key={idx}>{item}</li>
                ))}
              </ul>
            </div>

            <div className="rounded-lg bg-[#f6f3ec] p-3 space-y-1.5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#5c554b]">
                Mental Pattern Observed
              </p>
              <p className="text-xs text-[#1f1d1a] leading-relaxed">
                {reflection.mentalPatternObservation}
              </p>
            </div>

            <div className="rounded-lg border border-[#1f6e54]/20 bg-[#1f6e54]/6 p-3 space-y-1">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#1f6e54]">
                Man vs. Himself Takeaway
              </p>
              <p className="text-xs text-[#1f1d1a] leading-relaxed">
                {reflection.manVsHimselfTakeaway}
              </p>
            </div>

            <p className="text-xs text-[#5c554b]">
              <strong className="text-[#1f1d1a]">Next Session Experiment:</strong>{" "}
              {reflection.nextSessionExperiment}
            </p>

            <button
              type="button"
              onClick={() => setShowTransparency((s) => !s)}
              className="inline-flex items-center gap-1 text-[11px] text-[#5c554b] hover:text-[#1f1d1a] cursor-pointer"
            >
              {showTransparency ? (
                <ChevronUp className="w-3.5 h-3.5" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" />
              )}
              AI Transparency Note
            </button>

            {showTransparency && (
              <p className="text-[11px] text-[#5c554b] bg-[#f6f3ec] p-2.5 rounded-lg border border-[#dfd7c8]">
                {reflection.transparencyNote}
              </p>
            )}
          </div>
        ) : (
          <p className="text-xs text-[#5c554b]">
            Play at least one move or load a demo scenario, then click{" "}
            <strong>Reflect</strong> to receive your Man vs. Himself analysis.
          </p>
        )}
      </div>
    </div>
  );
}
