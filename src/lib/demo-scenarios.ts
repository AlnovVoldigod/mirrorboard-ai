import type { PlayerSide } from "@/types/mirrorboard";

export interface DemoScenario {
  id: string;
  label: string;
  eraTag: string;
  subtitle: string;
  playerSide: PlayerSide;
  pgn: string;
  /** Per-ply think times in milliseconds matching each move in PGN */
  thinkTimesMs: number[];
}

export const DEMO_SCENARIOS: DemoScenario[] = [
  {
    id: "fischer-burnout",
    label: "1. The Fischer Memorization Trap",
    eraTag: "Burnout & Overthinking",
    subtitle:
      "Inspired by Bobby Fischer & Magnus Carlsen: long hesitation spikes on routine book moves reveal mental fatigue from rote perfectionism.",
    playerSide: "w",
    pgn: `[Event "MirrorBoard Demo: Theory Fatigue"]
[White "Player (You)"]
[Black "Classical Sparring"]
1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Ba4 Nf6 5. O-O Be7 6. Re1 b5 7. Bb3 d6 8. c3 O-O 9. h3 Nb8 10. d3 Nbd7`,
    // White hesitates >16s on standard, low-complexity Ruy Lopez moves (plies 0,2,4,6,8,10,12,14,16,18)
    thinkTimesMs: [
      1800, 1200,
      3200, 1500,
      16500, 1400,
      19200, 1600,
      4500, 1800,
      21000, 1500,
      18400, 1700,
      22500, 1900,
      17800, 2000,
      19500, 2100,
    ],
  },
  {
    id: "nakamura-shadow",
    label: "2. Under the Magnus Shadow",
    eraTag: "Post-Blunder Tilt & Rush",
    subtitle:
      "Inspired by Hikaru Nakamura's psychological pressure: after a sharp tactical error, rapid impulsive moves and passive retreats compound the spiral.",
    playerSide: "w",
    pgn: `[Event "MirrorBoard Demo: Shadow & Tilt"]
[White "Player (You)"]
[Black "Rival Shadow"]
1. d4 Nf6 2. c4 e6 3. Nc3 Bb4 4. Qc2 d5 5. cxd5 Qxd5 6. Nf3 c5 7. Bd2 Bxc3 8. Bxc3 cxd4 9. Nxd4 e5 10. Nb3 O-O 11. Nd2 Nc6 12. Nb1 Be6`,
    // Notice White plays Qc2, hangs/drops momentum or trades into passive retreats (Nb3 -> Nd2 -> Nb1) rapidly after sharp turns
    thinkTimesMs: [
      2200, 1400,
      2600, 1500,
      3100, 1700,
      4400, 1800,
      3800, 2100,
      5100, 1900,
      6200, 2000,
      1100, 1800, // fast rush
      900, 1600,  // rush after tactical exchange
      1200, 1700, // passive retreat Nb3 fast
      950, 1500,  // passive Nd2 fast
      800, 1600,  // panic Nb1 fast
    ],
  },
  {
    id: "freestyle-spark",
    label: "3. Freestyle Chess960 Flow",
    eraTag: "Creative Joy (Chess960)",
    subtitle:
      "Inspired by Fischer Random & Freestyle Chess: zero opening book, steady human tempo, and active creative piece play without eval-bar anxiety.",
    playerSide: "w",
    pgn: `[Event "MirrorBoard Demo: Freestyle Flow"]
[Variant "Chess960"]
[FEN "bbqnnrkr/pppppppp/8/8/8/8/PPPPPPPP/BBQNNRKR w HFhf - 0 1"]
[White "Player (You)"]
[Black "Freestyle Partner"]
1. d4 d5 2. c4 c5 3. Nc3 Nc6 4. e4 e5 5. Nd3 Nd6 6. Qc2 Qc7 7. O-O-O O-O-O 8. f4 f5`,
    thinkTimesMs: [
      4200, 3100,
      4800, 3300,
      5100, 3400,
      4600, 3200,
      5400, 3500,
      4900, 3100,
      5600, 3600,
      5200, 3300,
    ],
  },
];
