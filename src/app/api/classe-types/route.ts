import { prisma } from "@/lib/prisma";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const classeTypes = await prisma.classeType.findMany({
      select: {
        id: true,
        label: true,
      },
      orderBy: { order: "asc" },
    });
    return NextResponse.json(classeTypes);
  } catch (error) {
    console.error("Erreur GET /api/classe-types :", error);
    return NextResponse.json({ error: "Erreur lors du chargement des types de classe." }, { status: 500 });
  }
}
