import { prisma } from "@/lib/prisma";
import { NextRequest, NextResponse } from "next/server";
import { getEdtActor } from "@/lib/enseignant-auth";
import bcryptjs from "bcryptjs";

type Ctx = { params: Promise<{ id: string }> };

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

// `null` si vide, sinon la valeur trimée
function nullable(raw: unknown): string | null {
  if (raw === undefined) return undefined as unknown as null;
  const s = String(raw).trim();
  return s ? s : null;
}

// Mise à jour d'un élève
export async function PATCH(req: NextRequest, ctx: Ctx) {
  try {
    const actor = await getEdtActor();
    if (!actor || (actor.role !== "admin" && actor.role !== "prof")) {
      return NextResponse.json(
        { error: "Accès non autorisé." },
        { status: 403 },
      );
    }
    const { id } = await ctx.params;
    const body = await req.json();

    const existant = await prisma.eleve.findUnique({
      where: { id },
      select: { id: true, classeId: true },
    });
    if (!existant) {
      return NextResponse.json(
        { error: "Élève introuvable." },
        { status: 404 },
      );
    }
    const classeIdCible =
      body.classeId !== undefined
        ? body.classeId
          ? String(body.classeId).trim()
          : null
        : existant.classeId;
    if (actor.enseignantId) {
      const classeAutorisee = await prisma.grilleEmploiTemps.findFirst({
        where: {
          classeId: classeIdCible ?? "",
          enseignantId: actor.enseignantId,
        },
        select: { id: true },
      });
      if (!classeAutorisee) {
        return NextResponse.json(
          {
            error:
              "Vous ne pouvez modifier un élève que dans une de vos classes.",
          },
          { status: 403 },
        );
      }
    }

    const data: Record<string, unknown> = {};
    if (body.firstname !== undefined) {
      const firstname = String(body.firstname).trim();
      if (!firstname) {
        return NextResponse.json(
          { error: "Le prénom est requis." },
          { status: 400 },
        );
      }
      data.firstname = firstname;
    }
    if (body.lastname !== undefined) {
      // Le nom est facultatif : une chaîne vide est acceptée.
      data.lastname = String(body.lastname).trim();
    }
    if (body.dob !== undefined) data.dob = nullable(body.dob);
    if (body.domic !== undefined) data.domic = nullable(body.domic);
    if (body.contact !== undefined) data.contact = nullable(body.contact);
    if (body.numero !== undefined) data.numero = nullable(body.numero);
    if (body.obs !== undefined) data.obs = nullable(body.obs);
    if (body.photo !== undefined) data.photo = nullable(body.photo);
    // Comportement (id) : "" ou null => non renseigné
    if (body.libeleComporte !== undefined) {
      data.libeleComporte = body.libeleComporte
        ? String(body.libeleComporte).trim()
        : null;
    }
    if (body.montantLivre !== undefined) {
      data.montantLivre =
        body.montantLivre === null || body.montantLivre === ""
          ? null
          : Number(body.montantLivre);
    }
    if (body.classeId !== undefined) data.classeId = classeIdCible;
    if (body.genreId !== undefined) data.genreId = body.genreId || null;

    if (body.dob !== undefined && body.dob) {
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
          data.age = String(calculatedAge);
        }
      }
    }

    const numero =
      body.numero !== undefined
        ? body.numero
          ? String(body.numero).trim()
          : ""
        : null;

    // Vérification de doublon 1 : même prénom + nom dans la même classe cible (hors cet élève)
    const newFirstname =
      body.firstname !== undefined ? String(body.firstname).trim() : null;
    const newLastname =
      body.lastname !== undefined ? String(body.lastname).trim() : null;
    if (classeIdCible) {
      // On recharge le prénom/nom actuel si non modifié
      const eleveActuel = await prisma.eleve.findUnique({
        where: { id },
        select: { firstname: true, lastname: true },
      });
      const fnFinal = newFirstname ?? eleveActuel?.firstname ?? "";
      const lnFinal = newLastname ?? eleveActuel?.lastname ?? "";
      const existingInClasse = await prisma.eleve.findFirst({
        where: {
          firstname: { equals: fnFinal },
          lastname: { equals: lnFinal },
          classeId: classeIdCible,
          id: { not: id },
        },
        select: { id: true, classe: { select: { label: true } } },
      });
      if (existingInClasse) {
        const classeLabel = existingInClasse.classe?.label ?? "cette classe";
        return NextResponse.json(
          {
            error: `Un élève nommé « ${fnFinal} ${lnFinal} » est déjà enregistré dans la classe « ${classeLabel} ».`,
            duplicate: true,
          },
          { status: 409 },
        );
      }
    }

    // Vérification de doublon 2 : numéro déjà utilisé par un autre élève de la même classe
    if (numero) {
      const existingNumero = await prisma.eleve.findFirst({
        where: {
          numero,
          id: { not: id },
          ...(classeIdCible ? { classeId: classeIdCible } : {}),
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
      const session = await tx.session.findFirst({
        where: { isCurrent: true },
        select: { id: true, label: true },
      });
      const sessionId = session?.id ?? null;
      const anscol = session?.label ?? null;

      data.sessionId = sessionId;
      data.anscol = anscol;

      const eleve = await tx.eleve.update({
        where: { id },
        data,
        select: ELEVE_SELECT,
      });

      const emailCompte = `eleve.${id}@hms-gc.local`;
      const compte = await tx.user.findUnique({
        where: { email: emailCompte },
        select: { id: true },
      });
      const nomCompte = `${eleve.firstname} ${eleve.lastname}`.trim();
      const photoCompte = eleve.photo ?? "";

      const genre = body.genreId
        ? await tx.genreEleve.findUnique({
            where: { id: String(body.genreId) },
            select: { gen: true },
          })
        : null;

      if (compte) {
        await tx.user.update({
          where: { id: compte.id },
          data: {
            name: nomCompte,
            photo: photoCompte,
            ...(numero !== null
              ? { password: await bcryptjs.hash(numero, 12) }
              : {}),
            genre: genre ? genre.gen.toLowerCase() : null,
            sessionId,
          },
        });
      } else if (numero) {
        await tx.user.create({
          data: {
            name: nomCompte,
            email: emailCompte,
            password: await bcryptjs.hash(numero, 12),
            role: "eleve",
            status: "INACTIVE",
            photo: photoCompte,
            genre: genre ? genre.gen.toLowerCase() : null,
            sessionId,
          },
        });
      }

      return eleve;
    });
    return NextResponse.json(resultat);
  } catch (error) {
    console.error("Eleve PATCH error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}

// Suppression d'un élève (notes & emploi du temps supprimés en cascade)
export async function DELETE(_req: NextRequest, ctx: Ctx) {
  try {
    const actor = await getEdtActor();
    if (!actor || actor.role !== "admin") {
      return NextResponse.json(
        { error: "Accès réservé à l'administration." },
        { status: 403 },
      );
    }
    const { id } = await ctx.params;

    const eleve = await prisma.eleve.findUnique({
      where: { id },
      select: { id: true },
    });
    if (!eleve) {
      return NextResponse.json(
        { error: "Élève introuvable." },
        { status: 404 },
      );
    }

    await prisma.eleve.delete({ where: { id } });
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Eleve DELETE error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}
