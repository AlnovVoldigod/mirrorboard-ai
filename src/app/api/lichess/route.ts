import { NextRequest, NextResponse } from "next/server";

interface LichessRawGame {
  id: string;
  speed?: string;
  variant?: string;
  createdAt?: number;
  pgn?: string;
  players?: {
    white?: { user?: { name?: string } };
    black?: { user?: { name?: string } };
  };
}

export async function GET(req: NextRequest) {
  const username = req.nextUrl.searchParams.get("username")?.trim() || "";
  if (!/^[a-zA-Z0-9_-]{2,30}$/.test(username)) {
    return NextResponse.json(
      { error: "Please provide a valid Lichess username (2-30 alphanumeric/underscore/hyphen characters)." },
      { status: 400 }
    );
  }

  try {
    const url = `https://lichess.org/api/games/user/${encodeURIComponent(
      username
    )}?max=5&clocks=true&evals=false&opening=false&pgnInJson=true`;

    const res = await fetch(url, {
      headers: {
        Accept: "application/x-ndjson",
        "User-Agent": "MirrorBoardAI/1.0 (https://slayy-hacks.devpost.com)",
      },
      signal: AbortSignal.timeout(8000),
      cache: "no-store",
    });

    if (res.status === 404) {
      return NextResponse.json(
        { error: `Lichess user "${username}" was not found.` },
        { status: 404 }
      );
    }

    if (!res.ok) {
      return NextResponse.json(
        { error: `Lichess public API returned HTTP ${res.status}.` },
        { status: 502 }
      );
    }

    const ndjson = await res.text();
    const lines = ndjson
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);

    const games = lines
      .map((line) => {
        try {
          return JSON.parse(line) as LichessRawGame;
        } catch {
          return null;
        }
      })
      .filter((g): g is LichessRawGame => Boolean(g && g.pgn))
      .map((g) => {
        const white = g.players?.white?.user?.name || "White";
        const black = g.players?.black?.user?.name || "Black";
        const playerSide =
          black.toLowerCase() === username.toLowerCase() ? ("b" as const) : ("w" as const);
        return {
          id: g.id,
          white,
          black,
          speed: g.speed || "standard",
          variant: g.variant || "standard",
          createdAt: g.createdAt ? new Date(g.createdAt).toISOString() : "",
          pgn: g.pgn || "",
          playerSide,
        };
      });

    return NextResponse.json({ username, games }, { status: 200 });
  } catch {
    return NextResponse.json(
      {
        error:
          "Could not reach Lichess public API right now. You can still paste any PGN directly or try the 3 built-in scenarios.",
      },
      { status: 502 }
    );
  }
}
