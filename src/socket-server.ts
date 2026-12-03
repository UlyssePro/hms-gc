import { createServer } from "http";
import { Server } from "socket.io";
import { fileURLToPath } from "url";
import { registerChampionHandlers, syncChampionTo } from "./champion-server";

type OnlineUser = {
  socketId: string;
  userId: string;
  userName: string;
  userRole: string;
  userPhoto?: string | null;
  userGenre?: string | null;
  userNumero?: string | null;
  userClasseLabel?: string | null;
  userMatiere?: string | null;
};

const onlineUsers = new Map<string, OnlineUser>();

function broadcastUsers() {
  const users = Array.from(onlineUsers.values()).map((u) => ({
    userId: u.userId,
    userName: u.userName,
    userRole: u.userRole,
    userPhoto: u.userPhoto,
    userGenre: u.userGenre,
    userNumero: u.userNumero,
    userClasseLabel: u.userClasseLabel,
    userMatiere: u.userMatiere,
  }));
  io.emit("users-updated", users);
}

const io = new Server({
  cors: {
    origin: "*",
    methods: ["GET", "POST"],
  },
});

let currentBroadcastImage: { url: string; name: string } | null = null;

type ExerciceDuLot = {
  exerciceId: string;
  titre?: string;
  categorie?: string;
  niveau?: string;
  classeTypeId?: string;
  ordre?: number;
  date?: string | null;
};

// Les exercices sont lances par lot (ceux d une periode).
type CurrentLaunchExercice = {
  exercices: ExerciceDuLot[];
  lanceurNom?: string;
};

let currentLaunchExercice: CurrentLaunchExercice | null = null;

type QuizDuLot = {
  quizId: string;
  titre?: string;
  categorie?: string;
  niveau?: string;
  classeTypeId?: string;
  ordre?: number;
  periode?: number;
  date?: string | null;
  reponse?: string;
  choix?: unknown[];
};

// Les quiz sont lancés par lot (ceux d'une période), pas un par un.
type CurrentLaunchQuiz = {
  quiz: QuizDuLot[];
  lanceurNom?: string;
};

let currentLaunchQuiz: CurrentLaunchQuiz | null = null;

// Sujet d'un lot d'exposés/TP (les sujets d'une période)
type SujetDuLot = {
  sujetId: string;
  label?: string;
  classeTypeId?: string;
  periode?: number | null;
  date?: string | null;
};

// Les exposés/TP sont lancés par lot (les sujets d'une période).
type CurrentLaunchExposeTp = {
  lotId: string;
  sujets: SujetDuLot[];
  type: "EXPOS" | "TP";
  periode?: number | null;
  classeTypeId?: string | null;
  date?: string | null;
  lanceurNom?: string;
};

let currentLaunchExposeTp: CurrentLaunchExposeTp | null = null;

type ExamenDuLot = {
  examenId: string;
  titre?: string;
  categorie?: string;
  niveau?: string;
  classeTypeId?: string;
  periode?: number;
  ordre?: number;
};

// Les examens sont lancés par lot (les questions d'une période), pas un par un.
type CurrentLaunchExamen = {
  examens: ExamenDuLot[];
  lanceurNom?: string;
};

let currentLaunchExamen: CurrentLaunchExamen | null = null;

type CurrentLaunchEvaluation = {
  evaluationId: string;
  classeTypeId: string;
  classeIds: string[];
  quizIds: string[];
  dureeMinutes: number;
  titre: string;
  startedAt: string;
  lanceurNom?: string;
};

const currentLaunchEvaluations = new Map<string, CurrentLaunchEvaluation>();
const evaluationTimers = new Map<string, ReturnType<typeof setTimeout>>();

type CurrentLaunchLecon = {
  leconId: string;
  titre?: string;
  categorie?: string;
  niveau?: string;
  classeTypeId?: string;
  ordre?: number;
  date?: string | null;
  lanceurNom?: string;
};

let currentLaunchLecon: CurrentLaunchLecon | null = null;


