import { NextRequest, NextResponse } from "next/server";
import { editorSession } from "@/lib/auth";
import { getOrgConfig, setOrgConfig, type OrgConfig } from "@/lib/orgconfig";

export async function GET(): Promise<NextResponse> {
  const session = await editorSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const config = await getOrgConfig(session.org);
  return NextResponse.json(config);
}

export async function PUT(req: NextRequest): Promise<NextResponse> {
  const session = await editorSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (session.role !== "owner") {
    return NextResponse.json({ error: "Forbidden: only owners may update branding" }, { status: 403 });
  }

  const body = (await req.json()) as OrgConfig;

  // Strip unknown keys — only accept the fields defined in OrgConfig
  const cfg: OrgConfig = {
    name: typeof body.name === "string" ? body.name : undefined,
    logoUrl: typeof body.logoUrl === "string" ? body.logoUrl : undefined,
    accent: typeof body.accent === "string" ? body.accent : undefined,
    footer: typeof body.footer === "string" ? body.footer : undefined,
  };

  await setOrgConfig(session.org, cfg);
  return NextResponse.json(cfg);
}
