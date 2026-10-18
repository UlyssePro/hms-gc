"use client";

import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, ChevronDown, HelpCircle } from "lucide-react";

import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { SearchInput } from "@/components/ui/search-input";
import MiniSpeechPlayer from "../speech/MiniSpeechPlayer";

type AideItem = {
  titre: string;
  contenu: string;
};

type AideSection = {
  id: string;
  titre: string;
  items: AideItem[];
};

const AIDE_PROF: AideSection[] = [
  {
    id: "general",
    titre: "Général",
    items: [
      {
        titre: "Navigation",
        contenu:
          "Le menu latéral gauche donne accès à toutes les rubriques : Tableau de bord, Leçons, Médiathèque, Exercices, Exposés et TP, Quiz, Examens, Répartitions, Emploi du temps, Calendrier, Élèves, Notes et Fiche de présence. Sur petit écran, utilisez le bouton ☰ en haut à gauche.",
      },
      {
        titre: "Aide contextuelle",
        contenu:
          "Le bouton ❓ en haut de chaque page ouvre l'aide de la page en cours. Le bouton ❓ de la barre de navigation ouvre l'aide de la rubrique active. Vous pouvez aussi chercher un mot-clé dans cette modale.",
      },
      {
        titre: "Utilisateurs connectés",
        contenu:
          "L'icône 👥 en haut à droite affiche les utilisateurs actuellement en ligne. Le badge indique le nombre d'autres utilisateurs connectés.",
      },
      {
        titre: "Abréviations (sigles)",
        contenu:
          "L'icône 📖 ouvre le répertoire des sigles utilisés dans l'établissement, avec leur définition en français et en anglais. Vous pouvez y ajouter, modifier ou supprimer des entrées.",
      },
      {
        titre: "Recherche globale",
        contenu:
          "L'icône 🔍 ouvre la recherche plein écran pour retrouver rapidement un contenu du cahier de textes, des exercices ou des médias.",
      },
      {
        titre: "Messagerie",
        contenu:
          "Le widget de chat (bulle en bas à droite) permet de discuter avec les élèves, par classe ou en privé.",
      },
    ],
  },
  {
    id: "dashboard",
    titre: "Tableau de bord",
    items: [
      {
        titre: "Vue d'ensemble",
        contenu:
          "Le tableau de bord affiche les indicateurs clés (leçons, exercices, quiz, examens, notes, moyenne), le prochain cours, les leçons récentes, les examens à venir, les statistiques de quiz et les notes récentes.",
      },
      {
        titre: "Accès rapide",
        contenu:
          "Cliquez sur une carte du tableau de bord pour ouvrir directement la rubrique correspondante.",
      },
    ],
  },
  {
    id: "cahier_texte",
    titre: "Leçons (cahier de textes)",
    items: [
      {
        titre: "Consulter le cahier",
        contenu:
          "Les leçons sont présentées par niveau et par semaine. Filtrez par niveau avec le sélecteur, recherchez par mot-clé, et naviguez d'une semaine à l'autre avec les flèches ou le sélecteur de semaine.",
      },
      {
        titre: "Détail d'une leçon",
        contenu:
          "Ouvrez une leçon pour afficher son explication complète ainsi que les médias (images, vidéos) qui y sont associés.",
      },
    ],
  },
  {
    id: "medias",
    titre: "Médiathèque et diffusion",
    items: [
      {
        titre: "Ajouter un média",
        contenu:
          "Cliquez sur Ajouter : choisissez une image (JPG, PNG, GIF, WEBP, 10 Mo max) ou une vidéo (MP4, WEBM, OGG, MOV, 200 Mo max), une catégorie et un titre.",
      },
      {
        titre: "Diffuser en direct",
        contenu:
          "Ouvrez un média en preview puis cliquez sur Diffuser. Tous les écrans élèves sont verrouillés sur ce média jusqu'à l'arrêt de la diffusion. Le bandeau rouge EN DIRECT indique la diffusion active.",
      },
      {
        titre: "Zoom et déplacement en preview",
        contenu:
          "Dans la fenêtre de preview, la molette de la souris zoome (100 % à 300 %). Quand le zoom dépasse 100 %, glissez le média pour le déplacer. Les boutons − / + / ⛶ ajustent aussi le zoom.",
      },
      {
        titre: "Renommer ou supprimer",
        contenu:
          "En preview, utilisez Renommer pour changer le titre ou la catégorie d'un média, et Supprimer pour le retirer définitivement de la médiathèque.",
      },
    ],
  },
  {
    id: "exercices",
    titre: "Exercices",
    items: [
      {
        titre: "Consulter et publier",
        contenu:
          "Les exercices sont organisés par niveau et par semaine. Utilisez les filtres et la recherche pour retrouver un exercice précis.",
      },
      {
        titre: "Réponses",
        contenu:
          "Chaque exercice peut comporter une réponse affichée, utile pour la correction en classe.",
      },
    ],
  },
  {
    id: "expose_tp",
    titre: "Exposés et TP",
    items: [
      {
        titre: "Gérer les exposés et TP",
        contenu:
          "Cette rubrique regroupe les exposés et les travaux pratiques publiés pour vos classes.",
      },
    ],
  },
  {
    id: "quiz",
    titre: "Quiz",
    items: [
      {
        titre: "Créer et consulter",
        contenu:
          "Les quiz sont composés de questions à choix. Ils sont organisés par niveau et par semaine comme les autres contenus.",
      },
      {
        titre: "Suivi des réponses",
        contenu:
          "Le tableau de bord affiche le taux de réussite aux quiz. Les réponses des élèves sont consultables dans la rubrique Notes.",
      },
    ],
  },
  {
    id: "examens",
    titre: "Examens",
    items: [
      {
        titre: "Planifier",
        contenu:
          "Les examens sont planifiés par période (trimestre ou semestre) et par niveau.",
      },
      {
        titre: "Consulter",
        contenu:
          "Retrouvez les dates, les niveaux et les intitulés des examens à venir.",
      },
    ],
  },
  {
    id: "repartitions",
    titre: "Répartitions",
    items: [
      {
        titre: "Lier séances et classes",
        contenu:
          "Les répartitions affectent les leçons, exercices, quiz et examens aux classes et aux salles, semaine par semaine.",
      },
      {
        titre: "Importer l'EDT de référence",
        contenu:
          "Le bouton Importer copie l'EDT primitif de l'école dans la semaine sélectionnée.",
      },
      {
        titre: "Export PDF",
        contenu:
          "Exportez la répartition de la semaine en PDF pour impression ou archivage.",
      },
    ],
  },
  {
    id: "emploi_du_temps",
    titre: "Emploi du temps",
    items: [
      {
        titre: "EDT hebdomadaire",
        contenu:
          "L'emploi du temps affiche les séances de la semaine. La semaine courante est marquée d'un astérisque (*) dans le sélecteur.",
      },
      {
        titre: "Export PDF",
        contenu: "Exportez l'emploi du temps de la semaine en PDF.",
      },
    ],
  },
  {
    id: "calendrier",
    titre: "Calendrier",
    items: [
      {
        titre: "Vue calendrier",
        contenu:
          "Le calendrier présente les séances et les événements de l'année scolaire sur une vue par mois.",
      },
    ],
  },
  {
    id: "eleves",
    titre: "Élèves",
    items: [
      {
        titre: "Fiches élèves",
        contenu:
          "Consultez la fiche de chaque élève : photo, classe, contacts et numéro.",
      },
      {
        titre: "Portée",
        contenu: "Dans l'espace enseignant, seuls vos élèves sont affichés.",
      },
    ],
  },
  {
    id: "notes",
    titre: "Notes",
    items: [
      {
        titre: "Saisie",
        contenu:
          "Saisissez les notes par matière et par élève. Les moyennes sont calculées automatiquement.",
      },
      {
        titre: "Consultation",
        contenu:
          "Le tableau de bord affiche les notes récentes et la moyenne générale.",
      },
    ],
  },
  {
    id: "fiche_presence",
    titre: "Fiche de présence",
    items: [
      {
        titre: "Fiche quotidienne",
        contenu:
          "La fiche de présence permet de suivre les absences et les retards jour par jour.",
      },
      {
        titre: "Export PDF FPJ",
        contenu: "Exportez la fiche de présence en PDF (bouton PDF FPJ).",
      },
    ],
  },
];

