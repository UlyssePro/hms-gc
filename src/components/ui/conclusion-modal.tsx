"use client";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import MiniSpeechPlayer from "../speech/MiniSpeechPlayer";

export function ConclusionModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const conclusion = [
    {
      titre: "Application HMS-GC",
      description: [
        "Application HMS-GC",
        "Synthèse du projet de gestion des cours HMS-GC (Houssen Memorial School).",
        "Présentation",
        "HMS-GC est une application web de gestion des cours complète, pensée pour accompagner le quotidien d&apos; un établissement(administrateurs, enseignants et élèves). Elle centralise dans uneseule plateforme la gestion des utilisateurs, des classes, desélèves, des enseignants, des notes, des présences, del&apos; emploi du temps, du cahier de texte, des ressourcespédagogiques et des évaluations (exercices, quiz, examens, exposés/TP).",
        "Points forts",
        "Authentification par rôles (Admin, Professeur, Élève)",
        "Contrôle d'accès adapté à chaque profil.",
        "Gestion fine de la structure scolaire",
        "Niveaux, types de classes, classes, matières, genres, sessions scolaires.",
        "Suivi pédagogique riche",
        "Curriculum, leçons, exercices, quiz, examens, exposés/TP, avec saisie et consultation des notes.",
        "Emploi du temps interactif",
        "Génération automatique des répartitions, gestion des salles, saisons et horaires.",
        "Fiches de présence, cahier de texte, messagerie interne, médias et ressources pédagogiques.",
        "Tableaux de bord et exports (PDF)",
        "Faciliter le reporting et l'analyse.",
        "Architecture technique",
        "L'application repose sur Next.js (React/TypeScript) pour l'interface, Prisma pour l'accès aux données (SQLite), une API RESTful organisée par entités, et des composants UI réutilisables dans un thème sombre cohérent. La gestion des états de page et des interactions temps réel (socket) améliore la réactivité.",
        "Conclusion",
        "HMS-GC constitue une solution intégrée et évolutive pour la gestion pédagogique et administrative d'un établissement scolaire. Sa conception modulaire et son interface adaptée aux différents rôles favorisent une prise en main rapide et un suivi efficace des élèves. Les perspectives d'amélioration incluent le renforcement de la sécurité, l'optimisation des performances et l'ajout de fonctionnalités analytiques avancées.",
      ],
    },
  ];

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto custom-doalog-70">
        <DialogHeader>
          <DialogTitle>
            <div className="flex items-center gap-2 justify-between pr-4">
              Application HMS-GC
              <MiniSpeechPlayer text={conclusion[0].description.join(`\n`)} />
            </div>
          </DialogTitle>
          <DialogDescription>
            Synthèse du projet de gestion des cours HMS-GC (Houssen Memorial
            School).
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4 text-sm text-slate-300">
          <section>
            <h3 className="text-base font-semibold text-white">Présentation</h3>
            <p>
              HMS-GC est une application web de gestion des cours complète,
              pensée pour accompagner le quotidien d&apos;un établissement
              (administrateurs, enseignants et élèves). Elle centralise dans une
              seule plateforme la gestion des utilisateurs, des classes, des
              élèves, des enseignants, des notes, des présences, de
              l&apos;emploi du temps, du cahier de texte, des ressources
              pédagogiques et des évaluations (exercices, quiz, examens,
              exposés/TP).
            </p>
          </section>
          <section>
            <h3 className="text-base font-semibold text-white">Points forts</h3>
            <ul className="list-disc pl-5 space-y-1">
              <li>
                Authentification par rôles (Admin, Professeur, Élève) avec
                contrôle d&apos;accès adapté à chaque profil.
              </li>
              <li>
                Gestion fine de la structure scolaire : niveaux, types de
                classes, classes, matières, genres, sessions scolaires.
              </li>
              <li>
                Suivi pédagogique riche : curriculum, leçons, exercices, quiz,
                examens, exposés/TP, avec saisie et consultation des notes.
              </li>
              <li>
                Emploi du temps interactif, génération automatique des
                répartitions, gestion des salles, saisons et horaires.
              </li>
              <li>
                Fiches de présence, cahier de texte, messagerie interne, médias
                et ressources pédagogiques.
              </li>
              <li>
                Tableaux de bord et exports (PDF) pour faciliter le reporting et
                l&apos;analyse.
              </li>
            </ul>
          </section>
          <section>
            <h3 className="text-base font-semibold text-white">
              Architecture technique
            </h3>
            <p>
              L&apos;application repose sur Next.js (React/TypeScript) pour
              l&apos;interface, Prisma pour l&apos;accès aux données (SQLite),
              une API RESTful organisée par entités, et des composants UI
              réutilisables dans un thème sombre cohérent. La gestion des états
              de page et des interactions temps réel (socket) améliore la
              réactivité.
            </p>
          </section>
          <section>
            <h3 className="text-base font-semibold text-white">Conclusion</h3>
            <p>
              HMS-GC constitue une solution intégrée et évolutive pour la
              gestion pédagogique et administrative d&apos;un établissement
              scolaire. Sa conception modulaire et son interface adaptée aux
              différents rôles favorisent une prise en main rapide et un suivi
              efficace des élèves. Les perspectives d&apos;amélioration incluent
              le renforcement de la sécurité, l&apos;optimisation des
              performances et l&apos;ajout de fonctionnalités analytiques
              avancées.
            </p>
          </section>
        </div>
        <div className="mt-4 flex justify-end">
          <Button variant="outline" onClick={onClose}>
            Fermer
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
