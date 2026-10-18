import { NextRequest, NextResponse } from "next/server";

export async function POST(_req: NextRequest) {
  return NextResponse.json(
    {
      error: "Cette fonctionnalité a été supprimée. La planification pédagogique est gérée séparément.",
      removed: true,
    },
    { status: 410 },
  );
}
