// LLM client. Generation runs through OpenRouter (OpenAI-compatible) on a Claude Sonnet model.
// Kept this filename/exports so callers are unchanged.

export const GEN_MODEL = process.env.SAT_GEN_MODEL || "anthropic/claude-sonnet-4.6";
// The R&W answer judge can run on a stronger/different model than the generator to avoid
// shared blind spots (judging its own output). Defaults to the generation model.
export const JUDGE_MODEL = process.env.SAT_RW_JUDGE_MODEL || GEN_MODEL;
const OR_URL = "https://openrouter.ai/api/v1/chat/completions";

export function hasKey(): boolean {
  return !!process.env.OPENROUTER_API_KEY;
}

export async function generateJSON(system: string, user: string, maxTokens = 16000, model = GEN_MODEL, signal?: AbortSignal): Promise<string> {
  const apiKey = process.env.OPENROUTER_API_KEY;
  if (!apiKey) throw new Error("OPENROUTER_API_KEY is not set");

  try {
    const resp = await fetch(OR_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        "HTTP-Referer": "https://sat-question-engine1.netlify.app",
        "X-Title": "SAT Question Engine",
      },
      body: JSON.stringify({
        model,
        max_tokens: maxTokens,
        messages: [
          { role: "system", content: system },
          { role: "user", content: user },
        ],
      }),
      // Backstop timeout for a genuinely hung request. Kept ABOVE the time a normal chunk
      // takes (a 2-item hard-math chunk is ~22s) so it never aborts valid work; the real
      // defense against the platform's execution limit is the small per-request chunk size.
      // Tunable via SAT_GEN_TIMEOUT_MS.
      // @ts-ignore Node/edge fetch timeout
      signal: AbortSignal.any([AbortSignal.timeout(Number(process.env.SAT_GEN_TIMEOUT_MS) || 40000), ...(signal ? [signal] : [])]),
    });

    if (!resp.ok) {
      const body = await resp.text().catch(() => "");
      throw new Error(`OpenRouter ${resp.status}: ${body.slice(0, 300)}`);
    }
    const data = (await resp.json()) as { choices?: { message?: { content?: string } }[] };
    const text = data.choices?.[0]?.message?.content ?? "";
    if (!text) throw new Error("OpenRouter returned empty content");
    return text;
  } catch (e: any) {
    if (e?.name === "TimeoutError" || e?.name === "AbortError") {
      throw new Error("Generation timed out — try again, or reduce the number of questions.");
    }
    throw e;
  }
}

export function extractJSONArray(text: string): unknown[] {
  let t = text.trim();
  const fence = t.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (fence) t = fence[1].trim();
  const start = t.indexOf("[");
  const end = t.lastIndexOf("]");
  if (start === -1 || end === -1) throw new Error("No JSON array found in model output");
  return JSON.parse(t.slice(start, end + 1));
}
