import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { MAX_SHOTS, type ShotPlan } from "@/lib/reel/reel";
import { getAiClient, type AiClient } from "./client";
import { EXTRACT_MODEL, FALLBACK_BETA } from "./contract-extract";
import { REEL_ROOMS, ReelPhotosSchema } from "./schemas";

const SYSTEM_PROMPT = `אתה עורך וידאו לנדל"ן. לכל תמונה של דירה קבע איזה חדר היא מציגה ותווית קצרה בעברית (מילה או שתיים).
תן ציונים לגודל החדר, לרושם כתמונת פתיחה (מרפסת, נוף או סלון מרווח הם בדרך כלל הכי חזקים), לבהירות ולסדר. החזר שורה אחת לכל תמונה.`;

/** The order of a walk through the home. */
const WALK: Record<(typeof REEL_ROOMS)[number], number> = {
  living: 0, kitchen: 1, bedroom: 2, bathroom: 3, other: 4, exterior: 5, balcony: 6, view: 7,
};

function logFailure(reason: string, error?: unknown) {
  let detail = "";
  if (error instanceof Anthropic.APIError) detail = ` (${error.constructor.name} status=${error.status ?? "none"})`;
  else if (error instanceof Error) detail = ` (${error.constructor.name})`;
  console.error(`[reel-plan] failed: ${reason}${detail}`);
}

/**
 * Looks at the photos once (small JPEG copies) and decides which one opens the reel, which is the cover, the order of
 * the walk and a short label per room. `null` on any failure; never throws.
 */
export async function planReel(photos: Buffer[], client?: AiClient): Promise<ShotPlan | null> {
  try {
    const ai = client ?? getAiClient();
    const response = await ai.beta.messages.parse(
      {
        model: EXTRACT_MODEL,
        max_tokens: 6000,
        betas: [FALLBACK_BETA],
        fallbacks: "default",
        output_config: { effort: "low", format: betaZodOutputFormat(ReelPhotosSchema) },
        system: SYSTEM_PROMPT,
        messages: [
          {
            role: "user",
            content: photos.flatMap((data, i) => [
              { type: "text" as const, text: `תמונה ${i}:` },
              { type: "image" as const, source: { type: "base64" as const, media_type: "image/jpeg" as const, data: data.toString("base64") } },
            ]),
          },
        ],
      },
      // Someone waits for the reel: after this it is made without Claude, in upload order.
      { timeout: 45_000, maxRetries: 1 },
    );
    if (response.stop_reason !== "end_turn") {
      logFailure(`stop_reason=${response.stop_reason}`);
      return null;
    }
    const checked = ReelPhotosSchema.safeParse(response.parsed_output);
    if (!checked.success) {
      logFailure("output did not match the schema");
      return null;
    }
    const seen = new Set<number>();
    const good = checked.data.photos.filter(
      (p) => p.usable && p.index >= 0 && p.index < photos.length && !seen.has(p.index) && seen.add(p.index),
    );
    if (good.length === 0) {
      logFailure("no usable photo");
      return null;
    }
    const hook = [...good].sort((a, b) => b.wow - a.wow)[0];
    const cover = [...good].sort((a, b) => b.brightness + b.tidy - (a.brightness + a.tidy) || b.wow - a.wow)[0];
    // The opening shot is not shown again right away, unless it is a balcony or a view, which also closes the walk.
    const hookCloses = hook.room === "balcony" || hook.room === "view";
    const rest = good.filter((p) => hookCloses || p.index !== hook.index);
    const walk = (rest.length ? rest : good)
      .sort((a, b) => WALK[a.room] - WALK[b.room] || b.size - a.size || a.index - b.index)
      .slice(0, MAX_SHOTS);
    return { hook: hook.index, cover: cover.index, order: walk.map((p) => ({ index: p.index, label: p.label.trim() })) };
  } catch (error) {
    logFailure("the call failed", error);
    return null;
  }
}
