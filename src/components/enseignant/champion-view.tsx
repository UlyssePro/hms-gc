"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import type { Socket } from "socket.io-client";
import { CircleHelp } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import {
  getFaceoffClueIssues,
  getQuestionMinimumIssues,
  MANCHE_CONFIG,
} from "@/lib/champion-engine";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Classement,
  FullscreenModal,
  Plateau,
  isChampionMuted,
  setChampionMuted,
  useChampionSounds,
  useChampionState,
  type MancheId,
} from "@/components/champion/plateau";

type SourceQuestion = {
  sourceType: "exercice" | "quiz";
  sourceId: string;
  question: string;
  reponse: string;
  indices?: string[];
  categorie?: string | null;
  niveau?: string | null;
  points: number;
};

type EleveLite = {
  id: string;
  firstname: string;
  lastname: string;
  photo: string | null;
  genre?: { gen?: string | null } | null;
  numero: string | null;
};

const NONE = "__none__";
const MAX_CANDIDATS = 4;
const MANCHE_LABELS: Record<MancheId, string> = {
  m1: "9 points gagnants",
  m2: "4 à la suite",
  m3: "Face-à-face",
};

const keyOf = (q: SourceQuestion) => `${q.sourceType}:${q.sourceId}`;

const CHAMPION_HELP_SECTIONS = [
  {
    title: "1. Préparer la partie",
    items: [
      "Choisissez une classe, puis exactement 4 candidats pour les pupitres.",
      "Sélectionnez les questions et répartissez-les : au minimum 9 en manche 1, 4 en manche 2 et 12 en Face-à-face.",
      "Chaque question du Face-à-face doit avoir ses 4 indices. La répartition automatique attribue les manches et les points.",
      "Ouvrez le plateau lorsque les candidats, la répartition et les indices sont prêts.",
    ],
  },
  {
    title: "2. Manche 1 — 9 points gagnants",
    items: [
      "Les candidats encore en jeu peuvent buzzer pendant la lecture progressive de la question. Le premier buzzer obtient la main.",
      "Après un buzzer, le candidat a 5 secondes pour répondre. Validez avec « Bonne réponse » ou « Mauvaise réponse ».",
      "Une bonne réponse rapporte la valeur affichée (1 à 3 points). Les 3 premiers à atteindre 9 points se qualifient; le dernier candidat est éliminé.",
      "Une mauvaise réponse ou un délai dépassé bloque ce candidat pour la question en cours; les autres peuvent encore buzzer. Si personne ne répond, révélez la réponse.",
      "En jeu décisif, seuls les candidats concernés peuvent buzzer.",
    ],
  },
  {
    title: "3. Manche 2 — 4 à la suite",
    items: [
      "Faites jouer chaque candidat encore en lice à son tour avec le bouton portant son nom. Le chrono de 40 secondes commence quand le tour et une question sont lancés.",
      "Chaque bonne réponse ajoute 1 à la série; 4 bonnes réponses consécutives terminent immédiatement le tour.",
      "Une mauvaise réponse remet la série en cours à zéro, mais le candidat peut continuer jusqu’à la fin des 40 secondes. Son meilleur nombre de bonnes réponses consécutives est conservé.",
      "Le tour se termine aussi à l’expiration du chrono ou avec « Terminer le tour ». Une fois tous les tours joués, les 2 meilleurs scores vont en finale.",
      "En cas d’égalité pour la dernière place, cochez le nombre demandé de candidats ex æquo puis cliquez sur « Valider les finalistes » avant de passer au Face-à-face.",
    ],
  },
  {
    title: "4. Manche 3 — Face-à-face",
    items: [
      "Les deux finalistes s’affrontent jusqu’à ce que l’un atteigne 12 points. Pour chaque question, le candidat désigné choisit « prendre » ou « passer » la main à l’adversaire.",
      "La main peut buzzer et est la seule autorisée à répondre. Une erreur ou un délai de réponse dépassé transfère la main à l’adversaire; le chrono des indices continue.",
      "Les 4 indices apparaissent automatiquement sur 20 secondes : indice 1 = 4 points (0–8 s), indice 2 = 3 points (8–14 s), indice 3 = 2 points (14–18 s), indice 4 = 1 point (18–20 s).",
      "Une bonne réponse donne les points du palier affiché. Si personne ne répond avant la fin, la réponse est révélée; le choix de la main alterne ensuite pour la question suivante.",
    ],
  },
  {
    title: "5. Questions et commandes de régie",
    items: [
      "Cliquez une question dans la liste pour l’ouvrir. « Question suivante » prend la prochaine question non jouée; les onglets de points et le tri servent à filtrer la liste.",
      "La fiche animateur affiche la question, sa réponse et, en Face-à-face, les 4 indices.",
      "« Bonne réponse » et « Mauvaise réponse » valident la réponse du candidat. « Personne — révéler » dévoile la réponse sans attribuer de point.",
      "« Clore la manche » la termine immédiatement. Les boutons de manche relancent la manche choisie : ils réinitialisent les scores et l’état des candidats; utilisez-les avec prudence.",
      "« EP » ouvre l’écran de diffusion, le bouton haut-parleur active/coupe les sons, et « Réduire (Échap) » masque la régie sans arrêter la partie.",
    ],
  },
  {
    title: "6. Fin de partie",
    items: [
      "Le Face-à-face se termine automatiquement dès qu’un finaliste atteint 12 points; le classement indique les résultats.",
      "« Terminer la partie » clôt la diffusion et présente le classement final. « Arrêter » interrompt immédiatement la partie : réservez cette commande à une annulation.",
    ],
  },
] as const;

