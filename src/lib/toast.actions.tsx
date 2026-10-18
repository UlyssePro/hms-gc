"use client";

import { toast } from "sonner";
import { Check, Info, X, TriangleAlert } from "lucide-react";

export interface ConfirmToastOptions {
  title: string;
  description?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
}

export const showConfirmToast = ({
  title,
  description,
  confirmLabel = "Confirmer",
  cancelLabel = "Annuler",
  destructive = false,
}: ConfirmToastOptions): Promise<boolean> => {
  return new Promise((resolve) => {
    const baseClass =
      "flex w-fit max-w-[calc(100vw-2rem)] items-start gap-3 rounded-xl border p-3 text-[rgb(243_244_246)] shadow-[0_16px_40px_rgba(0,0,0,0.38)]";

    const toastOptions = {
      class: baseClass,
      duration: Infinity,
    };

    toast(
      <div
        className={`${baseClass} ${destructive
          ? "border-slate-500/80 bg-rose-950/90"
          : "border-sky-300/80 bg-slate-900/95"
          }`}
      >
        <div className="shrink-0">
          {destructive ? (
            <div className="flex h-8 w-8 items-center justify-center rounded-full bg-rose-400/20">
              <TriangleAlert className="h-4 w-4 text-rose-300" />
            </div>
          ) : (
            <div className="flex h-8 w-8 items-center justify-center rounded-full bg-sky-400/20">
              <Info className="h-4 w-4 text-sky-300" />
            </div>
          )}
        </div>
        <div className="flex-1 space-y-1">
          <p className="font-medium">{title}</p>
          {description && (
            <p className="text-sm text-[rgb(156_163_175)]">{description}</p>
          )}
        </div>
      </div>,
      {
        ...toastOptions,
        action: (
          <div className="mt-3 flex items-center gap-2">
            <button
              onClick={() => {
                toast.dismiss();
                resolve(true);
              }}
              aria-label={confirmLabel}
              title={confirmLabel}
              className={`flex h-8 w-8 items-center justify-center rounded-lg transition-all ${destructive
                ? "bg-rose-400 text-rose-950 hover:bg-rose-300"
                : "bg-sky-400 text-slate-950 hover:bg-sky-300"
                }`}
            >
              <Check className="h-4 w-4" />
            </button>
            <button
              onClick={() => {
                toast.dismiss();
                resolve(false);
              }}
              aria-label={cancelLabel}
              title={cancelLabel}
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-500/80 text-slate-300 transition-all hover:bg-slate-700 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        ),
      },
    );
  });
}
