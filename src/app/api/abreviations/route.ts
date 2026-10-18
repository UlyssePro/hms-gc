import { prisma } from "@/lib/prisma";
import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const search = (req.nextUrl.searchParams.get("search") ?? "").trim();
    const where = search
      ? {
          OR: [
            { abrev: { contains: search, mode: "insensitive" as const } },
            { def_us: { contains: search, mode: "insensitive" as const } },
            { def_fr: { contains: search, mode: "insensitive" as const } },
          ],
        }
      : undefined;

    const abreviations = await prisma.abreviation.findMany({
      where,
      orderBy: { abrev: "asc" },
      select: {
        id: true,
        abrev: true,
        def_us: true,
        def_fr: true,
      },
    });

    return NextResponse.json(abreviations);
  } catch (error) {
    console.error("Abreviations GET error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const abrev = String(body.abrev ?? "").trim();
    const def_us = String(body.def_us ?? "").trim();
    const def_fr = String(body.def_fr ?? "").trim();

    if (!abrev || !def_us || !def_fr) {
      return NextResponse.json(
        { error: "Tous les champs sont requis." },
        { status: 400 },
      );
    }

    const item = await prisma.abreviation.create({
      data: {
        id: body.id || undefined,
        abrev,
        def_us,
        def_fr,
      },
      select: {
        id: true,
        abrev: true,
        def_us: true,
        def_fr: true,
      },
    });

    return NextResponse.json(item, { status: 201 });
  } catch (error) {
    console.error("Abreviations POST error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}
