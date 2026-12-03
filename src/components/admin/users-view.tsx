"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { UserPlus } from "lucide-react";

import { AddButton } from "@/components/ui/add-button";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { VoiceInput } from "@/components/ui/voice-input";
import { Label } from "@/components/ui/label";
import { RowActions } from "@/components/ui/row-actions";
import { SearchInput } from "@/components/ui/search-input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { showConfirmToast } from "@/lib/toast.actions";

const ALL = "__all__";
const NONE = "__none__";
const MAX_PHOTO = 5 * 1024 * 1024;

type User = {
  id: string;
  email: string;
  name: string;
  role: string;
  photo: string;
  genre: string | null;
  status: string;
  createdAt: string;
};

type UserForm = {
  name: string;
  email: string;
  password: string;
  role: string;
  status: string;
};

type EnseignantOption = {
  id: string;
  nom: string;
  prenom: string;
  contact: string | null;
  photo: string | null;
  genre: string | null;
};

type EleveOption = {
  id: string;
  firstname: string;
  lastname: string;
  numero: string | null;
  contact: string | null;
  photo: string | null;
  genre: { gen: string } | null;
  classe: { id: string; label: string } | null;
};

const EMPTY_FORM: UserForm = {
  name: "",
  email: "",
  password: "",
  role: "eleve",
  status: "ACTIVE",
};

const ROLE_LABELS: Record<string, string> = {
  admin: "Administrateur",
  prof: "Enseignant",
  eleve: "Élève",
};

const STATUS_LABELS: Record<string, string> = {
  ACTIVE: "Actif",
  INACTIVE: "Inactif",
  SUSPENDED: "Suspendu",
};

class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

