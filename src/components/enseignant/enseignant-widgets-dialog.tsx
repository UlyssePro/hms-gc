"use client";

import { useEffect, useRef, useState } from "react";
import {
  Calculator,
  Image as ImageIcon,
  RotateCcw,
  RotateCw,
  CalendarDays,
  LayoutGrid,
  Upload,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";

type WidgetTab = "periodes" | "calculatrice" | "photo";

type Periode = {
  id: string;
  nom: string;
  code: string;
  debut: string;
  fin: string;
  ordre: number;
};

type CalendarResponse = {
  periodes?: Periode[];
  error?: string;
};

const TABS: {
  id: WidgetTab;
  label: string;
  icon: typeof CalendarDays;
  iconClass: string;
}[] = [
  {
    id: "periodes",
    label: "Périodes",
    icon: CalendarDays,
    iconClass: "text-amber-400",
  },
  {
    id: "calculatrice",
    label: "Calculatrice",
    icon: Calculator,
    iconClass: "text-emerald-400",
  },
  {
    id: "photo",
    label: "Photo",
    icon: ImageIcon,
    iconClass: "text-fuchsia-400",
  },
];

export function EnseignantWidgetsDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [activeTab, setActiveTab] = useState<WidgetTab>("periodes");
  const [periodes, setPeriodes] = useState<Periode[]>([]);
  const [periodesChargees, setPeriodesChargees] = useState(false);
  const [chargementPeriodes, setChargementPeriodes] = useState(false);
  const [erreurPeriodes, setErreurPeriodes] = useState("");

  useEffect(() => {
    if (!open || activeTab !== "periodes" || periodesChargees) return;
    let active = true;
    setChargementPeriodes(true);
    setErreurPeriodes("");

    fetch("/api/enseignant/calendrier", { credentials: "include" })
      .then(async (response) => {
        const data = (await response.json()) as CalendarResponse;
        if (!response.ok) {
          throw new Error(data.error ?? "Impossible de charger les périodes.");
        }
        return data;
      })
      .then((data) => {
        if (!active) return;
        setPeriodes(
          [...(data.periodes ?? [])].sort((a, b) => a.ordre - b.ordre),
        );
        setPeriodesChargees(true);
      })
      .catch((error: unknown) => {
        if (!active) return;
        setErreurPeriodes(
          error instanceof Error
            ? error.message
            : "Impossible de charger les périodes.",
        );
      })
      .finally(() => {
        if (active) setChargementPeriodes(false);
      });

    return () => {
      active = false;
    };
  }, [activeTab, open, periodesChargees]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <LayoutGrid className="h-5 w-5 text-[#a855f7]" aria-hidden="true" />
            <span>Widgets</span>
          </DialogTitle>
        </DialogHeader>

        <div
          className="flex flex-wrap gap-2 border-b border-[#1e293b] pb-3"
          role="tablist"
          aria-label="Outils"
        >
          {TABS.map(({ id, label, icon: Icon, iconClass }) => (
            <button
              key={id}
              id={`widget-tab-${id}`}
              type="button"
              role="tab"
              aria-selected={activeTab === id}
              aria-controls={`widget-panel-${id}`}
              onClick={() => setActiveTab(id)}
              className={`inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm transition-colors ${
                activeTab === id
                  ? "bg-[#0072CE] text-white"
                  : "text-[#cbd5e1] hover:bg-[#1e293b]"
              }`}
            >
              <Icon
                className={`h-4 w-4 ${iconClass}`}
                aria-hidden="true"
              />
              {label}
            </button>
          ))}
        </div>

        <div
          id={`widget-panel-${activeTab}`}
          role="tabpanel"
          aria-labelledby={`widget-tab-${activeTab}`}
          className="min-h-72"
        >
          {activeTab === "periodes" && (
            <section className="space-y-4">
              <h2 className="text-base font-semibold text-[#f9f6f9]">
                Dates des périodes scolaires
              </h2>
              {chargementPeriodes && (
                <p className="text-sm text-[#94a3b8]" role="status">
                  Chargement des périodes…
                </p>
              )}
              {erreurPeriodes && (
                <p className="text-sm text-red-400" role="alert">
                  {erreurPeriodes}
                </p>
              )}
              {!chargementPeriodes &&
                !erreurPeriodes &&
                periodes.length === 0 && (
                  <p className="text-sm text-[#94a3b8]">
                    Aucune période n’est configurée pour l’année scolaire
                    courante.
                  </p>
                )}
              <div className="grid gap-3 sm:grid-cols-2">
                {periodes.slice(0, 5).map((periode, index) => (
                  <article
                    key={periode.id}
                    className="rounded-xl border border-[#1e293b] bg-[#0f172a] p-4"
                  >
                    <h3 className="font-medium text-[#f9f6f9]">
                      {periode.nom || `Période ${index + 1}`}
                    </h3>
                    <p className="mt-2 text-sm text-[#cbd5e1]">
                      {new Intl.DateTimeFormat("fr-FR", {
                        day: "numeric",
                        month: "long",
                        year: "numeric",
                      }).format(new Date(`${periode.debut}T00:00:00`))}
                      {" – "}
                      {new Intl.DateTimeFormat("fr-FR", {
                        day: "numeric",
                        month: "long",
                        year: "numeric",
                      }).format(new Date(`${periode.fin}T00:00:00`))}
                    </p>
                  </article>
                ))}
              </div>
            </section>
          )}

          {activeTab === "calculatrice" && <Calculatrice />}
          {activeTab === "photo" && <PhotoEditor />}
        </div>
      </DialogContent>
    </Dialog>
  );
}

