import { prisma } from "@/lib/prisma";
import { NextResponse } from "next/server";

// Liste des genres élèves (Masculin/Féminin) pour les selects
export async function GET() {
  try {
    const genres = await prisma.genreEleve.findMany({
      select: { id: true, label: true, gen: true },
      orderBy: { label: "asc" },
    });
    return NextResponse.json(genres);
  } catch (error) {
    console.error("Genres error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}
