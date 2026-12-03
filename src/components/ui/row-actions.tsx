"use client";

import * as React from "react";
import { MoreVertical, Pencil, Trash2, ClipboardList } from "lucide-react";

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Tooltip } from "@/components/ui/tooltip";

import { cn } from "@/lib/utils";

type RowAction = {
  label: string;
  onClick: () => void;
  icon?: React.ReactNode;
  destructive?: boolean;
  disabled?: boolean;
};

type RowActionsProps = {
  actions: RowAction[];
  className?: string;
};

/** Couleur (texte + icône) associée à un libellé d'action. */
function toneClass(label: string): string {
  const l = label.trim().toLowerCase();
  if (l.startsWith("supprimer") || l.startsWith("arrêter") || l.startsWith("arreter")) {
    return "text-[#fa3737]";
  }
  if (l.startsWith("modifier")) return "text-[#24aff0]";
  if (l.startsWith("lancer")) return "text-[#67c7f5]";
  if (l.startsWith("suivis") || l.startsWith("réponses") || l.startsWith("reponses")) {
    return "text-[#3de67d]";
  }
  if (l.startsWith("valider") || l.startsWith("envoyer")) return "text-[#34d399]";
  if (l.startsWith("voir")) return "text-[#c352e6]";
  return "";
}

export function RowActions({ actions, className }: RowActionsProps) {
  const wrapperClassName = className
    ? cn("inline-flex", className)
    : "relative inline-flex ml-auto";

  return (
    <DropdownMenu>
      <Tooltip content="Actions" wrapperClassName={wrapperClassName}>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            className="flex h-7 w-7 items-center justify-center rounded-md text-[#94a3b8] transition-colors hover:bg-[#1e293b] hover:text-[#f9f6f9] cursor-pointer"
            onClick={(e) => e.stopPropagation()}
            aria-label="Actions"
          >
            <MoreVertical className="h-4 w-4" />
            <span className="sr-only">Actions</span>
          </button>
        </DropdownMenuTrigger>
      </Tooltip>
      <DropdownMenuContent
        align="end"
        className="min-w-[160px]"
        onClick={(e) => e.stopPropagation()}
      >
        {actions.map((action, idx) => (
          <DropdownMenuItem
            key={idx}
            onClick={action.onClick}
            disabled={action.disabled}
            className={cn("cursor-pointer", toneClass(action.label))}
          >
            <span className={cn("mr-1", toneClass(action.label))}>
              {action.icon ? (
                action.icon
              ) : action.label === "Modifier" ? (
                <Pencil className="w-4 h-4" />
              ) : action.label === "Supprimer" ? (
                <Trash2 className="w-4 h-4" />
              ) : action.label === "Suivis" ? (
                <ClipboardList className="w-4 h-4" />
              ) : (
                ""
              )}
            </span>
            {action.label}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