type Operation = "+" | "-" | "×" | "÷";

function Calculatrice() {
  const [affichage, setAffichage] = useState("0");
  const [accumulateur, setAccumulateur] = useState<number | null>(null);
  const [operation, setOperation] = useState<Operation | null>(null);
  const [remplacerAffichage, setRemplacerAffichage] = useState(false);

  const calculer = (a: number, b: number, op: Operation) => {
    if (op === "+") return a + b;
    if (op === "-") return a - b;
    if (op === "×") return a * b;
    return b === 0 ? null : a / b;
  };

  const afficherResultat = (valeur: number | null) => {
    if (valeur === null || !Number.isFinite(valeur)) {
      setAffichage("Erreur");
      setAccumulateur(null);
      setOperation(null);
      setRemplacerAffichage(true);
      return;
    }
    setAffichage(String(Number(valeur.toPrecision(10))).replace(".", ","));
  };

  const saisir = (caractere: string) => {
    if (affichage === "Erreur") setAffichage("0");
    const courant = affichage === "Erreur" ? "0" : affichage;
    if (caractere === "," && !remplacerAffichage && courant.includes(",")) return;
    setAffichage(
      remplacerAffichage
        ? caractere === "," ? "0," : caractere
        : courant === "0" && caractere !== ","
          ? caractere
          : `${courant}${caractere}`,
    );
    setRemplacerAffichage(false);
  };

  const choisirOperation = (nextOperation: Operation) => {
    const courant = Number(affichage.replace(",", "."));
    if (accumulateur !== null && operation && !remplacerAffichage) {
      const resultat = calculer(accumulateur, courant, operation);
      afficherResultat(resultat);
      setAccumulateur(resultat);
    } else {
      setAccumulateur(courant);
    }
    setOperation(nextOperation);
    setRemplacerAffichage(true);
  };

  const egal = () => {
    if (accumulateur === null || !operation) return;
    const resultat = calculer(
      accumulateur,
      Number(affichage.replace(",", ".")),
      operation,
    );
    afficherResultat(resultat);
    setAccumulateur(resultat);
    setOperation(null);
    setRemplacerAffichage(true);
  };

  const effacer = () => {
    setAffichage("0");
    setAccumulateur(null);
    setOperation(null);
    setRemplacerAffichage(false);
  };

  const changerSigne = () => {
    const valeur = Number(affichage.replace(",", "."));
    if (!Number.isFinite(valeur)) return;
    setAffichage(String(-valeur).replace(".", ","));
  };

  const convertirEnPourcentage = () => {
    const valeur = Number(affichage.replace(",", "."));
    if (!Number.isFinite(valeur)) return;
    setAffichage(String(valeur / 100).replace(".", ","));
  };

  const boutons: {
    key: string;
    label: string;
    action: () => void;
    style: string;
    wide?: boolean;
  }[] = [
    { key: "clear", label: "C", action: effacer, style: "bg-[#334155]" },
    { key: "sign", label: "±", action: changerSigne, style: "bg-[#334155]" },
    {
      key: "percent",
      label: "%",
      action: convertirEnPourcentage,
      style: "bg-[#334155]",
    },
    {
      key: "divide",
      label: "÷",
      action: () => choisirOperation("÷"),
      style: "bg-[#0072CE]",
    },
    ...(["7", "8", "9"] as const).map((label) => ({
      key: label,
      label,
      action: () => saisir(label),
      style: "bg-[#1e293b]",
    })),
    {
      key: "multiply",
      label: "×",
      action: () => choisirOperation("×"),
      style: "bg-[#0072CE]",
    },
    ...(["4", "5", "6"] as const).map((label) => ({
      key: label,
      label,
      action: () => saisir(label),
      style: "bg-[#1e293b]",
    })),
    { key: "subtract", label: "−", action: () => choisirOperation("-"), style: "bg-[#0072CE]" },
    ...(["1", "2", "3"] as const).map((label) => ({
      key: label,
      label,
      action: () => saisir(label),
      style: "bg-[#1e293b]",
    })),
    { key: "add", label: "+", action: () => choisirOperation("+"), style: "bg-[#0072CE]" },
    { key: "0", label: "0", action: () => saisir("0"), style: "bg-[#1e293b]", wide: true },
    { key: "decimal", label: ",", action: () => saisir(","), style: "bg-[#1e293b]" },
    { key: "equals", label: "=", action: egal, style: "bg-[#0072CE]" },
  ];

  useEffect(() => {
    const clavier: Record<string, string> = {
      Enter: "equals",
      "=": "equals",
      "+": "add",
      "-": "subtract",
      "*": "multiply",
      x: "multiply",
      X: "multiply",
      "/": "divide",
      ",": "decimal",
      ".": "decimal",
      "%": "percent",
      F9: "sign",
      Delete: "clear",
    };

    const gererTouche = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      const cible = event.target;
      if (
        cible instanceof HTMLElement &&
        (cible.isContentEditable || cible.closest("input, textarea, select"))
      ) {
        return;
      }

      const key = /^\d$/.test(event.key) ? event.key : clavier[event.key];
      if (!key) return;
      if (
        event.key === "Enter" &&
        cible instanceof HTMLButtonElement
      ) {
        return;
      }

      const bouton = document.querySelector<HTMLButtonElement>(
        `[data-calculator-key="${key}"]`,
      );
      if (bouton) {
        event.preventDefault();
        bouton.click();
      }
    };

    window.addEventListener("keydown", gererTouche);
    return () => window.removeEventListener("keydown", gererTouche);
  }, []);

  return (
    <section className="mx-auto max-w-sm space-y-4">
      <h2 className="text-base font-semibold text-[#f9f6f9]">Calculatrice</h2>
      <output
        className="block overflow-hidden rounded-xl border border-[#1e293b] bg-[#0f172a] px-4 py-5 text-right text-3xl tabular-nums text-[#f9f6f9]"
        aria-live="polite"
      >
        {affichage}
      </output>
      <div className="grid grid-cols-4 gap-2">
        {boutons.map(({ key, label, action, style, wide }) => (
          <Button
            key={label}
            data-calculator-key={key}
            type="button"
            variant="secondary"
            onClick={action}
            className={`h-12 text-lg text-white ${style} ${wide ? "col-span-2" : ""}`}
          >
            {label}
          </Button>
        ))}
      </div>
    </section>
  );
}

