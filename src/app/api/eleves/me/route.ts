import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth.actions";
import { normalizeRole } from "@/lib/role";

const ELEVE_SELECT = {
  id: true,
  firstname: true,
  lastname: true,
  dob: true,
  sob: true,
  domic: true,
  contact: true,
  numero: true,
  obs: true,
  photo: true,
  classeId: true,
  classe: { select: { id: true, label: true } },
  genreId: true,
  genre: { select: { id: true, label: true, gen: true } },
} as const;

export async function GET(_req: NextRequest) {
  try {
    const token = _req.headers.get("cookie")?.includes("auth_session");
    const result = token
      ? await getCurrentUser(
          _req.headers.get("cookie")?.match(/auth_session=([^;]+)/)?.[1],
        )
      : null;

    if (!result) {
      return NextResponse.json({ error: "Non authentifié." }, { status: 401 });
    }

    const role = normalizeRole(result.user.role);
    if (role !== "eleve") {
      return NextResponse.json(
        { error: "Accès réservé aux élèves." },
        { status: 403 },
      );
    }

    const email = result.user.email;
    const eleveId = email
      .replace(/^eleve\./, "")
      .split("@")[0]
      .trim();
    const eleveData = await prisma.eleve.findUnique({
      where: { id: eleveId },
      select: ELEVE_SELECT,
    });

    if (!eleveData) {
      return NextResponse.json({
        id: result.user.id,
        firstname: result.user.name.split(" ")[0] ?? "",
        lastname: (result.user.name.split(" ").slice(1).join(" ") || "").trim(),
        dob: null,
        sob: null,
        domic: null,
        contact: null,
        numero: null,
        obs: null,
        photo: result.user.photo || null,
        classeId: null,
        classe: null,
        genreId: null,
        genre: null,
      });
    }

    return NextResponse.json(eleveData);
  } catch (error) {
    console.error("Eleve me error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}
