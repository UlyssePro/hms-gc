import { NextRequest, NextResponse } from "next/server";

export async function GET(_req: NextRequest) {
  return NextResponse.json(
    {
      error: "Cette route a été supprimée. Utilisez /api/repartitions ou /api/enseignant/cahier-texte.",
      removed: true,
    },
    { status: 410 },
  );
}