export function ChampionView({ socket }: { socket?: Socket | null }) {
  const { state, final, setFinal, serverNow } = useChampionState(socket);
  useChampionSounds(state);

  const [muted, setMuted] = useState(isChampionMuted());
  const [loading, setLoading] = useState(true);
  const [classes, setClasses] = useState<{ id: string; label: string }[]>([]);
  const [eleves, setEleves] = useState<EleveLite[]>([]);
  const [available, setAvailable] = useState<SourceQuestion[]>([]);

  // Préparation
  const [classeId, setClasseId] = useState(NONE);
  const [candidats, setCandidats] = useState<string[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [assignment, setAssignment] = useState<Record<string, MancheId>>({});
  const [faceoffClues, setFaceoffClues] = useState<Record<string, string[]>>({});
  const [points, setPoints] = useState<Record<string, number>>({});
  const [questionsOpen, setQuestionsOpen] = useState(false);
  const [roundsOpen, setRoundsOpen] = useState(false);
  const [roundsFilter, setRoundsFilter] = useState<"all" | MancheId>("all");

  // Régie
  const [participants, setParticipants] = useState<Set<string>>(new Set());
  const [tieBreakChoice, setTieBreakChoice] = useState<Set<string>>(new Set());
  const [minimized, setMinimized] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [questionPointsTab, setQuestionPointsTab] = useState<number | "all">("all");
  const [sortOrder, setSortOrder] = useState<"default" | "points-asc" | "points-desc">("default");
  const lastPersisted = useRef<string>("");

  /* ───────── chargement ───────── */
  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [classesRes, exRes, quizRes] = await Promise.all([
        fetch("/api/classes?scope=mine", { credentials: "include" }),
        fetch("/api/enseignant/exercices", { credentials: "include" }),
        fetch("/api/enseignant/quiz", { credentials: "include" }),
      ]);
      const classesData = classesRes.ok ? await classesRes.json() : [];
      setClasses(Array.isArray(classesData) ? classesData : []);
      const exData = exRes.ok ? await exRes.json() : { exercices: [] };
      const quizData = quizRes.ok ? await quizRes.json() : { quiz: [] };
      const map =
        (type: "exercice" | "quiz") =>
        (e: any, i: number): SourceQuestion => ({
          sourceType: type,
          sourceId: e.id,
          question: e.titre ?? "",
          reponse: e.reponse ?? "",
          indices: Array.isArray(e.indices) ? e.indices : [],
          categorie: e.categorie,
          niveau: e.niveau,
          points: Number(e.points) || (i % 4) + 1,
        });
      setAvailable([
        ...(exData.exercices ?? []).map((e: any, i: number) => map("exercice")(e, i)),
        ...(quizData.quiz ?? []).map((q: any, i: number) => map("quiz")(q, i)),
      ]);
      // Pré-remplir les points depuis la base
      const pts: Record<string, number> = {};
      [...(exData.exercices ?? []), ...(quizData.quiz ?? [])].forEach((e: any) => {
        // on ne sait pas le type ici, mais on utilise la même clé
      });
      // On reconstruit les points par sourceType
      const ptsMap: Record<string, number> = {};
      (exData.exercices ?? []).forEach((e: any) => {
        ptsMap[`exercice:${e.id}`] = Number(e.points) || 1;
      });
      (quizData.quiz ?? []).forEach((q: any) => {
        ptsMap[`quiz:${q.id}`] = Number(q.points) || 1;
      });
      setPoints(ptsMap);
    } catch {
      toast.error("Erreur lors du chargement.");
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => void load(), [load]);

  useEffect(() => {
    setCandidats([]);
    setEleves([]);
    if (classeId === NONE) return;
    fetch(`/api/eleves?classeId=${encodeURIComponent(classeId)}`, {
      credentials: "include",
    })
      .then((r) => (r.ok ? r.json() : []))
      .then((d) => setEleves(Array.isArray(d) ? d : []))
      .catch(() => setEleves([]));
  }, [classeId]);

  // Annonce vocale de la question réservée exclusivement au pupitre enseignant
  useEffect(() => {
    if (muted || !state || state.phase !== "reading") return;
    const q = state.index >= 0 ? state.questions[state.index] : null;
    if (!q?.question) return;
    try {
      const synth = (window as any).speechSynthesis;
      if (synth) {
        synth.cancel();
        const u = new SpeechSynthesisUtterance(q.question);
        u.lang = "fr-FR";
        synth.speak(u);
      }
    } catch {}
  }, [state?.index, state?.phase, muted]);

  // Une nouvelle partie rouvre la modale ; un rafraîchissement aussi (minimized repart à false)
  useEffect(() => setMinimized(false), [state?.partieId]);
  const minimize = useCallback(() => setMinimized(true), []);

  // Quand une partie (re)démarre ou qu'on change de manche, tout le monde participe par défaut
  useEffect(() => {
    if (state)
      setParticipants(
        new Set(state.candidats.filter((c) => !c.out).map((c) => c.eleveId)),
      );
  }, [state?.partieId, state?.manche]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ───────── préparation ───────── */
  const toggleCandidat = (id: string) =>
    setCandidats((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= MAX_CANDIDATS) {
        toast.error(`${MAX_CANDIDATS} pupitres maximum.`);
        return prev;
      }
      return [...prev, id];
    });

  const toggleSelect = (q: SourceQuestion) =>
    setSelected((prev) => {
      const n = new Set(prev);
      n.has(keyOf(q)) ? n.delete(keyOf(q)) : n.add(keyOf(q));
      return n;
    });

  const saveFaceoffClues = async (q: SourceQuestion, indices: string[]) => {
    try {
      const response = await fetch("/api/enseignant/champion/indices", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          sourceType: q.sourceType,
          sourceId: q.sourceId,
          indices,
        }),
      });
      if (!response.ok) {
        const result = await response.json().catch(() => null);
        throw new Error(
          typeof result?.error === "string"
            ? result.error
            : "Les indices n'ont pas pu être enregistrés.",
        );
      }
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "Les indices n'ont pas pu être enregistrés.",
      );
    }
  };

  const selectedQuestions = available.filter((q) => selected.has(keyOf(q)));
  const questionsForPartie = selectedQuestions.length ? selectedQuestions : available;
  const assignedQuestions = questionsForPartie.map((question) => ({
    ...question,
    manche: assignment[keyOf(question)] ?? "m1",
    indices: faceoffClues[keyOf(question)] ?? question.indices ?? [],
  }));
  const questionMinimumIssues = getQuestionMinimumIssues(assignedQuestions);
  const faceoffClueIssues = getFaceoffClueIssues(assignedQuestions);
  const questionCounts = {
    m1: assignedQuestions.filter((question) => question.manche === "m1").length,
    m2: assignedQuestions.filter((question) => question.manche === "m2").length,
    m3: assignedQuestions.filter((question) => question.manche === "m3").length,
  };
  const roundQuestions = questionsForPartie.filter(
    (question) =>
      roundsFilter === "all" ||
      (assignment[keyOf(question)] ?? "m1") === roundsFilter,
  );

  useEffect(() => {
    if (!socket) return;
    const onChampionError = (error: { message?: string }) => {
      toast.error(error?.message || "La partie n'a pas pu être lancée.");
    };
    socket.on("champion-error", onChampionError);
    return () => {
      socket.off("champion-error", onChampionError);
    };
  }, [socket]);

  useEffect(() => {
    setTieBreakChoice(new Set());
  }, [state?.partieId, state?.tieBreak?.join("|")]);

  const autoRepartir = async () => {
    const list = selectedQuestions.length ? selectedQuestions : available;
    const n = list.length;
    const minimums = {
      m1: MANCHE_CONFIG.m1.minQuestions,
      m2: MANCHE_CONFIG.m2.minQuestions,
      m3: MANCHE_CONFIG.m3.minQuestions,
    };
    const minimumTotal = minimums.m1 + minimums.m2 + minimums.m3;
    if (n < minimumTotal) {
      toast.error(
        `Sélectionnez au moins ${minimumTotal} questions (vous en avez ${n}).`,
      );
      return;
    }

    const extra = n - minimumTotal;
    const counts = {
      m1: minimums.m1 + Math.floor(extra * 0.5),
      m2: minimums.m2 + Math.floor(extra * 0.3),
      m3:
        minimums.m3 +
        extra -
        Math.floor(extra * 0.5) -
        Math.floor(extra * 0.3),
    };
    const a: Record<string, MancheId> = {};
    const p: Record<string, number> = {};
    list.forEach((q, i) => {
      const manche =
        i < counts.m1 ? "m1" : i < counts.m1 + counts.m2 ? "m2" : "m3";
      a[keyOf(q)] = manche;
      // Points selon la manche
      if (manche === "m2") {
        p[keyOf(q)] = 1;
      } else if (manche === "m1") {
        const raw = Number(q.points) || ((i % 3) + 1);
        p[keyOf(q)] = raw > 3 ? (i % 3) + 1 : raw; // 1, 2, 3 points seulement pour m1
      } else {
        p[keyOf(q)] = Number(q.points) || ((i % 4) + 1); // 1, 2, 3, 4 pour m3
      }
    });
    setAssignment((prev) => ({ ...prev, ...a }));
    setPoints((prev) => ({ ...prev, ...p }));
    setRoundsFilter("m3");
    try {
      const response = await fetch("/api/enseignant/champion/points", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          items: list.map((q) => ({
            sourceType: q.sourceType,
            sourceId: q.sourceId,
            points: p[keyOf(q)],
          })),
        }),
      });
      if (!response.ok) throw new Error();
      toast.success("Questions réparties : manches + points enregistrés.");
    } catch {
      toast.error("Répartition effectuée, mais les points n'ont pas été enregistrés.");
    }
  };

  const lancerPartie = async () => {
    if (classeId === NONE) return toast.error("Sélectionnez une classe.");
    if (candidats.length !== 4)
      return toast.error("Le format officiel QPC nécessite exactement 4 candidats sur le plateau.");
    const base = selectedQuestions.length ? selectedQuestions : available;
    if (base.length === 0) return toast.error("Aucune question disponible.");
    const questionIssues = getQuestionMinimumIssues(
      base.map((question) => ({
        manche: assignment[keyOf(question)] ?? "m1",
      })),
    );
    if (questionIssues.length > 0) {
      setRoundsOpen(true);
      toast.error("Répartissez les questions dans les trois manches avant d'ouvrir le plateau.");
      return;
    }
    const clueIssues = getFaceoffClueIssues(
      base.map((question) => ({
        manche: assignment[keyOf(question)] ?? "m1",
        indices: faceoffClues[keyOf(question)] ?? question.indices ?? [],
      })),
    );
    if (clueIssues.length > 0) {
      setRoundsFilter("m3");
      setRoundsOpen(true);
      toast.error("Complétez les quatre indices des questions du Face-à-Face.");
      return;
    }
    if (!socket?.connected)
      return toast.error("Connexion au serveur indisponible.");

    // Répartition automatique des points si non définis
    const ensuredPoints = { ...points };
    base.forEach((q, i) => {
      const manche = assignment[keyOf(q)] ?? "m1";
      if (manche === "m2") {
        ensuredPoints[keyOf(q)] = 1;
      } else if (manche === "m1") {
        const current = ensuredPoints[keyOf(q)] ?? q.points;
        if (!current || current === 1 || current > 3) {
          ensuredPoints[keyOf(q)] = (i % 3) + 1;
        }
      } else {
        if (!ensuredPoints[keyOf(q)] || ensuredPoints[keyOf(q)] === 1) {
          ensuredPoints[keyOf(q)] = Number(q.points) || ((i % 4) + 1);
        }
      }
    });
    setPoints(ensuredPoints);

    try {
      const res = await fetch("/api/enseignant/champion/parties", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          classeId,
          eleveIds: candidats,
            questions: base.map((q) => ({
              ...q,
              manche: assignment[keyOf(q)] ?? "m1",
              points: ensuredPoints[keyOf(q)] ?? q.points ?? 1,
              indices: faceoffClues[keyOf(q)] ?? q.indices ?? [],
            })),
        }),
      });
      if (!res.ok) {
        const errorData = await res.json().catch(() => null);
        throw new Error(
          typeof errorData?.error === "string"
            ? errorData.error
            : "Erreur lors de la création de la partie.",
        );
      }

      const { partie } = await res.json();
      await fetch(`/api/enseignant/champion/parties/${partie.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ status: "EN_COURS" }),
      });

      setFinal(null);
      socket.emit("launch-champion", {
        partieId: partie.id,
        classeId,
        lanceurNom: "Professeur",
        candidats: candidats.map((id) => {
          const e = eleves.find((x) => x.id === id)!;
          return {
             eleveId: id,
             name: `${e.firstname} ${e.lastname}`.trim(),
             photo: e.photo,
             genre: e.genre ?? null,
             numero: e.numero,
          };
        }),
         questions: base.map((q) => ({
           ...q,
            manche: assignment[keyOf(q)] ?? "m1",
            points: ensuredPoints[keyOf(q)] ?? q.points ?? 1,
            indices: faceoffClues[keyOf(q)] ?? q.indices ?? [],
         })),
      });
      toast.success("Plateau ouvert — les élèves sont connectés.");
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Erreur lors du lancement.",
      );
    }
  };

  /* ───────── régie ───────── */
  const getQuestionPoints = useCallback(
    (q: { sourceType: string; sourceId: string; points?: number }) => {
      const key = `${q.sourceType}:${q.sourceId}`;
      const fromMap = points[key];
      if (typeof fromMap === "number" && !isNaN(fromMap) && fromMap > 0) {
        return fromMap;
      }
      if (typeof q.points === "number" && !isNaN(q.points) && q.points > 0) {
        return q.points;
      }
      return 1;
    },
    [points],
  );

  const mancheQuestions = useMemo(
    () => {
      if (!state) return [];
      return state.questions
        .map((q, i) => ({ q, i }))
        .filter(({ q }) => {
          if (q.manche !== state.manche) return false;
          const pts = getQuestionPoints(q);
          if (state.manche === "m1") {
            // Manche 1 (9 points gagnants) & jeu décisif : questions à 1, 2 et 3 points
            return pts >= 1 && pts <= 3;
          }
          if (state.manche === "m2") {
            // Manche 2 (4 à la suite) : questions à 1 point seulement
            return pts === 1;
          }
          if (state.manche === "m3") {
            // Manche 3 (Face à face) : questions à 1, 2, 3 et 4 points
            return pts >= 1 && pts <= 4;
          }
          return true;
        });
    },
    [state, getQuestionPoints],
  );

  const allowedTabs: readonly ("all" | 1 | 2 | 3 | 4)[] = useMemo(() => {
    if (!state) return ["all", 1, 2, 3, 4] as const;
    if (state.manche === "m1") {
      // 9 points gagnants : pas d'onglet 4 pts, uniquement 1, 2 et 3 points
      return ["all", 1, 2, 3] as const;
    }
    if (state.manche === "m2") {
      // 4 à la suite : questions à 1 point seulement
      return ["all", 1] as const;
    }
    // Face-à-face : 1, 2, 3 et 4 points
    return ["all", 1, 2, 3, 4] as const;
  }, [state?.manche]);

  useEffect(() => {
    if (questionPointsTab !== "all" && !allowedTabs.includes(questionPointsTab as any)) {
      setQuestionPointsTab("all");
    }
  }, [allowedTabs, questionPointsTab]);

  const counts = useMemo(() => {
    const c: Record<string | number, number> = {
      all: mancheQuestions.length,
      1: 0,
      2: 0,
      3: 0,
      4: 0,
    };
    for (const { q } of mancheQuestions) {
      const pts = getQuestionPoints(q);
      if (c[pts] !== undefined) {
        c[pts]++;
      }
    }
    return c;
  }, [mancheQuestions, getQuestionPoints]);

  const displayedQuestions = useMemo(() => {
    let list = mancheQuestions;
    if (questionPointsTab !== "all") {
      list = list.filter(({ q }) => getQuestionPoints(q) === questionPointsTab);
    }
    if (sortOrder === "points-asc") {
      list = [...list].sort((a, b) => {
        const diff = getQuestionPoints(a.q) - getQuestionPoints(b.q);
        return diff !== 0 ? diff : a.i - b.i;
      });
    } else if (sortOrder === "points-desc") {
      list = [...list].sort((a, b) => {
        const diff = getQuestionPoints(b.q) - getQuestionPoints(a.q);
        return diff !== 0 ? diff : a.i - b.i;
      });
    }
    return list;
  }, [mancheQuestions, questionPointsTab, sortOrder, getQuestionPoints]);

  const openQuestion = (index: number) => {
    if (!state) return;
    socket?.emit("champion-open-question", { partieId: state.partieId, index });
    fetch(`/api/enseignant/champion/parties/${state.partieId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({
        currentSourceType: state.questions[index].sourceType,
        currentSourceId: state.questions[index].sourceId,
      }),
    }).catch(() => {});
  };

  const nextQuestion = () => {
    const pool =
      questionPointsTab === "all"
        ? mancheQuestions
        : mancheQuestions.filter(({ q }) => getQuestionPoints(q) === questionPointsTab);

    const next =
      pool.find(({ i }) => !state?.played.includes(i) && i !== state?.index) ??
      mancheQuestions.find(({ i }) => !state?.played.includes(i) && i !== state?.index);

    if (!next) return toast.info("Plus de question dans cette manche.");
    openQuestion(next.i);
  };

  const verdict = async (correct: boolean) => {
    if (!state) return;
    const q = state.questions[state.index];
    const eleveId =
      state.mancheInfo.mode === "buzz" ? state.buzz?.eleveId : state.activeId;
    if (!q || !eleveId) return;
    socket?.emit("champion-verdict", { partieId: state.partieId, correct });
    const sig = `${state.partieId}:${state.index}:${eleveId}:${state.lastResult?.seq ?? 0}`;
    if (lastPersisted.current === sig) return;
    lastPersisted.current = sig;
    const c = state.candidats.find((x) => x.eleveId === eleveId);
    const pts = correct ? (q.points || 1) : 0;
    const computedScore = state.mancheInfo.mode === "serie"
      ? Math.max(c?.score ?? 0, correct ? (c?.streak ?? 0) + 1 : (c?.score ?? 0))
      : (c?.score ?? 0) + pts;

    fetch(`/api/enseignant/champion/parties/${state.partieId}/validate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({
        sourceType: q.sourceType,
        sourceId: q.sourceId,
        eleveId,
        isCorrect: correct,
        points: correct ? q.points : 0,
        exactScore: computedScore,
      }),
    }).catch(() => toast.error("Score non enregistré en base."));
  };

  const changeManche = (m: MancheId) => {
    if (!state) return;
    if (state.manche === "m2" && state.tieBreak?.length) {
      return toast.error("Résolvez d'abord l'égalité de la manche 2.");
    }
    const ids = [...participants];
    if (ids.length === 0)
      return toast.error("Sélectionnez au moins un candidat.");
    socket?.emit("champion-set-manche", { partieId: state.partieId, manche: m, eleveIds: ids });
  };

  const resolveTieBreak = () => {
    if (!state?.tieBreak?.length) return;
    if (!socket?.connected) {
      return toast.error("Connexion au serveur indisponible.");
    }
    const alreadyQualified = state.candidats
      .filter((candidate) => candidate.qualified && !candidate.out)
      .map((candidate) => candidate.eleveId);
    const finalists = [...alreadyQualified, ...tieBreakChoice];
    setParticipants(new Set(finalists));
    socket?.emit("champion-resolve-tie-break", {
      partieId: state.partieId,
      finalistIds: [...tieBreakChoice],
    });
  };

  const terminerPartie = async () => {
    if (!state) return;
    await fetch(`/api/enseignant/champion/parties/${state.partieId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ status: "TERMINEE" }),
    }).catch(() => {});
    socket?.emit("champion-game-ended", { partieId: state.partieId });
  };

  const arreter = () => {
    if (!state) return;
    socket?.emit("stop-champion", { partieId: state.partieId });
    toast.info("Partie arrêtée.");
  };

  const toggleMute = () => {
    setChampionMuted(!muted);
    setMuted(!muted);
  };

  if (loading)
    return <LoadingSpinner className="h-64 w-full" label="Chargement..." />;

  /* ═════════════ RÉGIE (partie en cours) ═════════════ */
  if (state) {
    const played = new Set(state.played);
    const q = state.index >= 0 ? state.questions[state.index] : null;
    const serie = state.mancheInfo.mode === "serie";
    const tieBreakChoicesNeeded = Math.max(
      0,
      2 -
        state.candidats.filter(
          (candidate) => candidate.qualified && !candidate.out,
        ).length,
    );
    const canVerdict =
      (!serie && state.phase === "buzzed") ||
      (serie && state.phase === "reading" && !!state.activeId);
    const buzzerName = state.candidats.find(
      (c) => c.eleveId === state.buzz?.eleveId,
    )?.name;

    const regie = (
      <>
      <div className="grid h-full grid-cols-1 gap-2 lg:grid-cols-[minmax(300px,400px)_1fr]">
        {/* Colonne gauche : commandes + fiche + questions */}
        <div className="flex min-h-0 flex-col gap-2 overflow-auto pr-1">
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-2">
              {(Object.keys(MANCHE_LABELS) as MancheId[]).map((m) => (
                <Button
                  key={m}
                  size="sm"
                  variant={state.manche === m ? "default" : "outline"}
                  onClick={() => changeManche(m)}
                >
                  {MANCHE_LABELS[m]}
                </Button>
              ))}
            </div>
          <div className="flex flex-wrap gap-2">
                <Button size="sm" variant="outline" onClick={() => setHelpOpen(true)}>
                  <CircleHelp className="mr-1 size-4" />
                  Aide
                </Button>
              <Button size="sm" variant="outline" onClick={() => window.open("/enseignant/champion-ecran", "_blank")}>
                📺 EP
              </Button>
              <Button size="sm" variant="outline" onClick={toggleMute}>
                {muted ? "🔇" : "🔊"}
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => socket?.emit("champion-end-manche", { partieId: state.partieId })}
              >
                Clore la manche
              </Button>
              <Button size="sm" variant="outline" onClick={terminerPartie}>
                Terminer la partie
              </Button>

            </div>
          </div>

          <div className="flex shrink-0">
            <Button size="sm" variant="destructive" className="w-full sm:w-auto" onClick={arreter}>
              Arrêter
            </Button>
          </div>

          {/* Participants à la manche (changer = relancer la manche) */}
          <div className="shrink-0 rounded-xl border border-[#1e293b] bg-[#111827]/50 p-3">
            <p className="mb-2 text-xs text-slate-400">
              Candidats de la manche (cochez puis cliquez sur une manche pour la
              (re)lancer) :
            </p>
            <div className="flex flex-wrap gap-3">
              {state.candidats.map((c) => (
                <label
                  key={c.eleveId}
                  className="flex items-center gap-2 text-sm text-slate-200"
                >
                  <input
                    type="checkbox"
                    checked={participants.has(c.eleveId)}
                    onChange={() =>
                      setParticipants((p) => {
                        const n = new Set(p);
                        n.has(c.eleveId) ? n.delete(c.eleveId) : n.add(c.eleveId);
                        return n;
                      })
                    }
                  />
                  {c.name}
                </label>
              ))}
            </div>
          </div>

          {state.manche === "m2" && state.tieBreak?.length ? (
            <div className="shrink-0 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3">
              <p className="mb-2 text-sm font-semibold text-amber-200">
                Égalité pour les places en finale
              </p>
              <p className="mb-2 text-xs text-slate-300">
                Choisissez {tieBreakChoicesNeeded}{" "}
                candidat(s) parmi les ex æquo pour compléter les deux finalistes.
              </p>
              <div className="mb-3 flex flex-wrap gap-3">
                {state.candidats
                  .filter((candidate) => state.tieBreak?.includes(candidate.eleveId))
                  .map((candidate) => (
                    <label
                      key={candidate.eleveId}
                      className="flex items-center gap-2 text-sm text-slate-100"
                    >
                      <input
                        type="checkbox"
                        checked={tieBreakChoice.has(candidate.eleveId)}
                        disabled={
                          !tieBreakChoice.has(candidate.eleveId) &&
                          tieBreakChoice.size >= tieBreakChoicesNeeded
                        }
                        onChange={() =>
                          setTieBreakChoice((current) => {
                            const next = new Set(current);
                            if (next.has(candidate.eleveId)) {
                              next.delete(candidate.eleveId);
                            } else {
                              next.add(candidate.eleveId);
                            }
                            return next;
                          })
                        }
                      />
                      {candidate.name} ({candidate.score} pt{candidate.score === 1 ? "" : "s"})
                    </label>
                  ))}
              </div>
              <Button
                size="sm"
                disabled={
                  !socket?.connected ||
                  tieBreakChoice.size !== tieBreakChoicesNeeded
                }
                onClick={resolveTieBreak}
              >
                Valider les finalistes
              </Button>
            </div>
          ) : null}

          {/* Fiche de l'animateur */}
          <div className="space-y-1 rounded-2xl border border-[#0072CE]/40 bg-[#0f172a]/95 p-2">
            <h3 className="text-sm font-semibold uppercase tracking-wider text-[#67c7f5]">
              Fiche animateur
            </h3>
            {q ? (
              <>
                <p className="text-sm text-white">{q.question}</p>
                <p className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 p-2 text-sm text-emerald-200">
                  <span className="mr-1 text-[10px] font-bold uppercase tracking-widest text-emerald-400">
                    Réponse
                  </span>
                  {q.reponse}
                </p>
                {state.manche === "m3" && (
                  <ol className="space-y-1 rounded-lg border border-amber-500/30 bg-amber-500/10 p-2 text-xs text-amber-100">
                    {q.indices?.map((indice, index) => (
                      <li key={index}>
                        {index + 1} ({4 - index} pt{index < 3 ? "s" : ""}) — {indice}
                      </li>
                    ))}
                  </ol>
                )}
              </>
            ) : (
              <p className="text-sm text-slate-400">
                Choisissez une question dans la liste.
              </p>
            )}

            {serie && (
              <div>
                <p className="mb-1 text-xs text-slate-400">
                  Candidat qui joue :
                </p>
                <div className="flex flex-wrap gap-2">
                  {state.candidats
                    .filter((c) => !c.out)
                    .map((c) => (
                      <Button
                        key={c.eleveId}
                        size="sm"
                        variant={
                          state.activeId === c.eleveId ? "default" : "outline"
                        }
                        disabled={c.done}
                        onClick={() =>
                          socket?.emit("champion-set-active", {
                            partieId: state.partieId,
                            eleveId: c.eleveId,
                          })
                        }
                      >
                        {c.name}
                        <span className="rounded bg-black/40 px-1.5 py-0.5 text-xs font-bold text-amber-300">
                          {c.score} pts
                        </span>
                      </Button>
                    ))}
                </div>
              </div>
            )}

            {/* Face-à-face : choix de la main, puis progression automatique des indices */}
            {state.manche === "m3" && (
              <div className="space-y-2 rounded-lg border border-amber-500/30 bg-amber-500/10 p-2">
                {state.phase === "faceoff-choice" ? (
                  <>
                    <p className="text-sm text-amber-100">
                      {state.candidats.find(
                        (candidate) =>
                          candidate.eleveId === state.faceoffChooserId,
                      )?.name ?? "Le candidat"} choisit qui prend la main.
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        size="sm"
                        onClick={() =>
                          socket?.emit("champion-faceoff-choice", {
                            partieId: state.partieId,
                            choice: "take",
                          })
                        }
                      >
                        Il prend la main
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          socket?.emit("champion-faceoff-choice", {
                            partieId: state.partieId,
                            choice: "pass",
                          })
                        }
                      >
                        Il passe
                      </Button>
                    </div>
                  </>
                ) : (
                  <p className="text-xs text-amber-100">
                    Indices et points évoluent automatiquement (4 → 3 → 2 → 1) sur 20 secondes.
                    {state.faceoffHandId
                      ? ` ${state.candidats.find((candidate) => candidate.eleveId === state.faceoffHandId)?.name ?? "Le candidat"} a la main.`
                      : ""}
                  </p>
                )}
              </div>
            )}

            {/* 4 à la suite : clôture du tour candidat (40 secondes) */}
            {serie && state.activeId && (
              <div className="flex items-center gap-2">
                <Round2Countdown
                  timer={state.round2Timer}
                  serverNow={serverNow}
                />
                <Button
                  size="sm"
                  variant="outline"
                  className="border-amber-500/50 text-amber-300 hover:bg-amber-500/20"
                  onClick={() => socket?.emit("champion-end-tour", { partieId: state.partieId })}
                >
                  Terminer le tour
                </Button>
              </div>
            )}

            {state.phase === "buzzed" && (
              <p className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-2 text-sm text-amber-200">
                🔔 {buzzerName} a buzzé — à lui de répondre !
              </p>
            )}

            <div className="flex flex-wrap gap-2">
              <Button
                disabled={!canVerdict}
                onClick={() => verdict(true)}
                className="bg-emerald-600 hover:bg-emerald-500"
              >
                ✓ Bonne réponse
              </Button>
              <Button
                disabled={!canVerdict}
                variant="destructive"
                onClick={() => verdict(false)}
              >
                ✗ Mauvaise réponse
              </Button>
              <Button
                variant="outline"
                disabled={
                  !q || state.phase === "reveal" || state.phase === "manche-end"
                }
                onClick={() => socket?.emit("champion-reveal", { partieId: state.partieId })}
              >
                Personne — révéler
              </Button>
              <Button variant="outline" onClick={nextQuestion}>
                Question suivante ▶
              </Button>
            </div>
          </div>

          <div className="rounded-2xl border border-[#1e293b] bg-[#111827]/40 p-4">
            <div className="mb-2.5 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-semibold text-white">
                  Questions — {state.mancheInfo.label}
                </h3>
                {state.manche === "m1" && state.tieBreak && state.tieBreak.length > 0 && (
                  <span className="rounded-full bg-amber-500/20 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-amber-300 border border-amber-500/40">
                    ⚡ Jeu décisif
                  </span>
                )}
              </div>
              <span className="text-xs text-slate-400">
                {displayedQuestions.length} / {mancheQuestions.length} question{mancheQuestions.length > 1 ? "s" : ""}
              </span>
            </div>

            {/* Onglets filtrés par points selon la manche */}
            <div className="mb-3 flex flex-wrap items-center justify-between gap-1.5">
              <div className="flex flex-wrap gap-1">
                {allowedTabs.map((t) => {
                  const count = t === "all" ? counts.all : (counts[t] ?? 0);
                  const isSelected = questionPointsTab === t;
                  return (
                    <Button
                      key={String(t)}
                      size="sm"
                      variant={isSelected ? "default" : "outline"}
                      className={`h-7 px-2.5 text-xs font-medium transition ${
                        isSelected
                          ? "shadow-sm shadow-sky-500/30"
                          : "border-slate-700/80 bg-slate-800/40 text-slate-300 hover:bg-slate-800 hover:text-white"
                      }`}
                      onClick={() => setQuestionPointsTab(t as any)}
                    >
                      {t === "all" ? "Toutes" : `${t} pt${t > 1 ? "s" : ""}`}
                      <span
                        className={`ml-1.5 rounded-full px-1.5 py-0.2 text-[10px] font-bold ${
                          isSelected
                            ? "bg-white/20 text-white"
                            : "bg-slate-700/70 text-slate-300"
                        }`}
                      >
                        {count}
                      </span>
                    </Button>
                  );
                })}
              </div>

              {/* Bouton de tri */}
              {allowedTabs.length > 2 && (
                <button
                  type="button"
                  onClick={() =>
                    setSortOrder((prev) =>
                      prev === "default"
                        ? "points-asc"
                        : prev === "points-asc"
                          ? "points-desc"
                          : "default"
                    )
                  }
                  title="Changer l'ordre de tri des questions"
                  className="flex items-center gap-1 rounded-md border border-slate-700/70 bg-slate-800/50 px-2 py-1 text-xs text-slate-300 hover:border-slate-600 hover:bg-slate-700 hover:text-white transition"
                >
                  <span className="text-slate-400">Tri :</span>
                  <span className="font-semibold text-amber-300">
                    {sortOrder === "default"
                      ? "Par défaut"
                      : sortOrder === "points-asc"
                        ? "Points ↑"
                        : "Points ↓"}
                  </span>
                </button>
              )}
            </div>

            {/* Liste filtrée et triée */}
            <div className="max-h-72 space-y-1 overflow-y-auto pr-1">
              {displayedQuestions.map(({ q: mq, i }) => {
                const pts = getQuestionPoints(mq);
                const isCurrent = i === state.index;
                const isPlayed = played.has(i);
                return (
                  <button
                    key={i}
                    type="button"
                    onClick={() => openQuestion(i)}
                    className={`flex w-full items-start gap-2 rounded-lg border px-3 py-2 text-left text-sm transition ${
                      isCurrent
                        ? "border-sky-400 bg-sky-500/15 text-white shadow-sm shadow-sky-500/20"
                        : isPlayed
                          ? "border-[#1e293b] bg-[#0f172a]/40 text-slate-500"
                          : "border-[#1e293b] bg-[#0f172a]/60 text-slate-200 hover:border-sky-500/50 hover:bg-[#0f172a]"
                    }`}
                  >
                    <span className="mt-0.5 w-6 shrink-0 text-xs font-bold text-sky-300">
                      {isPlayed ? "✓" : i + 1}
                    </span>
                    <span className="flex-1 line-clamp-2">{mq.question}</span>
                    <span className="shrink-0 rounded bg-amber-400/10 px-1.5 py-0.5 text-xs font-semibold text-amber-300 border border-amber-400/20">
                      {pts} pt{pts > 1 ? "s" : ""}
                    </span>
                  </button>
                );
              })}
              {displayedQuestions.length === 0 && (
                <div className="py-6 text-center text-sm text-slate-400">
                  Aucune question pour cet onglet (
                  {questionPointsTab === "all"
                    ? "Toutes"
                    : `${questionPointsTab} pt${questionPointsTab > 1 ? "s" : ""}`}
                  ).
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Colonne droite : plateau */}
        <div className="flex min-h-0 flex-1 overflow-hidden">
          {state.phase === "manche-end" ? (
            <div className="qpc-stage h-full w-full overflow-hidden rounded-3xl border border-sky-400/20 p-4 sm:p-4">
              <div className="relative z-10 mx-auto max-w-2xl">
                <Classement
                  candidats={state.candidats}
                  titre={`Fin de la manche « ${state.mancheInfo.label} »`}
                  target={state.mancheInfo.target}
                />
              </div>
            </div>
          ) : (
            <div className="h-full w-full overflow-hidden">
              <Plateau state={state} serverNow={serverNow} prof />
            </div>
          )}
        </div>
      </div>
      <Dialog open={helpOpen} onOpenChange={setHelpOpen}>
        <DialogContent
          overlayClassName="z-[240]"
          className="z-[250] flex max-h-[85vh] w-[calc(100%-1rem)] max-w-4xl flex-col overflow-hidden"
        >
          <DialogHeader>
            <DialogTitle>Guide complet — Questions pour un champion</DialogTitle>
            <DialogDescription>
              Déroulement du jeu et aide-mémoire de toutes les commandes de la régie.
            </DialogDescription>
          </DialogHeader>
          <div className="min-h-0 space-y-4 overflow-y-auto pr-2 text-sm text-[var(--foreground)]">
            {CHAMPION_HELP_SECTIONS.map((section) => (
              <section
                key={section.title}
                className="rounded-xl border border-[#1e293b] bg-[#0f172a]/60 p-4"
              >
                <h3 className="mb-2 font-semibold text-sky-300">
                  {section.title}
                </h3>
                <ul className="list-disc space-y-2 pl-5 text-slate-300">
                  {section.items.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        </DialogContent>
      </Dialog>
      </>
    );

    return (
      <>
        <div className="qpc-stage relative flex min-h-[40vh] flex-col items-center justify-center gap-3 overflow-hidden rounded-3xl border border-sky-400/20 p-10 text-center">
          <div className="qpc-spots" aria-hidden />
          <div className="relative z-10">
            <p className="qpc-glow text-xl font-bold">
              Partie en cours — {state.mancheInfo.label}
            </p>
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              <Button onClick={() => setMinimized(false)}>
                🎬 Rouvrir le plateau
              </Button>
              <Button variant="destructive" onClick={arreter}>
                Arrêter la partie
              </Button>
            </div>
          </div>
        </div>
        <FullscreenModal
          open={!minimized}
          onMinimize={minimize}
          title="Régie — Questions pour un champion"
        >
          {regie}
        </FullscreenModal>
      </>
    );
  }

  /* ═════════════ FIN DE PARTIE ═════════════ */
  if (final) {
    return (
      <FullscreenModal
        open
        onMinimize={() => setFinal(null)}
        title="Questions pour un champion"
      >
        <div className="flex h-full items-center justify-center overflow-hidden">
          <div className="mx-auto w-full max-w-2xl space-y-4">
            <Classement candidats={final.scores} titre="🏆 Podium final" />
            <div className="text-center">
              <Button onClick={() => setFinal(null)}>Nouvelle partie</Button>
            </div>
          </div>
        </div>
      </FullscreenModal>
    );
  }

  /* ═════════════ PRÉPARATION ═════════════ */
  return (
    <div className="space-y-6 overflow-auto">
      <div className="rounded-2xl border border-[#1e293b] bg-[#111827]/40 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-semibold text-white">
            1 · Les questions
          </h2>
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => setQuestionsOpen(true)}>
              Choisir les questions ({selected.size || "toutes"})
            </Button>
            <Button variant="outline" onClick={() => setRoundsOpen(true)}>
              Répartir les manches
            </Button>
          </div>
        </div>
        <p className="mt-2 text-sm text-slate-400">
          {available.length} question(s) disponible(s) (exercices + quiz).
          Astuce : des réponses courtes (un mot, un nom) donnent un jeu bien
          plus rythmé qu'une phrase complète.
        </p>
      </div>

      <div className="rounded-2xl border border-[#1e293b] bg-[#111827]/40 p-4 overflow-y-auto">
        <h2 className="text-lg font-semibold text-white">2 · Les candidats</h2>
        <div className="flex items-center justify-between mb-1">
          <div className="flex items-center gap-2">
            <div className="w-32">
              <Select value={classeId} onValueChange={setClasseId}>
                <SelectTrigger>
                  <SelectValue placeholder="Classe" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NONE}>Classe</SelectItem>
                  {classes.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <Button onClick={lancerPartie} disabled={candidats.length < 2}>
              🎬 Ouvrir le plateau
            </Button>
          </div>
          <p className="mt-4 mb-2 text-sm text-slate-400">
            Cliquez pour placer jusqu'à {MAX_CANDIDATS} candidats au pupitre (
            {candidats.length}/{MAX_CANDIDATS}). Les autres suivent depuis le
            public.
          </p>
        </div>

        {classeId !== NONE && (
          <div className="max-h-[calc(100vh-20.1rem)]">
            <div className="h-full overflow-y-auto custom-scrollbar-hide">
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {eleves.map((e) => {
                  const on = candidats.includes(e.id);
                  return (
                    <button
                      key={e.id}
                      type="button"
                      onClick={() => toggleCandidat(e.id)}
                      className={`flex items-center gap-3 rounded-xl border px-3 py-2 text-left text-sm transition ${
                        on
                          ? "border-sky-400 bg-sky-500/15 text-white"
                          : "border-[#1e293b] bg-[#0f172a]/60 text-slate-200 hover:border-sky-500/50"
                      }`}
                    >
                      <span className="flex h-8 w-8 items-center justify-center rounded-full bg-black/40 text-xs font-bold">
                        {on
                          ? candidats.indexOf(e.id) + 1
                          : e.firstname.charAt(0)}
                      </span>
                      {e.firstname} {e.lastname}
                    </button>
                  );
                })}
                {eleves.length === 0 && (
                  <p className="text-sm text-slate-400">
                    Aucun élève dans cette classe.
                  </p>
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Questions */}
      <Dialog open={questionsOpen} onOpenChange={setQuestionsOpen}>
        <DialogContent className="h-[93vh] custom-doalog-80">
          <DialogHeader>
            <DialogTitle>Choisir les questions (exercices + quiz)</DialogTitle>
          </DialogHeader>
          <DialogHeader>
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                className="cursor-pointer"
                onClick={() => setSelected(new Set(available.map(keyOf)))}
              >
                Tout sélectionner
              </Button>
              <Button
                variant="outline"
                className="cursor-pointer"
                onClick={() => setSelected(new Set())}
              >
                Tout désélectionner
              </Button>
            </div>
          </DialogHeader>
          <div className="h-[calc(100vh-15rem)]">
            <div className="h-full overflow-y-auto custom-scrollbar-hide">
              <div className="space-y-2">
                {available.map((q) => (
                  <label
                    key={keyOf(q)}
                    className="flex cursor-pointer items-start gap-3 rounded border border-[#1e293b] bg-[#0f172a]/60 p-2 text-sm"
                  >
                    <input
                      type="checkbox"
                      checked={selected.has(keyOf(q))}
                      onChange={() => toggleSelect(q)}
                      className="mt-1"
                    />
                    <div className="flex-1">
                       <div className="mb-1 flex flex-wrap gap-1">
                         <Badge variant="outline">{q.sourceType}</Badge>
                         {q.categorie && (
                           <Badge variant="secondary">{q.categorie}</Badge>
                         )}
                         {q.niveau && (
                           <Badge variant="outline">{q.niveau}</Badge>
                         )}
                         <Badge variant="outline">{q.points} pt{q.points > 1 ? "s" : ""}</Badge>
                       </div>
                      <p className="text-slate-200">{q.question}</p>
                      <p className="mt-1 text-xs text-emerald-300">
                        Réponse : {q.reponse}
                      </p>
                    </div>
                  </label>
                ))}
                {available.length === 0 && (
                  <p className="text-sm text-slate-400">
                    Aucune question disponible.
                  </p>
                )}
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button onClick={() => setQuestionsOpen(false)}>Fermer</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Manches */}
      <Dialog open={roundsOpen} onOpenChange={setRoundsOpen}>
        <DialogContent className="max-h-[93vh] custom-doalog-80">
          <DialogHeader>
            <DialogTitle>Répartir les manches</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-slate-400">
            Manche 1 : 9 points gagnants (buzzer) — Manche 2 : 4 à la suite (un
            candidat, 4 bonnes réponses d'affilée) — Manche 3 : face-à-face
            (buzzer, 12 points).
          </p>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            {(["m1", "m2", "m3"] as MancheId[]).map((manche) => (
              <span
                key={manche}
                className="rounded-md border border-slate-700 bg-slate-900/60 px-2 py-1 text-slate-200"
              >
                {MANCHE_CONFIG[manche].label} : {questionCounts[manche]}/
                {MANCHE_CONFIG[manche].minQuestions}
              </span>
            ))}
            {questionMinimumIssues.length > 0 && (
              <span className="rounded-md border border-amber-500/40 bg-amber-500/10 px-2 py-1 text-amber-300">
                Répartition à compléter
              </span>
            )}
            {faceoffClueIssues.length > 0 && (
              <span className="rounded-md border border-amber-500/40 bg-amber-500/10 px-2 py-1 text-amber-300">
                Indices à compléter : {faceoffClueIssues.length} question(s) du Face-à-Face.
              </span>
            )}
          </div>
          <p className="text-xs text-slate-400">
            Sélection : {questionsForPartie.length}/{available.length} question(s). Pour saisir les indices, filtrez sur « Face-à-Face » et renseignez les quatre champs de chaque question.
          </p>
          <Button variant="outline" size="sm" onClick={autoRepartir}>
            Répartition automatique
          </Button>
          <div className="flex flex-wrap gap-2">
            {(["all", "m1", "m2", "m3"] as const).map((filter) => {
              const label =
                filter === "all" ? "Toutes" : MANCHE_CONFIG[filter].label;
              const count =
                filter === "all" ? questionsForPartie.length : questionCounts[filter];
              return (
                <button
                  key={filter}
                  type="button"
                  aria-pressed={roundsFilter === filter}
                  onClick={() => setRoundsFilter(filter)}
                  className={`rounded-md border px-3 py-1.5 text-xs font-medium transition ${
                    roundsFilter === filter
                      ? "border-sky-400 bg-sky-500/20 text-sky-100"
                      : "border-slate-700 bg-slate-900/60 text-slate-300 hover:border-slate-500"
                  }`}
                >
                  {label} ({count})
                </button>
              );
            })}
          </div>
          <div className="h-[calc(100vh-20rem)]">
            <div className="h-full overflow-y-auto custom-scrollbar-hide">
              <div className="mt-2 space-y-2">
                {roundQuestions.length === 0 && (
                  <p className="py-6 text-center text-sm text-slate-400">
                    Aucune question dans cette manche. Modifiez la répartition ou utilisez la répartition automatique.
                  </p>
                )}
                {roundQuestions.map(
                  (q) => {
                    const manche = assignment[keyOf(q)] ?? "m1";
                    const indices =
                      faceoffClues[keyOf(q)] ??
                      q.indices ??
                      ["", "", "", ""];
                    return (
                    <div
                      key={keyOf(q)}
                      className="space-y-2 rounded border border-[#1e293b] bg-[#0f172a]/60 p-2 text-sm"
                    >
                      <div className="flex items-center gap-3">
                        <div className="min-w-0 flex-1 text-slate-200">{q.question}</div>
                        <Select
                          value={String(points[keyOf(q)] ?? 1)}
                          onValueChange={(v) => {
                            const newPoints = Number(v);
                            setPoints((p) => ({
                              ...p,
                              [keyOf(q)]: newPoints,
                            }));
                            fetch("/api/enseignant/champion/points", {
                              method: "POST",
                              headers: { "Content-Type": "application/json" },
                              credentials: "include",
                              body: JSON.stringify({
                                items: [{ sourceType: q.sourceType, sourceId: q.sourceId, points: newPoints }],
                              }),
                            }).catch(() => {});
                          }}
                        >
                          <SelectTrigger className="w-24">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="1">1 pt</SelectItem>
                            <SelectItem value="2">2 pts</SelectItem>
                            <SelectItem value="3">3 pts</SelectItem>
                            <SelectItem value="4">4 pts</SelectItem>
                          </SelectContent>
                        </Select>
                        <Select
                          value={manche}
                          onValueChange={(v) =>
                            setAssignment((p) => ({
                              ...p,
                              [keyOf(q)]: v as MancheId,
                            }))
                          }
                        >
                          <SelectTrigger className="w-40">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="m1">Manche 1</SelectItem>
                            <SelectItem value="m2">Manche 2</SelectItem>
                            <SelectItem value="m3">Manche 3</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                      {manche === "m3" && (
                        <div className="grid gap-2 sm:grid-cols-2">
                          {Array.from({ length: 4 }, (_, index) => (
                            <label
                              key={index}
                              className="flex items-center gap-2 text-xs text-amber-200"
                            >
                              <span className="w-28 shrink-0">
                                Indice {index + 1} ({4 - index} pt{index < 3 ? "s" : ""})
                              </span>
                              <input
                                value={indices[index] ?? ""}
                                onChange={(event) =>
                                  setFaceoffClues((current) => {
                                    const next = [
                                      ...(current[keyOf(q)] ??
                                        q.indices ??
                                        ["", "", "", ""]),
                                    ];
                                    next[index] = event.target.value;
                                    return { ...current, [keyOf(q)]: next };
                                  })
                                }
                                onBlur={() => {
                                  const edited = faceoffClues[keyOf(q)];
                                  const changed = edited?.some(
                                    (clue, clueIndex) =>
                                      clue !== (q.indices?.[clueIndex] ?? ""),
                                  );
                                  if (edited && changed) {
                                    void saveFaceoffClues(q, edited);
                                  }
                                }}
                                placeholder={`Saisir l'indice ${index + 1}`}
                                className="h-9 min-w-0 flex-1 rounded-md border border-amber-500/30 bg-slate-950/70 px-2 text-sm text-white outline-none focus:border-amber-400"
                              />
                            </label>
                          ))}
                        </div>
                      )}
                    </div>
                    );
                  },
                )}
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button onClick={() => setRoundsOpen(false)}>Fermer</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Round2Countdown({
  timer,
  serverNow,
}: {
  timer?: { startedAt: number; durationSec: number } | null;
  serverNow: () => number;
}) {
  const [now, setNow] = useState(() => serverNow());

  useEffect(() => {
    if (!timer) return;
    const update = () => setNow(serverNow());
    update();
    const interval = window.setInterval(update, 250);
    return () => window.clearInterval(interval);
  }, [timer?.startedAt, timer?.durationSec, serverNow]);

  if (!timer) {
    return (
      <span className="text-xs text-slate-400">
        Le chrono démarre à la première question.
      </span>
    );
  }

  const durationMs = timer.durationSec * 1000;
  const remainingMs = Math.max(0, durationMs - (now - timer.startedAt));
  const progress = Math.max(0, Math.min(100, (remainingMs / durationMs) * 100));

  return (
    <div className="min-w-24">
      <p className="text-center text-xs font-semibold text-amber-300">
        {Math.ceil(remainingMs / 1000)} s restantes
      </p>
      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-800">
        <div
          className="h-full rounded-full bg-amber-400 transition-[width]"
          style={{ width: `${progress}%` }}
        />
      </div>
    </div>
  );
}
