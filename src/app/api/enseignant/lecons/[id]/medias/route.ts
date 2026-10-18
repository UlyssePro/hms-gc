import { prisma } from "@/lib/prisma";
import { getEdtActor } from "@/lib/enseignant-auth";
import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";

type MediaRow = {
  src: string;
  title: string;
  type: "image" | "video";
};

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const actor = await getEdtActor();
    if (!actor || actor.role !== "prof") {
      return NextResponse.json({ error: "Accès non autorisé." }, { status: 403 });
    }

    const { id } = await params;

    const rows = await prisma.leconMedia.findMany({
      where: { leconId: id },
      orderBy: { createdAt: "asc" },
      select: { mediaSrc: true, mediaTitle: true, mediaType: true },
    });

    const medias: MediaRow[] = rows.map((r) => ({
      src: r.mediaSrc,
      title: r.mediaTitle,
      type: r.mediaType as "image" | "video",
    }));

    return NextResponse.json({ medias });
  } catch (error) {
    console.error("Erreur GET /api/enseignant/lecons/[id]/medias :", error);
    return NextResponse.json(
      { error: "Erreur lors du chargement des médias." },
      { status: 500 },
    );
  }
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const actor = await getEdtActor();
    if (!actor || actor.role !== "prof") {
      return NextResponse.json({ error: "Accès non autorisé." }, { status: 403 });
    }

    const { id } = await params;
    const body = (await req.json()) as {
      src?: string;
      title?: string;
      type?: string;
    };

    if (!body.src || !body.title || (body.type !== "image" && body.type !== "video")) {
      return NextResponse.json(
        { error: "Média invalide (src, titre et type requis)." },
        { status: 400 },
      );
    }

    const lecon = await prisma.lecon.findUnique({
      where: { id },
      select: { id: true },
    });
    if (!lecon) {
      return NextResponse.json({ error: "Leçon introuvable." }, { status: 404 });
    }

    const linked = await prisma.leconMedia.upsert({
      where: {
        leconId_mediaSrc: { leconId: id, mediaSrc: body.src },
      },
      create: {
        leconId: id,
        mediaSrc: body.src,
        mediaTitle: body.title,
        mediaType: body.type,
      },
      update: { mediaTitle: body.title, mediaType: body.type },
      select: { mediaSrc: true, mediaTitle: true, mediaType: true },
    });

    return NextResponse.json({
      media: {
        src: linked.mediaSrc,
        title: linked.mediaTitle,
        type: linked.mediaType,
      },
    });
  } catch (error) {
    console.error("Erreur POST /api/enseignant/lecons/[id]/medias :", error);
    return NextResponse.json(
      { error: "Erreur lors de la liaison du média." },
      { status: 500 },
    );
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const actor = await getEdtActor();
    if (!actor || actor.role !== "prof") {
      return NextResponse.json({ error: "Accès non autorisé." }, { status: 403 });
    }

    const { id } = await params;
    const body = (await req.json()) as { src?: string };

    if (!body.src) {
      return NextResponse.json({ error: "Média requis." }, { status: 400 });
    }

    await prisma.leconMedia.deleteMany({
      where: { leconId: id, mediaSrc: body.src },
    });

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Erreur DELETE /api/enseignant/lecons/[id]/medias :", error);
    return NextResponse.json(
      { error: "Erreur lors de la suppression de la liaison." },
      { status: 500 },
    );
  }
}
