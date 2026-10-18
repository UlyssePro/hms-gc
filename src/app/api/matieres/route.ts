import { prisma } from "@/lib/prisma";
import { NextRequest, NextResponse } from "next/server";

// Liste des matières (avec compteurs de programmes / enseignants rattachés)
export async function GET() {
  try {
    const matieres = await prisma.matiere.findMany({
      select: {
        id: true,
        label: true,
        abrev: true,
        coeff: true,
        _count: { select: { programmes: true, enseignants: true } },
      },
      orderBy: { label: "asc" },
    });

    return NextResponse.json(matieres);
  } catch (error) {
    console.error("Matieres error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}

// Création d'une matière
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const label = String(body.label ?? "").trim();
    if (!label) {
      return NextResponse.json(
        { error: "Le nom de la matière est requis." },
        { status: 400 },
      );
    }

    const exists = await prisma.matiere.findFirst({ where: { label } });
    if (exists) {
      return NextResponse.json(
        { error: "Cette matière existe déjà." },
        { status: 409 },
      );
    }

    const matiere = await prisma.matiere.create({
      data: {
        label,
        abrev: body.abrev ? String(body.abrev).trim() : null,
        coeff: body.coeff ? String(body.coeff).trim() : null,
      },
      select: {
        id: true,
        label: true,
        abrev: true,
        coeff: true,
        _count: { select: { programmes: true, enseignants: true } },
      },
    });

    return NextResponse.json(matiere, { status: 201 });
  } catch (error) {
    console.error("Matieres POST error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}
