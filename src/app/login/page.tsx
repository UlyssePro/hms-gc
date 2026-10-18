"use client";

import "@/styles/glass-dark-theme.css";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "sonner";

type Role = "admin" | "prof" | "eleve";

interface Eleve {
  id: string;
  firstname: string;
  lastname: string;
  numero: string | null;
}

interface UserRef {
  username: string;
}

interface SessionRef {
  id: string;
  label: string;
  isCurrent: boolean;
}

export default function LoginPage() {
  const router = useRouter();
  const [role, setRole] = useState<Role>("admin");
  const [nom, setNom] = useState("");
  const [password, setPassword] = useState("");
  const [classe, setClasse] = useState("");
  const [eleveId, setEleveId] = useState("");
  const [eleves, setEleves] = useState<Eleve[]>([]);
  const [classes, setClasses] = useState<{ id: string; label: string }[]>([]);
  const [users, setUsers] = useState<UserRef[]>([]);
  const [sessions, setSessions] = useState<SessionRef[]>([]);
  const [sessionId, setSessionId] = useState("");

  const handleRoleChange = (newRole: Role) => {
    setRole(newRole);
    setNom("");
    setPassword("");
    setClasse("");
    setEleveId("");
    setEleves([]);
    setClasses([]);
  };

  const loadEleves = async () => {
    if (!classe) {
      setEleves([]);
      return;
    }
    try {
      const res = await fetch(
        `/api/eleves?classeId=${encodeURIComponent(classe)}`,
      );
      const data = await res.json();
      const formatted = (data || []).map((e: any) => ({
        id: e.id,
        firstname: e.firstname,
        lastname: e.lastname,
        numero: e.numero,
      }));
      setEleves(formatted);
      setEleveId("");
    } catch (e) {
      toast.error("Erreur lors du chargement des élèves");
    }
  };

  const loadUsers = async () => {
    if (role === "eleve") {
      setUsers([]);
      return;
    }
    try {
      const res = await fetch(
        `/api/auth/users?role=${encodeURIComponent(role === "admin" ? "Admin" : "Enseignant")}`,
      );
      const data = await res.json();
      setUsers(data || []);
      setNom("");
    } catch {
      toast.error("Erreur lors du chargement des utilisateurs");
    }
  };

  useEffect(() => {
    if (role === "eleve") {
      fetch("/api/classes")
        .then((res) => res.json())
        .then((data) => setClasses(data || []))
        .catch(() => toast.error("Erreur lors du chargement des classes"));
    } else {
      setClasses([]);
      loadUsers();
    }
  }, [role]);

  useEffect(() => {
    loadEleves();
  }, [classe]);

  useEffect(() => {
    fetch("/api/sessions")
      .then((res) => res.json())
      .then((data) => {
        const list: SessionRef[] = Array.isArray(data) ? data : [];
        setSessions(list);
        const current = list.find((s) => s.isCurrent);
        if (current) setSessionId(current.id);
      })
      .catch(() => toast.error("Erreur lors du chargement des sessions"));
  }, []);

  // Redirige vers l'espace approprié si une session est déjà valide.
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const res = await fetch("/api/auth/session", {
          credentials: "include",
        });
        if (!res.ok || !alive) return;
        const data = (await res.json().catch(() => ({}))) as {
          user?: { role?: string };
        };
        const userRole = data.user?.role;
        if (userRole === "eleve") router.push("/eleve");
        else if (userRole === "admin") router.push("/admin");
        else router.push("/enseignant");
      } catch {
        // ignore : reste sur la page de connexion
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  const handleSubmit = async (e: React.SubmitEvent) => {
    e.preventDefault();

    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          role === "eleve"
            ? { role, eleveId, sessionId }
            : { role, nom, password, sessionId },
        ),
      });

      const data = await response.json();

      if (!response.ok) {
        toast.error(data.error || "Erreur de connexion");
        return;
      }

      toast.success("Connexion réussie");

      if (data.user.role === "eleve") {
        router.push("/eleve");
      } else if (data.user.role === "admin") {
        router.push("/admin");
      } else {
        router.push("/enseignant");
      }
    } catch (error) {
      toast.error("Une erreur est survenue");
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,_var(--tw-gradient-stops))] from-[rgb(27_34_52)] via-[rgb(17_24_40)] to-[rgb(17_24_40)] -z-10" />

      <Card
        className="w-full max-w-md bg-[var(--surface-alt)] border-[var(--border-light)]"
        hover
      >
        <CardHeader>
          <CardTitle className="text-center">
            <div className="flex items-center justify-center gap-2 mb-2">
              <div className="h-9 w-9 rounded-xl flex items-center justify-center overflow-hidden">
                <Image
                  src="/uploads/logos/app-logo.png"
                  alt="Logo HMS"
                  width={36}
                  height={36}
                  className="h-full w-full object-cover"
                  priority
                />
              </div>
              <span className="text-xl">hms-gc</span>
            </div>
          </CardTitle>
        </CardHeader>

        <CardContent>
          <div className="flex gap-2 mb-6">
            <Button
              variant={role === "admin" ? "default" : "secondary"}
              size="sm"
              onClick={() => handleRoleChange("admin")}
              className="flex-1"
            >
              👑 Admin
            </Button>
            <Button
              variant={role === "prof" ? "default" : "secondary"}
              size="sm"
              onClick={() => handleRoleChange("prof")}
              className="flex-1"
            >
              👨‍🏫 Prof
            </Button>
            <Button
              variant={role === "eleve" ? "default" : "secondary"}
              size="sm"
              onClick={() => handleRoleChange("eleve")}
              className="flex-1"
            >
              🎒 Élève
            </Button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {role !== "eleve" && (
              <>
                {role === "prof" ? (
                  <div className="space-y-2">
                    <Label htmlFor="username">Nom d'utilisateur</Label>
                    <Select value={nom} onValueChange={setNom}>
                      <SelectTrigger id="username">
                        <SelectValue placeholder="Sélectionner un utilisateur" />
                      </SelectTrigger>
                      <SelectContent>
                        {users.map((u) => (
                          <SelectItem key={u.username} value={u.username}>
                            {u.username}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <Label htmlFor="username">Nom d'utilisateur</Label>
                    <Input
                      id="username"
                      type="text"
                      placeholder="Votre nom..."
                      value={nom}
                      onChange={(e) => setNom(e.target.value)}
                      required
                    />
                  </div>
                )}
                <div className="space-y-2">
                  <Label htmlFor="password">Mot de passe</Label>
                  <Input
                    id="password"
                    type="password"
                    placeholder="Votre mot de passe..."
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                  />
                </div>
              </>
            )}

            {role === "eleve" && (
              <>
                <div className="space-y-2">
                  <Label htmlFor="eleve-classe">Classe</Label>
                  <Select value={classe} onValueChange={setClasse}>
                    <SelectTrigger id="eleve-classe">
                      <SelectValue placeholder="-- Choisir la classe --" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="">-- Choisir la classe --</SelectItem>
                      {classes.map((c) => (
                        <SelectItem key={c.id} value={c.id}>
                          {c.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                {classe && (
                  <div className="space-y-2">
                    <Label htmlFor="eleve-nom">Nom</Label>
                    <Select value={eleveId} onValueChange={setEleveId}>
                      <SelectTrigger id="eleve-nom">
                        <SelectValue placeholder="-- Choisir un élève --" />
                      </SelectTrigger>
                      <SelectContent>
                        {eleves.map((e) => (
                          <SelectItem key={e.id} value={e.id}>
                            {e.firstname} {e.lastname}{" "}
                            <span className="text-[rgb(156_163_175)]">
                              (N° {e.numero || "?"})
                            </span>
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <p className="text-xs text-[rgb(156_163_175)]">
                      Pas de mot de passe — sélectionnez simplement votre nom
                    </p>
                  </div>
                )}
              </>
            )}

            <div className="space-y-2">
              <Label htmlFor="session">Session</Label>
              <Select value={sessionId} onValueChange={setSessionId}>
                <SelectTrigger id="session">
                  <SelectValue placeholder="-- Choisir la session --" />
                </SelectTrigger>
                <SelectContent>
                  {sessions.map((s) => (
                    <SelectItem key={s.id} value={s.id}>
                      {s.label}
                      {s.isCurrent ? (
                        <span className="ml-2 text-xs text-[rgb(156_163_175)]">
                          (en cours)
                        </span>
                      ) : null}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <Button
              type="submit"
              className={`w-full ${
                role === "admin"
                  ? "bg-[rgb(255_77_77)] text-white hover:bg-[rgb(240_70_70)]"
                  : role === "prof"
                    ? "bg-[rgb(108_230_241)] text-[rgb(17_24_40)] hover:bg-[rgb(94_217_229)]"
                    : "bg-[rgb(168_85_247)] text-white hover:bg-[rgb(150_75_230)]"
              }`}
              disabled={
                !sessionId || (role === "eleve" && (!classe || !eleveId))
              }
            >
              Se connecter (
              {role === "admin" ? "Admin" : role === "prof" ? "Prof" : "Élève"})
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
