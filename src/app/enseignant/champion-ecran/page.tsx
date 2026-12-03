"use client";

import { useEnseignantNav } from "@/components/enseignant/enseignant-shell";
import { ChampionEcranView } from "@/components/enseignant/champion-ecran-view";
import { usePresence } from "@/hooks/use-presence";

export default function ChampionEcranPage() {
  const { user } = useEnseignantNav();
  const { socket } = usePresence(user);
  return <ChampionEcranView socket={socket} />;
}
