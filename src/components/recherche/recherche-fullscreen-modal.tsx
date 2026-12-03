"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Maximize, Minus, Search, X } from "lucide-react";
import RechercheClient from "./recherche-client";
import { Tooltip } from "@/components/ui/tooltip";

type RechercheFullscreenModalProps = {
  open: boolean;
  minimized: boolean;
  onMinimizedChange: (minimized: boolean) => void;
  onOpenChange: (open: boolean) => void;
};

export function RechercheFullscreenModal({
  open,
  minimized,
  onMinimizedChange,
  onOpenChange,
}: RechercheFullscreenModalProps) {
  const [keepMounted, setKeepMounted] = useState(false);

  useEffect(() => {
    if (open) {
      setKeepMounted(true);
    } else {
      setKeepMounted(false);
      onMinimizedChange(false);
    }
  }, [open, onMinimizedChange]);

  useEffect(() => {
    if (!open || minimized) return;
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onOpenChange(false);
    };
    document.addEventListener("keydown", handleKey);
    return () => document.removeEventListener("keydown", handleKey);
  }, [open, minimized, onOpenChange]);

  useEffect(() => {
    if (!open || minimized) return;
    const original = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = original;
    };
  }, [open, minimized]);

  if (!keepMounted) return null;

  const fullscreen = open && !minimized;

  return createPortal(
    <>
      <div
        className={`fixed p-2 m-4 inset-0 z-50 ${fullscreen ? "animate-fadeIn" : "hidden"}`}
      >
        <div
          className="absolute inset-0 bg-black/60 backdrop-blur-sm"
          onClick={() => onOpenChange(false)}
        />
        <div className="absolute inset-0 overflow-hidden bg-[var(--surface)]">
          <div className="absolute top-3 right-3 z-10 flex gap-2">
            <Tooltip content="Réduire la recherche">
              <button
                type="button"
                onClick={() => onMinimizedChange(true)}
                aria-label="Réduire la recherche"
                className="flex h-8 w-8 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20 cursor-pointer"
              >
                <Minus className="h-4 w-4" />
              </button>
            </Tooltip>
            <Tooltip content="Fermer la recherche">
              <button
                type="button"
                onClick={() => onOpenChange(false)}
                aria-label="Fermer la recherche"
                className="flex h-8 w-8 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </Tooltip>
          </div>
          <div className="h-full w-full overflow-y-auto custom-scrollbar-hide">
            <RechercheClient />
          </div>
        </div>
      </div>

      {open && minimized && (
        <div className="fixed bottom-4 left-1/2 z-50 -translate-x-1/2 animate-fadeIn">
          <div className="flex items-center gap-2 rounded-full border border-[#1e293b] bg-[#111827] py-2 pl-4 pr-2 shadow-2xl">
            <Search className="h-4 w-4 text-[#67c7f5]" />
            <span className="text-sm font-medium text-[#f9f6f9]">
              Recherche
            </span>
            <Tooltip content="Afficher la recherche">
              <button
                type="button"
                onClick={() => onMinimizedChange(false)}
                aria-label="Afficher la recherche"
                className="flex h-7 w-7 items-center justify-center rounded-full text-[#d6d5de] transition hover:bg-[#1e293b] hover:text-[#00A3E0] cursor-pointer"
              >
                <Maximize className="h-4 w-4" />
              </button>
            </Tooltip>
            <Tooltip content="Fermer la recherche">
              <button
                type="button"
                onClick={() => onOpenChange(false)}
                aria-label="Fermer la recherche"
                className="flex h-7 w-7 items-center justify-center rounded-full text-[#d6d5de] transition hover:bg-[#1e293b] hover:text-[#f87171] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </Tooltip>
          </div>
        </div>
      )}
    </>,
    document.body,
  );
}