async function api<T>(url: string, method: string, body?: unknown): Promise<T> {
  const response = await fetch(url, {
    method,
    headers: body ? { "Content-Type": "application/json" } : undefined,
    credentials: "include",
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new ApiError(
      (data as { error?: string }).error ?? `Erreur ${response.status}`,
      response.status,
    );
  }
  return data as T;
}

function roleVariant(role: string): "default" | "onpeace" | "secondary" {
  if (role === "admin") return "onpeace";
  if (role === "prof") return "default";
  return "secondary";
}

function statusVariant(status: string): "success" | "warning" | "destructive" {
  if (status === "ACTIVE") return "success";
  if (status === "SUSPENDED") return "destructive";
  return "warning";
}

function userPhotoSrc(photo: string | null | undefined): string | null {
  if (!photo) return null;
  return photo.startsWith("/") ? photo : `/uploads/users/${photo}`;
}

function resolveUserPhoto(user: User, eleves: EleveOption[]): string | null {
  const direct = userPhotoSrc(user.photo);
  if (direct) return direct;
  if (user.role === "eleve") {
    const eleve = eleves.find(
      (e) => `eleve.${e.id}@hms-gc.local` === user.email,
    );
    if (eleve?.photo) return eleve.photo;
  }
  return null;
}

function userPhotoWithGenderFallback(
  user: User,
  eleves: EleveOption[],
): string {
  const direct = userPhotoSrc(user.photo);
  if (direct) return direct;

  if (user.role === "eleve") {
    const eleve = eleves.find(
      (e) => `eleve.${e.id}@hms-gc.local` === user.email,
    );
    if (eleve?.photo) return eleve.photo;

    const genre = user.genre || eleve?.genre?.gen;
    if (genre === "f" || genre === "F")
      return "/uploads/users/default-eleve-f.png";
    if (genre === "m" || genre === "M")
      return "/uploads/users/default-eleve-g.png";
    return "/uploads/users/default-eleve.png";
  }

  if (user.role === "prof") {
    const genre = user.genre;
    if (genre === "f" || genre === "F")
      return "/uploads/users/default-prof-f.png";
    if (genre === "m" || genre === "M")
      return "/uploads/users/default-prof-m.png";
  }

  return defaultForRoleGenre(user.role, user.genre);
}

function defaultForRoleGenre(role: string, genre: string | null): string {
  if (role === "admin") {
    if (genre === "f") return "/uploads/users/default-admin-f.png";
    if (genre === "m") return "/uploads/users/default-admin-m.png";
  }
  if (role === "prof") {
    if (genre === "f") return "/uploads/users/default-prof-f.png";
    if (genre === "m") return "/uploads/users/default-prof-m.png";
  }
  if (role === "eleve") {
    if (genre === "f") return "/uploads/eleves/default-eleve-f.png";
    if (genre === "m") return "/uploads/eleves/default-eleve-g.png";
  }
  return "/uploads/users/default-user.png";
}

function modalPreviewSrc(
  role: string,
  genre: string | null,
  photoUrl: string | null,
  eleves: EleveOption[],
  userEmail?: string | null,
): string {
  const direct = userPhotoSrc(photoUrl);
  if (direct) return direct;

  if (role === "eleve") {
    const eleve = eleves.find(
      (e) => `eleve.${e.id}@hms-gc.local` === userEmail,
    );
    if (eleve?.photo) return eleve.photo;

    if (genre === "f") return "/uploads/users/default-eleve-f.png";
    if (genre === "m") return "/uploads/users/default-eleve-g.png";
    return "/uploads/users/default-eleve.png";
  }

  if (role === "prof") {
    if (genre === "f") return "/uploads/users/default-prof-f.png";
    if (genre === "m") return "/uploads/users/default-prof-m.png";
  }

  return "/uploads/users/default-prof.png";
}

// Le genre sert uniquement à choisir le badge par défaut dans la modale.
function badgeForGenre(genre: string | null): string {
  if (genre === "f") return "/uploads/users/default-badge-f.png";
  if (genre === "m") return "/uploads/users/default-badge-m.png";
  return "/uploads/users/default-prof.png";
}

function UserCard({
  user,
  eleves,
  onEdit,
  onDelete,
}: {
  user: User;
  eleves: EleveOption[];
  onEdit: () => void;
  onDelete: () => void;
}) {
  const eleve = eleves.find((e) => `eleve.${e.id}@hms-gc.local` === user.email);
  const eleveNumero = user.role === "eleve" ? eleve?.numero : null;
  const eleveClasse = user.role === "eleve" ? eleve?.classe?.label : null;

  return (
    <div className="group relative overflow-hidden rounded-2xl border border-slate-800 bg-slate-900/70 p-4 transition hover:border-slate-700 hover:bg-slate-900">
      <div className="absolute right-3 top-3 opacity-0 transition group-hover:opacity-100">
        <RowActions
          actions={[
            { label: "Modifier", onClick: onEdit },
            { label: "Supprimer", onClick: onDelete, destructive: true },
          ]}
        />
      </div>

      <div className="flex items-start gap-3 pr-8">
        <img
          src={userPhotoWithGenderFallback(user, eleves)}
          alt=""
          className="h-14 w-14 shrink-0 rounded-xl border border-slate-700 bg-slate-800 object-cover"
        />
        <div className="min-w-0">
          <h3 className="truncate text-base font-semibold text-white">
            {user.name}
          </h3>
          <p className="truncate text-xs text-slate-400">{user.email}</p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            <Badge variant={roleVariant(user.role)}>
              {ROLE_LABELS[user.role] ?? user.role}
            </Badge>
            {eleveClasse && <Badge variant="default">{eleveClasse}</Badge>}
            {eleveNumero && <Badge variant="outline">N° {eleveNumero}</Badge>}
            <Badge variant={statusVariant(user.status)}>
              {STATUS_LABELS[user.status] ?? user.status}
            </Badge>
          </div>
        </div>
      </div>
    </div>
  );
}

export function UsersView() {
  const [users, setUsers] = useState<User[]>([]);
  const [enseignants, setEnseignants] = useState<EnseignantOption[]>([]);
  const [eleves, setEleves] = useState<EleveOption[]>([]);
  const [query, setQuery] = useState("");
  const [roleFilter, setRoleFilter] = useState(ALL);
  const [statusFilter, setStatusFilter] = useState(ALL);
  const [loading, setLoading] = useState(true);
  const [dialog, setDialog] = useState<User | null | undefined>(undefined);
  const [form, setForm] = useState<UserForm>(EMPTY_FORM);
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [genre, setGenre] = useState(NONE);
  const [selectedProfileKey, setSelectedProfileKey] = useState(NONE);
  const fileRef = useRef<HTMLInputElement>(null);
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState<{ message: string; status: number } | null>(null);

  const load = useCallback(async () => {
    setLoadError(null);
    try {
      const [userList, enseignantList, eleveList] = await Promise.all([
        api<User[]>("/api/users", "GET"),
        api<EnseignantOption[]>("/api/enseignants", "GET"),
        api<EleveOption[]>("/api/eleves", "GET"),
      ]);
      setUsers(userList);
      setEnseignants(enseignantList);
      setEleves(eleveList);
    } catch (error) {
      const msg = (error as Error).message;
      const status = error instanceof ApiError ? error.status : 0;
      setLoadError({ message: msg, status });
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return users.filter((user) => {
      const matchesQuery =
        !q || `${user.name} ${user.email}`.toLowerCase().includes(q);
      const matchesRole = roleFilter === ALL || user.role === roleFilter;
      const matchesStatus =
        statusFilter === ALL || user.status === statusFilter;
      return matchesQuery && matchesRole && matchesStatus;
    });
  }, [query, roleFilter, statusFilter, users]);

  function openCreate() {
    setForm(EMPTY_FORM);
    setPhotoUrl(null);
    setFile(null);
    setPreview(null);
    setGenre(NONE);
    setSelectedProfileKey(NONE);
    setDialog(null);
  }

  function openEdit(user: User) {
    setForm({
      name: user.name,
      email: user.email,
      password: "",
      role: user.role,
      status: user.status,
    });
    setPhotoUrl(user.photo || null);
    setFile(null);
    setPreview(null);
    setGenre(user.genre ?? NONE);
    setSelectedProfileKey(NONE);
    setDialog(user);
  }

  function pickPhoto(selected: File | null) {
    if (!selected) return;
    if (!selected.type.startsWith("image/")) {
      toast.error("Le fichier doit être une image.");
      return;
    }
    if (selected.size > MAX_PHOTO) {
      toast.error("Image trop volumineuse (max 5 Mo).");
      return;
    }
    setFile(selected);
    setPreview(URL.createObjectURL(selected));
  }

  function clearPhoto() {
    setFile(null);
    setPreview(null);
    setPhotoUrl(null);
    if (fileRef.current) fileRef.current.value = "";
  }

  useEffect(() => {
    return () => {
      if (preview) URL.revokeObjectURL(preview);
    };
  }, [preview]);

  function selectProfile(key: string) {
    setSelectedProfileKey(key);
    if (key === NONE) {
      setPhotoUrl(null);
      setFile(null);
      setPreview(null);
      if (fileRef.current) fileRef.current.value = "";
      return;
    }

    if (key.startsWith("prof:")) {
      const teacher = enseignants.find((item) => item.id === key.slice(5));
      if (!teacher) return;
      const contactEmail =
        teacher.contact && teacher.contact.includes("@")
          ? teacher.contact.trim().toLowerCase()
          : "";
      setForm((current) => ({
        ...current,
        name: `${teacher.prenom} ${teacher.nom}`.trim(),
        email: current.email || contactEmail,
        password: "",
        role: "prof",
      }));
      setGenre(teacher.genre ?? NONE);
      setPhotoUrl(teacher.photo || null);
    } else if (key.startsWith("eleve:")) {
      const eleve = eleves.find((item) => item.id === key.slice(6));
      if (!eleve) return;
      const contactEmail =
        eleve.contact && eleve.contact.includes("@")
          ? eleve.contact.trim().toLowerCase()
          : "";
      setForm((current) => ({
        ...current,
        name: `${eleve.firstname} ${eleve.lastname}`.trim(),
        email:
          current.email || contactEmail || `eleve.${eleve.id}@hms-gc.local`,
        password: eleve.numero ?? "",
        role: "eleve",
      }));
      setGenre(
        eleve.genre?.gen === "F" ? "f" : eleve.genre?.gen === "M" ? "m" : NONE,
      );
      setPhotoUrl(eleve.photo || null);
    }
    setFile(null);
    setPreview(null);
    if (fileRef.current) fileRef.current.value = "";
  }

  async function save() {
    if (
      !form.name.trim() ||
      !form.email.trim() ||
      (!dialog && !form.password)
    ) {
      toast.error(
        "Le nom, l'e-mail et le mot de passe sont requis à la création.",
      );
      return;
    }
    if (genre === NONE) {
      toast.error("Veuillez sélectionner le genre (féminin ou masculin).");
      return;
    }
    setSaving(true);
    try {
      let photo = photoUrl;
      if (file) {
        const formData = new FormData();
        formData.append("file", file);
        const upload = await fetch("/api/upload/user", {
          method: "POST",
          body: formData,
          credentials: "include",
        });
        const uploadData = await upload.json().catch(() => ({}));
        if (!upload.ok) {
          throw new Error(
            (uploadData as { error?: string }).error ??
              "Échec de l'upload de la photo.",
          );
        }
        photo = (uploadData as { url: string }).url;
      }
      const payload = {
        ...form,
        photo: photo ?? "",
        genre: genre === NONE ? null : genre,
        ...(dialog && !form.password ? { password: undefined } : {}),
      };
      if (dialog) {
        await api(`/api/users/${dialog.id}`, "PATCH", payload);
      } else {
        await api("/api/users", "POST", payload);
      }
      toast.success(dialog ? "Utilisateur modifié." : "Utilisateur créé.");
      setDialog(undefined);
      await load();
    } catch (error) {
      toast.error((error as Error).message);
    } finally {
      setSaving(false);
    }
  }

  async function remove(user: User) {
    const confirmed = await showConfirmToast({
      title: `Supprimer « ${user.name} » ?`,
      description: "Ses sessions de connexion seront également invalidées.",
      confirmLabel: "Supprimer",
      destructive: true,
    });
    if (!confirmed) return;
    try {
      await api(`/api/users/${user.id}`, "DELETE");
      toast.success("Utilisateur supprimé.");
      await load();
    } catch (error) {
      toast.error((error as Error).message);
    }
  }

  return (
    <div className="animate-fadeIn">
      <div className="rounded-2xl border border-[#1e293b] bg-[#111827]/70 p-4 mb-3">
        {/* Ligne titre */}
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center text-xs gap-2">
            <div className="text-white font-medium">Utilisateurs</div>
            <div className="text-slate-500">|</div>
            <div className="text-slate-400">{filtered.length} élément(s)</div>
          </div>
          <AddButton onClick={openCreate}>
            <UserPlus className="h-4 w-4 mr-1.5" />
            Nouvel utilisateur
          </AddButton>
        </div>
        {/* Ligne filtres */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <SearchInput
            value={query}
            onValueChange={setQuery}
            placeholder="Rechercher..."
            className="flex-1 min-w-[160px]"
          />
          <div className="flex flex-wrap items-center gap-2">
            <Select value={roleFilter} onValueChange={setRoleFilter}>
              <SelectTrigger className="w-40">
                <SelectValue placeholder="Tous les rôles" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>Tous les rôles</SelectItem>
                <SelectItem value="admin">Administrateurs</SelectItem>
                <SelectItem value="prof">Enseignants</SelectItem>
                <SelectItem value="eleve">Élèves</SelectItem>
              </SelectContent>
            </Select>
            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger className="w-36">
                <SelectValue placeholder="Tous les statuts" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>Tous les statuts</SelectItem>
                <SelectItem value="ACTIVE">Actifs</SelectItem>
                <SelectItem value="INACTIVE">Inactifs</SelectItem>
                <SelectItem value="SUSPENDED">Suspendus</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
      </div>

      <div className="space-y-4 animate-fadeIn mt-2 rounded-2xl border border-[#1e293b] bg-[#111827]/40 p-2 overflow-y-auto">
        <div className="h-[calc(100vh-13.5rem)] flex-col">
          {loading ? (
            <LoadingSpinner
              className="min-h-[40vh]"
              label="Chargement des utilisateurs…"
            />
          ) : loadError ? (
            <div className="flex flex-col items-center justify-center h-64 gap-3 text-center px-6">
              <div className="text-3xl">
                {loadError.status === 403 ? "🔒" : loadError.status >= 500 ? "⚠️" : "❌"}
              </div>
              <p className="font-semibold text-slate-200">
                {loadError.status === 403
                  ? "Accès refusé"
                  : loadError.status >= 500
                  ? "Erreur serveur"
                  : "Impossible de charger les utilisateurs"}
              </p>
              <p className="text-sm text-slate-400 max-w-sm">
                {loadError.status === 403
                  ? "Votre session a peut-être expiré ou vous n'êtes pas connecté en tant qu'administrateur."
                  : loadError.message}
              </p>
              <button
                type="button"
                onClick={() => void load()}
                className="mt-2 rounded-xl border border-[#1e293b] px-4 py-2 text-sm text-slate-300 hover:border-[#0072CE] hover:text-white transition-colors"
              >
                Réessayer
              </button>
            </div>
          ) : filtered.length === 0 ? (
            <div className="flex items-center justify-center h-64 text-slate-400">
              Aucun utilisateur trouvé.
            </div>
          ) : (
            <div className="h-full overflow-y-auto custom-scrollbar-hide">
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {filtered.map((user) => (
                  <UserCard
                    key={user.id}
                    user={user}
                    eleves={eleves}
                    onEdit={() => openEdit(user)}
                    onDelete={() => void remove(user)}
                  />
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {dialog !== undefined && (
        <Dialog
          open
          onOpenChange={(open) => !open && !saving && setDialog(undefined)}
        >
          <DialogContent>
            <DialogHeader>
              <DialogTitle>
                {dialog ? "Modifier l'utilisateur" : "Nouvel utilisateur"}
              </DialogTitle>
              <DialogDescription>
                Gérez l'identité et les accès de ce compte.
              </DialogDescription>
            </DialogHeader>
            <div className="max-h-[65vh] space-y-4 overflow-y-auto pr-1">
              {!dialog && (
                <div className="space-y-1.5">
                  <Label>Profil enregistré</Label>
                  <Select
                    value={selectedProfileKey}
                    onValueChange={selectProfile}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Sélectionner un enseignant ou un élève…" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={NONE}>Aucun profil</SelectItem>
                      {enseignants.length > 0 && (
                        <SelectItem
                          value="__group_prof"
                          disabled
                          className="text-xs font-semibold text-slate-500"
                        >
                          Enseignants
                        </SelectItem>
                      )}
                      {enseignants.map((enseignant) => (
                        <SelectItem
                          key={`prof:${enseignant.id}`}
                          value={`prof:${enseignant.id}`}
                        >
                          {enseignant.prenom} {enseignant.nom}
                        </SelectItem>
                      ))}
                      {eleves.length > 0 && (
                        <SelectItem
                          value="__group_eleve"
                          disabled
                          className="text-xs font-semibold text-slate-500"
                        >
                          Élèves
                        </SelectItem>
                      )}
                      {eleves.map((eleve) => (
                        <SelectItem
                          key={`eleve:${eleve.id}`}
                          value={`eleve:${eleve.id}`}
                        >
                          {eleve.firstname} {eleve.lastname}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <p className="text-[11px] text-slate-500">
                    La sélection récupère automatiquement le nom, la photo, le
                    genre et le rôle correspondant.
                  </p>
                </div>
              )}
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="user-name">Nom affiché</Label>
                  <VoiceInput
                    spell="texte"
                    id="user-name"
                    value={form.name}
                    onValueChange={(v) => setForm({ ...form, name: v })}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="user-email">E-mail</Label>
                  <VoiceInput
                    id="user-email"
                    type="email"
                    value={form.email}
                    onValueChange={(v) => setForm({ ...form, email: v })}
                  />
                </div>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="user-password">
                  {dialog
                    ? "Nouveau mot de passe (facultatif)"
                    : "Mot de passe"}
                </Label>
                <Input
                  id="user-password"
                  type="password"
                  value={form.password}
                  onChange={(e) =>
                    setForm({ ...form, password: e.target.value })
                  }
                />
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label>Rôle</Label>
                  <Select
                    value={form.role}
                    onValueChange={(role) => setForm({ ...form, role })}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="admin">Administrateur</SelectItem>
                      <SelectItem value="prof">Enseignant</SelectItem>
                      <SelectItem value="eleve">Élève</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label>Statut</Label>
                  <Select
                    value={form.status}
                    onValueChange={(status) => setForm({ ...form, status })}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="ACTIVE">Actif</SelectItem>
                      <SelectItem value="INACTIVE">Inactif</SelectItem>
                      <SelectItem value="SUSPENDED">Suspendu</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <div className="flex items-start gap-4">
                <img
                  src={
                    preview ??
                    (dialog
                      ? dialog.photo && dialog.role === form.role
                        ? (userPhotoSrc(dialog.photo) ??
                          defaultForRoleGenre(
                            form.role,
                            genre === NONE ? null : genre,
                          ))
                        : defaultForRoleGenre(
                            form.role,
                            genre === NONE ? null : genre,
                          )
                      : (photoUrl ??
                        defaultForRoleGenre(
                          form.role,
                          genre === NONE ? null : genre,
                        )))
                  }
                  alt="Aperçu"
                  className="h-20 w-20 shrink-0 rounded-xl border border-slate-700 bg-slate-800 object-cover"
                  onError={(e) => {
                    const target = e.target as HTMLImageElement;
                    const fallbackGenre = genre === NONE ? null : genre;
                    target.src = defaultForRoleGenre(
                      dialog ? form.role : form.role,
                      fallbackGenre,
                    );
                  }}
                />
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(event) =>
                    pickPhoto(event.target.files?.[0] ?? null)
                  }
                />
                <div className="flex flex-1 flex-wrap items-end gap-3">
                  <div className="space-y-1.5">
                    <Label>Photo</Label>
                    <div className="flex gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => fileRef.current?.click()}
                      >
                        {file || photoUrl ? "Changer" : "Choisir un fichier"}
                      </Button>
                      {(file || photoUrl) && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={clearPhoto}
                        >
                          Retirer
                        </Button>
                      )}
                    </div>
                  </div>
                  <div className="w-40 space-y-1.5">
                    <Label>
                      Genre<span className="ml-0.5 text-red-400">*</span>
                    </Label>
                    <Select value={genre} onValueChange={setGenre}>
                      <SelectTrigger>
                        <SelectValue placeholder="Sélectionner…" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="f">Féminin</SelectItem>
                        <SelectItem value="m">Masculin</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              </div>
              <p className="text-[11px] text-slate-500">
                PNG, JPG, WEBP ou GIF · 5 Mo max. Le genre choisit le badge par
                défaut (non enregistré en base).
              </p>
            </div>
            <DialogFooter>
              <button
                type="button"
                className="rounded-xl border border-[#1e293b] px-4 py-2 text-sm"
                onClick={() => setDialog(undefined)}
                disabled={saving}
              >
                Annuler
              </button>
              <button
                type="button"
                className="rounded-xl bg-[#0072CE] px-4 py-2 text-sm text-white"
                onClick={() => void save()}
                disabled={saving}
              >
                {saving ? "Enregistrement…" : "Enregistrer"}
              </button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}
