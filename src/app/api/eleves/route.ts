import { prisma } from "@/lib/prisma";
import { NextRequest, NextResponse } from "next/server";
import { getEdtActor } from "@/lib/enseignant-auth";
import { compareElevesByNumeroGenre } from "@/lib/eleve-order";
import bcryptjs from "bcryptjs";

const ELEVE_SELECT = {
  id: true,
  firstname: true,
  lastname: true,
  dob: true,
  domic: true,
  contact: true,
  numero: true,
  obs: true,
  photo: true,
  libeleComporte: true,
  montantLivre: true,
  classeId: true,
  classe: { select: { id: true, label: true } },
  genreId: true,
  genre: { select: { id: true, label: true, gen: true } },
} as const;

// Liste des élèves (avec classe + genre)
export async function GET(req: NextRequest) {
  try {
    const actor = await getEdtActor();
    const scope = req.nextUrl.searchParams.get("scope");
    if (scope === "mine" && (!actor || actor.role !== "prof")) {
      return NextResponse.json(
        { error: "Accès non autorisé." },
        { status: 403 },
      );
    }
    if (actor?.role === "prof" && scope !== null && scope !== "mine") {
      return NextResponse.json(
        {
          error:
            "Un enseignant ne peut consulter que les élèves de ses classes.",
        },
        { status: 403 },
      );
    }
    const classeId = req.nextUrl.searchParams.get("classeId")?.trim();
    const eleves = await prisma.eleve.findMany({
      where: {
        ...(classeId ? { classeId } : {}),
        ...(actor?.enseignantId
          ? {
              classe: {
                grillesEmploiTemps: {
                  some: { enseignantId: actor.enseignantId },
                },
              },
            }
          : {}),
      },
      select: ELEVE_SELECT,
    });
    eleves.sort(compareElevesByNumeroGenre);
    return NextResponse.json(eleves);
  } catch (error) {
    console.error("Eleves error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}

// Création d'un élève
export async function POST(req: NextRequest) {
  try {
    const actor = await getEdtActor();
    if (!actor || (actor.role !== "admin" && actor.role !== "prof")) {
      return NextResponse.json(
        { error: "Accès non autorisé." },
        { status: 403 },
      );
    }
    const body = await req.json();
    // Seul le prénom est obligatoire : le nom peut rester vide.
    const firstname = String(body.firstname ?? "").trim();
    const lastname = String(body.lastname ?? "").trim();
    if (!firstname) {
      return NextResponse.json(
        { error: "Le prénom est requis." },
        { status: 400 },
      );
    }
    const classeId = body.classeId ? String(body.classeId).trim() : "";
    if (actor.enseignantId) {
      const classeAutorisee = await prisma.grilleEmploiTemps.findFirst({
        where: { classeId, enseignantId: actor.enseignantId },
        select: { id: true },
      });
      if (!classeAutorisee) {
        return NextResponse.json(
          {
            error:
              "Vous ne pouvez ajouter un élève que dans une de vos classes.",
          },
          { status: 403 },
        );
      }
    }

    const numero = body.numero ? String(body.numero).trim() : "";
    const genreId = body.genreId ? String(body.genreId).trim() : null;

    // Vérification de doublon 1 : même prénom + nom dans la même classe
    if (classeId) {
      const existingInClasse = await prisma.eleve.findFirst({
        where: {
          firstname: { equals: firstname },
          lastname: { equals: lastname },
          classeId,
        },
        select: { id: true, classe: { select: { label: true } } },
      });
      if (existingInClasse) {
        const classeLabel = existingInClasse.classe?.label ?? "cette classe";
        return NextResponse.json(
          {
            error: `Un élève nommé « ${firstname} ${lastname} » est déjà enregistré dans la classe « ${classeLabel} ».`,
            duplicate: true,
          },
          { status: 409 },
        );
      }
    } else {
      // Pas de classe sélectionnée : vérifier juste le prénom + nom global
      const existingGlobal = await prisma.eleve.findFirst({
        where: {
          firstname: { equals: firstname },
          lastname: { equals: lastname },
        },
        select: { id: true, classe: { select: { label: true } } },
      });
      if (existingGlobal) {
        const classeMsg = existingGlobal.classe
          ? ` (classe : ${existingGlobal.classe.label})`
          : "";
        return NextResponse.json(
          {
            error: `Un élève nommé « ${firstname} ${lastname} » est déjà enregistré${classeMsg}.`,
            duplicate: true,
          },
          { status: 409 },
        );
      }
    }

    // Vérification de doublon 2 : numéro déjà utilisé DANS LA MÊME CLASSE.
    // Le même numéro peut exister dans deux classes différentes
    // (ex. « 2F » en 2S1 et en 2S2) : ce n'est pas un conflit.
    if (numero) {
      const existingNumero = await prisma.eleve.findFirst({
        where: {
          numero,
          ...(classeId ? { classeId } : {}),
        },
        select: {
          id: true,
          firstname: true,
          lastname: true,
          classe: { select: { label: true } },
        },
      });
      if (existingNumero) {
        const classeMsg = existingNumero.classe
          ? ` dans la classe « ${existingNumero.classe.label} »`
          : "";
        return NextResponse.json(
          {
            error: `Le numéro « ${numero} » est déjà attribué à l'élève ${existingNumero.firstname} ${existingNumero.lastname}${classeMsg}.`,
            duplicate: true,
          },
          { status: 409 },
        );
      }
    }

    const resultat = await prisma.$transaction(async (tx) => {
      const genre = genreId
        ? await tx.genreEleve.findUnique({
            where: { id: genreId },
            select: { gen: true },
          })
        : null;
      const session = await tx.session.findFirst({
        where: { isCurrent: true },
        select: { id: true, label: true },
      });
      const sessionId = session?.id ?? null;
      const anscol = session?.label ?? null;

      let age: string | null = null;
      if (body.dob) {
        const dobStr = String(body.dob);
        const parts = dobStr.split("/");
        if (parts.length === 3) {
          const jour = parseInt(parts[0], 10);
          const mois = parseInt(parts[1], 10) - 1;
          const annee = parseInt(parts[2], 10);
          if (
            !Number.isNaN(jour) &&
            !Number.isNaN(mois) &&
            !Number.isNaN(annee)
          ) {
            const today = new Date();
            let calculatedAge = today.getFullYear() - annee;
            const monthDiff = today.getMonth() - mois;
            if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < jour)) {
              calculatedAge--;
            }
            age = String(calculatedAge);
          }
        }
      }

      const eleve = await tx.eleve.create({
        data: {
          firstname,
          lastname,
          dob: body.dob ? String(body.dob) : null,
          domic: body.domic ? String(body.domic).trim() : null,
          contact: body.contact ? String(body.contact).trim() : null,
          numero: numero || null,
          obs: body.obs ? String(body.obs).trim() : null,
          photo: body.photo ? String(body.photo) : null,
           libeleComporte: body.libeleComporte
             ? String(body.libeleComporte).trim()
             : null,
          montantLivre:
            body.montantLivre === undefined || body.montantLivre === null || body.montantLivre === ""
              ? null
              : Number(body.montantLivre),
          classeId: classeId || null,
          genreId,
          age,
          anscol,
          sessionId,
        },
        select: ELEVE_SELECT,
      });

      let compteCree = false;
      if (numero) {
        const user = await tx.user.create({
          data: {
            name: `${firstname} ${lastname}`.trim(),
            email: `eleve.${eleve.id}@hms-gc.local`,
            password: await bcryptjs.hash(numero, 12),
            role: "eleve",
            status: "INACTIVE",
            photo: body.photo ? String(body.photo) : "",
            genre: genre ? genre.gen.toLowerCase() : null,
            sessionId,
          },
        });
        compteCree = true;
      }

      return { eleve, compteCree };
    });
    return NextResponse.json(
      { ...resultat.eleve, compteCree: resultat.compteCree },
      { status: 201 },
    );
  } catch (error) {
    console.error("Eleves POST error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}
