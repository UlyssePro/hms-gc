import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth.actions";
import { normalizeRole } from "@/lib/role";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(req: NextRequest, ctx: Ctx) {
  try {
    const token = (await req.cookies).get("auth_session")?.value;
    const result = token ? await getCurrentUser(token) : null;
    const role = result ? normalizeRole(result.user.role) : null;
    if (!result || role !== "prof") {
      return NextResponse.json({ error: "Accès non autorisé." }, { status: 403 });
    }

    const { id } = await ctx.params;

    const examen = await prisma.examen.findUnique({
      where: { id },
      select: {
        id: true,
        ordre: true,
        niveau: true,
        classeTypeId: true,
        periode: true,
        categorie: true,
        titre: true,
        reponse: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    if (!examen) {
      return NextResponse.json({ error: "Examen introuvable." }, { status: 404 });
    }

    return NextResponse.json(examen);
  } catch (error) {
    console.error("Erreur GET examen:", error);
    return NextResponse.json(
      { error: "Erreur lors du chargement de l'examen." },
      { status: 500 },
    );
  }
}

export async function PATCH(req: NextRequest, ctx: Ctx) {
  try {
    const token = (await req.cookies).get("auth_session")?.value;
    const result = token ? await getCurrentUser(token) : null;
    const role = result ? normalizeRole(result.user.role) : null;
    if (!result || role !== "prof") {
      return NextResponse.json({ error: "Accès non autorisé." }, { status: 403 });
    }

    const { id } = await ctx.params;
    const body = await req.json();
    const ordre = Number(body.ordre ?? 0);
    const niveau = String(body.niveau ?? "").trim();
    const classeTypeId = String(body.classeTypeId ?? "").trim() || null;
    const periode = Number(body.periode ?? 0);
    const categorie = String(body.categorie ?? "").trim();
    const titre = String(body.titre ?? "").trim();
    const reponse = String(body.reponse ?? "").trim();

    if (!titre) {
      return NextResponse.json(
        { error: "Le titre est requis." },
        { status: 400 },
      );
    }

    const examen = await prisma.examen.update({
      where: { id },
      data: {
        ordre,
        niveau: niveau || "N/A",
        classeTypeId: classeTypeId || "",
        periode,
        categorie,
        titre: titre || "Examen sans titre",
        reponse,
      },
      select: {
        id: true,
        ordre: true,
        niveau: true,
        classeTypeId: true,
        periode: true,
        categorie: true,
        titre: true,
        reponse: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    return NextResponse.json(examen);
  } catch (error) {
    console.error("Erreur PATCH examen:", error);
    return NextResponse.json(
      { error: "Erreur lors de la modification de l'examen." },
      { status: 500 },
    );
  }
}

export async function DELETE(req: NextRequest, ctx: Ctx) {
  try {
    const token = (await req.cookies).get("auth_session")?.value;
    const result = token ? await getCurrentUser(token) : null;
    const role = result ? normalizeRole(result.user.role) : null;
    if (!result || role !== "prof") {
      return NextResponse.json({ error: "Accès non autorisé." }, { status: 403 });
    }

    const { id } = await ctx.params;

    await prisma.examen.delete({
      where: { id },
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Erreur DELETE examen:", error);
    return NextResponse.json(
      { error: "Erreur lors de la suppression de l'examen." },
      { status: 500 },
    );
  }
}
