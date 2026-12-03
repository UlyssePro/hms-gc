import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth.actions";
import { normalizeRole } from "@/lib/role";
import { cookies } from "next/headers";

export async function GET(req: NextRequest) {
  try {
    const token = (await cookies()).get("auth_session")?.value;
    const result = await getCurrentUser(token);
    const role = result ? normalizeRole(result.user.role) : null;
    if (!result || role !== "prof") {
      return NextResponse.json({ error: "Accès non autorisé." }, { status: 403 });
    }

    const nomCompte = result.user.name.trim().toLowerCase();
    const profils = await prisma.enseignant.findMany({
      select: { id: true, nom: true, prenom: true },
    });
    const correspondances = profils.filter(
      (profil) => `${profil.prenom} ${profil.nom}`.trim().toLowerCase() === nomCompte,
    );
    if (correspondances.length !== 1) {
      return NextResponse.json(
        { error: "Profil enseignant introuvable ou ambigu." },
        { status: 403 },
      );
    }
    const enseignantId = correspondances[0].id;

    const dateFrom = req.nextUrl.searchParams.get("dateFrom");
    const dateTo = req.nextUrl.searchParams.get("dateTo");
    if (!dateFrom || !dateTo) {
      return NextResponse.json(
        { error: "Les paramètres dateFrom et dateTo sont requis." },
        { status: 400 },
      );
    }
    const dateFromBound = new Date(`${dateFrom}T00:00:00.000Z`);
    const dateToBound = new Date(`${dateTo}T23:59:59.999Z`);

    const [grilles, fpjPresences] = await Promise.all([
      prisma.grilleEmploiTemps.findMany({
        where: {
          enseignantId,
          date: {
            gte: dateFromBound,
            lte: dateToBound,
          },
          statut: "FAIT",
        },
        select: {
          id: true,
          jour: true,
          position: true,
          statut: true,
          task: true,
          annee: true,
          date: true,
          horaireId: true,
          classeId: true,
          classe: { select: { id: true, label: true } },
          enseignantId: true,
          enseignant: { select: { id: true, nom: true, prenom: true } },
          matiereId: true,
          matiere: { select: { id: true, label: true } },
          lieuId: true,
          lieuEcole: { select: { id: true, label: true } },
        },
        orderBy: [{ date: "asc" }, { position: "asc" }],
      }),
      prisma.fpjPresence.findMany({
        where: {
          enseignantId,
          date: {
            gte: dateFromBound,
            lte: dateToBound,
          },
        },
        select: {
          id: true,
          date: true,
          debut: true,
          fin: true,
          observations: true,
          statut: true,
          classeId: true,
          classeTypeId: true,
          classe: { select: { id: true, label: true } },
          classeType: { select: { id: true, label: true } },
        },
        orderBy: [{ date: "asc" }, { debut: "asc" }],
      }),
    ]);

    return NextResponse.json({ grilles, fpjPresences });
  } catch (error) {
    console.error("Erreur GET edt/fait-mois :", error);
    return NextResponse.json(
      { error: "Erreur lors du chargement des présences." },
      { status: 500 },
    );
  }
}