io.on("connection", (socket) => {
  console.log(`Client connected: ${socket.id}`);

  socket.on("identify", (data: { userId: string; userName: string; userRole: string; userPhoto?: string | null; userGenre?: string | null; userNumero?: string | null; userClasseLabel?: string | null; userMatiere?: string | null; eleveId?: string | null; classeId?: string | null }) => {
    (socket.data as any).userId = data.userId;
    (socket.data as any).userName = data.userName;
    (socket.data as any).userRole = data.userRole;
    (socket.data as any).eleveId = data.eleveId ?? null;
    (socket.data as any).classeId = data.classeId ?? null;
    if (data.classeId) {
      socket.join(`class:${data.classeId}`);
    }
    onlineUsers.set(data.userId, {
      socketId: socket.id,
      userId: data.userId,
      userName: data.userName,
      userRole: data.userRole,
      userPhoto: data.userPhoto ?? null,
      userGenre: data.userGenre ?? null,
      userNumero: data.userNumero ?? null,
      userClasseLabel: data.userClasseLabel ?? null,
      userMatiere: data.userMatiere ?? null,
    });
    if (data.userRole) {
      socket.join(`role:${data.userRole.toLowerCase()}`);
    }
    console.log(`Socket ${socket.id} identified as ${data.userName} (${data.userRole})`);
    broadcastUsers();

    // Si une diffusion d'image est active et que c'est un élève, on le resynchronise immédiatement
    if (data.userRole?.toLowerCase() === "eleve" && currentBroadcastImage) {
      console.log(`[SocketServer] Resyncing active broadcast to reconnected eleve ${data.userName}:`, currentBroadcastImage);
      socket.emit("new-lecon-image", currentBroadcastImage);
    }

    // Si un exercice est en cours (lancé) et que c'est un élève, on le resynchronise immédiatement
    if (data.userRole?.toLowerCase() === "eleve" && currentLaunchExercice) {
      console.log(`[SocketServer] Resyncing active exercice launch to reconnected eleve ${data.userName}:`, currentLaunchExercice);
      socket.emit("launch-exercice", currentLaunchExercice);
    }

    // Si un quiz est en cours (lancé) et que c'est un élève, on le resynchronise immédiatement
    if (data.userRole?.toLowerCase() === "eleve" && currentLaunchQuiz) {
      console.log(`[SocketServer] Resyncing active quiz launch to reconnected eleve ${data.userName}:`, currentLaunchQuiz);
      socket.emit("launch-quiz", currentLaunchQuiz);
    }

    // Si un exposé/TP est en cours (lancé) et que c'est un élève, on le resynchronise immédiatement
    if (data.userRole?.toLowerCase() === "eleve" && currentLaunchExposeTp) {
      console.log(`[SocketServer] Resyncing active expose-tp launch to reconnected eleve ${data.userName}:`, currentLaunchExposeTp);
      socket.emit("launch-expose-tp", currentLaunchExposeTp);
    }

    // Si un examen est en cours (lancé) et que c'est un élève, on le resynchronise immédiatement
    if (data.userRole?.toLowerCase() === "eleve" && currentLaunchExamen) {
      console.log(`[SocketServer] Resyncing active examen launch to reconnected eleve ${data.userName}:`, currentLaunchExamen);
      socket.emit("launch-examen", currentLaunchExamen);
    }

    if (data.userRole?.toLowerCase() === "eleve" && data.classeId) {
      const evaluation = Array.from(currentLaunchEvaluations.values()).find(
        (active) => active.classeIds.includes(data.classeId!),
      );
      if (evaluation) socket.emit("launch-evaluation", evaluation);
    }

    // Si une leçon est en cours (lancée) et que c'est un élève, on la resynchronise immédiatement
    if (data.userRole?.toLowerCase() === "eleve" && currentLaunchLecon) {
      console.log(`[SocketServer] Resyncing active lecon launch to reconnected eleve ${data.userName}:`, currentLaunchLecon);
      socket.emit("launch-lecon", currentLaunchLecon);
    }

    // Resynchronise la partie QPC en cours (élève ou prof qui recharge la page)
    if (data.userRole) syncChampionTo(socket, data.userRole);
  });

  socket.on("subscribe-class", (usualClasseId: string) => {
    socket.join(`class:${usualClasseId}`);
    console.log(`Socket ${socket.id} subscribed to class:${usualClasseId}`);
  });

  socket.on("unsubscribe-class", (usualClasseId: string) => {
    socket.leave(`class:${usualClasseId}`);
    console.log(`Socket ${socket.id} unsubscribed from class:${usualClasseId}`);
  });

  socket.on("subscribe-enseignant", (enseignantId: string) => {
    socket.join(`enseignant:${enseignantId}`);
    console.log(`Socket ${socket.id} subscribed to enseignant:${enseignantId}`);
  });

  socket.on("unsubscribe-enseignant", (enseignantId: string) => {
    socket.leave(`enseignant:${enseignantId}`);
    console.log(`Socket ${socket.id} unsubscribed from enseignant:${enseignantId}`);
  });

  socket.on("subscribe-eleve", (eleveId: string) => {
    socket.join(`eleve:${eleveId}`);
    console.log(`Socket ${socket.id} subscribed to eleve:${eleveId}`);
  });

  socket.on("unsubscribe-eleve", (eleveId: string) => {
    socket.leave(`eleve:${eleveId}`);
    console.log(`Socket ${socket.id} unsubscribed from eleve:${eleveId}`);
  });

  socket.on("join-chat", (classeId: string) => {
    socket.join(`chat:${classeId}`);
  });

  socket.on("leave-chat", (classeId: string) => {
    socket.leave(`chat:${classeId}`);
  });

  socket.on("send-chat-message", (data: { id: string; classeId: string; userName: string; userRole: string; content: string; createdAt: string; userImage?: string | null; userGenre?: string | null; userNumero?: string | null }) => {
    io.to(`chat:${data.classeId}`).emit("new-chat-message", data);
  });

  socket.on("teacher-chat-class-changed", (data: { classeId: string; libelle: string }) => {
    console.log("[SocketServer] Received teacher-chat-class-changed from", socket.id, data);
    io.emit("teacher-chat-class-changed", data);
  });

  socket.on("close-all-chats", () => {
    console.log("[SocketServer] Received close-all-chats from", socket.id);
    io.emit("close-all-chats");
  });

  socket.on("broadcast-lecon-image", (data: { classeId?: string; url: string; name: string }) => {
    console.log("[SocketServer] Received broadcast-lecon-image from", socket.id, data);
    currentBroadcastImage = { url: data.url, name: data.name };
    if (data.classeId) {
      io.to(`class:${data.classeId}`).emit("new-lecon-image", data);
    } else {
      io.to("role:eleve").emit("new-lecon-image", data);
    }
  });

  socket.on("stop-lecon-image", (data?: { classeId?: string }) => {
    console.log("[SocketServer] Received stop-lecon-image from", socket.id, data);
    currentBroadcastImage = null;
    if (data?.classeId) {
      io.to(`class:${data.classeId}`).emit("stop-lecon-image");
    } else {
      io.to("role:eleve").emit("stop-lecon-image");
    }
  });

  socket.on("broadcast-media", (data: { mediaId: string; classeId: string; title: string; url: string; type: string; thumbnailUrl?: string }) => {
    console.log("[SocketServer] Received broadcast-media from", socket.id, data);
    io.to(`class:${data.classeId}`).emit("new-media-broadcast", data);
  });

  socket.on("media-control", (data: { classeId: string; action: "play" | "pause" | "seek" | "mute" | "unmute"; currentTime?: number }) => {
    console.log("[SocketServer] Received media-control from", socket.id, data);
    io.to(`class:${data.classeId}`).emit("media-control", data);
  });

  socket.on("media-sync", (data: { classeId: string; currentTime: number; isPlaying: boolean }) => {
    console.log("[SocketServer] Received media-sync from", socket.id, data);
    io.to(`class:${data.classeId}`).emit("media-sync", data);
  });

  socket.on(
    "launch-exercice",
    (data: CurrentLaunchExercice) => {
      const lot = Array.isArray(data?.exercices) ? data.exercices : [];
      console.log(
        "[SocketServer] Received launch-exercice (lot) from",
        socket.id,
        lot.length,
        "exercices",
      );
      currentLaunchExercice = { exercices: lot, lanceurNom: data?.lanceurNom };
      io.to("role:eleve").emit("launch-exercice", currentLaunchExercice);
    },
  );

  socket.on(
    "stop-exercice",
    () => {
      console.log("[SocketServer] Received stop-exercice from", socket.id);
      currentLaunchExercice = null;
      io.to("role:eleve").emit("stop-exercice", {});
    },
  );

  socket.on(
    "submit-exercice-reponse",
    (data: { exerciceId: string; eleveId: string; eleveName?: string }) => {
      console.log("[SocketServer] Received submit-exercice-reponse from", socket.id, data);
      io.to("role:prof").emit("exercice-reponse-soumise", data);
    },
  );

  socket.on(
    "exercice-reponse-supprimee",
    (data: { exerciceId: string; eleveId?: string }) => {
      console.log("[SocketServer] Received exercice-reponse-supprimee from", socket.id, data);
      io.to("role:eleve").emit("exercice-reponse-supprimee", data);
    },
  );

  socket.on(
    "submit-examen-reponse",
    (data: { examenId: string; eleveId: string; eleveName?: string }) => {
      console.log("[SocketServer] Received submit-examen-reponse from", socket.id, data);
      io.to("role:prof").emit("examen-reponse-soumise", data);
    },
  );

  socket.on(
    "examen-reponse-supprimee",
    (data: { examenId: string; eleveId?: string }) => {
      console.log("[SocketServer] Received examen-reponse-supprimee from", socket.id, data);
      io.to("role:eleve").emit("examen-reponse-supprimee", data);
    },
  );

  socket.on(
    "expose-tp-updated",
    (data: { id?: string | null }) => {
      console.log("[SocketServer] Received expose-tp-updated from", socket.id, data);
      io.to("role:eleve").emit("expose-tp-updated", data);
    },
  );

  socket.on(
    "quiz-reponse-supprimee",
    (data: { quizId: string; eleveId?: string }) => {
      console.log("[SocketServer] Received quiz-reponse-supprimee from", socket.id, data);
      io.to("role:eleve").emit("quiz-reponse-supprimee", data);
    },
  );

  socket.on(
    "launch-lecon",
    (data: CurrentLaunchLecon) => {
      console.log("[SocketServer] Received launch-lecon from", socket.id, data);
      currentLaunchLecon = data;
      io.to("role:eleve").emit("launch-lecon", data);
    },
  );

  socket.on(
    "stop-lecon",
    (data: { leconId: string }) => {
      console.log("[SocketServer] Received stop-lecon from", socket.id, data);
      if (currentLaunchLecon && currentLaunchLecon.leconId === data.leconId) {
        currentLaunchLecon = null;
      }
      io.to("role:eleve").emit("stop-lecon", data);
    },
  );

  socket.on(
    "launch-quiz",
    (data: CurrentLaunchQuiz) => {
      const lot = Array.isArray(data?.quiz) ? data.quiz : [];
      console.log(
        "[SocketServer] Received launch-quiz (lot) from",
        socket.id,
        lot.length,
        "quiz",
      );
      currentLaunchQuiz = { quiz: lot, lanceurNom: data?.lanceurNom };
      io.to("role:eleve").emit("launch-quiz", currentLaunchQuiz);
    },
  );

  socket.on(
    "stop-quiz",
    () => {
      console.log("[SocketServer] Received stop-quiz from", socket.id);
      currentLaunchQuiz = null;
      io.to("role:eleve").emit("stop-quiz", {});
    },
  );

  socket.on(
    "submit-quiz-reponse",
    (data: { quizId: string; eleveId: string; eleveName?: string }) => {
      console.log("[SocketServer] Received submit-quiz-reponse from", socket.id, data);
      io.to("role:prof").emit("quiz-reponse-soumise", data);
    },
  );

  socket.on(
    "submit-expose-tp-reponse",
    (data: { sujetId: string; eleveId: string; eleveName?: string }) => {
      console.log("[SocketServer] Received submit-expose-tp-reponse from", socket.id, data);
      io.to("role:prof").emit("expose-tp-reponse-soumise", data);
    },
  );

  // Un groupe vient de choisir un sujet d'un lot : les autres élèves ne
  // pourront plus le sélectionner (thèmes exclusifs).
  socket.on(
    "sujet-expose-tp-choisi",
    (data: { lotId?: string; sujetId?: string }) => {
      console.log("[SocketServer] Received sujet-expose-tp-choisi from", socket.id, data);
      if (data?.sujetId) {
        io.to("role:eleve").emit("sujet-expose-tp-pris", {
          lotId: data.lotId,
          sujetId: data.sujetId,
        });
        // Le prof suit en direct les groupes qui choisissent
        io.to("role:prof").emit("expose-tp-sujet-choisi", {
          lotId: data.lotId,
          sujetId: data.sujetId,
        });
      }
    },
  );

  // Le prof libère un sujet d'un lot : il redevient disponible
  socket.on(
    "sujet-expose-tp-libere",
    (data: { lotId?: string; sujetId?: string }) => {
      console.log("[SocketServer] Received sujet-expose-tp-libere from", socket.id, data);
      if (data?.sujetId) {
        io.to("role:eleve").emit("sujet-expose-tp-libere", {
          lotId: data.lotId,
          sujetId: data.sujetId,
        });
      }
    },
  );

  socket.on(
    "launch-expose-tp",
    (data: CurrentLaunchExposeTp) => {
      const lot = Array.isArray(data?.sujets) ? data.sujets : [];
      console.log(
        "[SocketServer] Received launch-expose-tp (lot) from",
        socket.id,
        lot.length,
        "sujets",
      );
      currentLaunchExposeTp = {
        lotId: data?.lotId ?? `expose-${data?.periode ?? "lot"}-${data?.type ?? "EXPOS"}`,
        sujets: lot,
        type: data?.type ?? "EXPOS",
        periode: data?.periode ?? null,
        classeTypeId: data?.classeTypeId ?? null,
        date: data?.date ?? null,
        lanceurNom: data?.lanceurNom,
      };
      io.to("role:eleve").emit("launch-expose-tp", currentLaunchExposeTp);
    },
  );

  socket.on(
    "stop-expose-tp",
    (data: { lotId?: string; sujetId?: string }) => {
      console.log("[SocketServer] Received stop-expose-tp from", socket.id, data);
      // Compatibilité : arrêt par lotId (lots) ou par sujetId (lancement unitaire)
      if (
        currentLaunchExposeTp &&
        (data?.lotId === undefined ||
          currentLaunchExposeTp.lotId === data.lotId)
      ) {
        currentLaunchExposeTp = null;
      }
      io.to("role:eleve").emit("stop-expose-tp", data);
    },
  );

  socket.on(
    "launch-examen",
    (data: CurrentLaunchExamen) => {
      const lot = Array.isArray(data?.examens) ? data.examens : [];
      console.log(
        "[SocketServer] Received launch-examen (lot) from",
        socket.id,
        lot.length,
        "examens",
      );
      currentLaunchExamen = { examens: lot, lanceurNom: data?.lanceurNom };
      io.to("role:eleve").emit("launch-examen", currentLaunchExamen);
    },
  );

  socket.on(
    "stop-examen",
    () => {
      console.log("[SocketServer] Received stop-examen from", socket.id);
      currentLaunchExamen = null;
      io.to("role:eleve").emit("stop-examen", {});
    },
  );

  socket.on("launch-evaluation", (data: CurrentLaunchEvaluation) => {
    if (
      socket.data.userRole?.toLowerCase() !== "prof" ||
      typeof data?.evaluationId !== "string" ||
      typeof data?.classeTypeId !== "string" ||
      !Array.isArray(data.classeIds) ||
      data.classeIds.length === 0 ||
      !Array.isArray(data.quizIds) ||
      data.quizIds.length === 0 ||
      !Number.isInteger(data.dureeMinutes) ||
      data.dureeMinutes < 1 ||
      data.dureeMinutes > 180
    ) {
      return;
    }
    const evaluation: CurrentLaunchEvaluation = {
      evaluationId: data.evaluationId,
      classeTypeId: data.classeTypeId,
      classeIds: [...new Set(data.classeIds.filter((id) => typeof id === "string"))],
      quizIds: data.quizIds.filter((id) => typeof id === "string"),
      dureeMinutes: data.dureeMinutes,
      titre: String(data.titre ?? "Évaluation"),
      startedAt: String(data.startedAt ?? new Date().toISOString()),
      lanceurNom: data.lanceurNom,
    };
    if (evaluation.quizIds.length === 0 || evaluation.classeIds.length === 0) return;
    for (const [previousId, previous] of currentLaunchEvaluations) {
      if (previous.classeTypeId !== evaluation.classeTypeId) continue;
      const previousTimer = evaluationTimers.get(previousId);
      if (previousTimer) clearTimeout(previousTimer);
      evaluationTimers.delete(previousId);
      currentLaunchEvaluations.delete(previousId);
      for (const classeId of previous.classeIds) {
        io.to(`class:${classeId}`).emit("stop-evaluation", {
          evaluationId: previous.evaluationId,
        });
      }
    }
    currentLaunchEvaluations.set(evaluation.evaluationId, evaluation);
    for (const classeId of evaluation.classeIds) {
      io.to(`class:${classeId}`).emit("launch-evaluation", evaluation);
    }
    const timer = setTimeout(() => {
      const current = currentLaunchEvaluations.get(evaluation.evaluationId);
      if (!current) return;
      currentLaunchEvaluations.delete(evaluation.evaluationId);
      evaluationTimers.delete(evaluation.evaluationId);
      for (const classeId of current.classeIds) {
        io.to(`class:${classeId}`).emit("stop-evaluation", {
          evaluationId: current.evaluationId,
          expired: true,
        });
      }
    }, evaluation.dureeMinutes * 60_000);
    evaluationTimers.set(evaluation.evaluationId, timer);
  });

  socket.on(
    "evaluation-submitted",
    (data: { evaluationId?: string }) => {
      if (
        socket.data.userRole?.toLowerCase() !== "eleve" ||
        typeof data?.evaluationId !== "string" ||
        data.evaluationId.trim().length === 0
      ) {
        return;
      }
      io.to("role:prof").emit("evaluation-submitted", {
        evaluationId: data.evaluationId,
      });
    },
  );

  socket.on(
    "stop-evaluation",
    (data: { evaluationId?: string }) => {
      if (
        socket.data.userRole?.toLowerCase() !== "prof" ||
        !data?.evaluationId
      ) {
        return;
      }
      const current = currentLaunchEvaluations.get(data.evaluationId);
      if (!current) return;
      currentLaunchEvaluations.delete(data.evaluationId);
      const timer = evaluationTimers.get(data.evaluationId);
      if (timer) clearTimeout(timer);
      evaluationTimers.delete(data.evaluationId);
      for (const classeId of current.classeIds) {
        io.to(`class:${classeId}`).emit("stop-evaluation", {
          evaluationId: current.evaluationId,
        });
      }
    },
  );

  registerChampionHandlers(io, socket);

  socket.on("disconnect", () => {
    console.log(`Client disconnected: ${socket.id}`);
    let removed = false;
    for (const [userId, entry] of onlineUsers.entries()) {
      if (entry.socketId === socket.id) {
        onlineUsers.delete(userId);
        removed = true;
        break;
      }
    }
    if (removed) {
      broadcastUsers();
    }
  });
});

