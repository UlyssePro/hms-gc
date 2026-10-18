"use client";

import { useContext } from "react";
import { EleveNavContext } from "@/components/eleve/eleve-shell";
import { EnseignantNavContext } from "@/components/enseignant/enseignant-shell";

type AideNav = {
  ouvrirAide: ((sectionId?: string) => void) | null;
  activeTab: string | null;
};

export function useAide(): AideNav {
  const eleve = useContext(EleveNavContext);
  const prof = useContext(EnseignantNavContext);
  const ctx = eleve ?? prof;
  if (!ctx) {
    return { ouvrirAide: null, activeTab: null };
  }
  return { ouvrirAide: ctx.ouvrirAide, activeTab: ctx.activeTab };
}
