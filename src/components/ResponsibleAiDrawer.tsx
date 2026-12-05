"use client";

import { useEffect, useState } from "react";
import { KeyRound, ShieldCheck, X } from "lucide-react";

interface ResponsibleAiDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  sessionApiKey: string;
  onSaveSessionApiKey: (key: string) => void;
}

export function ResponsibleAiDrawer({
  isOpen,
  onClose,
  sessionApiKey,
  onSaveSessionApiKey,
}: ResponsibleAiDrawerProps) {
  const [draftKey, setDraftKey] = useState(sessionApiKey);

  useEffect(() => {
    setDraftKey(sessionApiKey);
  }, [sessionApiKey, isOpen]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-[#1f1d1a]/45 backdrop-blur-[2px] flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-label="Responsible AI and Session Settings"
    >
      <div className="w-full max-w-md bg-[#fffdf9] h-full border-l border-[#dfd7c8] shadow-2xl p-6 overflow-y-auto flex flex-col justify-between gap-6">
        <div className="space-y-5">
          <div className="flex items-start justify-between gap-3 border-b border-[#efeae0] pb-4">
            <div className="flex items-center gap-2.5">
              <ShieldCheck className="w-5 h-5 text-[#1f6e54]" />
              <div>
                <h2 className="font-editorial text-lg font-semibold text-[#1f1d1a]">
                  Responsible AI &amp; Transparency
                </h2>
                <p className="text-xs text-[#5c554b]">
                  Built for human well-being over machine perfection
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-[#5c554b] hover:bg-[#f6f3ec] hover:text-[#1f1d1a] cursor-pointer"
              aria-label="Close Responsible AI drawer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <section className="space-y-2 text-xs text-[#1f1d1a] leading-relaxed">
            <h3 className="font-semibold uppercase tracking-wider text-[11px] text-[#5c554b]">
              1. Why We Hide Engine Evaluation Bars
            </h3>
            <p>
              Modern chess engines routinely trigger perfectionism, rote memorization, and
              burnout—echoing Bobby Fischer&apos;s disillusionment and Magnus Carlsen&apos;s
              fatigue with classical prep. MirrorBoard runs a lightweight evaluator strictly
              behind the scenes to gauge position complexity—never to shame you with
              decimal verdicts like <code className="font-mono-telemetry">-1.8</code>.
            </p>
          </section>

          <section className="space-y-2 text-xs text-[#1f1d1a] leading-relaxed">
            <h3 className="font-semibold uppercase tracking-wider text-[11px] text-[#5c554b]">
              2. What Signals Are Measured
            </h3>
            <ul className="list-disc pl-4 space-y-1 text-[#5c554b]">
              <li>
                <strong className="text-[#1f1d1a]">Move Tempo:</strong> Local browser clock
                between moves (or public <code className="font-mono-telemetry">[%clk]</code>{" "}
                tags from imported PGNs).
              </li>
              <li>
                <strong className="text-[#1f1d1a]">Behavioral Tempo Telemetry:</strong>{" "}
                Non-clinical pacing proxies including{" "}
                <code className="font-mono-telemetry">Fatigue / Overthink Signal</code>{" "}
                (extended pauses on calmer positions) and post-error rushing.
              </li>
              <li>
                <strong className="text-[#1f1d1a]">Self-vs-Self Storage:</strong> Session
                summaries are stored locally in your browser&apos;s{" "}
                <code className="font-mono-telemetry">localStorage</code>—never compared
                against external players.
              </li>
              <li>
                <strong className="text-[#1f1d1a]">Strict Fair-Play Boundary:</strong>{" "}
                MirrorBoard AI operates strictly offline against local sparring personas or
                post-game on completed PGNs—zero live-match assistance.
              </li>
            </ul>
          </section>

          <section className="space-y-2 text-xs text-[#1f1d1a] leading-relaxed rounded-xl border border-[#c57b2a]/30 bg-[#c57b2a]/8 p-3.5">
            <h3 className="font-semibold uppercase tracking-wider text-[11px] text-[#c57b2a]">
              3. Non-Clinical Wellness Disclaimer
            </h3>
            <p>
              MirrorBoard AI is a reflective chess companion—not a medical, psychological, or
              clinical diagnostic tool. If an imported PGN lacks clock timestamps, tempo
              analysis uses a neutral placeholder and clearly notes that limit.
            </p>
          </section>

          <section className="space-y-3 rounded-xl border border-[#dfd7c8] bg-[#f6f3ec] p-4">
            <div className="flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-[#1f6e54]" />
              <h3 className="text-xs font-semibold text-[#1f1d1a]">
                Optional Gemini API Key (Session-Only)
              </h3>
            </div>
            <p className="text-[11px] text-[#5c554b] leading-relaxed">
              Without an API key, MirrorBoard uses deterministic local heuristics (clearly
              labeled <code className="font-mono-telemetry">Local Heuristic</code>). Enter a
              Gemini key below if you want live{" "}
              <code className="font-mono-telemetry">@google/genai</code> reflections. Stored
              in <code className="font-mono-telemetry">sessionStorage</code> only and cleared
              when this tab closes.
            </p>
            <input
              type="password"
              value={draftKey}
              onChange={(e) => setDraftKey(e.target.value)}
              placeholder="Paste Gemini API key (optional)..."
              className="w-full rounded-lg border border-[#dfd7c8] bg-[#fffdf9] px-3 py-2 text-xs text-[#1f1d1a] focus:outline-none focus:ring-2 focus:ring-[#1f6e54]/35"
            />
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  onSaveSessionApiKey(draftKey.trim());
                  onClose();
                }}
                className="flex-1 rounded-lg bg-[#1f6e54] text-[#fffdf9] py-2 text-xs font-medium hover:bg-[#195a45] cursor-pointer"
              >
                Save for This Session
              </button>
              {sessionApiKey && (
                <button
                  type="button"
                  onClick={() => {
                    setDraftKey("");
                    onSaveSessionApiKey("");
                  }}
                  className="rounded-lg border border-[#dfd7c8] bg-[#fffdf9] px-3 py-2 text-xs text-[#b84a39] hover:bg-[#b84a39]/10 cursor-pointer"
                >
                  Clear
                </button>
              )}
            </div>
          </section>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="w-full rounded-lg border border-[#dfd7c8] py-2 text-xs font-medium text-[#1f1d1a] hover:bg-[#f6f3ec] cursor-pointer"
        >
          Back to MirrorBoard Studio
        </button>
      </div>
    </div>
  );
}
