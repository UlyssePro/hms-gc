import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth.actions";
import { normalizeRole } from "@/lib/role";

export async function GET(req: NextRequest) {
  try {
    const cookieStore = req.headers.get("cookie") || "";
    const token = cookieStore.match(/auth_session=([^;]+)/)?.[1];
    const result = token ? await getCurrentUser(token) : null;

    if (!result) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const role = normalizeRole(result.user.role);
    if (role !== "prof") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const { searchParams } = new URL(req.url);
    const edtSemaineId = searchParams.get("edtSemaineId");
    if (!edtSemaineId) {
      return NextResponse.json({ error: "edtSemaineId is required" }, { status: 400 });
    }

    const items = await prisma.edtPrimitif.findMany({
      where: { edtSemaineId },
      select: {
        id: true,
        edtSemaineId: true,
        jour: true,
        position: true,
        classeId: true,
        matiereId: true,
        enseignantId: true,
        lieuId: true,
        horaireId: true,
        classe: { select: { id: true, label: true } },
        matiere: { select: { id: true, label: true } },
        enseignant: { select: { id: true, nom: true, prenom: true } },
        lieuEcole: { select: { id: true, label: true } },
      },
    });

    return NextResponse.json({ items });
  } catch (error) {
    console.error("EDT primitif GET error:", error);
    return NextResponse.json({ error: "Internal server error", details: (error as any)?.message ?? String(error) }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const cookieStore = req.headers.get("cookie") || "";
    const token = cookieStore.match(/auth_session=([^;]+)/)?.[1];
    const result = token ? await getCurrentUser(token) : null;

    if (!result) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const role = normalizeRole(result.user.role);
    if (role !== "prof") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const body = (await req.json().catch(() => ({}))) as {
      edtSemaineId?: string;
      jour?: number;
      position?: number;
      classeId?: string | null;
      matiereId?: string | null;
      enseignantId?: string | null;
      lieuId?: string | null;
      horaireId?: string | null;
    };

    if (!body.edtSemaineId || typeof body.jour !== "number" || typeof body.position !== "number") {
      return NextResponse.json({ error: "edtSemaineId, jour, position are required" }, { status: 400 });
    }

    const semaine = await prisma.edtSemaine.findUnique({
      where: { id: body.edtSemaineId },
      select: { id: true },
    });
    if (!semaine) {
      return NextResponse.json({ error: "Semaine EDT introuvable." }, { status: 404 });
    }

    const data: Record<string, unknown> = {
      edtSemaineId: body.edtSemaineId,
      jour: body.jour,
      position: body.position,
    };

    const fkChecks = await Promise.all([
      body.classeId ? prisma.classe.findUnique({ where: { id: body.classeId }, select: { id: true } }) : Promise.resolve(null),
      body.matiereId ? prisma.matiere.findUnique({ where: { id: body.matiereId }, select: { id: true } }) : Promise.resolve(null),
      body.enseignantId ? prisma.enseignant.findUnique({ where: { id: body.enseignantId }, select: { id: true } }) : Promise.resolve(null),
      body.lieuId ? prisma.lieuEcole.findUnique({ where: { id: body.lieuId }, select: { id: true } }) : Promise.resolve(null),
      body.horaireId ? prisma.horaire.findUnique({ where: { id: body.horaireId }, select: { id: true } }) : Promise.resolve(null),
    ]);

    const [classeOk, matiereOk, enseignantOk, lieuOk, horaireOk] = fkChecks;
    if (body.classeId && !classeOk) {
      console.error("[EDT primitif] Classe introuvable:", body.classeId);
      return NextResponse.json({ error: `Classe introuvable: ${body.classeId}` }, { status: 400 });
    }
    if (body.matiereId && !matiereOk) {
      console.error("[EDT primitif] Matiere introuvable:", body.matiereId);
      return NextResponse.json({ error: `Matiere introuvable: ${body.matiereId}` }, { status: 400 });
    }
    if (body.enseignantId && !enseignantOk) {
      console.error("[EDT primitif] Enseignant introuvable:", body.enseignantId);
      return NextResponse.json({ error: `Enseignant introuvable: ${body.enseignantId}` }, { status: 400 });
    }
    if (body.lieuId && !lieuOk) {
      console.error("[EDT primitif] Lieu introuvable:", body.lieuId);
      return NextResponse.json({ error: `Lieu introuvable: ${body.lieuId}` }, { status: 400 });
    }
    if (body.horaireId && !horaireOk) {
      console.error("[EDT primitif] Horaire introuvable:", body.horaireId);
      return NextResponse.json({ error: `Horaire introuvable: ${body.horaireId}` }, { status: 400 });
    }

    if (body.classeId !== undefined) data.classeId = body.classeId;
    if (body.matiereId !== undefined) data.matiereId = body.matiereId;
    if (body.enseignantId !== undefined) data.enseignantId = body.enseignantId;
    if (body.lieuId !== undefined) data.lieuId = body.lieuId;
    if (body.horaireId !== undefined) data.horaireId = body.horaireId;

    const item = await prisma.edtPrimitif.upsert({
      where: {
        edtSemaineId_jour_position: {
          edtSemaineId: body.edtSemaineId,
          jour: body.jour,
          position: body.position,
        },
      },
      update: data as any,
      create: data as any,
      include: {
        classe: { select: { id: true, label: true } },
        matiere: { select: { id: true, label: true } },
        enseignant: { select: { id: true, nom: true, prenom: true } },
        lieuEcole: { select: { id: true, label: true } },
      },
    });

    if (body.horaireId && item.id) {
      await prisma.edtPrimitif.update({
        where: { id: item.id },
        data: { horaireId: body.horaireId },
      });
    }

    return NextResponse.json({ item });
  } catch (error) {
    console.error("EDT primitif POST error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const cookieStore = req.headers.get("cookie") || "";
    const token = cookieStore.match(/auth_session=([^;]+)/)?.[1];
    const result = token ? await getCurrentUser(token) : null;

    if (!result) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const role = normalizeRole(result.user.role);
    if (role !== "prof") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const { searchParams } = new URL(req.url);
    const edtSemaineId = searchParams.get("edtSemaineId");
    const jour = searchParams.get("jour");
    const position = searchParams.get("position");

    if (!edtSemaineId || jour === null || position === null) {
      return NextResponse.json({ error: "edtSemaineId, jour, position are required" }, { status: 400 });
    }

    const jourNumber = Number(jour);
    const positionNumber = Number(position);
    if (!Number.isFinite(jourNumber) || !Number.isFinite(positionNumber)) {
      return NextResponse.json({ error: "jour and position must be numbers" }, { status: 400 });
    }

    await prisma.edtPrimitif.deleteMany({
      where: {
        edtSemaineId,
        jour: jourNumber,
        position: positionNumber,
      },
    });

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("EDT primitif DELETE error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
