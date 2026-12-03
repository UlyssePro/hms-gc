"use client";

import { useEffect } from "react";
import EnseignantPage from "@/app/enseignant/page";
import { useEnseignantNav } from "@/components/enseignant/enseignant-shell";

export default function EvaluationsRoute() {
  const { setActiveTab } = useEnseignantNav();
  useEffect(() => setActiveTab("evaluations"), [setActiveTab]);
  return <EnseignantPage />;
}
