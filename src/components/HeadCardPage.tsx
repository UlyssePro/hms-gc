import React from "react";
import { SearchInput } from "./ui/search-input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "./ui/select";
import { Button } from "./ui/button";
import {
  ChevronLeft,
  ChevronRight,
  FileText,
  FileUp,
  HelpCircle,
} from "lucide-react";
import { ExportPdfButton } from "./ui/export-pdf-button";
import {
  CalendrierScolaire,
  libelleSemaineEtendu,
  periodeDeDate,
} from "@/lib/calendrier";
import { usePathname } from "next/navigation";
import { useAide } from "@/hooks/use-aide";
import { LoadingSpinner } from "./ui/loading-spinner";
import { Tooltip } from "./ui/tooltip";

type ClasseTypeRow = {
  id: string;
  label: string;
  order: number;
};

type LeconRow = {
  id: string;
  ordre: number;
  niveau: string;
  classeTypeId: string;
  categorie: string;
  titre: string;
  explication: string;
  date?: string | null;
};

type ExerciceRow = {
  id: string;
  titre: string | null;
  classeTypeId: string | null;
  reponse: string | null;
  ordre: number;
  categorie: string;
  niveau: string;
  date?: string | null;
};

type QuizRow = {
  id: string;
  titre: string;
  reponse: string;
  choix: string | number | boolean | null | Record<string, unknown> | unknown[];
  ordre: number;
  categorie: string;
  classeTypeId: string | null;
  niveau: string;
  date: string | null;
};

type ContentItem = {
  id: string;
  type: "lecon" | "exercice" | "quiz" | "examen";
  titre: string;
  date: string | null;
  classeTypeId: string;
  categorie: string;
  niveau: string;
  ordre: number;
};

type Eleve = {
  id: string;
  firstname: string;
  lastname: string;
  dob: string | null;
  domic: string | null;
  contact: string | null;
  numero: string | null;
  obs: string | null;
  photo: string | null;
  classeId: string | null;
  classe: { id: string; label: string } | null;
  genreId: string | null;
  genre: { id: string; label: string; gen: string } | null;
};

type Classe = { id: string; label: string };

type Seance = {
  id: string;
  date: string;
  classeId: string;
  position: number | null;
  leconId: string | null;
  exerciceId: string | null;
  quizId: string | null;
  examenId: string | null;
  contenu: string | null;
  lecon?: { id: string; titre: string } | null;
  exercice?: { id: string; titre: string } | null;
  quiz?: { id: string; titre: string } | null;
  examen?: { id: string; titre: string } | null;
};

type HCP = {
  subLabel: string;
  labelCount?: string;
  total?: number;
  searchOnly?: boolean;
  query?: string;
  setQuery?: React.Dispatch<React.SetStateAction<string>>;
  classeTypeId?: string;
  setClasseTypeId?: React.Dispatch<React.SetStateAction<string>>;
  NONE?: "__none__";
  classeTypes?: ClasseTypeRow[] | Classe[];
  setSemaine?: React.Dispatch<React.SetStateAction<number | null | undefined>>;
  semaineActive?: number | null | undefined;
  periodeFilter?: string;
  setPeriodeFilter?: React.Dispatch<React.SetStateAction<string>>;
  periodeCourante?: number | null;
  calendrier?: CalendrierScolaire | null;
  semaineCourante?: number | null;
  handleExportPdf?: () => Promise<void>;
  filtres?:
    | LeconRow[]
    | ExerciceRow[]
    | QuizRow[]
    | ContentItem[]
    | Eleve[]
    | Seance[]
    | undefined;
  exportingPdf?: boolean;
  enseignantLoading?: boolean;
  enseignantInfo?: {
    nom?: string | undefined;
    prenom?: string | undefined;
    matiere?:
      | {
          label?: string | undefined;
        }
      | null
      | undefined;
    sessionLabel?: string | null | undefined;
  } | null;
  hasEdtPrimitifData?: boolean;
  edtPrimitifOnClick?: () => void;
  /** Actions affichées dans l'en-tête, juste après le bouton PDF. */
  headerActions?: React.ReactNode;
  saisonId?: string;
  saisonActiveId?: string | null;
  onSaisonChange?: (value: string) => void;
  saisons?: { id: string; label: string; periode?: string }[];
  importerDisabled?: boolean;
  importerLoading?: boolean;
  onImporter?: () => void;
  onExportFpj?: () => void;
  fpjDisabled?: boolean;
};

