import { prisma } from "@/lib/prisma";
import { NextRequest, NextResponse } from "next/server";

// Liste des niveaux (Collège, Lycée, Mixte…) pour les selects
export async function GET() {
  try {
    const levels = await prisma.levelClasse.findMany({
      select: {
        id: true,
        label: true,
        _count: { select: { classeTypes: true } },
      },
      orderBy: { label: "asc" },
    });
    return NextResponse.json(levels);
  } catch (error) {
    console.error("LevelClasses error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}

// Création d'un niveau
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const label = String(body.label ?? "").trim();
    if (!label) {
      return NextResponse.json(
        { error: "Le nom du niveau est requis." },
        { status: 400 },
      );
    }

    const exists = await prisma.levelClasse.findUnique({ where: { label } });
    if (exists) {
      return NextResponse.json(
        { error: "Ce niveau existe déjà." },
        { status: 409 },
      );
    }

    const level = await prisma.levelClasse.create({
      data: { label },
      select: { id: true, label: true },
    });
    return NextResponse.json(level, { status: 201 });
  } catch (error) {
    console.error("LevelClasses POST error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}
