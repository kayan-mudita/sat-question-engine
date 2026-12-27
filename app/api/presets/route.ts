import { NextRequest, NextResponse } from "next/server";
import { editorSession } from "@/lib/auth";
import { listPresets, savePreset, deletePreset, type Preset } from "@/lib/orgconfig";
import { randomUUID } from "crypto";

export async function GET(): Promise<NextResponse> {
  const session = await editorSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const presets = await listPresets(session.org);
  return NextResponse.json({ presets });
}

export async function POST(req: NextRequest): Promise<NextResponse> {
  const session = await editorSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = (await req.json()) as Partial<Preset>;

  const preset: Preset = {
    id: typeof body.id === "string" && body.id ? body.id : randomUUID(),
    name: typeof body.name === "string" ? body.name : "Untitled Preset",
    subsection_id: typeof body.subsection_id === "string" ? body.subsection_id : undefined,
    count: typeof body.count === "number" ? body.count : 10,
    mc: typeof body.mc === "number" ? body.mc : 0,
    easy: typeof body.easy === "number" ? body.easy : 0,
    hard: typeof body.hard === "number" ? body.hard : 0,
  };

  await savePreset(session.org, preset);
  return NextResponse.json(preset, { status: 201 });
}

export async function DELETE(req: NextRequest): Promise<NextResponse> {
  const session = await editorSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const id = new URL(req.url).searchParams.get("id");
  if (!id) return NextResponse.json({ error: "Missing ?id=" }, { status: 400 });

  await deletePreset(session.org, id);
  return NextResponse.json({ ok: true });
}