export function startSocketServer() {
  const httpServer = createServer((req, res) => {
    if (req.method === "POST" && req.url === "/broadcast") {
      let body = "";
      req.on("data", (chunk) => {
        body += chunk.toString();
      });
      req.on("end", () => {
        console.log("[SocketServer] /broadcast body:", body);
        try {
          const { event, room, payload } = JSON.parse(body) as {
            event?: string;
            room?: string;
            payload?: any;
          };

          if (event === "quiz-activation-changed" && typeof room === "string" && typeof payload?.enabled === "boolean") {
            io.to(`class:${room}`).emit("quiz-activation-changed", { usualClasseId: room, enabled: payload.enabled });
            res.writeHead(200);
            res.end(JSON.stringify({ success: true }));
            return;
          }

          if (event === "exercice-created" && typeof room === "string" && payload?.exerciceId) {
            console.log("[SocketServer] Broadcasting exercice-created to class:", room, payload);
            io.to(`class:${room}`).emit("exercice-created", { exerciceId: payload.exerciceId });
            res.writeHead(200);
            res.end(JSON.stringify({ success: true }));
            return;
          }

          if (event === "exercice-termine" && typeof room === "string" && payload?.exerciceId && payload?.eleveId) {
            console.log("[SocketServer] Broadcasting exercice-termine to enseignant:", room, payload);
            io.to(`enseignant:${room}`).emit("exercice-termine", { exerciceId: payload.exerciceId, eleveId: payload.eleveId });
            res.writeHead(200);
            res.end(JSON.stringify({ success: true }));
            return;
          }

          if (event === "exercice-corrige" && typeof room === "string" && payload?.exerciceId) {
            console.log("[SocketServer] Broadcasting exercice-corrige to eleve:", room, payload);
            io.to(`eleve:${room}`).emit("exercice-corrige", { exerciceId: payload.exerciceId });
            res.writeHead(200);
            res.end(JSON.stringify({ success: true }));
            return;
          }

          if (event === "exercice-debloque" && typeof room === "string" && typeof payload?.debloque === "boolean" && payload?.exerciceId) {
            console.log("[SocketServer] Broadcasting exercice-debloque to class:", room, payload);
            io.to(`class:${room}`).emit("exercice-debloque", { exerciceId: payload.exerciceId, debloque: payload.debloque });
            res.writeHead(200);
            res.end(JSON.stringify({ success: true }));
            return;
          }

          if (event === "launch-exercice" && Array.isArray(payload?.exercices)) {
            console.log(
              "[SocketServer] Broadcasting launch-exercice (lot) to eleves:",
              payload.exercices.length,
            );
            currentLaunchExercice = {
              exercices: payload.exercices,
              lanceurNom: payload.lanceurNom,
            };
            io.to("role:eleve").emit("launch-exercice", currentLaunchExercice);
            res.writeHead(200);
            res.end(JSON.stringify({ success: true }));
            return;
          }

          if (event === "stop-exercice") {
            console.log("[SocketServer] Broadcasting stop-exercice to eleves");
            currentLaunchExercice = null;
            io.to("role:eleve").emit("stop-exercice", {});
            res.writeHead(200);
            res.end(JSON.stringify({ success: true }));
            return;
          }

          if (event === "launch-quiz" && Array.isArray(payload?.quiz)) {
            console.log(
              "[SocketServer] Broadcasting launch-quiz (lot) to eleves:",
              payload.quiz.length,
            );
            currentLaunchQuiz = {
              quiz: payload.quiz,
              lanceurNom: payload.lanceurNom,
            };
            io.to("role:eleve").emit("launch-quiz", currentLaunchQuiz);
            res.writeHead(200);
            res.end(JSON.stringify({ success: true }));
            return;
          }

          if (event === "stop-quiz") {
            console.log("[SocketServer] Broadcasting stop-quiz to eleves");
            currentLaunchQuiz = null;
            io.to("role:eleve").emit("stop-quiz", {});
            res.writeHead(200);
            res.end(JSON.stringify({ success: true }));
            return;
          }

          if (event === "launch-expose-tp" && Array.isArray(payload?.sujets)) {
            console.log(
              "[SocketServer] Broadcasting launch-expose-tp (lot) to eleves:",
              payload.sujets.length,
            );
            currentLaunchExposeTp = {
              lotId: payload.lotId ?? `expose-${payload.periode ?? "lot"}-${payload.type ?? "EXPOS"}`,
              sujets: payload.sujets,
              type: payload.type ?? "EXPOS",
              periode: payload.periode ?? null,
              classeTypeId: payload.classeTypeId ?? null,
              date: payload.date ?? null,
              lanceurNom: payload.lanceurNom,
            };
            io.to("role:eleve").emit("launch-expose-tp", currentLaunchExposeTp);
            res.writeHead(200);
            res.end(JSON.stringify({ success: true }));
            return;
          }

          if (event === "stop-expose-tp") {
            console.log("[SocketServer] Broadcasting stop-expose-tp to eleves:", payload);
            currentLaunchExposeTp = null;
            io.to("role:eleve").emit("stop-expose-tp", payload ?? {});
            res.writeHead(200);
            res.end(JSON.stringify({ success: true }));
            return;
          }

          if (event === "launch-examen" && Array.isArray(payload?.examens)) {
            console.log(
              "[SocketServer] Broadcasting launch-examen (lot) to eleves:",
              payload.examens.length,
            );
            currentLaunchExamen = {
              examens: payload.examens,
              lanceurNom: payload.lanceurNom,
            };
            io.to("role:eleve").emit("launch-examen", currentLaunchExamen);
            res.writeHead(200);
            res.end(JSON.stringify({ success: true }));
            return;
          }

          if (event === "stop-examen") {
            console.log("[SocketServer] Broadcasting stop-examen to eleves");
            currentLaunchExamen = null;
            io.to("role:eleve").emit("stop-examen", {});
            res.writeHead(200);
            res.end(JSON.stringify({ success: true }));
            return;
          }

          if (event === "launch-lecon" && payload?.leconId) {
            console.log("[SocketServer] Broadcasting launch-lecon to eleves:", payload);
            currentLaunchLecon = payload;
            io.to("role:eleve").emit("launch-lecon", payload);
            res.writeHead(200);
            res.end(JSON.stringify({ success: true }));
            return;
          }

          if (event === "stop-lecon" && payload?.leconId) {
            console.log("[SocketServer] Broadcasting stop-lecon to eleves:", payload);
            if (currentLaunchLecon && currentLaunchLecon.leconId === payload.leconId) {
              currentLaunchLecon = null;
            }
            io.to("role:eleve").emit("stop-lecon", { leconId: payload.leconId });
            res.writeHead(200);
            res.end(JSON.stringify({ success: true }));
            return;
          }

          if (event === "submit-exercice-reponse" && payload?.exerciceId && payload?.eleveId) {
            console.log("[SocketServer] Broadcasting exercice-reponse-soumise to profs:", payload);
            io.to("role:prof").emit("exercice-reponse-soumise", { exerciceId: payload.exerciceId, eleveId: payload.eleveId, eleveName: payload.eleveName });
            res.writeHead(200);
            res.end(JSON.stringify({ success: true }));
            return;
          }

          res.writeHead(400);
          res.end(JSON.stringify({ error: "Invalid payload" }));
        } catch {
          res.writeHead(400);
          res.end(JSON.stringify({ error: "Invalid JSON" }));
        }
      });
    } else {
      res.writeHead(404);
      res.end(JSON.stringify({ error: "Not found" }));
    }
  });

  io.attach(httpServer);

  const PORT = process.env.WS_PORT || 3001;

  httpServer.on("error", (err: any) => {
    if (err.code === "EADDRINUSE") {
      console.error(`\n[Socket.io] Erreur: Le port ${PORT} est déjà utilisé par un autre processus.`);
      console.error(`[Socket.io] Exécutez "npm run clean-ports" pour libérer les ports 3000 et 3001.\n`);
      process.exit(1);
    } else {
      console.error("[Socket.io] Erreur serveur:", err);
    }
  });

  httpServer.listen(PORT, () => {
    console.log(`Socket.io server running on port ${PORT}`);
  });
}

startSocketServer();

