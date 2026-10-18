/**
 * Nettoyage des sessions expirées.
 * Route protégée par une clé secrète (header `x-cron-secret` = env `CRON_SECRET`).
 * À appeler périodiquement (cron externe / vercel cron / tâche système).
 */

import { prisma } from "@/lib/prisma";
import { NextResponse } from "next/server";

export async function DELETE(request: Request) {
  const secret = request.headers.get("x-cron-secret");
  if (!secret || secret !== process.env.CRON_SECRET) {
    return NextResponse.json({ error: "Non autorisé." }, { status: 401 });
  }

  try {
    const result = await prisma.authSession.deleteMany({
      where: { expires: { lt: new Date() } },
    });
    return NextResponse.json({ deleted: result.count });
  } catch (error) {
    console.error("Session cleanup error:", error);
    return NextResponse.json(
      { error: "Erreur interne du serveur." },
      { status: 500 },
    );
  }
}
