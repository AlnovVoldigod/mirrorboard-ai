import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { generateMirrorReflection } from "@/lib/mirror-coach";

const RequestSchema = z.object({
  title: z.string().min(1).max(160),
  mode: z.enum(["chess960", "classical", "analysis"]),
  chess960Id: z.number().int().min(0).max(959).optional(),
  playerReflectionNote: z.string().max(400).optional(),
  metrics: z.object({
    composureScore: z.number(),
    creativityScore: z.number(),
    tiltRiskScore: z.number(),
    burnoutSignalScore: z.number(),
    shadowFixationScore: z.number(),
    riskLevel: z.enum(["calm", "watch", "elevated"]),
    averageThinkTimeMs: z.number(),
    hesitationSpikesCount: z.number(),
    rushAfterErrorCount: z.number(),
    creativeMomentsCount: z.number(),
    headlineInsight: z.string(),
    activeIntervention: z.string().nullable(),
  }),
  moves: z
    .array(
      z.object({
        moveNumber: z.number(),
        san: z.string(),
        thinkTimeMs: z.number(),
        creativityScore: z.number(),
        behavioralFlag: z.enum([
          "flow",
          "hesitation",
          "rush-tilt",
          "passive-drift",
          "creative-spark",
        ]),
      })
    )
    .max(300),
  baseline: z
    .object({
      priorSessionsCount: z.number(),
      composureDelta: z.number(),
      creativityDelta: z.number(),
      tiltRiskDelta: z.number(),
      burnoutDelta: z.number(),
      summary: z.string(),
    })
    .optional(),
});

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = RequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid mirror-coach payload.", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const headerKey = req.headers.get("x-gemini-api-key")?.trim() || "";
    const apiKey = headerKey || process.env.GEMINI_API_KEY?.trim() || "";

    const reflection = await generateMirrorReflection(parsed.data, {
      apiKey,
      timeoutMs: 9000,
    });
    return NextResponse.json(reflection, { status: 200 });
  } catch {
    return NextResponse.json(
      { error: "Unable to process Mirror Coach reflection request." },
      { status: 400 }
    );
  }
}
