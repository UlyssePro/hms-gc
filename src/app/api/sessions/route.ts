import { prisma } from "@/lib/prisma";
import { NextResponse } from "next/server";

export async function GET() {
  try {
    const sessions = await prisma.session.findMany({
      select: {
        id: true,
        label: true,
        isCurrent: true,
      },
      orderBy: [{ isCurrent: "desc" }, { label: "desc" }],
    });

    return NextResponse.json(sessions);
  } catch (error) {
    console.error("Sessions error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}
