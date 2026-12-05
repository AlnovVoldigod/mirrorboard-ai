"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { PieceSymbol, Square } from "chess.js";
import {
  BookOpen,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Compass,
  Download,
  EyeOff,
  FlipVertical2,
  History,
  KeyRound,
  RotateCcw,
  ShieldCheck,
  Shuffle,
  Sparkles,
  Trash2,
} from "lucide-react";
import {
  buildChess960Position,
  CLASSICAL_CHESS960_ID,
  getRandomChess960Id,
} from "@/lib/chess960-core";
import { MirrorChessGame } from "@/lib/chess960-game";
import { DEMO_SCENARIOS } from "@/lib/demo-scenarios";
import { pickSparringMove } from "@/lib/silent-engine";
import {
  analyzeMoveTelemetry,
  compareWithSelfBaseline,
  computeSessionMetrics,
  parsePgnToTelemetry,
  type ParsedPgnAnalysis,
} from "@/lib/telemetry";
import type {
  ChessMode,
  CreativeSparkResponse,
  MirrorCoachResponse,
  MoveTelemetry,
  PersonaId,
  PlayerSide,
  SessionRecord,
} from "@/types/mirrorboard";
import { ChessBoard, type BoardTheme } from "./ChessBoard";
import { MentalFlowChart } from "./MentalFlowChart";
import { MirrorCoachPanel } from "./MirrorCoachPanel";
import { ResponsibleAiDrawer } from "./ResponsibleAiDrawer";

type StudioTab = "play" | "analyze" | "journal";

const SESSIONS_STORAGE_KEY = "mirrorboard_sessions_v1";
const SESSION_KEY_STORAGE = "mirrorboard_session_gemini_key";
const INITIAL_FREESTYLE_SP_ID = 42;

const PERSONA_OPTIONS: Array<{ id: PersonaId; label: string; desc: string }> = [
  {
    id: "creative-sparring",
    label: "Freestyle Partner",
    desc: "Lively, non-robotic play that rewards imagination",
  },
  {
    id: "calm-positional",
    label: "Steady Mentor",
    desc: "Balanced development without harsh tactical traps",
  },
  {
    id: "tactical-explorer",
    label: "Sharp Challenger",
    desc: "Tests your composure in complex positions",
  },
];

interface LichessGameItem {
  id: string;
  white: string;
  black: string;
  speed: string;
  variant: string;
  createdAt: string;
  pgn: string;
  playerSide: PlayerSide;
}