const CANVAS_SIZE = 512;
const PREVIEW_SIZE = 320;

function PhotoEditor() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const dragRef = useRef<{ x: number; y: number } | null>(null);
  const [fichier, setFichier] = useState<File | null>(null);
  const [image, setImage] = useState<HTMLImageElement | null>(null);
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [decalage, setDecalage] = useState({ x: 0, y: 0 });
  const [erreur, setErreur] = useState("");

  useEffect(() => {
    if (!fichier) {
      setImage(null);
      return;
    }

    const url = URL.createObjectURL(fichier);
    const nouvelleImage = new Image();
    nouvelleImage.onload = () => {
      setImage(nouvelleImage);
      setErreur("");
    };
    nouvelleImage.onerror = () => {
      setErreur("Cette image ne peut pas être ouverte.");
      setImage(null);
    };
    nouvelleImage.src = url;

    return () => URL.revokeObjectURL(url);
  }, [fichier]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const contexte = canvas?.getContext("2d");
    if (!canvas || !contexte || !image) return;

    const radians = (rotation * Math.PI) / 180;
    const cos = Math.abs(Math.cos(radians));
    const sin = Math.abs(Math.sin(radians));
    const largeurTournee = image.naturalWidth * cos + image.naturalHeight * sin;
    const hauteurTournee = image.naturalWidth * sin + image.naturalHeight * cos;
    const echelle =
      Math.min(CANVAS_SIZE / largeurTournee, CANVAS_SIZE / hauteurTournee) *
      zoom;

    contexte.clearRect(0, 0, CANVAS_SIZE, CANVAS_SIZE);
    contexte.save();
    contexte.translate(
      CANVAS_SIZE / 2 + decalage.x * (CANVAS_SIZE / PREVIEW_SIZE),
      CANVAS_SIZE / 2 + decalage.y * (CANVAS_SIZE / PREVIEW_SIZE),
    );
    contexte.rotate(radians);
    contexte.drawImage(
      image,
      (-image.naturalWidth * echelle) / 2,
      (-image.naturalHeight * echelle) / 2,
      image.naturalWidth * echelle,
      image.naturalHeight * echelle,
    );
    contexte.restore();
  }, [decalage, image, rotation, zoom]);

  const telecharger = () => {
    const canvas = canvasRef.current;
    if (!canvas || !image) return;
    const nom = fichier?.name.replace(/\.[^.]+$/, "") || "photo";
    const lien = document.createElement("a");
    lien.download = `${nom}-recadree.png`;
    lien.href = canvas.toDataURL("image/png");
    lien.click();
  };

  const commencerDeplacement = (event: React.PointerEvent<HTMLCanvasElement>) => {
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = { x: event.clientX, y: event.clientY };
  };

  const deplacer = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const precedent = dragRef.current;
    if (!precedent) return;
    const bounds = event.currentTarget.getBoundingClientRect();
    const ratio = PREVIEW_SIZE / bounds.width;
    setDecalage((courant) => ({
      x: courant.x + (event.clientX - precedent.x) * ratio,
      y: courant.y + (event.clientY - precedent.y) * ratio,
    }));
    dragRef.current = { x: event.clientX, y: event.clientY };
  };

  const choisirFichier = (event: React.ChangeEvent<HTMLInputElement>) => {
    setFichier(event.currentTarget.files?.[0] ?? null);
    setZoom(1);
    setRotation(0);
    setDecalage({ x: 0, y: 0 });
    setErreur("");
  };

  return (
    <section className="space-y-4">
      <h2 className="text-base font-semibold text-[#f9f6f9]">
        Recadrer une photo
      </h2>
      <p className="text-sm text-[#94a3b8]">
        Déplace l’image dans le cadre, règle le zoom ou pivote-la, puis
        télécharge le résultat carré.
      </p>
      <label className="group relative flex h-12 max-w-md cursor-pointer items-center justify-center gap-2 rounded-xl border border-[#1e293b] bg-[#0f172a] px-4 text-sm text-[#cbd5e1] transition-all hover:-translate-y-0.5 hover:border-[#0072CE] hover:bg-[#111827] hover:text-white hover:shadow-[0_8px_24px_-8px_rgba(0,114,206,0.65)] focus-within:ring-2 focus-within:ring-[#0072CE]/50">
        <Upload className="pointer-events-none h-4 w-4 shrink-0 text-[#38bdf8] transition-transform group-hover:scale-110" />
        <span className="pointer-events-none max-w-[calc(100%-2rem)] truncate">
          {fichier?.name ?? "Choisir une image"}
        </span>
        <input
          type="file"
          accept="image/*"
          onChange={choisirFichier}
          aria-label="Choisir une image"
          className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
        />
      </label>
      {erreur && (
        <p className="text-sm text-red-400" role="alert">
          {erreur}
        </p>
      )}
      {image && (
        <div className="flex flex-col gap-5 md:flex-row md:items-start">
          <canvas
            ref={canvasRef}
            width={CANVAS_SIZE}
            height={CANVAS_SIZE}
            aria-label="Aperçu de la photo recadrée"
            className="aspect-square w-full max-w-[320px] touch-none rounded-lg border border-[#334155] bg-[linear-gradient(45deg,#1e293b_25%,transparent_25%),linear-gradient(-45deg,#1e293b_25%,transparent_25%),linear-gradient(45deg,transparent_75%,#1e293b_75%),linear-gradient(-45deg,transparent_75%,#1e293b_75%)] bg-[length:20px_20px] bg-[position:0_0,0_10px,10px_-10px,-10px_0] cursor-grab active:cursor-grabbing"
            onPointerDown={commencerDeplacement}
            onPointerMove={deplacer}
            onPointerUp={() => {
              dragRef.current = null;
            }}
            onPointerCancel={() => {
              dragRef.current = null;
            }}
          />
          <div className="flex min-w-56 flex-1 flex-col gap-4">
            <label className="space-y-2 text-sm text-[#cbd5e1]">
              Zoom : {zoom.toFixed(1)}×
              <input
                type="range"
                min="1"
                max="3"
                step="0.1"
                value={zoom}
                onChange={(event) => setZoom(Number(event.currentTarget.value))}
                className="w-full accent-[#0072CE]"
                aria-label="Zoom de la photo"
              />
            </label>
            <div className="flex gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setRotation((angle) => (angle - 90 + 360) % 360)}
                aria-label="Pivoter à gauche"
              >
                <RotateCcw className="h-4 w-4" />
                Pivoter
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => setRotation((angle) => (angle + 90) % 360)}
                aria-label="Pivoter à droite"
              >
                <RotateCw className="h-4 w-4" />
                Pivoter
              </Button>
            </div>
            <Button type="button" onClick={telecharger}>
              Télécharger l’image recadrée
            </Button>
          </div>
        </div>
      )}
    </section>
  );
}
