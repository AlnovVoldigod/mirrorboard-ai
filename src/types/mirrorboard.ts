export type ChessMode = "chess960" | "classical" | "analysis";

export type PersonaId = "creative-sparring" | "calm-positional" | "tactical-explorer";

export type PlayerSide = "w" | "b";

export type RiskLevel = "calm" | "watch" | "elevated";

export interface MoveTelemetry {
  ply: number;
  moveNumber: number;
  side: PlayerSide;
  san: string;
  uci: string;
  from: string;
  to: string;
  fenBefore: string;
  fenAfter: string;
  /** Time spent thinking on this move in milliseconds */
  thinkTimeMs: number;
  /** Silent behind-the-scenes evaluation before move (centipawns from mover's POV) */
  evalBeforeCp: number;
  /** Silent behind-the-scenes evaluation after move (centipawns from mover's POV) */
  evalAfterCp: number;
  /** Centipawn swing (positive = drop/mistake, 0 = neutral or improvement) */
  centipawnLoss: number;
  /** Position complexity estimate 0..100 (number of legal tactical/capture/check options) */
  complexityScore: number;
  /** Creativity / non-obviousness indicator 0..100 */
  creativityScore: number;
  /** Whether the move is an aggressive check, capture, or pawn break / sacrifice */
  isActiveOrSacrifice: boolean;
  /** Derived behavioral tag */
  behavioralFlag: "flow" | "hesitation" | "rush-tilt" | "passive-drift" | "creative-spark";
}

export interface PsychologicalMetrics {
  /** 0..100 higher = calmer, steadier tempo */
  composureScore: number;
  /** 0..100 higher = more original, active, non-repetitive play */
  creativityScore: number;
  /** 0..100 higher = greater risk of post-mistake rushing or emotional tilt */
  tiltRiskScore: number;
  /** 0..100 higher = signs of overthinking simple positions / mental fatigue */
  burnoutSignalScore: number;
  /** 0..100 higher = excessive passive/fear-driven defensive drift */
  shadowFixationScore: number;
  riskLevel: RiskLevel;
  averageThinkTimeMs: number;
  hesitationSpikesCount: number;
  rushAfterErrorCount: number;
  creativeMomentsCount: number;
  headlineInsight: string;
  activeIntervention: string | null;
}

export interface SessionRecord {
  id: string;
  createdAt: string;
  title: string;
  mode: ChessMode;
  chess960Id?: number;
  playerSide: PlayerSide;
  resultLabel: string;
  metrics: PsychologicalMetrics;
  totalPlayerMoves: number;
}

export interface SelfBaselineComparison {
  priorSessionsCount: number;
  composureDelta: number;
  creativityDelta: number;
  tiltRiskDelta: number;
  burnoutDelta: number;
  summary: string;
}

export interface MirrorCoachResponse {
  source: "gemini" | "local-heuristic";
  modelUsed?: string;
  reflectionTitle: string;
  empatheticSummary: string;
  creativeHighlights: string[];
  mentalPatternObservation: string;
  manVsHimselfTakeaway: string;
  nextSessionExperiment: string;
  transparencyNote: string;
}

export interface CreativeSparkOption {
  conceptName: string;
  humanIdea: string;
  whyItFitsJoyFirst: string;
  candidateFocusSquares: string[];
}

export interface CreativeSparkResponse {
  source: "gemini" | "local-heuristic";
  modelUsed?: string;
  antiPerfectionReminder: string;
  ideas: CreativeSparkOption[];
}
