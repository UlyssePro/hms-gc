import { prisma } from "@/lib/prisma";
import { NextResponse } from "next/server";

// Hiérarchie des classes : LevelClasse → ClasseType → Classe
export async function GET() {
  try {
    const levels = await prisma.levelClasse.findMany({
      select: {
        id: true,
        label: true,
        classeTypes: {
          orderBy: { order: "asc" },
          select: {
            id: true,
            label: true,
            order: true,
            classes: {
              orderBy: { label: "asc" },
              select: { id: true, label: true },
            },
          },
        },
      },
      orderBy: { label: "asc" },
    });

    return NextResponse.json(levels);
  } catch (error) {
    console.error("Structure error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}
