import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { generateCreativeSparks } from "@/lib/mirror-coach";

const RequestSchema = z.object({
  fen: z.string().min(10).max(150),
  mode: z.enum(["chess960", "classical", "analysis"]),
  spId: z.number().int().min(0).max(959).optional(),
  turn: z.enum(["w", "b"]),
  recentSans: z.array(z.string().max(16)).max(40),
  legalMoveSamples: z
    .array(
      z.object({
        from: z.string().regex(/^[a-h][1-8]$/),
        to: z.string().regex(/^[a-h][1-8]$/),
        san: z.string().min(2).max(12),
        isCapture: z.boolean().optional(),
        isCheck: z.boolean().optional(),
        isCastle: z.boolean().optional(),
      })
    )
    .max(80),
});

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = RequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid creative-spark payload.", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const headerKey = req.headers.get("x-gemini-api-key")?.trim() || "";
    const apiKey = headerKey || process.env.GEMINI_API_KEY?.trim() || "";

    const sparks = await generateCreativeSparks(parsed.data, { apiKey });
    return NextResponse.json(sparks, { status: 200 });
  } catch {
    return NextResponse.json(
      { error: "Unable to process Creative Spark request." },
      { status: 400 }
    );
  }
}