const HeadCardPage = ({
  subLabel,
  labelCount,
  total,
  searchOnly = false,
  query,
  setQuery,
  classeTypeId,
  setClasseTypeId,
  NONE,
  classeTypes,
  setSemaine,
  semaineActive,
  periodeFilter,
  setPeriodeFilter,
  periodeCourante,
  calendrier,
  semaineCourante,
  handleExportPdf,
  filtres,
  exportingPdf,
  enseignantLoading,
  enseignantInfo,
  hasEdtPrimitifData,
  edtPrimitifOnClick,
  headerActions,
  saisonId,
  saisonActiveId,
  onSaisonChange,
  saisons,
  importerDisabled,
  importerLoading,
  onImporter,
  onExportFpj,
  fpjDisabled,
}: HCP) => {
  const showEdtControls =
    edtPrimitifOnClick != null ||
    saisons != null ||
    onImporter != null ||
    onExportFpj != null;
  const periodeCouranteEffective =
    periodeCourante ?? periodeDeDate(new Date(), calendrier);
  const periodeInitialisee = React.useRef(false);

  React.useEffect(() => {
    if (
      periodeInitialisee.current ||
      periodeFilter === undefined ||
      !setPeriodeFilter
    ) {
      return;
    }

    if (periodeFilter !== (NONE ?? "__none__")) {
      periodeInitialisee.current = true;
      return;
    }

    if (periodeCouranteEffective === null) return;

    setPeriodeFilter(String(periodeCouranteEffective));
    periodeInitialisee.current = true;
  }, [NONE, periodeCouranteEffective, periodeFilter, setPeriodeFilter]);

  const edtPdfDisabled =
    !handleExportPdf || (showEdtControls ? !hasEdtPrimitifData : false);

  const fpjDisabledState = !onExportFpj || fpjDisabled;
  const path = usePathname();
  const { ouvrirAide, activeTab } = useAide();

  const isPathProf = path === "/enseignant";
  const isPathEleve = path === "/eleve";

  const derniereSemaine =
    calendrier?.semaines[calendrier.semaines.length - 1]?.n ?? null;

  return (
    <div className="rounded-2xl border border-[#1e293b] bg-[#111827]/70 p-4 mb-3">
      <div className="mb-2 flex items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2 flex-wrap">
          <div className="text-white">{subLabel}</div>
          <div className="text-slate-500">|</div>
          <div className="text-slate-400 mt-[2px]">{total} élément(s)</div>
        </div>
      </div>
      <div className="flex justify-end flex-wrap gap-2">
        {showEdtControls && (
          <div className="flex flex-col gap-2 sm:flex-row">
            {isPathEleve && saisons && saisons.length > 0 && (
              <div className="w-full flex items-center gap-3">
                <div>
                  <Select value={saisonId} onValueChange={onSaisonChange}>
                    <SelectTrigger className="w-full text-left sm:w-64">
                      <SelectValue placeholder="Saison" />
                    </SelectTrigger>
                    <SelectContent>
                      {saisons.map((s) => (
                        <SelectItem key={s.id} value={s.id}>
                          {s.label} · {s.periode}
                          <span className="text-red-600">
                            {s.id === saisonActiveId ? " *" : ""}
                          </span>
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  {ouvrirAide && showEdtControls && (
                    <Tooltip content="Aide sur cette page">
                      <button
                        type="button"
                        onClick={() => ouvrirAide(activeTab ?? undefined)}
                        className="rounded-lg border border-[#1e293b] p-1.5 text-[#d6d5de] transition-colors hover:border-[#0072CE] hover:text-[#00A3E0]"
                        aria-label="Aide sur cette page"
                      >
                        <HelpCircle className="h-3.5 w-3.5" />
                      </button>
                    </Tooltip>
                  )}
                </div>
              </div>
            )}
            {isPathProf && (
              <div className="flex items-center gap-2 flex-wrap">
                {ouvrirAide && showEdtControls && (
                  <Tooltip content="Aide sur cette page">
                    <button
                      type="button"
                      onClick={() => ouvrirAide(activeTab ?? undefined)}
                      className="rounded-lg border border-[#1e293b] p-1.5 text-[#d6d5de] transition-colors hover:border-[#0072CE] hover:text-[#00A3E0]"
                      aria-label="Aide sur cette page"
                    >
                      <HelpCircle className="h-3.5 w-3.5" />
                    </button>
                  </Tooltip>
                )}

                <Button
                  variant="secondary"
                  onClick={edtPrimitifOnClick}
                  title="Afficher l'EDT primitif (données de l'école)"
                >
                  EDT primitif
                </Button>
              </div>
            )}
            {isPathProf && saisons && onSaisonChange && (
              <Select value={saisonId} onValueChange={onSaisonChange}>
                <SelectTrigger className="w-full text-left sm:w-64">
                  <SelectValue placeholder="Saison" />
                </SelectTrigger>
                <SelectContent>
                  {saisons.map((item) => (
                    <SelectItem key={item.id} value={item.id}>
                      {item.label} · {item.periode}
                      <span className="text-red-600">
                        {item.id === saisonActiveId ? " *" : ""}
                      </span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
            {isPathProf && (
              <div className="flex items-center gap-2 flex-wrap">
                <Tooltip content="Semaine précédente">
                  <Button
                    variant="outline"
                    size="icon"
                    disabled={!semaineActive || semaineActive <= 1}
                    onClick={() =>
                      setSemaine &&
                      semaineActive &&
                      setSemaine(semaineActive - 1)
                    }
                    aria-label="Semaine précédente"
                  >
                    <ChevronLeft className="text-[#cfd2d4] hover:text-[#edf1f5]" />
                  </Button>
                </Tooltip>
                <div className="w-full sm:w-[15rem]">
                  <Select
                    value={
                      semaineActive == null ? "all" : String(semaineActive)
                    }
                    onValueChange={(v) => {
                      if (v === "all") {
                        setSemaine?.(null);
                      } else {
                        setSemaine?.(Number(v));
                      }
                    }}
                  >
                    <SelectTrigger className="w-full text-left">
                      <SelectValue placeholder="Semaine" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">Semaines</SelectItem>
                      {calendrier &&
                        calendrier.semaines.map((s) => (
                          <SelectItem key={s.n} value={String(s.n)}>
                            {libelleSemaineEtendu(s)}
                            <span className="text-red-600">
                              {s.n === semaineCourante ? " *" : ""}
                            </span>
                          </SelectItem>
                        ))}
                    </SelectContent>
                  </Select>
                </div>
                <Tooltip content="Semaine suivante">
                  <Button
                    variant="outline"
                    size="icon"
                    disabled={
                      !semaineActive ||
                      (derniereSemaine != null &&
                        semaineActive >= derniereSemaine)
                    }
                    onClick={() =>
                      setSemaine &&
                      semaineActive &&
                      setSemaine(semaineActive + 1)
                    }
                    aria-label="Semaine suivante"
                  >
                    <ChevronRight className="text-[#cfd2d4] hover:text-[#edf1f5]" />
                  </Button>
                </Tooltip>
              </div>
            )}
            {isPathProf && (
              <Button
                variant="outline"
                disabled={importerDisabled}
                onClick={onImporter}
                title="Copier l'EDT de référence dans la semaine sélectionnée"
                className="flex items-center gap-2 w-full sm:w-30 justify-start"
              >
                {importerLoading ? (
                  <LoadingSpinner className="h-4 w-4" label="" />
                ) : (
                  <FileUp className="h-4 w-4" />
                )}
                Importer
              </Button>
            )}
            {isPathProf && handleExportPdf && !edtPdfDisabled && (
              <ExportPdfButton
                onClick={() => void handleExportPdf()}
                disabled={edtPdfDisabled}
              >
                <FileText className="h-4 w-4" />
                PDF {labelCount ?? "EDT"}
              </ExportPdfButton>
            )}
            {isPathProf && onExportFpj && (
              <ExportPdfButton
                onClick={() => void onExportFpj?.()}
                disabled={fpjDisabledState}
              >
                <FileText className="h-4 w-4" />
                PDF FPJ
              </ExportPdfButton>
            )}
          </div>
        )}
        {!showEdtControls && (
          <div className="flex w-full flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 flex-wrap">
              <SearchInput
                value={query && query}
                onValueChange={setQuery && setQuery}
                placeholder="Rechercher..."
                autoFocus
              />
              {ouvrirAide && (
                <Tooltip content="Aide sur cette page">
                  <button
                    type="button"
                    onClick={() => ouvrirAide(activeTab ?? undefined)}
                    className="shrink-0 rounded-[0.75rem] border border-[#1e293b] p-2 text-[#d6d5de] transition-colors hover:border-[#0072CE] hover:text-[#00A3E0] "
                    aria-label="Aide sur cette page"
                  >
                    <HelpCircle className="h-4 w-4" />
                  </button>
                </Tooltip>
              )}
            </div>
            {!searchOnly && (
            <div className="flex items-center gap-2 flex-wrap">
              <Select value={classeTypeId} onValueChange={setClasseTypeId}>
                <SelectTrigger className="w-full sm:w-25 text-left">
                  <SelectValue placeholder="Niveau" />
                </SelectTrigger>
                <SelectContent>
                  {NONE && <SelectItem value={NONE}>Niveau</SelectItem>}
                  {classeTypes &&
                    classeTypes.map((c) => (
                      <SelectItem key={c.id} value={c.id}>
                        {c.label}
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
              <div className="flex items-center gap-2 w-full sm:w-80">
                <Tooltip content="Semaine précédente">
                  <Button
                    variant="outline"
                    size="icon"
                    disabled={!semaineActive || semaineActive <= 1}
                    onClick={() =>
                      setSemaine &&
                      semaineActive &&
                      setSemaine(semaineActive - 1)
                    }
                    aria-label="Semaine précédente"
                  >
                    <ChevronLeft className="text-[#cfd2d4] hover:text-[#edf1f5]" />
                  </Button>
                </Tooltip>
                <div className="w-full sm:w-58">
                  <Select
                    value={
                      semaineActive == null ? "all" : String(semaineActive)
                    }
                    onValueChange={(v) => {
                      if (v === "all") {
                        setSemaine?.(null);
                      } else {
                        setSemaine?.(Number(v));
                      }
                    }}
                  >
                    <SelectTrigger className="text-left">
                      <SelectValue placeholder="Semaine" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">Toutes les semaines</SelectItem>
                      {calendrier &&
                        calendrier.semaines.map((s) => {
                          const vide = "nbCours" in s && (s.nbCours ?? 0) === 0;
                          return (
                            <SelectItem key={s.n} value={String(s.n)}>
                              {libelleSemaineEtendu(s)}
                              {vide && (
                                <span className="text-slate-500">
                                  {" "}
                                  {"\u00b7"} vide
                                </span>
                              )}
                              <span className="text-red-600">
                                {s.n === semaineCourante ? " *" : ""}
                              </span>
                            </SelectItem>
                          );
                        })}
                    </SelectContent>
                  </Select>
                </div>
                <Tooltip content="Semaine suivante">
                  <Button
                    variant="outline"
                    size="icon"
                    disabled={
                      !semaineActive ||
                      (derniereSemaine != null &&
                        semaineActive >= derniereSemaine)
                    }
                    onClick={() =>
                      setSemaine &&
                      semaineActive &&
                      setSemaine(semaineActive + 1)
                    }
                    aria-label="Semaine suivante"
                  >
                    <ChevronRight className="text-[#cfd2d4] hover:text-[#edf1f5]" />
                  </Button>
                </Tooltip>
              </div>
              {periodeFilter !== undefined && (
                <div className="flex items-center gap-2 flex-wrap">
                  <Select
                    value={periodeFilter == null ? NONE : periodeFilter}
                    onValueChange={setPeriodeFilter}
                  >
                    <SelectTrigger className="w-36 text-left">
                      <SelectValue placeholder="Périodes" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={NONE ?? "__none__"}>
                        Périodes
                      </SelectItem>
                      {calendrier?.periodes.map((p, idx) => (
                        <SelectItem key={p.code} value={String(idx + 1)}>
                          {p.nom}
                          <span className="text-red-600">
                            {idx + 1 === periodeCouranteEffective ? " *" : ""}
                          </span>
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}
              {handleExportPdf && filtres && (
                <ExportPdfButton
                  onClick={() => void handleExportPdf()}
                  disabled={
                    filtres.length === 0 ||
                    exportingPdf ||
                    enseignantLoading ||
                    !enseignantInfo
                  }
                >
                  <FileText className="h-4 w-4" />
                  PDF {labelCount}
                  {labelCount === "quiz" ? "" : "s"}
                </ExportPdfButton>
              )}
              {headerActions}
            </div>
            )}
            {searchOnly && periodeFilter !== undefined && (
              <div className="flex items-center gap-2 flex-wrap">
                <Select
                  value={periodeFilter == null ? NONE : periodeFilter}
                  onValueChange={setPeriodeFilter}
                >
                  <SelectTrigger className="w-36 text-left">
                    <SelectValue placeholder="Périodes" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={NONE ?? "__none__"}>Périodes</SelectItem>
                    {calendrier?.periodes.map((periode, index) => (
                      <SelectItem key={periode.code} value={String(index + 1)}>
                        {periode.nom}
                        <span className="text-red-600">
                          {index + 1 === periodeCouranteEffective ? " *" : ""}
                        </span>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

export default HeadCardPage;
