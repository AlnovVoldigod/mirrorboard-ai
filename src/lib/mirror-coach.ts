import { GoogleGenAI } from "@google/genai";
import { z } from "zod";
import type {
  ChessMode,
  CreativeSparkOption,
  CreativeSparkResponse,
  MirrorCoachResponse,
  MoveTelemetry,
  PlayerSide,
  PsychologicalMetrics,
  SelfBaselineComparison,
} from "@/types/mirrorboard";

export interface MirrorReflectionMoveSummary {
  moveNumber: number;
  san: string;
  thinkTimeMs: number;
  creativityScore: number;
  behavioralFlag: MoveTelemetry["behavioralFlag"];
}

export interface MirrorReflectionInput {
  title: string;
  mode: ChessMode;
  chess960Id?: number;
  metrics: PsychologicalMetrics;
  moves: MirrorReflectionMoveSummary[];
  baseline?: SelfBaselineComparison;
  playerReflectionNote?: string;
}

export interface LegalMoveSample {
  from: string;
  to: string;
  san: string;
  isCapture?: boolean;
  isCheck?: boolean;
  isCastle?: boolean;
}

export interface CreativeSparkInput {
  fen: string;
  mode: ChessMode;
  spId?: number;
  turn: PlayerSide;
  recentSans: string[];
  legalMoveSamples: LegalMoveSample[];
}

const MirrorCoachLlmSchema = z.object({
  reflectionTitle: z.string().min(3).max(120),
  empatheticSummary: z.string().min(10).max(900),
  creativeHighlights: z.array(z.string().min(3).max(260)).min(1).max(4),
  mentalPatternObservation: z.string().min(10).max(700),
  manVsHimselfTakeaway: z.string().min(10).max(600),
  nextSessionExperiment: z.string().min(10).max(500),
});

const CreativeSparkLlmSchema = z.object({
  antiPerfectionReminder: z.string().min(8).max(260),
  ideas: z
    .array(
      z.object({
        conceptName: z.string().min(3).max(90),
        humanIdea: z.string().min(8).max(320),
        whyItFitsJoyFirst: z.string().min(8).max(280),
        candidateFocusSquares: z.array(z.string().regex(/^[a-h][1-8]$/)).min(1).max(4),
      })
    )
    .min(1)
    .max(3),
});

const DEFAULT_TRANSPARENCY =
  "MirrorBoard analyzes your local move timing, position complexity, and behavioral rhythm without exposing engine evaluation scores. Reflections are non-clinical coaching prompts designed for creative well-being.";

function formatSeconds(ms: number): string {
  return `${(ms / 1000).toFixed(1)}s`;
}

