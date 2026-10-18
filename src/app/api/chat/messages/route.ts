import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth.actions";
import { normalizeRole } from "@/lib/role";

export async function GET(request: NextRequest) {
  try {
    const sessionToken = request.cookies.get("auth_session")?.value;
    if (!sessionToken) {
      return NextResponse.json({ error: "Non autorisé" }, { status: 401 });
    }

    const session = await getCurrentUser(sessionToken);
    if (!session) {
      return NextResponse.json({ error: "Non autorisé" }, { status: 401 });
    }

    const classeId = request.nextUrl.searchParams.get("classeId");
    if (!classeId) {
      return NextResponse.json({ error: "classeId requis" }, { status: 400 });
    }

    const messages = await prisma.chatMessage.findMany({
      where: { classeId, deletedAt: null },
      orderBy: { createdAt: "asc" },
      select: {
        id: true,
        userName: true,
        userRole: true,
        content: true,
        createdAt: true,
        userId: true,
      },
    });

    const uniqueUserIds = Array.from(new Set(messages.map((m) => m.userId)));
    const users = await prisma.user.findMany({
      where: { id: { in: uniqueUserIds } },
      select: { id: true, email: true, photo: true, genre: true },
    });

    const eleveUserIds = messages
      .filter((m) => m.userRole.toLowerCase() === "eleve")
      .map((m) => m.userId);
    const eleveUsers = users.filter((u) => eleveUserIds.includes(u.id));
    const eleveIds = eleveUsers
      .map((u) => u.email.replace(/^eleve\./, "").split("@")[0].trim())
      .filter(Boolean);
    const eleves = await prisma.eleve.findMany({
      where: { id: { in: eleveIds } },
      select: { id: true, numero: true },
    });
    const eleveNumeroMap = new Map(eleves.map((e) => [e.id, e.numero || null]));
    const userIdToEleveId = new Map(
      eleveUsers
        .filter((u) => u.email.startsWith("eleve."))
        .map((u) => [u.id, u.email.replace(/^eleve\./, "").split("@")[0].trim()]),
    );
    const messageEleveNumeroMap = new Map<string, string | null>();
    for (const [userId, eleveId] of userIdToEleveId.entries()) {
      messageEleveNumeroMap.set(userId, eleveNumeroMap.get(eleveId) || null);
    }

    const userImageMap = new Map(users.map((u) => [u.id, u.photo || null]));
    const userGenreMap = new Map(users.map((u) => [u.id, u.genre || null]));

    const enriched = messages.map((m) => ({
      ...m,
      userImage: userImageMap.get(m.userId) || null,
      userGenre: userGenreMap.get(m.userId) || null,
      userNumero: messageEleveNumeroMap.get(m.userId) || null,
    }));

    return NextResponse.json({ messages: enriched });
  } catch (error) {
    console.error("GET /api/chat/messages error", error);
    return NextResponse.json({ error: "Erreur serveur" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const sessionToken = request.cookies.get("auth_session")?.value;
    if (!sessionToken) {
      return NextResponse.json({ error: "Non autorisé" }, { status: 401 });
    }

    const session = await getCurrentUser(sessionToken);
    if (!session) {
      return NextResponse.json({ error: "Non autorisé" }, { status: 401 });
    }

    const body = await request.json();
    const { classeId, content } = body as { classeId: string; content: string };

    if (!classeId || !content?.trim()) {
      return NextResponse.json({ error: "classeId et message requis" }, { status: 400 });
    }

    const userRole = normalizeRole(session.user.role);
    const message = await prisma.chatMessage.create({
      data: {
        classeId,
        userId: session.user.id,
        userName: session.user.name,
        userRole,
        content: content.trim(),
      },
      select: {
        id: true,
        userName: true,
        userRole: true,
        content: true,
        createdAt: true,
        userId: true,
      },
    });

    const user = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: { photo: true, genre: true },
    });

    let userNumero: string | null = null;
    if (userRole.toLowerCase() === "eleve") {
      const eleveId = session.user.email
        .replace(/^eleve\./, "")
        .split("@")[0]
        .trim();
      const eleve = await prisma.eleve.findUnique({
        where: { id: eleveId },
        select: { numero: true },
      });
      userNumero = eleve?.numero || null;
    }

    return NextResponse.json({
      message: {
        ...message,
        userImage: user?.photo || null,
        userGenre: user?.genre || null,
        userNumero,
      },
    });
  } catch (error) {
    console.error("POST /api/chat/messages error", error);
    return NextResponse.json({ error: "Erreur serveur" }, { status: 500 });
  }
}
