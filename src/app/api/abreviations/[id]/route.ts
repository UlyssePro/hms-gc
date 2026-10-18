import { prisma } from "@/lib/prisma";
import { NextRequest, NextResponse } from "next/server";

type Ctx = { params: Promise<{ id: string }> };

export const dynamic = "force-dynamic";

export async function PATCH(req: NextRequest, ctx: Ctx) {
  try {
    const { id } = await ctx.params;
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

    const item = await prisma.abreviation.update({
      where: { id },
      data: { abrev, def_us, def_fr },
      select: {
        id: true,
        abrev: true,
        def_us: true,
        def_fr: true,
      },
    });

    return NextResponse.json(item);
  } catch (error) {
    console.error("Abreviations PATCH error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}

export async function DELETE(
  _req: NextRequest,
  ctx: Ctx,
) {
  try {
    const { id } = await ctx.params;

    await prisma.abreviation.delete({
      where: { id },
    });

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Abreviations DELETE error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}
