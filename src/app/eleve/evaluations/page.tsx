"use client";

import { useEffect } from "react";
import EleveDashboard from "@/app/eleve/page";
import { useEleveNav } from "@/components/eleve/eleve-shell";

export default function EvaluationsRoute() {
  const { setActiveTab } = useEleveNav();
  useEffect(() => setActiveTab("evaluations"), [setActiveTab]);
  return <EleveDashboard />;
}
