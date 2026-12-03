"use client";

import { useCallback, useEffect, useState } from "react";
import type { Socket } from "socket.io-client";

import {
  BuzzerButton,
  Classement,
  FullscreenModal,
  Plateau,
  isChampionMuted,
  setChampionMuted,
  useChampionSounds,
  useChampionState,
} from "@/components/champion/plateau";

type EleveUser = {
  id: string;
  eleveId?: string | null;
  name?: string;
  classeId?: string | null;
};

export function ChampionView({ socket, user }: { socket?: Socket | null; user?: EleveUser }) {
  const { state, final, serverNow } = useChampionState(socket);
  const [muted, setMuted] = useState(isChampionMuted());
  const [minimized, setMinimized] = useState(false);
  const [finalClosed, setFinalClosed] = useState(false);
  useChampionSounds(state);

  // Identifiant ÉLÈVE (et non l'id du compte utilisateur)
  const eleveId = user?.eleveId ?? "";

  // Nouvelle partie => la modale se rouvre ; nouvelle fin de partie => idem
  useEffect(() => setMinimized(false), [state?.partieId]);
  useEffect(() => setFinalClosed(false), [final]);

  const toggleMute = () => {
    setChampionMuted(!muted);
    setMuted(!muted);
  };

  // Audio : le navigateur exige un geste de l'utilisateur avant de jouer un son
  useEffect(() => {
    const unlock = () => {
      try {
        const AC = window.AudioContext || (window as any).webkitAudioContext;
        const c = new AC();
        void c.resume().then(() => c.close());
      } catch {}
    };
    window.addEventListener("pointerdown", unlock, { once: true });
    return () => window.removeEventListener("pointerdown", unlock);
  }, []);

  const me = state?.candidats.find((c) => c.eleveId === eleveId);
  const sameClass = !state?.classeId || !user?.classeId || state.classeId === user.classeId;
  const live = !!state && sameClass;

  const isTieBreakCandidate =
    !state?.tieBreak ||
    state.tieBreak.length === 0 ||
    state.tieBreak.includes(eleveId);
  const isEligibleRound = state?.manche === "m1" ? !me?.qualified : true;

  const canBuzz =
    !!state &&
    !!me &&
    !me.out &&
    !me.locked &&
    !me.eliminated &&
    isEligibleRound &&
    isTieBreakCandidate &&
    state.phase === "reading" &&
    state.mancheInfo.mode === "buzz" &&
    (state.manche !== "m3" || state.faceoffHandId === eleveId);

  const buzz = useCallback(() => {
    if (!state || !canBuzz) return;
    socket?.emit("champion-buzz", { partieId: state.partieId, eleveId });
  }, [socket, state, canBuzz, eleveId]);

  const minimize = useCallback(() => setMinimized(true), []);
  const closeFinal = useCallback(() => setFinalClosed(true), []);

  const buzzerState = me?.eliminated
    ? "eliminated"
    : !isTieBreakCandidate
      ? "not_in_tiebreak"
      : me?.locked
        ? "locked"
        : state?.buzz?.eleveId === eleveId
          ? "buzzed"
          : canBuzz
            ? "ready"
            : "wait";

// La synthèse vocale est réservée au pupitre professeur pour préserver le calme en classe.

  return (
    <>
      {/* ── Carte affichée dans la page (sous la modale) ── */}
      <div className="qpc-stage relative flex min-h-[50vh] flex-col items-center justify-center gap-3 overflow-hidden rounded-3xl border border-sky-400/20 p-10 text-center">
        <div className="qpc-spots" aria-hidden />
        <div className="relative z-10">
          <div className="qpc-logo mb-4">
            <span className="qpc-logo-q">Q</span>
            <span className="tracking-[0.25em]">UESTIONS POUR UN CHAMPION</span>
          </div>
          {live ? (
            <>
              <p className="qpc-glow text-xl font-bold">Une partie est en cours</p>
              <button
                type="button"
                onClick={() => setMinimized(false)}
                className="mt-4 rounded-xl bg-amber-400 px-5 py-2 text-sm font-extrabold uppercase tracking-wider text-amber-950 shadow-[0_0_24px_rgba(245,158,11,0.6)] hover:brightness-110"
              >
                🎬 Rejoindre le plateau
              </button>
            </>
          ) : (
            <>
              <p className="qpc-glow text-xl font-bold">En attente du plateau…</p>
              <p className="mt-1 text-sm text-sky-200/70">Le professeur n'a pas encore lancé la partie.</p>
            </>
          )}
        </div>
      </div>

      {/* ── Plateau en plein écran ── */}
      <FullscreenModal open={live && !minimized} onMinimize={minimize} title="Questions pour un champion" hideMinimize>
        {state && (
          <div className="flex h-full flex-col gap-3">
            <div className="flex min-h-0 flex-1 overflow-hidden">
              {state.phase === "manche-end" ? (
                <div className="mx-auto w-full max-w-2xl">
                  <Classement
                    candidats={state.candidats}
                    titre={`Fin de la manche « ${state.mancheInfo.label} »`}
                    target={state.mancheInfo.target}
                  />
                </div>
              ) : (
                <Plateau state={state} serverNow={serverNow} meId={eleveId} split>
                  {me && state.mancheInfo.mode === "buzz" ? (
                    state.manche === "m3" &&
                    state.phase === "faceoff-choice" &&
                    state.faceoffChooserId === eleveId ? (
                      <div className="flex shrink-0 flex-wrap justify-center gap-2 py-2">
                        <button
                          type="button"
                          onClick={() =>
                            socket?.emit("champion-faceoff-choice", {
                              partieId: state.partieId,
                              choice: "take",
                            })
                          }
                          className="rounded-xl bg-amber-400 px-4 py-2 text-sm font-extrabold text-amber-950 hover:bg-amber-300"
                        >
                          Je prends la main
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            socket?.emit("champion-faceoff-choice", {
                              partieId: state.partieId,
                              choice: "pass",
                            })
                          }
                          className="rounded-xl border border-sky-300/40 bg-sky-500/15 px-4 py-2 text-sm font-bold text-sky-100 hover:bg-sky-500/25"
                        >
                          Je passe
                        </button>
                      </div>
                    ) : (
                      <div className="flex shrink-0 justify-center py-2 z-30">
                        <BuzzerButton enabled={canBuzz} state={buzzerState} onBuzz={buzz} />
                      </div>
                    )
                  ) : null}
                </Plateau>
              )}
            </div>

            {me ? (
              state.mancheInfo.mode === "buzz" && state.phase !== "manche-end" ? null : null
            ) : (
              <p className="shrink-0 text-center text-sm text-sky-200/70">👀 Tu es dans le public : suis la partie en direct.</p>
            )}
          </div>
        )}
      </FullscreenModal>

      {/* ── Podium final en plein écran ── */}
      <FullscreenModal open={!state && !!final && !finalClosed} onMinimize={closeFinal} title="Questions pour un champion" hideMinimize>
        {final && (
          <div className="flex h-full items-center justify-center overflow-hidden">
            <div className="mx-auto w-full max-w-2xl space-y-4">
              <Classement candidats={final.scores} titre="🏆 Podium final" />
              <div className="text-center">
                <button
                  type="button"
                  onClick={closeFinal}
                  className="rounded-xl bg-sky-500 px-5 py-2 text-sm font-bold text-white hover:brightness-110"
                >
                  Fermer
                </button>
              </div>
            </div>
          </div>
        )}
      </FullscreenModal>
    </>
  );
}
