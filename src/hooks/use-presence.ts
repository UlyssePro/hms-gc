"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { io, Socket } from "socket.io-client";

export type OnlineUser = {
  userId: string;
  userName: string;
  userRole?: string;
  userPhoto?: string | null;
  userGenre?: string | null;
  userNumero?: string | null;
  userClasseLabel?: string | null;
  userMatiere?: string | null;
};

type PresenceState = {
  connected: boolean;
  onlineUsers: OnlineUser[];
  socket: Socket | null;
};

const SOCKET_URL =
  typeof window !== "undefined"
    ? `${window.location.protocol}//${window.location.hostname}:3001`
    : process.env.NEXT_PUBLIC_SOCKET_URL || "http://localhost:3001";

export function usePresence(user: {
  id: string;
  name: string;
  role: string;
  photo?: string | null;
  genre?: string | null;
  numero?: string | null;
  classeLabel?: string | null;
  matiere?: string | null;
  eleveId?: string | null;
  classeId?: string | null;
}): PresenceState {
  const [connected, setConnected] = useState(false);
  const [onlineUsers, setOnlineUsers] = useState<OnlineUser[]>([]);
  const socketRef = useRef<Socket | null>(null);
  const mountedRef = useRef(true);
  const userRef = useRef(user);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    userRef.current = user;
  }, [user]);

  useEffect(() => {
    const socket = io(SOCKET_URL, {
      transports: ["websocket"],
    });
    socketRef.current = socket;

    socket.on("connect", () => {
      if (!mountedRef.current) return;
      setConnected(true);
      const { id, name, role, photo, genre, numero, classeLabel, matiere, eleveId, classeId } = userRef.current;
      socket.emit("identify", {
        userId: id,
        userName: name,
        userRole: role ?? null,
        userPhoto: photo ?? null,
        userGenre: genre ?? null,
        userNumero: numero ?? null,
        userClasseLabel: classeLabel ?? null,
        userMatiere: matiere ?? null,
        eleveId: eleveId ?? null,
        classeId: classeId ?? null,
      });
    });

    socket.on("disconnect", () => {
      if (!mountedRef.current) return;
      setConnected(false);
    });

    socket.on("connect_error", () => {
      if (!mountedRef.current) return;
      setConnected(false);
    });

    socket.on("users-updated", (users: OnlineUser[]) => {
      if (!mountedRef.current) return;
      setOnlineUsers(users);
    });

    return () => {
      socket.disconnect();
      socketRef.current = null;
    };
  }, []);

  return useMemo(
    () => ({
      connected,
      onlineUsers,
      socket: socketRef.current,
    }),
    [connected, onlineUsers],
  );
}