export function buildLocalHeuristicReflection(
  input: MirrorReflectionInput,
  fallbackReason?: string
): MirrorCoachResponse {
  const { metrics, moves, mode, chess960Id, baseline, playerReflectionNote } = input;

  const creativeMoves = [...moves]
    .filter((m) => m.behavioralFlag === "creative-spark" || m.creativityScore >= 60)
    .sort((a, b) => b.creativityScore - a.creativityScore)
    .slice(0, 3);

  const hesitationMoves = moves.filter((m) => m.behavioralFlag === "hesitation");
  const rushMoves = moves.filter((m) => m.behavioralFlag === "rush-tilt");
  const passiveMoves = moves.filter((m) => m.behavioralFlag === "passive-drift");

  let reflectionTitle = "Calm Curiosity Over Engine Perfection";
  let mentalPatternObservation = metrics.headlineInsight;
  let manVsHimselfTakeaway =
    "Like Magnus Carlsen stepping toward Freestyle Chess, your best moments appeared when you trusted intuition instead of hunting flawless theoretical accuracy.";
  let nextSessionExperiment =
    "Play one short Chess960 game where you narrate your intended plan in one simple sentence before each key exchange.";

  if (
    metrics.tiltRiskScore >= metrics.burnoutSignalScore &&
    metrics.tiltRiskScore >= metrics.shadowFixationScore &&
    metrics.tiltRiskScore >= 30
  ) {
    reflectionTitle = "Breaking the Post-Mistake Rush Spiral";
    const rushSample = rushMoves
      .slice(0, 2)
      .map((m) => `move ${m.moveNumber} (${m.san} in ${formatSeconds(m.thinkTimeMs)})`)
      .join(" and ");
    mentalPatternObservation = rushSample
      ? `After sharp material or positional shifts, your pace accelerated into ${rushSample}. Rushing after an error often signals frustration rather than lack of chess skill.`
      : metrics.headlineInsight;
    manVsHimselfTakeaway =
      "Hikaru Nakamura spoke openly about the 'psychological damage' of playing under an opponent's or engine's shadow. Once an inaccuracy happens, the true opponent is the urge to immediately win back validation.";
    nextSessionExperiment =
      "Whenever you lose material or feel surprised, enforce a mandatory 8-second hands-off reset before touching a piece.";
  } else if (
    metrics.burnoutSignalScore >= metrics.tiltRiskScore &&
    metrics.burnoutSignalScore >= metrics.shadowFixationScore &&
    metrics.burnoutSignalScore >= 30
  ) {
    reflectionTitle = "Releasing the Burden of Memorized Perfection";
    const hesSample = hesitationMoves
      .slice(0, 2)
      .map((m) => `move ${m.moveNumber} (${m.san}, ${formatSeconds(m.thinkTimeMs)})`)
      .join(" and ");
    mentalPatternObservation = hesSample
      ? `Extended pauses appeared on calm/routine positions such as ${hesSample}. Spending heavy mental energy where positions are still balanced is a classic early sign of perfectionism fatigue.`
      : metrics.headlineInsight;
    manVsHimselfTakeaway =
      "Bobby Fischer grew disillusioned with chess ('I hate chess') when rote opening prep crowded out pure play. If routine moves feel heavy, your mind is craving novelty over memorization.";
    nextSessionExperiment =
      "Switch to Freestyle Chess960 for your next two sessions and cap routine opening decisions at 6 seconds to protect mental stamina.";
  } else if (metrics.shadowFixationScore >= 35) {
    reflectionTitle = "Stepping Out of Defensive Shadow Play";
    const pasSample = passiveMoves
      .slice(0, 2)
      .map((m) => `move ${m.moveNumber} (${m.san})`)
      .join(" and ");
    mentalPatternObservation = pasSample
      ? `Retreating moves like ${pasSample} appeared in playable positions—suggesting caution driven by fear of making a mistake rather than concrete danger.`
      : metrics.headlineInsight;
    manVsHimselfTakeaway =
      "Comparing yourself against an imagined flawless rival shrinks your ambition on the board. Freedom returns when you allow yourself to play active, imperfect human chess.";
    nextSessionExperiment =
      "Commit to exploring at least one forward pawn break or piece outpost per middlegame, regardless of whether it feels risky.";
  }

  const creativeHighlights =
    creativeMoves.length > 0
      ? creativeMoves.map(
          (m) =>
            `Move ${m.moveNumber} (${m.san}): demonstrated active initiative (creativity ${m.creativityScore}/100, think time ${formatSeconds(m.thinkTimeMs)}).`
        )
      : [
          `Maintained a ${metrics.composureScore}/100 composure score across ${moves.length} recorded moves with an average tempo of ${formatSeconds(metrics.averageThinkTimeMs)}.`,
        ];

  const modeContext =
    mode === "chess960"
      ? `in Freestyle Chess960${chess960Id !== undefined ? ` (SP-ID #${chess960Id})` : ""}`
      : mode === "classical"
        ? "in Classical mode"
        : "from your imported game";

  const baselineLine =
    baseline && baseline.priorSessionsCount > 0
      ? ` ${baseline.summary}`
      : " This reflection establishes a personal baseline measured strictly against yourself.";

  const noteLine =
    playerReflectionNote && playerReflectionNote.trim().length > 0
      ? ` Your note ("${playerReflectionNote.trim().slice(0, 140)}") aligns with treating chess as a self-discovery mirror rather than an exam.`
      : "";

  const empatheticSummary = `Across ${moves.length} moves ${modeContext}, your Composure registered ${metrics.composureScore}/100 and Creativity ${metrics.creativityScore}/100.${baselineLine}${noteLine}`;

  const transparencySuffix = fallbackReason
    ? ` Generated via local deterministic telemetry heuristics (${fallbackReason}).`
    : " Generated via local deterministic telemetry heuristics (no external Gemini API key active).";

  return {
    source: "local-heuristic",
    reflectionTitle,
    empatheticSummary,
    creativeHighlights,
    mentalPatternObservation,
    manVsHimselfTakeaway,
    nextSessionExperiment,
    transparencyNote: `${DEFAULT_TRANSPARENCY}${transparencySuffix}`,
  };
}

export function buildLocalCreativeSparks(
  input: CreativeSparkInput
): CreativeSparkResponse {
  const { mode, spId, turn, legalMoveSamples } = input;
  const sideLabel = turn === "w" ? "White" : "Black";

  const castles = legalMoveSamples.filter((m) => m.isCastle || m.san.startsWith("O-O"));
  const checksOrCaptures = legalMoveSamples.filter((m) => m.isCheck || m.isCapture);
  const centralOrWingMoves = legalMoveSamples.filter((m) =>
    ["c", "d", "e", "f", "g", "h"].includes(m.to[0])
  );

  const pickSquares = (list: LegalMoveSample[], fallbackOffset = 0): string[] => {
    const unique = Array.from(new Set(list.map((m) => m.to))).slice(0, 3);
    if (unique.length > 0) return unique;
    const alt = legalMoveSamples.slice(fallbackOffset, fallbackOffset + 2).map((m) => m.to);
    return alt.length > 0 ? alt : ["e4", "d4"];
  };

  const ideas: CreativeSparkOption[] = [];

  if (castles.length > 0) {
    ideas.push({
      conceptName:
        mode === "chess960"
          ? `Freestyle King Harmony (#${spId ?? "960"})`
          : "Tuck the King & Connect Rooks",
      humanIdea: `As ${sideLabel}, consider completing castling (${castles[0].san}) to free your rooks and reduce calculation tension.`,
      whyItFitsJoyFirst:
        "A safer king lets you explore imaginative middlegame ideas without worrying about sudden back-rank tactics.",
      candidateFocusSquares: pickSquares(castles),
    });
  } else {
    ideas.push({
      conceptName: "Central Tension & Piece Activity",
      humanIdea: `Look for ways to claim space or improve your least active minor piece toward the center as ${sideLabel}.`,
      whyItFitsJoyFirst:
        "Focusing on piece harmony keeps you engaged in real strategic storytelling rather than memorizing forced lines.",
      candidateFocusSquares: pickSquares(centralOrWingMoves, 0),
    });
  }

  ideas.push({
    conceptName:
      checksOrCaptures.length > 0 ? "Dynamic Initiative Probe" : "Quiet Prophylaxis & Balance",
    humanIdea:
      checksOrCaptures.length > 0
        ? `Ask what changes if you create immediate concrete questions (${checksOrCaptures
            .slice(0, 2)
            .map((m) => m.san)
            .join(" or ")}) instead of waiting passively.`
        : "Take a breath and check which opponent piece wants to become active next, then gently contest its target square.",
    whyItFitsJoyFirst:
      "Playing for initiative honors curiosity over fear—even if an engine might prefer passive caution.",
    candidateFocusSquares: pickSquares(
      checksOrCaptures.length > 0 ? checksOrCaptures : centralOrWingMoves,
      2
    ),
  });

  const nonCastleSamples = legalMoveSamples.filter((m) => !m.isCastle);
  ideas.push({
    conceptName: "Unscripted Flank or Pawn Break",
    humanIdea:
      nonCastleSamples.length > 0
        ? `Notice unorthodox lanes like ${nonCastleSamples
            .slice(-2)
            .map((m) => m.san)
            .join(" / ")} to break symmetry and keep the game uniquely yours.`
        : "Challenge the current pawn structure to open fresh diagonals for your bishops.",
    whyItFitsJoyFirst:
      "Inspired by Fischer Random & Freestyle Chess: fresh, asymmetric structures reward human creativity over rote book recall.",
    candidateFocusSquares: pickSquares(nonCastleSamples.slice(-3), 1),
  });

  return {
    source: "local-heuristic",
    antiPerfectionReminder:
      "No evaluation bars here—pick the plan that excites your curiosity, not a computer's top decimal.",
    ideas: ideas.slice(0, 3),
  };
}

export interface SampledMoveWindow {
  totalMoves: number;
  wasSampled: boolean;
  moves: MirrorReflectionMoveSummary[];
}

/**
 * Token-efficient sampling for long games (>30 moves):
 * - Always keeps opening moves (first 7)
 * - Always keeps midgame anomaly/crisis points (tilt, hesitation, passive drift, time trouble, creative sparks; up to 12)
 * - Always keeps the full late-game/endgame window (last 22 moves through the final move)
 */
export function sampleMovesForPrompt(
  moves: MirrorReflectionMoveSummary[]
): SampledMoveWindow {
  if (moves.length <= 30) {
    return {
      totalMoves: moves.length,
      wasSampled: false,
      moves: [...moves],
    };
  }

  const OPENING_COUNT = 7;
  const ENDGAME_COUNT = 22;
  const MAX_MIDGAME_ANOMALIES = 12;

  const selectedIndices = new Set<number>();

  // 1. Opening phase
  for (let i = 0; i < Math.min(OPENING_COUNT, moves.length); i++) {
    selectedIndices.add(i);
  }

  // 2. Full endgame / late-game window
  const endgameStart = Math.max(OPENING_COUNT, moves.length - ENDGAME_COUNT);
  for (let i = endgameStart; i < moves.length; i++) {
    selectedIndices.add(i);
  }

  // 3. Midgame critical/anomaly points between opening and endgame
  const midgameCandidates: Array<{ idx: number; priority: number }> = [];
  for (let i = OPENING_COUNT; i < endgameStart; i++) {
    const m = moves[i];
    let priority = 0;
    if (m.behavioralFlag === "rush-tilt") priority += 5;
    else if (m.behavioralFlag === "hesitation") priority += 4;
    else if (m.behavioralFlag === "passive-drift") priority += 3;
    else if (m.behavioralFlag === "creative-spark") priority += 2;

    if (m.thinkTimeMs >= 15000) priority += 2;
    if (m.thinkTimeMs <= 1200) priority += 2;

    if (priority > 0) {
      midgameCandidates.push({ idx: i, priority });
    }
  }

  midgameCandidates
    .sort((a, b) => b.priority - a.priority || a.idx - b.idx)
    .slice(0, MAX_MIDGAME_ANOMALIES)
    .forEach((c) => selectedIndices.add(c.idx));

  const sorted = Array.from(selectedIndices)
    .sort((a, b) => a - b)
    .map((idx) => moves[idx]);

  return {
    totalMoves: moves.length,
    wasSampled: true,
    moves: sorted,
  };
}

class GeminiTimeoutError extends Error {
  constructor(timeoutMs: number) {
    super(`Gemini request timed out after ${timeoutMs}ms`);
    this.name = "GeminiTimeoutError";
  }
}

async function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  let timerId: ReturnType<typeof setTimeout> | undefined;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timerId = setTimeout(() => reject(new GeminiTimeoutError(timeoutMs)), timeoutMs);
  });
  try {
    return await Promise.race([promise, timeoutPromise]);
  } finally {
    if (timerId !== undefined) clearTimeout(timerId);
  }
}