export function MirrorBoardStudio() {
  const [activeTab, setActiveTab] = useState<StudioTab>("play");
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [sessionApiKey, setSessionApiKey] = useState("");
  const [sessions, setSessions] = useState<SessionRecord[]>([]);

  // --- PLAY STUDIO STATE ---
  const [playMode, setPlayMode] = useState<"chess960" | "classical">("chess960");
  const [spId, setSpId] = useState<number>(INITIAL_FREESTYLE_SP_ID);
  const [spIdInput, setSpIdInput] = useState<string>(String(INITIAL_FREESTYLE_SP_ID));
  const [persona, setPersona] = useState<PersonaId>("creative-sparring");
  const [playerSide, setPlayerSide] = useState<PlayerSide>("w");
  const [boardOrientation, setBoardOrientation] = useState<PlayerSide>("w");
  const [boardTheme, setBoardTheme] = useState<BoardTheme>("wood");

  const gameRef = useRef<MirrorChessGame>(new MirrorChessGame(INITIAL_FREESTYLE_SP_ID));
  const epochRef = useRef<number>(0);
  const accumulatedThinkMsRef = useRef<number>(0);
  const activeResumeAtRef = useRef<number | null>(null);

  const [isPageVisible, setIsPageVisible] = useState<boolean>(true);
  const [boardRevision, setBoardRevision] = useState(0);
  const [allTelemetry, setAllTelemetry] = useState<MoveTelemetry[]>([]);
  const [playerTelemetry, setPlayerTelemetry] = useState<MoveTelemetry[]>([]);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [isAiThinking, setIsAiThinking] = useState(false);

  const [creativeSparks, setCreativeSparks] = useState<CreativeSparkResponse | null>(null);
  const [activeSparkIdx, setActiveSparkIdx] = useState<number>(0);
  const [isLoadingSparks, setIsLoadingSparks] = useState(false);

  const [playReflection, setPlayReflection] = useState<MirrorCoachResponse | null>(null);
  const [isLoadingPlayReflection, setIsLoadingPlayReflection] = useState(false);
  const [playNote, setPlayNote] = useState("");
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  // --- ANALYZE & DEMOS STATE ---
  const [activeScenarioId, setActiveScenarioId] = useState<string>(DEMO_SCENARIOS[0].id);
  const [pgnInput, setPgnInput] = useState<string>(DEMO_SCENARIOS[0].pgn);
  const [pgnSide, setPgnSide] = useState<PlayerSide>("w");
  const [analysisResult, setAnalysisResult] = useState<ParsedPgnAnalysis | null>(null);
  const [analysisPly, setAnalysisPly] = useState<number>(0);
  const [analysisError, setAnalysisError] = useState<string | null>(null);
  const [analysisReflection, setAnalysisReflection] = useState<MirrorCoachResponse | null>(null);
  const [isLoadingAnalysisReflection, setIsLoadingAnalysisReflection] = useState(false);
  const [analysisNote, setAnalysisNote] = useState("");

  const [lichessUsername, setLichessUsername] = useState("");
  const [lichessGames, setLichessGames] = useState<LichessGameItem[]>([]);
  const [isLoadingLichess, setIsLoadingLichess] = useState(false);
  const [lichessError, setLichessError] = useState<string | null>(null);

  // Hydrate browser storage safely after mount
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(SESSIONS_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as SessionRecord[];
        if (Array.isArray(parsed)) setSessions(parsed);
      }
      const savedKey = window.sessionStorage.getItem(SESSION_KEY_STORAGE);
      if (savedKey) setSessionApiKey(savedKey);
    } catch {
      // Ignore storage access errors in restricted modes
    }
  }, []);

  // Pre-load first demo scenario in Analyze tab on mount
  useEffect(() => {
    try {
      const demo = DEMO_SCENARIOS[0];
      const parsed = parsePgnToTelemetry(demo.pgn, demo.playerSide, demo.thinkTimesMs);
      setAnalysisResult(parsed);
      setAnalysisPly(parsed.allMoves.length);
    } catch {
      // Ignore
    }
  }, []);

  const getCurrentActiveThinkMs = useCallback(() => {
    const runningDelta =
      activeResumeAtRef.current !== null
        ? Math.max(0, Date.now() - activeResumeAtRef.current)
        : 0;
    return accumulatedThinkMsRef.current + runningDelta;
  }, []);

  const pauseTurnTimer = useCallback(() => {
    if (activeResumeAtRef.current !== null) {
      accumulatedThinkMsRef.current += Math.max(
        0,
        Date.now() - activeResumeAtRef.current
      );
      activeResumeAtRef.current = null;
      setElapsedMs(accumulatedThinkMsRef.current);
    }
  }, []);

  const resumeTurnTimer = useCallback(() => {
    if (activeResumeAtRef.current === null) {
      activeResumeAtRef.current = Date.now();
    }
  }, []);

  const resetTurnTimer = useCallback(() => {
    accumulatedThinkMsRef.current = 0;
    activeResumeAtRef.current = null;
    setElapsedMs(0);
  }, []);

  // Track browser tab visibility so hidden time never inflates think-time telemetry
  useEffect(() => {
    const handleVisibilityChange = () => {
      const visible = !document.hidden;
      if (!visible) {
        pauseTurnTimer();
      }
      setIsPageVisible(visible);
    };

    setIsPageVisible(!document.hidden);
    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [pauseTurnTimer]);

  // Live think-time clock with automatic pause/resume on tab switch, drawer open, or hidden tab
  useEffect(() => {
    const game = gameRef.current;
    const isPlayersActiveTurn =
      !game.isGameOver() && game.turn() === playerSide && !isAiThinking;

    if (!isPlayersActiveTurn) {
      resetTurnTimer();
      return;
    }

    const shouldTimerRun = activeTab === "play" && !drawerOpen && isPageVisible;
    if (!shouldTimerRun) {
      pauseTurnTimer();
      return;
    }

    resumeTurnTimer();
    setElapsedMs(getCurrentActiveThinkMs());

    const timer = window.setInterval(() => {
      setElapsedMs(getCurrentActiveThinkMs());
    }, 200);

    return () => {
      window.clearInterval(timer);
      pauseTurnTimer();
    };
  }, [
    activeTab,
    boardRevision,
    drawerOpen,
    getCurrentActiveThinkMs,
    isAiThinking,
    isPageVisible,
    pauseTurnTimer,
    playerSide,
    resetTurnTimer,
    resumeTurnTimer,
  ]);

  const saveSessionKey = useCallback((key: string) => {
    setSessionApiKey(key);
    try {
      if (key) {
        window.sessionStorage.setItem(SESSION_KEY_STORAGE, key);
      } else {
        window.sessionStorage.removeItem(SESSION_KEY_STORAGE);
      }
    } catch {
      // Ignore
    }
  }, []);

  const persistSessions = useCallback((next: SessionRecord[]) => {
    setSessions(next);
    try {
      window.localStorage.setItem(SESSIONS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore
    }
  }, []);

  const playMetrics = useMemo(
    () => computeSessionMetrics(playerTelemetry),
    [playerTelemetry]
  );

  const playBaseline = useMemo(
    () => compareWithSelfBaseline(playMetrics, sessions, playMode),
    [playMetrics, playMode, sessions]
  );

  const analysisBaseline = useMemo(
    () =>
      compareWithSelfBaseline(
        analysisResult?.metrics ?? computeSessionMetrics([]),
        sessions,
        analysisResult ? (analysisResult.isChess960 ? "chess960" : "analysis") : undefined
      ),
    [analysisResult, sessions]
  );

  const scheduleAiMoveIfNeeded = useCallback(
    (expectedEpoch: number, targetPlayerSide: PlayerSide, activePersona: PersonaId) => {
      const currentGame = gameRef.current;
      if (currentGame.isGameOver() || currentGame.turn() === targetPlayerSide) {
        setIsAiThinking(false);
        resetTurnTimer();
        return;
      }

      setIsAiThinking(true);
      window.setTimeout(() => {
        if (epochRef.current !== expectedEpoch) return;
        const g = gameRef.current;
        if (g.isGameOver() || g.turn() === targetPlayerSide) {
          setIsAiThinking(false);
          return;
        }

        const aiChoice = pickSparringMove(g, activePersona);
        if (!aiChoice) {
          setIsAiThinking(false);
          return;
        }

        const gameBefore = g.clone();
        const played = g.move(
          aiChoice.isCastle && g.isChess960
            ? aiChoice.san.replace(/[+#]/g, "")
            : { from: aiChoice.from, to: aiChoice.to, promotion: aiChoice.promotion }
        );

        if (played) {
          const telemetry = analyzeMoveTelemetry(gameBefore, played, 1800, [], 1);
          setAllTelemetry((prev) => [...prev, telemetry]);
        }

        setIsAiThinking(false);
        resetTurnTimer();
        setBoardRevision((r) => r + 1);
      }, 360);
    },
    [resetTurnTimer]
  );

  const startNewGame = useCallback(
    (
      nextMode: "chess960" | "classical",
      nextSpId: number,
      nextSide: PlayerSide,
      nextPersona: PersonaId
    ) => {
      const effectiveSpId = nextMode === "classical" ? CLASSICAL_CHESS960_ID : nextSpId;
      epochRef.current += 1;
      const newEpoch = epochRef.current;

      gameRef.current = new MirrorChessGame(effectiveSpId);
      setPlayMode(nextMode);
      setSpId(effectiveSpId);
      setSpIdInput(String(effectiveSpId));
      setPlayerSide(nextSide);
      setBoardOrientation(nextSide);
      setPersona(nextPersona);

      setAllTelemetry([]);
      setPlayerTelemetry([]);
      setCreativeSparks(null);
      setPlayReflection(null);
      setStatusNotice(null);
      resetTurnTimer();
      setBoardRevision((r) => r + 1);

      if (nextSide === "b") {
        scheduleAiMoveIfNeeded(newEpoch, nextSide, nextPersona);
      } else {
        setIsAiThinking(false);
      }
    },
    [resetTurnTimer, scheduleAiMoveIfNeeded]
  );

  const handlePlayerMove = useCallback(
    (moveInput: { from: Square; to: Square; promotion?: PieceSymbol } | string) => {
      const game = gameRef.current;
      if (game.isGameOver() || game.turn() !== playerSide || isAiThinking) return;

      const thinkMs = Math.max(250, Math.round(getCurrentActiveThinkMs()));
      const gameBefore = game.clone();
      const played = game.move(moveInput);
      if (!played) return;

      resetTurnTimer();
      const moveTel = analyzeMoveTelemetry(
        gameBefore,
        played,
        thinkMs,
        playerTelemetry,
        2,
        "untimed"
      );

      setAllTelemetry((prev) => [...prev, moveTel]);
      setPlayerTelemetry((prev) => [...prev, moveTel]);
      setCreativeSparks(null);
      setStatusNotice(null);
      setBoardRevision((r) => r + 1);

      if (!game.isGameOver()) {
        scheduleAiMoveIfNeeded(epochRef.current, playerSide, persona);
      }
    },
    [
      getCurrentActiveThinkMs,
      isAiThinking,
      persona,
      playerSide,
      playerTelemetry,
      resetTurnTimer,
      scheduleAiMoveIfNeeded,
    ]
  );

  const handleUndo = useCallback(() => {
    const game = gameRef.current;
    if (game.getHistory().length === 0) return;

    epochRef.current += 1;
    setIsAiThinking(false);

    // Undo back until it's the player's turn (or empty)
    let poppedCount = 0;
    while (game.getHistory().length > 0) {
      const undone = game.undo();
      if (!undone) break;
      poppedCount++;
      if (undone.color === playerSide) break;
    }

    if (poppedCount > 0) {
      setAllTelemetry((prev) => prev.slice(0, prev.length - poppedCount));
      setPlayerTelemetry((prev) => {
        const last = prev[prev.length - 1];
        return last ? prev.slice(0, prev.length - 1) : prev;
      });
    }

    setCreativeSparks(null);
    resetTurnTimer();
    setBoardRevision((r) => r + 1);
  }, [playerSide, resetTurnTimer]);

  const requestCreativeSparks = useCallback(async () => {
    const game = gameRef.current;
    if (game.isGameOver()) return;

    setIsLoadingSparks(true);
    try {
      const legalSamples = game
        .moves()
        .slice(0, 36)
        .map((m) => ({
          from: m.from,
          to: m.to,
          san: m.san,
          isCapture: m.san.includes("x"),
          isCheck: m.san.includes("+") || m.san.includes("#"),
          isCastle: Boolean(m.isCastle),
        }));

      const res = await fetch("/api/creative-spark", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(sessionApiKey ? { "x-gemini-api-key": sessionApiKey } : {}),
        },
        body: JSON.stringify({
          fen: game.fen(),
          mode: playMode,
          spId: playMode === "chess960" ? spId : undefined,
          turn: game.turn(),
          recentSans: game.getHistory().slice(-8).map((h) => h.san),
          legalMoveSamples: legalSamples,
        }),
      });

      if (res.ok) {
        const data = (await res.json()) as CreativeSparkResponse;
        setCreativeSparks(data);
        setActiveSparkIdx(0);
      }
    } finally {
      setIsLoadingSparks(false);
    }
  }, [playMode, sessionApiKey, spId]);

  const requestPlayReflection = useCallback(
    async (saveToJournal: boolean) => {
      if (playerTelemetry.length === 0) return;
      setIsLoadingPlayReflection(true);
      try {
        const game = gameRef.current;
        const resultLabel = game.isCheckmate()
          ? game.turn() === playerSide
            ? "Checkmated"
            : "Won by Checkmate"
          : game.isDraw()
            ? "Draw"
            : "Session Saved";

        const title =
          playMode === "chess960"
            ? `Freestyle Chess960 #${spId}`
            : "Classical Mindful Session";

        if (saveToJournal) {
          const newRecord: SessionRecord = {
            id: `sess-${Date.now()}`,
            createdAt: new Date().toISOString(),
            title,
            mode: playMode,
            chess960Id: playMode === "chess960" ? spId : undefined,
            playerSide,
            resultLabel,
            metrics: playMetrics,
            totalPlayerMoves: playerTelemetry.length,
          };
          const updated = [newRecord, ...sessions].slice(0, 30);
          persistSessions(updated);
          setStatusNotice("Session saved to your Self-vs-Self Journal.");
        }

        const res = await fetch("/api/mirror-coach", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...(sessionApiKey ? { "x-gemini-api-key": sessionApiKey } : {}),
          },
          body: JSON.stringify({
            title,
            mode: playMode,
            chess960Id: playMode === "chess960" ? spId : undefined,
            playerReflectionNote: playNote,
            metrics: playMetrics,
            moves: playerTelemetry.map((m) => ({
              moveNumber: m.moveNumber,
              san: m.san,
              thinkTimeMs: m.thinkTimeMs,
              creativityScore: m.creativityScore,
              behavioralFlag: m.behavioralFlag,
            })),
            baseline: playBaseline,
          }),
        });

        if (res.ok) {
          const data = (await res.json()) as MirrorCoachResponse;
          setPlayReflection(data);
        }
      } finally {
        setIsLoadingPlayReflection(false);
      }
    },
    [
      persistSessions,
      playBaseline,
      playMetrics,
      playMode,
      playNote,
      playerSide,
      playerTelemetry,
      sessionApiKey,
      sessions,
      spId,
    ]
  );

  // --- ANALYZE HANDLERS ---
  const fetchReflectionForAnalysis = useCallback(
    async (parsed: ParsedPgnAnalysis, noteText: string) => {
      setIsLoadingAnalysisReflection(true);
      try {
        const currentBaseline = compareWithSelfBaseline(
          parsed.metrics,
          sessions,
          parsed.isChess960 ? "chess960" : "analysis"
        );
        const res = await fetch("/api/mirror-coach", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...(sessionApiKey ? { "x-gemini-api-key": sessionApiKey } : {}),
          },
          body: JSON.stringify({
            title: parsed.title,
            mode: parsed.isChess960 ? "chess960" : "analysis",
            chess960Id: parsed.isChess960 ? parsed.spId : undefined,
            playerReflectionNote: noteText,
            metrics: parsed.metrics,
            moves: parsed.playerMoves.map((m) => ({
              moveNumber: m.moveNumber,
              san: m.san,
              thinkTimeMs: m.thinkTimeMs,
              creativityScore: m.creativityScore,
              behavioralFlag: m.behavioralFlag,
            })),
            baseline: currentBaseline,
          }),
        });
        if (res.ok) {
          setAnalysisReflection((await res.json()) as MirrorCoachResponse);
        }
      } finally {
        setIsLoadingAnalysisReflection(false);
      }
    },
    [sessionApiKey, sessions]
  );

  const initialAnalyzeFetchedRef = useRef(false);
  useEffect(() => {
    if (
      activeTab === "analyze" &&
      analysisResult &&
      !analysisReflection &&
      !initialAnalyzeFetchedRef.current
    ) {
      initialAnalyzeFetchedRef.current = true;
      void fetchReflectionForAnalysis(analysisResult, "");
    }
  }, [activeTab, analysisReflection, analysisResult, fetchReflectionForAnalysis]);

  const loadDemoScenario = useCallback(
    (scenarioId: string) => {
      const scenario = DEMO_SCENARIOS.find((d) => d.id === scenarioId);
      if (!scenario) return;
      setActiveScenarioId(scenario.id);
      setPgnInput(scenario.pgn);
      setPgnSide(scenario.playerSide);
      setAnalysisError(null);

      try {
        const parsed = parsePgnToTelemetry(
          scenario.pgn,
          scenario.playerSide,
          scenario.thinkTimesMs
        );
        setAnalysisResult(parsed);
        setAnalysisPly(parsed.allMoves.length);
        void fetchReflectionForAnalysis(parsed, analysisNote);
      } catch (err) {
        setAnalysisError(err instanceof Error ? err.message : "Failed to parse demo.");
      }
    },
    [analysisNote, fetchReflectionForAnalysis]
  );

  const handleAnalyzePgn = useCallback(
    (rawPgn: string, side: PlayerSide) => {
      setActiveScenarioId("");
      setAnalysisError(null);
      try {
        const parsed = parsePgnToTelemetry(rawPgn, side);
        setAnalysisResult(parsed);
        setAnalysisPly(parsed.allMoves.length);
        void fetchReflectionForAnalysis(parsed, analysisNote);
      } catch (err) {
        setAnalysisError(
          err instanceof Error
            ? err.message
            : "Could not parse PGN. Check move syntax or headers."
        );
      }
    },
    [analysisNote, fetchReflectionForAnalysis]
  );

  const handleFetchLichess = useCallback(async () => {
    const clean = lichessUsername.trim();
    if (!clean) return;
    setIsLoadingLichess(true);
    setLichessError(null);
    try {
      const res = await fetch(`/api/lichess?username=${encodeURIComponent(clean)}`);
      const data = (await res.json()) as {
        error?: string;
        games?: LichessGameItem[];
      };
      if (!res.ok) {
        setLichessError(data.error ?? "Failed to fetch Lichess games.");
        setLichessGames([]);
      } else {
        setLichessGames(data.games ?? []);
        if ((data.games ?? []).length === 0) {
          setLichessError("No public PGN games found for that handle.");
        }
      }
    } catch {
      setLichessError("Network error reaching Lichess API.");
    } finally {
      setIsLoadingLichess(false);
    }
  }, [lichessUsername]);

  // Compute replay board for Analyze tab at `analysisPly`
  const replayBoardState = useMemo(() => {
    if (!analysisResult) {
      const g = new MirrorChessGame(CLASSICAL_CHESS960_ID);
      return {
        board: g.board(),
        turn: g.turn(),
        inCheck: false,
        lastMove: null as { from: Square; to: Square } | null,
      };
    }

    const g = new MirrorChessGame(analysisResult.spId);
    const limit = Math.max(0, Math.min(analysisPly, analysisResult.allMoves.length));
    let lastMove: { from: Square; to: Square } | null = null;
    for (let i = 0; i < limit; i++) {
      const m = analysisResult.allMoves[i];
      const promo = m.uci.length === 5 ? (m.uci[4] as PieceSymbol) : undefined;
      const replayed =
        g.move(m.san) ??
        g.move({
          from: m.from as Square,
          to: m.to as Square,
          ...(promo ? { promotion: promo } : {}),
        });
      lastMove = replayed
        ? { from: replayed.from, to: replayed.to }
        : { from: m.from as Square, to: m.to as Square };
    }

    return {
      board: g.board(),
      turn: g.turn(),
      inCheck: g.inCheck(),
      lastMove,
    };
  }, [analysisPly, analysisResult]);

  // Derived Play Studio values
  const playGame = gameRef.current;
  const playHistory = playGame.getHistory();
  const playLastMove =
    playHistory.length > 0
      ? {
          from: playHistory[playHistory.length - 1].from,
          to: playHistory[playHistory.length - 1].to,
        }
      : null;
  const playMeta = buildChess960Position(spId);
  const activeSparkSquares =
    creativeSparks?.ideas[activeSparkIdx]?.candidateFocusSquares ?? [];

  const handleExportJournal = () => {
    const blob = new Blob([JSON.stringify(sessions, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "mirrorboard-self-journal.json";
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="min-h-screen flex flex-col">
      {/* Top Header */}
      <header className="border-b border-[#dfd7c8] bg-[#fffdf9]/90 backdrop-blur sticky top-0 z-30">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-[#1f1d1a] text-[#fffdf9] flex items-center justify-center font-editorial font-bold text-lg shadow-sm">
              M
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="font-editorial text-lg sm:text-xl font-bold tracking-tight text-[#1f1d1a]">
                  MirrorBoard AI
                </h1>
                <span className="hidden sm:inline-block text-[11px] font-medium px-2 py-0.5 rounded-full bg-[#efeae0] text-[#5c554b]">
                  Man vs. Himself
                </span>
              </div>
              <p className="text-xs text-[#5c554b]">
                Creative joy &amp; mental clarity over engine perfection
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span
              className="inline-flex items-center gap-1.5 text-[11px] font-medium px-2.5 py-1 rounded-full border border-[#1f6e54]/30 bg-[#1f6e54]/8 text-[#1f6e54]"
              title="Engine evaluation bars are intentionally hidden to reduce perfectionism stress"
            >
              <EyeOff className="w-3.5 h-3.5" />
              Eval Bar Hidden · Joy-First Mode
            </span>

            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              className="inline-flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded-lg border border-[#dfd7c8] bg-[#f6f3ec] hover:bg-[#eae1cf] text-[#1f1d1a] transition-colors cursor-pointer"
            >
              <ShieldCheck className="w-3.5 h-3.5 text-[#1f6e54]" />
              Responsible AI
              {sessionApiKey && (
                <KeyRound className="w-3 h-3 text-[#1f6e54]" aria-label="Gemini key active" />
              )}
            </button>
          </div>
        </div>

        {/* Concise 3-Era Story Strip */}
        <div className="border-t border-[#efeae0] bg-[#f6f3ec]/70">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 py-1.5 grid grid-cols-1 md:grid-cols-3 gap-2 text-[11px] text-[#5c554b]">
            <div>
              <strong className="text-[#1f1d1a]">Fischer (1996):</strong> Broke free from{" "}
              <em>&ldquo;I hate chess&rdquo;</em> opening memorization with{" "}
              <span className="text-[#1f6e54] font-medium">Chess960</span>.
            </div>
            <div>
              <strong className="text-[#1f1d1a]">Carlsen:</strong> Left classical title prep
              fatigue for <span className="text-[#1f6e54] font-medium">Freestyle intuition</span>.
            </div>
            <div>
              <strong className="text-[#1f1d1a]">Nakamura:</strong> Overcame{" "}
              <em>&ldquo;psychological damage&rdquo;</em> by playing beyond rival shadows.
            </div>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-4 space-y-4">
        {/* Workspace Navigation Tabs */}
        <nav
          className="inline-flex rounded-xl border border-[#dfd7c8] bg-[#fffdf9] p-1 gap-1"
          aria-label="Workspace tabs"
        >
          <button
            type="button"
            onClick={() => setActiveTab("play")}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
              activeTab === "play"
                ? "bg-[#1f1d1a] text-[#fffdf9]"
                : "text-[#5c554b] hover:text-[#1f1d1a] hover:bg-[#f6f3ec]"
            }`}
          >
            <Compass className="w-4 h-4" />
            Play Studio
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("analyze")}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
              activeTab === "analyze"
                ? "bg-[#1f1d1a] text-[#fffdf9]"
                : "text-[#5c554b] hover:text-[#1f1d1a] hover:bg-[#f6f3ec]"
            }`}
          >
            <BookOpen className="w-4 h-4" />
            Analyze &amp; 3-Era Demos
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("journal")}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
              activeTab === "journal"
                ? "bg-[#1f1d1a] text-[#fffdf9]"
                : "text-[#5c554b] hover:text-[#1f1d1a] hover:bg-[#f6f3ec]"
            }`}
          >
            <History className="w-4 h-4" />
            Self-vs-Self Journal ({sessions.length})
          </button>
        </nav>

        {/* ================= TAB 1: PLAY STUDIO ================= */}
        {activeTab === "play" && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left / Center Column: Controls + Board + Sparks */}
            <div className="lg:col-span-7 space-y-4">
              {/* Game Setup Bar */}
              <div className="rounded-xl border border-[#dfd7c8] bg-[#fffdf9] p-3 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="inline-flex rounded-lg border border-[#dfd7c8] bg-[#f6f3ec] p-0.5">
                    <button
                      type="button"
                      onClick={() =>
                        startNewGame(
                          "chess960",
                          spId === CLASSICAL_CHESS960_ID
                            ? INITIAL_FREESTYLE_SP_ID
                            : spId,
                          playerSide,
                          persona
                        )
                      }
                      className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                        playMode === "chess960"
                          ? "bg-[#1f6e54] text-[#fffdf9]"
                          : "text-[#5c554b] hover:text-[#1f1d1a]"
                      }`}
                    >
                      Freestyle Chess960
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        startNewGame(
                          "classical",
                          CLASSICAL_CHESS960_ID,
                          playerSide,
                          persona
                        )
                      }
                      className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                        playMode === "classical"
                          ? "bg-[#1f6e54] text-[#fffdf9]"
                          : "text-[#5c554b] hover:text-[#1f1d1a]"
                      }`}
                    >
                      Classical (518)
                    </button>
                  </div>

                  {playMode === "chess960" && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[11px] font-mono-telemetry px-2 py-1 rounded bg-[#f6f3ec] border border-[#dfd7c8] text-[#1f1d1a]">
                        SP-ID #{spId} · {playMeta.backRank}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          const rand = getRandomChess960Id(true);
                          startNewGame("chess960", rand, playerSide, persona);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-[#dfd7c8] bg-[#fffdf9] hover:bg-[#f6f3ec] text-xs font-medium text-[#1f1d1a] cursor-pointer"
                      >
                        <Shuffle className="w-3.5 h-3.5 text-[#1f6e54]" />
                        Shuffle 960
                      </button>
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          const parsed = Number(spIdInput);
                          if (Number.isInteger(parsed) && parsed >= 0 && parsed <= 959) {
                            startNewGame("chess960", parsed, playerSide, persona);
                          }
                        }}
                        className="inline-flex items-center gap-1"
                      >
                        <input
                          type="number"
                          min={0}
                          max={959}
                          value={spIdInput}
                          onChange={(e) => setSpIdInput(e.target.value)}
                          aria-label="Chess960 SP-ID"
                          className="w-14 px-2 py-1 text-xs font-mono-telemetry rounded border border-[#dfd7c8] bg-[#f6f3ec] text-[#1f1d1a]"
                        />
                        <button
                          type="submit"
                          className="px-2 py-1 rounded border border-[#dfd7c8] text-[11px] font-medium hover:bg-[#f6f3ec] cursor-pointer"
                        >
                          Load
                        </button>
                      </form>
                    </div>
                  )}
                </div>

                {/* Persona & Side Row */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#efeae0]">
                  <div className="flex flex-wrap items-center gap-2">
                    <label
                      htmlFor="persona-select"
                      className="text-xs font-medium text-[#5c554b]"
                    >
                      Sparring Partner:
                    </label>
                    <select
                      id="persona-select"
                      value={persona}
                      onChange={(e) => setPersona(e.target.value as PersonaId)}
                      className="rounded-lg border border-[#dfd7c8] bg-[#f6f3ec] px-2.5 py-1 text-xs text-[#1f1d1a]"
                    >
                      {PERSONA_OPTIONS.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.label} — {p.desc}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <span className="text-xs text-[#5c554b]">Play as:</span>
                    {(["w", "b"] as PlayerSide[]).map((side) => (
                      <button
                        key={side}
                        type="button"
                        onClick={() => startNewGame(playMode, spId, side, persona)}
                        className={`px-2.5 py-1 rounded text-xs font-medium border cursor-pointer ${
                          playerSide === side
                            ? "border-[#1f1d1a] bg-[#1f1d1a] text-[#fffdf9]"
                            : "border-[#dfd7c8] bg-[#f6f3ec] text-[#5c554b]"
                        }`}
                      >
                        {side === "w" ? "White" : "Black"}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Aligned Board Column (Header + Board + Action Bar) */}
              <div className="w-full max-w-[460px] mx-auto space-y-2.5">
                {/* Status + Live Timer Bar */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-medium text-[#1f1d1a]">
                    {playGame.isCheckmate() ? (
                      <span className="text-[#b84a39]">
                        Checkmate!{" "}
                        {playGame.turn() === playerSide ? "Sparring Partner wins." : "You won!"}
                      </span>
                    ) : playGame.isDraw() ? (
                      <span className="text-[#c57b2a]">Game drawn.</span>
                    ) : isAiThinking ? (
                      <span className="text-[#5c554b]">
                        Sparring partner is choosing a human move...
                      </span>
                    ) : (
                      <span>
                        Your move ({playerSide === "w" ? "White" : "Black"})
                        {playGame.inCheck() ? " · In Check" : ""}
                      </span>
                    )}
                  </div>

                  <div className="font-mono-telemetry text-xs px-2.5 py-1 rounded-md bg-[#fffdf9] border border-[#dfd7c8] text-[#5c554b]">
                    Think timer: {(elapsedMs / 1000).toFixed(1)}s
                  </div>
                </div>

                {/* Board */}
                <ChessBoard
                  board={playGame.board()}
                  turn={playGame.turn()}
                  orientation={boardOrientation}
                  boardTheme={boardTheme}
                  interactive={!playGame.isGameOver() && playGame.turn() === playerSide && !isAiThinking}
                  isChess960={playGame.isChess960}
                  inCheck={playGame.inCheck()}
                  lastMove={playLastMove}
                  focusSquares={activeSparkSquares}
                  legalMoves={playGame.moves()}
                  onMove={handlePlayerMove}
                />

                {/* Action Controls */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      disabled={playGame.isGameOver() || playGame.turn() !== playerSide || isLoadingSparks}
                      onClick={requestCreativeSparks}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#1f6e54] text-[#fffdf9] text-xs font-medium hover:bg-[#195a45] disabled:opacity-45 cursor-pointer"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      {isLoadingSparks ? "Finding Sparks..." : "Creative Spark"}
                    </button>

                    <button
                      type="button"
                      onClick={handleUndo}
                      disabled={playHistory.length === 0}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[#dfd7c8] bg-[#fffdf9] hover:bg-[#f6f3ec] text-xs font-medium text-[#1f1d1a] disabled:opacity-45 cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      Undo
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        setBoardOrientation((o) => (o === "w" ? "b" : "w"))
                      }
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[#dfd7c8] bg-[#fffdf9] hover:bg-[#f6f3ec] text-xs font-medium text-[#1f1d1a] cursor-pointer"
                    >
                      <FlipVertical2 className="w-3.5 h-3.5" />
                      Flip
                    </button>

                    <div
                      className="inline-flex rounded-lg border border-[#dfd7c8] bg-[#f6f3ec] p-0.5"
                      role="group"
                      aria-label="Board theme"
                    >
                      {(["wood", "sage"] as BoardTheme[]).map((theme) => (
                        <button
                          key={theme}
                          type="button"
                          onClick={() => setBoardTheme(theme)}
                          className={`px-2 py-1 rounded text-[11px] font-medium capitalize transition-colors cursor-pointer ${
                            boardTheme === theme
                              ? "bg-[#fffdf9] text-[#1f1d1a] shadow-xs"
                              : "text-[#5c554b] hover:text-[#1f1d1a]"
                          }`}
                        >
                          {theme}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => startNewGame(playMode, spId, playerSide, persona)}
                      className="px-2.5 py-1.5 rounded-lg border border-[#dfd7c8] bg-[#fffdf9] hover:bg-[#f6f3ec] text-xs font-medium text-[#1f1d1a] cursor-pointer"
                    >
                      New Game
                    </button>
                    <button
                      type="button"
                      disabled={playerTelemetry.length === 0 || isLoadingPlayReflection}
                      onClick={() => requestPlayReflection(true)}
                      className="px-2.5 py-1.5 rounded-lg bg-[#1f1d1a] text-[#fffdf9] hover:bg-[#35322d] text-xs font-medium disabled:opacity-45 cursor-pointer"
                    >
                      Finish &amp; Save to Journal
                    </button>
                  </div>
                </div>
              </div>

              {statusNotice && (
                <div className="rounded-lg border border-[#1f6e54]/30 bg-[#1f6e54]/8 px-3 py-2 text-xs text-[#1f6e54]">
                  {statusNotice}
                </div>
              )}

              {/* Creative Spark Cards */}
              {creativeSparks && (
                <div className="rounded-xl border border-[#1f6e54]/30 bg-[#fffdf9] p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Sparkles className="w-4 h-4 text-[#1f6e54]" />
                      <h3 className="text-sm font-semibold text-[#1f1d1a]">
                        Creative Spark Directions
                      </h3>
                    </div>
                    <span className="text-[11px] text-[#5c554b]">
                      {creativeSparks.source === "gemini"
                        ? `Gemini (${creativeSparks.modelUsed})`
                        : "Local Heuristic"}
                    </span>
                  </div>
                  <p className="text-xs text-[#5c554b] italic">
                    {creativeSparks.antiPerfectionReminder}
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    {creativeSparks.ideas.map((idea, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => setActiveSparkIdx(idx)}
                        className={`text-left rounded-lg border p-3 transition-colors cursor-pointer ${
                          activeSparkIdx === idx
                            ? "border-[#1f6e54] bg-[#1f6e54]/8"
                            : "border-[#dfd7c8] bg-[#f6f3ec]/70 hover:bg-[#f6f3ec]"
                        }`}
                      >
                        <div className="text-xs font-semibold text-[#1f1d1a] mb-1">
                          {idea.conceptName}
                        </div>
                        <p className="text-[11px] text-[#1f1d1a] leading-snug mb-1.5">
                          {idea.humanIdea}
                        </p>
                        <p className="text-[10px] text-[#5c554b]">
                          Focus: {idea.candidateFocusSquares.join(", ")}
                        </p>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Live Mental Flow Chart */}
              <MentalFlowChart moves={playerTelemetry} />
            </div>

            {/* Right Column: Live Mirror Coach */}
            <div className="lg:col-span-5">
              <MirrorCoachPanel
                metrics={playMetrics}
                baseline={playBaseline}
                reflection={playReflection}
                isLoadingReflection={isLoadingPlayReflection}
                playerNote={playNote}
                onPlayerNoteChange={setPlayNote}
                onRequestReflection={() => requestPlayReflection(false)}
                canRequestReflection={playerTelemetry.length > 0}
              />
            </div>
          </div>
        )}

        {/* ================= TAB 2: ANALYZE & 3-ERA DEMOS ================= */}
        {activeTab === "analyze" && (
          <div className="space-y-6">
            {/* 3-Era One-Click Demo Cards */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {DEMO_SCENARIOS.map((demo) => {
                const isActive = activeScenarioId === demo.id;
                return (
                  <button
                    key={demo.id}
                    type="button"
                    onClick={() => loadDemoScenario(demo.id)}
                    className={`text-left rounded-xl border p-4 transition-all cursor-pointer ${
                      isActive
                        ? "border-[#1f6e54] bg-[#fffdf9] ring-2 ring-[#1f6e54]/20 shadow-sm"
                        : "border-[#dfd7c8] bg-[#fffdf9] hover:border-[#9e8264]"
                    }`}
                  >
                    <span className="inline-block text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded bg-[#f6f3ec] text-[#1f6e54] mb-2">
                      {demo.eraTag}
                    </span>
                    <h3 className="text-sm font-semibold text-[#1f1d1a] mb-1">
                      {demo.label}
                    </h3>
                    <p className="text-xs text-[#5c554b] leading-relaxed">
                      {demo.subtitle}
                    </p>
                  </button>
                );
              })}
            </div>

            {/* Importers: PGN + Lichess */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {/* PGN Paste Importer */}
              <div className="rounded-xl border border-[#dfd7c8] bg-[#fffdf9] p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-[#1f1d1a]">
                    Import Any PGN (Standard or Chess960)
                  </h3>
                  <div className="flex items-center gap-1.5 text-xs">
                    <span className="text-[#5c554b]">Your side:</span>
                    {(["w", "b"] as PlayerSide[]).map((s) => (
                      <button
                        key={s}
                        type="button"
                        onClick={() => setPgnSide(s)}
                        className={`px-2 py-0.5 rounded border cursor-pointer ${
                          pgnSide === s
                            ? "border-[#1f1d1a] bg-[#1f1d1a] text-[#fffdf9]"
                            : "border-[#dfd7c8] bg-[#f6f3ec] text-[#5c554b]"
                        }`}
                      >
                        {s === "w" ? "White" : "Black"}
                      </button>
                    ))}
                  </div>
                </div>
                <textarea
                  rows={4}
                  value={pgnInput}
                  onChange={(e) => setPgnInput(e.target.value)}
                  placeholder="Paste PGN (with optional [%clk] tags)..."
                  className="w-full rounded-lg border border-[#dfd7c8] bg-[#f6f3ec] p-2.5 text-xs font-mono-telemetry text-[#1f1d1a] focus:outline-none focus:ring-2 focus:ring-[#1f6e54]/35"
                />
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] text-[#5c554b]">
                    {analysisResult && !analysisResult.hasClockData
                      ? "No clock tags in current PGN (using neutral tempo)."
                      : "Supports Lichess/Chess.com [%clk] timestamps."}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleAnalyzePgn(pgnInput, pgnSide)}
                    className="px-3.5 py-1.5 rounded-lg bg-[#1f6e54] text-[#fffdf9] text-xs font-medium hover:bg-[#195a45] cursor-pointer"
                  >
                    Analyze PGN
                  </button>
                </div>
                {analysisError && (
                  <p className="text-xs text-[#b84a39]">{analysisError}</p>
                )}
              </div>

              {/* Lichess Public Fetcher */}
              <div className="rounded-xl border border-[#dfd7c8] bg-[#fffdf9] p-4 space-y-3">
                <h3 className="text-sm font-semibold text-[#1f1d1a]">
                  Import Recent Public Games from Lichess
                </h3>
                <p className="text-xs text-[#5c554b]">
                  Fetches up to 5 recent public games with real clock timestamps via the
                  official Lichess API (no login needed).
                </p>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={lichessUsername}
                    onChange={(e) => setLichessUsername(e.target.value)}
                    placeholder="e.g., DrNykterstein or Hikaru"
                    className="flex-1 rounded-lg border border-[#dfd7c8] bg-[#f6f3ec] px-3 py-1.5 text-xs text-[#1f1d1a]"
                  />
                  <button
                    type="button"
                    disabled={isLoadingLichess || !lichessUsername.trim()}
                    onClick={handleFetchLichess}
                    className="px-3.5 py-1.5 rounded-lg bg-[#1f1d1a] text-[#fffdf9] text-xs font-medium hover:bg-[#35322d] disabled:opacity-45 cursor-pointer"
                  >
                    {isLoadingLichess ? "Fetching..." : "Fetch Games"}
                  </button>
                </div>
                {lichessError && (
                  <p className="text-xs text-[#b84a39]">{lichessError}</p>
                )}
                {lichessGames.length > 0 && (
                  <div className="space-y-1.5 max-h-28 overflow-y-auto pt-1">
                    {lichessGames.map((g) => (
                      <button
                        key={g.id}
                        type="button"
                        onClick={() => {
                          setPgnInput(g.pgn);
                          setPgnSide(g.playerSide);
                          handleAnalyzePgn(g.pgn, g.playerSide);
                        }}
                        className="w-full text-left px-2.5 py-1.5 rounded-lg border border-[#dfd7c8] bg-[#f6f3ec] hover:bg-[#eae1cf] text-xs flex items-center justify-between gap-2 cursor-pointer"
                      >
                        <span className="truncate font-medium text-[#1f1d1a]">
                          {g.white} vs {g.black}
                        </span>
                        <span className="text-[10px] text-[#5c554b] shrink-0 uppercase">
                          {g.variant} · {g.speed}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Replay Board + Chart + Reflection */}
            {analysisResult && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                <div className="lg:col-span-7 space-y-4">
                  <div className="rounded-xl border border-[#dfd7c8] bg-[#fffdf9] p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-semibold text-[#1f1d1a]">
                          {analysisResult.title}
                        </h3>
                        <p className="text-xs text-[#5c554b]">
                          {analysisResult.isChess960
                            ? `Freestyle Chess960 (SP-ID #${analysisResult.spId})`
                            : "Classical"}{" "}
                          · Viewing ply {analysisPly} of {analysisResult.allMoves.length}
                        </p>
                      </div>
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setAnalysisPly(0)}
                          className="p-1.5 rounded border border-[#dfd7c8] hover:bg-[#f6f3ec] cursor-pointer"
                          aria-label="Start of game"
                        >
                          <ChevronsLeft className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setAnalysisPly((p) => Math.max(0, p - 1))}
                          className="p-1.5 rounded border border-[#dfd7c8] hover:bg-[#f6f3ec] cursor-pointer"
                          aria-label="Previous ply"
                        >
                          <ChevronLeft className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setAnalysisPly((p) =>
                              Math.min(analysisResult.allMoves.length, p + 1)
                            )
                          }
                          className="p-1.5 rounded border border-[#dfd7c8] hover:bg-[#f6f3ec] cursor-pointer"
                          aria-label="Next ply"
                        >
                          <ChevronRight className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setAnalysisPly(analysisResult.allMoves.length)
                          }
                          className="p-1.5 rounded border border-[#dfd7c8] hover:bg-[#f6f3ec] cursor-pointer"
                          aria-label="End of game"
                        >
                          <ChevronsRight className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    <div className="w-full max-w-[460px] mx-auto">
                      <ChessBoard
                        board={replayBoardState.board}
                        turn={replayBoardState.turn}
                        orientation={analysisResult.playerSide}
                        boardTheme={boardTheme}
                        interactive={false}
                        isChess960={analysisResult.isChess960}
                        inCheck={replayBoardState.inCheck}
                        lastMove={replayBoardState.lastMove}
                        legalMoves={[]}
                        onMove={() => {}}
                      />
                    </div>
                  </div>

                  <MentalFlowChart
                    moves={analysisResult.playerMoves}
                    activePly={analysisPly}
                    onSelectPly={(ply) => setAnalysisPly(ply)}
                  />
                </div>

                <div className="lg:col-span-5">
                  <MirrorCoachPanel
                    metrics={analysisResult.metrics}
                    baseline={analysisBaseline}
                    reflection={analysisReflection}
                    isLoadingReflection={isLoadingAnalysisReflection}
                    playerNote={analysisNote}
                    onPlayerNoteChange={setAnalysisNote}
                    onRequestReflection={() =>
                      fetchReflectionForAnalysis(analysisResult, analysisNote)
                    }
                    canRequestReflection={analysisResult.playerMoves.length > 0}
                  />
                </div>
              </div>
            )}
          </div>
        )}

        {/* ================= TAB 3: SELF-VS-SELF JOURNAL ================= */}
        {activeTab === "journal" && (
          <div className="space-y-4">
            <div className="rounded-xl border border-[#dfd7c8] bg-[#fffdf9] p-5 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-editorial text-lg font-semibold text-[#1f1d1a]">
                  Self-vs-Self Progress Journal
                </h2>
                <p className="text-xs text-[#5c554b]">
                  Stored privately in your browser&apos;s{" "}
                  <code className="font-mono-telemetry">localStorage</code>. Growth is
                  measured strictly against your own prior sessions.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={sessions.length === 0}
                  onClick={handleExportJournal}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#dfd7c8] bg-[#f6f3ec] hover:bg-[#eae1cf] text-xs font-medium text-[#1f1d1a] disabled:opacity-45 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  Export JSON
                </button>
                <button
                  type="button"
                  disabled={sessions.length === 0}
                  onClick={() => persistSessions([])}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#dfd7c8] bg-[#fffdf9] hover:bg-[#b84a39]/10 text-xs font-medium text-[#b84a39] disabled:opacity-45 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Clear Journal
                </button>
              </div>
            </div>

            {sessions.length === 0 ? (
              <div className="rounded-xl border border-[#dfd7c8] bg-[#fffdf9] p-8 text-center space-y-2">
                <p className="text-sm font-medium text-[#1f1d1a]">
                  No saved sessions yet
                </p>
                <p className="text-xs text-[#5c554b]">
                  Play a few moves in <strong>Play Studio</strong> and click{" "}
                  <strong>Finish &amp; Save to Journal</strong> to establish your personal
                  baseline.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {sessions.map((s) => (
                  <div
                    key={s.id}
                    className="rounded-xl border border-[#dfd7c8] bg-[#fffdf9] p-4 space-y-2.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-semibold text-[#1f1d1a]">
                          {s.title}
                        </h3>
                        <p className="text-[11px] text-[#5c554b]">
                          {new Date(s.createdAt).toLocaleString()} · {s.totalPlayerMoves}{" "}
                          moves · {s.resultLabel}
                        </p>
                      </div>
                      <span className="text-[11px] font-medium px-2 py-0.5 rounded bg-[#f6f3ec] text-[#1f6e54] uppercase">
                        {s.mode}
                      </span>
                    </div>
                    <p className="text-xs text-[#5c554b]">{s.metrics.headlineInsight}</p>
                    <div className="grid grid-cols-4 gap-2 pt-2 border-t border-[#efeae0] text-center">
                      <div>
                        <div className="text-xs font-mono-telemetry font-semibold text-[#1f6e54]">
                          {s.metrics.composureScore}
                        </div>
                        <div className="text-[10px] text-[#5c554b]">Composure</div>
                      </div>
                      <div>
                        <div className="text-xs font-mono-telemetry font-semibold text-[#2d7d63]">
                          {s.metrics.creativityScore}
                        </div>
                        <div className="text-[10px] text-[#5c554b]">Creativity</div>
                      </div>
                      <div>
                        <div className="text-xs font-mono-telemetry font-semibold text-[#b84a39]">
                          {s.metrics.tiltRiskScore}
                        </div>
                        <div className="text-[10px] text-[#5c554b]">Tilt Risk</div>
                      </div>
                      <div>
                        <div className="text-xs font-mono-telemetry font-semibold text-[#c57b2a]">
                          {s.metrics.burnoutSignalScore}
                        </div>
                        <div className="text-[10px] text-[#5c554b]">Fatigue</div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </main>

      <ResponsibleAiDrawer
        isOpen={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        sessionApiKey={sessionApiKey}
        onSaveSessionApiKey={saveSessionKey}
      />
    </div>
  );
}
