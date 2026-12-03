"use client";

import { useChampionSounds, useChampionState } from "@/components/champion/plateau";
import { Plateau, Classement } from "@/components/champion/plateau";

export function ChampionEcranView({ socket }: { socket?: any }) {
  const { state, final, serverNow } = useChampionState(socket);
  useChampionSounds(state);

  if (!state && !final) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-[#0b1220] text-center text-white">
        <div className="qpc-logo">
          <span className="qpc-logo-q">Q</span>
          <span className="tracking-[0.25em]">UESTIONS POUR UN CHAMPION</span>
        </div>
        <p className="text-sky-200/70">En attente du lancement de la partie…</p>
      </div>
    );
  }

  if (final) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#0b1220] p-6">
        <div className="mx-auto w-full max-w-2xl space-y-4">
          <Classement candidats={final.scores} titre="🏆 Podium final" />
        </div>
      </div>
    );
  }

  return (
    <div className="h-screen overflow-hidden bg-[#0b1220] p-4">
      <Plateau state={state!} serverNow={serverNow} showAnswer={false} barHeight="h-8" pupitresBottom />
    </div>
  );
}
