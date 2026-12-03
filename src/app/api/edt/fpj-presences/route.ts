import { NextRequest, NextResponse } from "next/server";
import { getEdtActor } from "@/lib/enseignant-auth";
import { prisma } from "@/lib/prisma";
import { parserHoraireBrutFpj } from "@/lib/fpj.utils";

const STATUTS = ["NON_FAIT", "FAIT", "VERROUILLE"] as const;
type StatutFpj = (typeof STATUTS)[number];

function isStatutFpj(value: string): value is StatutFpj {
  return STATUTS.some((statut) => statut === value);
}

type PresenceInput = {
  date: Date;
  debut: string;
  fin: string;
  observations: string | null;
  statut: StatutFpj;
  classeId: string | null;
  classeTypeId: string | null;
  lieuId: string | null;
};

async function validatePresenceInput(
  request: NextRequest,
): Promise<{ data: PresenceInput } | { response: NextResponse }> {
  let body: Record<string, unknown>;
  try {
    const parsed: unknown = await request.json();
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return {
        response: NextResponse.json(
          { error: "Corps de requête invalide." },
          { status: 400 },
        ),
      };
    }
    body = parsed as Record<string, unknown>;
  } catch {
    return {
      response: NextResponse.json(
        { error: "Corps de requête invalide." },
        { status: 400 },
      ),
    };
  }

  const dateValue = typeof body.date === "string" ? body.date : "";
  const classeId =
    typeof body.classeId === "string" && body.classeId.length > 0
      ? body.classeId
      : null;
  const classeTypeId =
    typeof body.classeTypeId === "string" && body.classeTypeId.length > 0
      ? body.classeTypeId
      : null;
  const horaireBrut =
    typeof body.horaireBrut === "string" ? body.horaireBrut : "";
  const statut = typeof body.statut === "string" ? body.statut : "";
  const lieuId =
    typeof body.lieuId === "string" && body.lieuId.length > 0
      ? body.lieuId
      : null;
  const observations =
    typeof body.observations === "string" ? body.observations.trim() : "";

  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(dateValue) ||
    Boolean(classeId) === Boolean(classeTypeId) ||
    !horaireBrut ||
    !isStatutFpj(statut) ||
    observations.length > 500
  ) {
    return {
      response: NextResponse.json(
        { error: "Données de présence invalides." },
        { status: 400 },
      ),
    };
  }

  const date = new Date(`${dateValue}T00:00:00.000Z`);
  if (
    !Number.isFinite(date.getTime()) ||
    date.toISOString().slice(0, 10) !== dateValue
  ) {
    return {
      response: NextResponse.json(
        { error: "La date est invalide." },
        { status: 400 },
      ),
    };
  }

  const horaire = parserHoraireBrutFpj(horaireBrut);
  if (!horaire) {
    return {
      response: NextResponse.json(
        { error: "Horaire invalide. Utilisez le format 11h30-13h30." },
        { status: 400 },
      ),
    };
  }

  const [classe, classeType, lieuEcole] = await Promise.all([
    classeId
      ? prisma.classe.findUnique({
          where: { id: classeId },
          select: { id: true },
        })
      : Promise.resolve(null),
    classeTypeId
      ? prisma.classeType.findUnique({
          where: { id: classeTypeId },
          select: { id: true },
        })
      : Promise.resolve(null),
    lieuId
      ? prisma.lieuEcole.findUnique({ where: { id: lieuId }, select: { id: true } })
      : Promise.resolve(null),
  ]);

  if (
    (classeId && !classe) ||
    (classeTypeId && !classeType) ||
    (lieuId && !lieuEcole)
  ) {
    return {
      response: NextResponse.json(
        { error: "La classe, le type ou la salle sélectionnée n’existe pas." },
        { status: 400 },
      ),
    };
  }

  return {
    data: {
      date,
      debut: horaire.debut,
      fin: horaire.fin,
      observations: observations || null,
      statut,
      classeId,
      classeTypeId,
      lieuId,
    },
  };
}

export async function GET(request: NextRequest) {
  try {
    const actor = await getEdtActor();
    if (!actor || actor.role !== "prof" || !actor.enseignantId) {
      return NextResponse.json({ error: "Accès non autorisé." }, { status: 403 });
    }

    const month = request.nextUrl.searchParams.get("month") ?? "";
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) {
      return NextResponse.json({ error: "Mois invalide." }, { status: 400 });
    }
    const [year, monthNumber] = month.split("-").map(Number);
    const dateFrom = new Date(Date.UTC(year, monthNumber - 1, 1));
    const dateTo = new Date(Date.UTC(year, monthNumber, 0, 23, 59, 59, 999));

    const presences = await prisma.fpjPresence.findMany({
      where: {
        enseignantId: actor.enseignantId,
        date: { gte: dateFrom, lte: dateTo },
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
        lieuId: true,
        classe: { select: { id: true, label: true } },
        classeType: { select: { id: true, label: true } },
        lieuEcole: { select: { id: true, label: true } },
      },
      orderBy: [{ date: "asc" }, { debut: "asc" }, { id: "asc" }],
    });

    return NextResponse.json({ presences });
  } catch (error) {
    console.error("Erreur GET edt/fpj-presences :", error);
    return NextResponse.json(
      { error: "Erreur lors du chargement des présences." },
      { status: 500 },
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const actor = await getEdtActor();
    if (!actor || actor.role !== "prof" || !actor.enseignantId) {
      return NextResponse.json({ error: "Accès non autorisé." }, { status: 403 });
    }

    const validation = await validatePresenceInput(request);
    if ("response" in validation) return validation.response;

    const presence = await prisma.fpjPresence.create({
      data: { ...validation.data, enseignantId: actor.enseignantId },
      select: { id: true },
    });

    return NextResponse.json({ presence }, { status: 201 });
  } catch (error) {
    console.error("Erreur POST edt/fpj-presences :", error);
    return NextResponse.json(
      { error: "Erreur lors de l’enregistrement de la présence." },
      { status: 500 },
    );
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const actor = await getEdtActor();
    if (!actor || actor.role !== "prof" || !actor.enseignantId) {
      return NextResponse.json({ error: "Accès non autorisé." }, { status: 403 });
    }

    const id = request.nextUrl.searchParams.get("id") ?? "";
    if (!id) {
      return NextResponse.json({ error: "Présence introuvable." }, { status: 400 });
    }

    const validation = await validatePresenceInput(request);
    if ("response" in validation) return validation.response;

    const result = await prisma.fpjPresence.updateMany({
      where: { id, enseignantId: actor.enseignantId },
      data: validation.data,
    });
    if (result.count === 0) {
      return NextResponse.json({ error: "Présence introuvable." }, { status: 404 });
    }

    return NextResponse.json({ presence: { id } });
  } catch (error) {
    console.error("Erreur PATCH edt/fpj-presences :", error);
    return NextResponse.json(
      { error: "Erreur lors de la modification de la présence." },
      { status: 500 },
    );
  }
}
