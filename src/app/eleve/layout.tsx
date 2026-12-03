import "@/styles/glass-dark-theme.css";
import type { ReactNode } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth.actions";
import { normalizeRole } from "@/lib/role";
import { prisma } from "@/lib/prisma";
import { EleveShell } from "@/components/eleve/eleve-shell";

export default async function EleveLayout({
  children,
}: {
  children: ReactNode;
}) {
  const token = (await cookies()).get("auth_session")?.value;
  const result = await getCurrentUser(token);

  if (!result) {
    redirect("/login");
  }

  const role = normalizeRole(result.user.role);
  if (role !== "eleve") {
    redirect(
      role === "admin" ? "/admin" : role === "prof" ? "/enseignant" : "/login",
    );
  }

  const email = result.user.email;
  const emailMatch = email.match(/^eleve\.(.+)@/);
  const eleveId = emailMatch ? emailMatch[1] : null;
  const eleve = eleveId
    ? await prisma.eleve.findUnique({
        where: { id: eleveId },
        select: {
          id: true,
          firstname: true,
          lastname: true,
          photo: true,
          numero: true,
          genre: { select: { gen: true } },
          classe: { select: { id: true, label: true } },
        },
      })
    : null;

  const name = eleve
    ? `${eleve.firstname} ${eleve.lastname}`
    : result.user.name;
  const photo = eleve?.photo
    ? eleve.photo
    : result.user.photo
      ? result.user.photo.startsWith("/")
        ? result.user.photo
        : `/uploads/users/${result.user.photo}`
      : null;
  const genre = eleve?.genre?.gen ?? null;
  const classeId = eleve?.classe?.id ?? null;
  const classeLabel = eleve?.classe?.label ?? null;
  const numero = eleve?.numero ?? null;

  let state: { activeTab: string } | null = null;
  try {
    state = await (prisma as any).statePage.findUnique({
      where: { userId: result.user.id },
      select: { activeTab: true },
    });
  } catch {
    // fallback si la table/état n'est pas encore disponible
  }

  return (
    <EleveShell
      user={{
        id: result.user.id,
        eleveId: eleve?.id ?? eleveId,
        name,
        role: "eleve",
        photo,
        genre,
        numero,
        classeId,
        classeLabel,
      }}
      initialActiveTab={state?.activeTab ?? "dashboard"}
    >
      {children}
    </EleveShell>
  );
}