function extractJsonText(raw: string): string {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  return fenced ? fenced[1].trim() : trimmed;
}

export async function generateMirrorReflection(
  input: MirrorReflectionInput,
  options?: { apiKey?: string; model?: string; timeoutMs?: number }
): Promise<MirrorCoachResponse> {
  const apiKey = options?.apiKey?.trim() || "";
  if (!apiKey) {
    return buildLocalHeuristicReflection(input);
  }

  const model = options?.model?.trim() || process.env.GEMINI_MODEL || "gemini-2.5-flash";
  const timeoutMs = options?.timeoutMs ?? 9000;
  const sampledWindow = sampleMovesForPrompt(input.moves);

  try {
    const ai = new GoogleGenAI({ apiKey });
    const prompt = [
      "You are MirrorBoard AI, a deeply empathetic chess mental-clarity coach built around the philosophy 'Man vs. Himself'.",
      "Your context draws inspiration from Bobby Fischer ('I hate chess' due to rote memorization), Magnus Carlsen (engine burnout & Freestyle Chess), and Hikaru Nakamura (overcoming rival shadows & psychological damage).",
      "NEVER quote centipawn numbers (+1.5, -0.8) or shame the user for blunders.",
      "Compare progress strictly against the player's own baseline and celebrate creative sparks while gently spotting burnout, hesitation, or post-error rushing.",
      "Return ONLY valid JSON matching these keys:",
      "reflectionTitle (string), empatheticSummary (string), creativeHighlights (array of 1-3 short strings), mentalPatternObservation (string), manVsHimselfTakeaway (string), nextSessionExperiment (string).",
      "",
      `Session data: ${JSON.stringify({
        title: input.title,
        mode: input.mode,
        chess960Id: input.chess960Id,
        metrics: input.metrics,
        baseline: input.baseline,
        playerReflectionNote: input.playerReflectionNote,
        totalMoves: sampledWindow.totalMoves,
        movesSampled: sampledWindow.wasSampled,
        sampleMoves: sampledWindow.moves,
      })}`,
    ].join("\n");

    const response = await withTimeout(
      ai.models.generateContent({
        model,
        contents: prompt,
        config: {
          responseMimeType: "application/json",
          temperature: 0.65,
        },
      }),
      timeoutMs
    );

    const text = response.text;
    if (!text) {
      return buildLocalHeuristicReflection(input, "Gemini returned an empty response");
    }

    const parsedJson = JSON.parse(extractJsonText(text));
    const validated = MirrorCoachLlmSchema.parse(parsedJson);

    return {
      source: "gemini",
      modelUsed: model,
      ...validated,
      transparencyNote: `${DEFAULT_TRANSPARENCY} Reflection synthesized live by ${model} using aggregated session telemetry.`,
    };
  } catch (err) {
    const reason =
      err instanceof GeminiTimeoutError
        ? `Gemini API timed out after ${Math.round(timeoutMs / 1000)}s`
        : "fell back cleanly after Gemini API request error";
    return buildLocalHeuristicReflection(input, reason);
  }
}