const AIDE_ELEVE: AideSection[] = [
  {
    id: "general",
    titre: "Général",
    items: [
      {
        titre: "Navigation",
        contenu:
          "Le menu latéral gauche donne accès à vos rubriques : Tableau de bord, Leçons, Médiathèque, Exercices, Exposés et TP, Quiz, Examens, Répartitions, Emploi du temps et Notes. Sur petit écran, utilisez le bouton ☰ en haut à gauche.",
      },
      {
        titre: "Aide contextuelle",
        contenu:
          "Le bouton ? en haut de chaque page ouvre l'aide de la page en cours. Le bouton ? de la barre de navigation ouvre l'aide de la rubrique active. Vous pouvez aussi chercher un mot-clé dans cette modale.",
      },
      {
        titre: "Utilisateurs connectés",
        contenu:
          "L'icône 👥 en haut à droite affiche qui est en ligne (élèves et enseignants).",
      },
      {
        titre: "Abréviations (sigles)",
        contenu:
          "L'icône 📖 ouvre le répertoire des sigles utilisés dans l'établissement, avec leur définition en français et en anglais.",
      },
      {
        titre: "Recherche globale",
        contenu:
          "L'icône 🔍 ouvre la recherche plein écran pour retrouver rapidement une leçon, un exercice ou un média.",
      },
      {
        titre: "Messagerie",
        contenu:
          "Le widget de chat (bulle en bas à droite) permet de contacter vos enseignants ou vos camarades de classe.",
      },
    ],
  },
  {
    id: "dashboard",
    titre: "Tableau de bord",
    items: [
      {
        titre: "Vue d'ensemble",
        contenu:
          "Le tableau de bord affiche le prochain cours, les leçons récentes, les examens à venir, les statistiques de quiz, les notes récentes et votre moyenne.",
      },
      {
        titre: "Accès rapide",
        contenu:
          "Cliquez sur une carte du tableau de bord pour ouvrir directement la rubrique correspondante.",
      },
    ],
  },
  {
    id: "cahier_texte",
    titre: "Leçons",
    items: [
      {
        titre: "Retrouver les leçons",
        contenu:
          "Le cahier de textes est présenté par niveau et par semaine. Filtrez par niveau, recherchez par mot-clé et naviguez entre les semaines.",
      },
      {
        titre: "Détail d'une leçon",
        contenu:
          "Ouvrez une leçon pour afficher l'explication et les médias (images, vidéos) associés.",
      },
    ],
  },
  {
    id: "medias",
    titre: "Médiathèque",
    items: [
      {
        titre: "Consulter",
        contenu:
          "La Médiathèque regroupe les illustrations et vidéos pédagogiques partagées par vos enseignants, classées par catégories.",
      },
      {
        titre: "Diffusion en direct",
        contenu:
          "Quand l'enseignant lance une diffusion, votre écran est verrouillé en mode lecture seule sur le média partagé. Vous reprenez la main automatiquement à la fin de la diffusion.",
      },
      {
        titre: "Zoom et déplacement pendant une diffusion",
        contenu:
          "Pendant une diffusion, la molette de la souris zoome (100 % à 300 %). Quand le zoom dépasse 100 %, glissez le média pour le déplacer. Les boutons − / + / ⛶ ajustent aussi le zoom.",
      },
    ],
  },
  {
    id: "exercices",
    titre: "Exercices",
    items: [
      {
        titre: "Exercices publiés",
        contenu:
          "Retrouvez les exercices publiés par vos enseignants, par niveau et par semaine.",
      },
    ],
  },
  {
    id: "expose_tp",
    titre: "Exposés et TP",
    items: [
      {
        titre: "Exposés et TP publiés",
        contenu:
          "Cette rubrique regroupe les exposés et les travaux pratiques à rendre.",
      },
    ],
  },
  {
    id: "quiz",
    titre: "Quiz",
    items: [
      {
        titre: "Répondre",
        contenu:
          "Les quiz sont composés de questions à choix. Répondez directement dans la rubrique Quiz.",
      },
      {
        titre: "Résultats",
        contenu:
          "Votre taux de réussite aux quiz est visible sur le tableau de bord.",
      },
    ],
  },
  {
    id: "examens",
    titre: "Examens",
    items: [
      {
        titre: "Examens à venir",
        contenu:
          "Retrouvez les dates, les périodes et les intitulés de vos examens.",
      },
    ],
  },
  {
    id: "repartitions",
    titre: "Répartitions",
    items: [
      {
        titre: "Vos répartitions",
        contenu:
          "Consultez la répartition de vos séances par classe et par semaine.",
      },
    ],
  },
  {
    id: "emploi_du_temps",
    titre: "Emploi du temps",
    items: [
      {
        titre: "Planning hebdomadaire",
        contenu:
          "L'emploi du temps affiche vos séances de la semaine. Naviguez entre les semaines avec les flèches ou le sélecteur.",
      },
    ],
  },
  {
    id: "notes",
    titre: "Notes",
    items: [
      {
        titre: "Vos notes",
        contenu:
          "Consultez vos notes par matière et vos moyennes. Les notes récentes et la moyenne générale sont aussi affichées sur le tableau de bord.",
      },
    ],
  },
];

type AideModalProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  userRole?: "enseignant" | "eleve";
  sectionInitiale?: string | null;
};

export function AideModal({
  open,
  onOpenChange,
  userRole = "eleve",
  sectionInitiale,
}: AideModalProps) {
  const [search, setSearch] = useState("");
  const [openSections, setOpenSections] = useState<Set<string>>(new Set());
  const [sectionFiltre, setSectionFiltre] = useState<string | null>(null);

  const sections = userRole === "enseignant" ? AIDE_PROF : AIDE_ELEVE;

  useEffect(() => {
    if (open) {
      const initial = sectionInitiale ?? null;
      setSectionFiltre(initial);
      setSearch("");
      setOpenSections(initial ? new Set([initial]) : new Set());
    } else {
      setSectionFiltre(null);
      setSearch("");
      setOpenSections(new Set());
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const visibleSections = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (term) {
      return sections
        .map((section) => ({
          ...section,
          items: section.items.filter(
            (item) =>
              item.titre.toLowerCase().includes(term) ||
              item.contenu.toLowerCase().includes(term),
          ),
        }))
        .filter((section) => section.items.length > 0);
    }
    if (sectionFiltre) {
      return sections.filter((section) => section.id === sectionFiltre);
    }
    return sections;
  }, [sections, search, sectionFiltre]);

  const sectionFiltreObj = sectionFiltre
    ? sections.find((s) => s.id === sectionFiltre)
    : null;

  const toggleSection = (id: string) => {
    setOpenSections((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex h-auto max-h-[90vh] flex-col custom-doalog-50">
        <DialogHeader>
          <DialogTitle>
            <HelpCircle className="mr-2 inline h-5 w-5 text-[#00A3E0]" />
            Aide
            {sectionFiltreObj && !search && (
              <span className="ml-2 rounded-full bg-[#0072CE]/20 px-2.5 py-0.5 align-middle text-[11px] font-semibold text-[#67c7f5]">
                {sectionFiltreObj.titre}
              </span>
            )}
          </DialogTitle>
        </DialogHeader>

        <div className="flex items-center gap-2">
          <div className="min-w-0 flex-1">
            <SearchInput
              value={search}
              onValueChange={setSearch}
              placeholder="Rechercher une aide…"
              className="w-full"
            />
          </div>
          {sectionFiltre && !search && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setSectionFiltre(null)}
              className="shrink-0"
            >
              <ArrowLeft className="mr-1.5 h-3.5 w-3.5" />
              Toute l'aide
            </Button>
          )}
        </div>

        <div className="min-h-0 flex-1 space-y-2 overflow-y-auto pr-2">
          {visibleSections.map((section) => {
            const isOpen = openSections.has(section.id);
            return (
              <section
                key={section.id}
                className="overflow-hidden rounded-xl border border-[#1e293b] bg-[#0f172a]/60"
              >
                <button
                  type="button"
                  onClick={() => toggleSection(section.id)}
                  className="flex w-full items-center justify-between gap-2 px-4 py-3 text-left transition-colors hover:bg-[#1e293b]/50"
                >
                  <span className="flex items-center gap-2">
                    <span className="text-sm font-semibold text-[#f9f6f9]">
                      {section.titre}
                    </span>
                    <span className="rounded-full bg-[#1e293b] px-1.5 py-0.5 text-[10px] font-semibold text-slate-400">
                      {section.items.length}
                    </span>
                  </span>
                  <ChevronDown
                    className={`h-4 w-4 shrink-0 text-slate-400 transition-transform duration-200 ${
                      isOpen ? "rotate-180" : ""
                    }`}
                  />
                </button>
                {isOpen && (
                  <ul className="space-y-2 border-t border-[#1e293b]/60 px-4 py-3">
                    {section.items.map((item) => (
                      <li key={item.titre}>
                        <p className="text-xs font-semibold text-slate-200">
                          {item.titre}
                        </p>
                        <p className="mt-0.5 text-xs leading-relaxed text-slate-400">
                          {item.contenu}
                        </p>
                        <MiniSpeechPlayer
                          text={item.titre + "\n" + item.contenu}
                        />
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            );
          })}

          {visibleSections.length === 0 && (
            <p className="py-8 text-center text-xs text-slate-400">
              Aucun résultat trouvé pour « {search} ».
            </p>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
