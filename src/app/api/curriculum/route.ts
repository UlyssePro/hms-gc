import { prisma } from "@/lib/prisma";
import { NextResponse } from "next/server";

// Arbre complet du curriculum :
// Programme → ProgrammeClasse (↔ ClasseType) → Periode → Module → Leçon / Exercice → Quiz
export async function GET() {
  try {
    const programmes = await prisma.programme.findMany({
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        titre: true,
        systemeEducatif: true,
        session: { select: { label: true } },
        matiere: { select: { id: true, label: true, abrev: true } },
        programmeClasses: {
          orderBy: { classeType: { order: "asc" } },
          select: {
            id: true,
            classeType: {
              select: {
                id: true,
                label: true,
                order: true,
                levelClasse: { select: { label: true } },
              },
            },
            periodes: {
              orderBy: { code: "asc" },
              select: {
                id: true,
                code: true,
                nom: true,
                dates: true,
                orientation: true,
              },
            },
          },
        },
      },
    });

    return NextResponse.json(programmes);
  } catch (error) {
    console.error("Curriculum error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}
