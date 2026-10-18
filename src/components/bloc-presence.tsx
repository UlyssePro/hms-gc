"use client";

import { useMemo, useState } from "react";
import type { OnlineUser } from "@/hooks/use-presence";

interface BlocPresenceProps {
  onlineUsers: OnlineUser[];
  currentUserId: string;
}

function avatarForUser(u: OnlineUser): string {
  const isStudent = u.userRole?.toLowerCase() === "eleve";
  if (u.userPhoto) {
    return u.userPhoto.startsWith("/")
      ? u.userPhoto
      : `/uploads/users/${u.userPhoto}`;
  }
  if (isStudent) {
    if (u.userGenre?.toLowerCase() === "f")
      return "/uploads/eleves/default-eleve-f.png";
    if (u.userGenre?.toLowerCase() === "m")
      return "/uploads/eleves/default-eleve-g.png";
    return "/uploads/eleves/default-eleve.png";
  }
  if (u.userRole?.toLowerCase() === "prof") {
    if (u.userGenre?.toLowerCase() === "f")
      return "/uploads/users/default-prof-f.png";
    if (u.userGenre?.toLowerCase() === "m")
      return "/uploads/users/default-prof-m.png";
    return "/uploads/users/default-prof.png";
  }
  return "/uploads/users/default-prof.png";
}

function fallbackForUser(u: OnlineUser): string {
  const isStudent = u.userRole?.toLowerCase() === "eleve";
  if (isStudent) {
    if (u.userGenre?.toLowerCase() === "f")
      return "/uploads/eleves/default-eleve-f.png";
    if (u.userGenre?.toLowerCase() === "m")
      return "/uploads/eleves/default-eleve-g.png";
    return "/uploads/eleves/default-eleve.png";
  }
  if (u.userRole?.toLowerCase() === "prof") {
    if (u.userGenre?.toLowerCase() === "f")
      return "/uploads/users/default-prof-f.png";
    if (u.userGenre?.toLowerCase() === "m")
      return "/uploads/users/default-prof-m.png";
    return "/uploads/users/default-prof.png";
  }
  return "/uploads/users/default-prof.png";
}

const ROLE_ORDER: Record<string, number> = {
  admin: 0,
  prof: 1,
  enseignant: 1,
  eleve: 2,
};

function getRoleWeight(role?: string | null): number {
  const key = (role || "").toLowerCase();
  return ROLE_ORDER[key] ?? 99;
}

export function BlocPresence({
  onlineUsers,
  currentUserId,
}: BlocPresenceProps) {
  const others = useMemo(
    () =>
      onlineUsers
        .filter((u) => u.userId !== currentUserId)
        .sort((a, b) => getRoleWeight(a.userRole) - getRoleWeight(b.userRole)),
    [onlineUsers, currentUserId],
  );

  const [query, setQuery] = useState("");

  const filtered = useMemo(() => {
    if (!query.trim()) return others;
    const q = query.toLowerCase().trim();
    return others.filter((u) => {
      const label =
        u.userRole?.toLowerCase() === "eleve"
          ? `eleve ${(u.userClasseLabel || "").toLowerCase()} ${(u.userNumero || "").toLowerCase()}`.trim()
          : (u.userRole || "").toLowerCase();
      return (u.userName || "").toLowerCase().includes(q) || label.includes(q);
    });
  }, [others, query]);

  const listContainerClass =
    others.length > 5 ? "max-h-64 overflow-y-auto custom-scrollbar-hide" : "";

  return (
    <div
      id="presence-dropdown"
      className="absolute right-0 top-full z-50 mt-2 w-72 rounded-xl border border-[#1e293b] bg-[#111827] shadow-xl"
    >
      <div className="border-b border-[#1e293b] px-4 py-2 flex items-center justify-between">
        <span className="text-[11px] font-semibold uppercase tracking-wide text-[#94a3b8]">
          Utilisateurs connectés
        </span>
        <span className="text-[12px] font-semibold text-[#1ec927]">
          {others.length}
        </span>
      </div>
      <div className="p-2">
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Rechercher..."
          className="w-full rounded-lg border border-[#2c2c30] bg-[#0f172a] px-2 py-1.5 text-xs text-[#f9f6f9] placeholder:text-[#64748b] outline-none"
        />
      </div>
      <div className={`px-1.5 ${listContainerClass} pb-2`}>
        {filtered.length === 0 ? (
          <p className="px-2 py-2 text-[11px] text-[#64748b]">Aucun résultat</p>
        ) : (
          filtered.map((u) => {
            const isStudent = u.userRole?.toLowerCase() === "eleve";
            const avatarSrc = avatarForUser(u);

            return (
              <div
                key={u.userId}
                className="flex items-center gap-2 rounded-lg px-2 py-1.5 hover:bg-[#1e293b]"
              >
                <div className="flex h-7 w-7 shrink-0 items-center justify-center overflow-hidden rounded-full bg-[#1e293b] text-[11px] font-semibold text-[#00A3E0]">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={avatarSrc}
                    alt={u.userName}
                    className="h-full w-full object-cover"
                    onError={(e) => {
                      const target = e.target as HTMLImageElement;
                      target.src = fallbackForUser(u);
                    }}
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[11px] font-medium text-[#f9f6f9]">
                    {(u.userName || "").charAt(0).toUpperCase() +
                      (u.userName || "").slice(1)}
                  </div>
                  <div className="text-[10px] text-[#94a3b8]">
                    {isStudent
                      ? `Eleve - ${u.userClasseLabel ?? ""} - ${u.userNumero ?? ""}`
                      : u.userRole?.toLowerCase() === "prof"
                        ? `Enseignant - ${u.userMatiere ?? ""}`
                        : (u.userRole || "").charAt(0).toUpperCase() +
                          (u.userRole || "").slice(1)}
                  </div>
                </div>
                <span className="mt-0.5 h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-400" />
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
