// Anthropic client. Generation runs on Sonnet (cheap execution tier); model overridable via env.
import Anthropic from "@anthropic-ai/sdk";

export const GEN_MODEL = process.env.SAT_GEN_MODEL || "claude-sonnet-4-6";

export function getClient(): Anthropic {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) throw new Error("ANTHROPIC_API_KEY is not set");
  return new Anthropic({ apiKey });
}

export async function generateJSON(system: string, user: string, maxTokens = 16000): Promise<string> {
  const client = getClient();
  const resp = await client.messages.create({
    model: GEN_MODEL,
    max_tokens: maxTokens,
    system,
    messages: [{ role: "user", content: user }],
  });
  const text = resp.content
    .filter((b): b is Anthropic.TextBlock => b.type === "text")
    .map((b) => b.text)
    .join("");
  return text;
}

export function extractJSONArray(text: string): unknown[] {
  // tolerate code fences / stray prose
  let t = text.trim();
  const fence = t.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (fence) t = fence[1].trim();
  const start = t.indexOf("[");
  const end = t.lastIndexOf("]");
  if (start === -1 || end === -1) throw new Error("No JSON array found in model output");
  return JSON.parse(t.slice(start, end + 1));
}
