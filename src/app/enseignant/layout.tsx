import "@/styles/glass-dark-theme.css";
import type { ReactNode } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth.actions";
import { normalizeRole } from "@/lib/role";
import { prisma } from "@/lib/prisma";
import { EnseignantShell } from "@/components/enseignant/enseignant-shell";

export default async function EnseignantLayout({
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
  if (role !== "prof") {
    redirect(role === "admin" ? "/admin" : "/login");
  }

  const profile = (
    await prisma.enseignant.findMany({
      select: {
        id: true,
        nom: true,
        prenom: true,
        photo: true,
        contact: true,
        adresse: true,
        dpservice: true,
        profSess: true,
        matiereId: true,
        matiere: { select: { label: true } },
      },
    })
  ).find((enseignant) => {
    const fullName = `${enseignant.prenom} ${enseignant.nom}`.toLowerCase();
    return fullName === result.user.name.trim().toLowerCase();
  });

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
    <EnseignantShell
      user={{
        id: result.user.id,
        name: result.user.name,
        role: "prof",
        photo: result.user.photo,
        profile: profile
          ? {
              ...profile,
              matiere: profile.matiere?.label,
              matiereId: profile.matiereId ?? undefined,
            }
          : null,
      }}
      initialActiveTab={state?.activeTab ?? "dashboard"}
    >
      {children}
    </EnseignantShell>
  );
}