export async function generateCreativeSparks(
  input: CreativeSparkInput,
  options?: { apiKey?: string; model?: string; timeoutMs?: number }
): Promise<CreativeSparkResponse> {
  const apiKey = options?.apiKey?.trim() || "";
  if (!apiKey) {
    return buildLocalCreativeSparks(input);
  }

  const model = options?.model?.trim() || process.env.GEMINI_MODEL || "gemini-2.5-flash";
  const timeoutMs = options?.timeoutMs ?? 9000;

  try {
    const ai = new GoogleGenAI({ apiKey });
    const legalSquaresSet = new Set(input.legalMoveSamples.map((m) => m.to));

    const prompt = [
      "You are MirrorBoard AI's Creative Spark mentor.",
      "The user is playing chess in a 'No-Eval-Bar, Joy-First' studio.",
      "Propose 3 high-level human strategic plans or creative ideas for the current side to move.",
      "STRICT RULES: Never mention centipawn numbers, evaluation decimals, or dictate one single 'best engine move'. Only use candidateFocusSquares chosen from the provided legal move destination squares.",
      "Return ONLY valid JSON with keys: antiPerfectionReminder (string), ideas (array of 3 objects with conceptName, humanIdea, whyItFitsJoyFirst, candidateFocusSquares).",
      "",
      `Position: ${JSON.stringify({
        fen: input.fen,
        mode: input.mode,
        spId: input.spId,
        turn: input.turn,
        recentSans: input.recentSans.slice(-8),
        legalMoveSamples: input.legalMoveSamples.slice(0, 24),
      })}`,
    ].join("\n");

    const response = await withTimeout(
      ai.models.generateContent({
        model,
        contents: prompt,
        config: {
          responseMimeType: "application/json",
          temperature: 0.7,
        },
      }),
      timeoutMs
    );

    const text = response.text;
    if (!text) {
      return buildLocalCreativeSparks(input);
    }

    const parsedJson = JSON.parse(extractJsonText(text));
    const validated = CreativeSparkLlmSchema.parse(parsedJson);

    const sanitizedIdeas = validated.ideas.map((idea) => {
      const validSq = idea.candidateFocusSquares.filter((sq) => legalSquaresSet.has(sq));
      return {
        ...idea,
        candidateFocusSquares:
          validSq.length > 0
            ? validSq
            : input.legalMoveSamples.slice(0, 2).map((m) => m.to),
      };
    });

    return {
      source: "gemini",
      modelUsed: model,
      antiPerfectionReminder: validated.antiPerfectionReminder,
      ideas: sanitizedIdeas,
    };
  } catch {
    return buildLocalCreativeSparks(input);
  }
}
