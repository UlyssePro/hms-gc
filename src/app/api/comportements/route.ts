import { prisma } from "@/lib/prisma";
import { NextResponse } from "next/server";

export async function GET() {
  try {
    const comportements = await prisma.comportement.findMany({
      select: { id: true, titre: true, description: true },
    });
    comportements.sort((a, b) => Number(a.id) - Number(b.id));
    return NextResponse.json(comportements);
  } catch (error) {
    console.error("Comportements error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}
