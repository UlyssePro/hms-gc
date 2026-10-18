import { prisma } from "@/lib/prisma";
import { construireCalendrier } from "@/lib/calendrier";

export type EdtSemaineRef = {
  id: string;
  numero: number;
  debut: string;
  fin: string;
  reference: boolean;
};

const JOUR_MS = 24 * 60 * 60 * 1000;
const CACHE_TTL_MS = 5_000;

let cache: { expiresAt: number; value: EdtSemaineRef[] } | null = null;
let synchronisationEnCours: Promise<EdtSemaineRef[]> | null = null;

function finDeSemaine(lundi: string): Date {
  return new Date(new Date(lundi).getTime() + 5 * JOUR_MS);
}

/**
 * Synchronise les snapshots EDT avec le calendrier de la session courante.
 * Les anciennes lignes sans semaine deviennent la grille de référence.
 */
async function synchroniserSemainesEdt(): Promise<EdtSemaineRef[]> {
  const session = await prisma.session.findFirst({
    where: { isCurrent: true },
    orderBy: { label: "asc" },
    select: { id: true },
  });
  if (!session) return [];

  const [periodes, vacances, semainesDb] = await Promise.all([
    prisma.periodeScolaire.findMany({
      where: { sessionId: session.id },
      orderBy: { ordre: "asc" },
      select: { code: true, nom: true, debut: true, fin: true },
    }),
    prisma.vacanceScolaire.findMany({
      where: { sessionId: session.id },
      orderBy: { ordre: "asc" },
      select: { label: true, debut: true, fin: true },
    }),
    prisma.edtSemaine.findMany({
      where: { sessionId: session.id },
      select: { id: true, numero: true, debut: true, fin: true, reference: true },
    }),
  ]);
  const calendrier = construireCalendrier(
    periodes.map((p) => ({
      code: p.code,
      nom: p.nom,
      debut: p.debut,
      fin: p.fin,
    })),
    vacances.map((v) => ({
      label: v.label,
      debut: v.debut,
      fin: v.fin,
    })),
  );
  if (calendrier.semaines.length === 0) return [];

  const existingByNumero = new Map<number, (typeof semainesDb)[number]>();
  for (const semaine of semainesDb) {
    existingByNumero.set(semaine.numero, semaine);
  }

  const resultats: EdtSemaineRef[] = [];
  const batchSize = 10;
  for (let i = 0; i < calendrier.semaines.length; i += batchSize) {
    const batch = calendrier.semaines.slice(i, i + batchSize);
    const operations = batch.map((semaine) => {
      const existing = existingByNumero.get(semaine.n);
      if (existing) {
        return prisma.edtSemaine.update({
          where: { id: existing.id },
          data: {
            numero: semaine.n,
            debut: new Date(semaine.lundi),
            fin: finDeSemaine(semaine.lundi),
            reference: semaine.n === 1,
          },
          select: { id: true, numero: true, debut: true, fin: true, reference: true },
        });
      }
      return prisma.edtSemaine.create({
        data: {
          sessionId: session.id,
          numero: semaine.n,
          debut: new Date(semaine.lundi),
          fin: finDeSemaine(semaine.lundi),
          reference: semaine.n === 1,
        },
        select: { id: true, numero: true, debut: true, fin: true, reference: true },
      });
    });

    const partie = await prisma.$transaction(operations);
    for (const item of partie) {
      resultats.push({
        id: item.id,
        numero: item.numero,
        debut: item.debut.toISOString(),
        fin: item.fin.toISOString(),
        reference: item.reference,
      });
    }
  }

  const calendarNumeros = new Set(calendrier.semaines.map((s) => s.n));
  const toDelete = semainesDb.filter((s) => !calendarNumeros.has(s.numero));
  if (toDelete.length > 0) {
    const idsToDelete = toDelete.map((s) => s.id);
    await prisma.$transaction(async (tx) => {
      await tx.grilleEmploiTemps.updateMany({
        where: { edtSemaineId: { in: idsToDelete } },
        data: { edtSemaineId: null },
      });
      await tx.edtSemaine.deleteMany({
        where: { id: { in: idsToDelete } },
      });
    });
  }

  const reference = resultats.find((s) => s.reference) ?? resultats[0];

  return resultats;
}

export async function assurerSemainesEdt(): Promise<EdtSemaineRef[]> {
  if (cache && cache.expiresAt > Date.now()) return cache.value;
  if (!synchronisationEnCours) {
    synchronisationEnCours = synchroniserSemainesEdt()
      .then((value) => {
        cache = { value, expiresAt: Date.now() + CACHE_TTL_MS };
        return value;
      })
      .finally(() => {
        synchronisationEnCours = null;
      });
  }
  return synchronisationEnCours;
}
