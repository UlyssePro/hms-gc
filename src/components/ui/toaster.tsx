"use client";

import { Toaster as SonnerToaster } from "sonner";

export function Toaster() {
  return (
    <SonnerToaster
      theme="dark"
      position="top-right"
      closeButton
      expand
      visibleToasts={4}
      duration={4500}
      toastOptions={{
        style: {
          width: "max-content",
          height: "5.2rem",
          minHeight: "5.2rem",
          maxWidth: "calc(100vw - 2rem)",
          overflowWrap: "anywhere",
          display: "flex",
          alignItems: "center",
          padding: "0.75rem 1rem",
          borderRadius: "0.5rem",
          boxShadow: "0 16px 40px rgba(0, 0, 0, 0.38)",
          backdropFilter: "blur(10px)",
          backgroundColor: "rgba(15, 23, 42, 0.95)",
          color: "rgb(241, 245, 249)",
        },
        classNames: {
          toast:
            "group flex items-start gap-3 rounded-xl border bg-[rgb(15_23_42)/95] p-3 text-[rgb(241_245_249)] shadow-[0_16px_40px_rgba(0,0,0,0.38)] backdrop-blur-xl",
          title: "text-sm font-semibold leading-5 text-inherit",
          description: "mt-1 text-xs leading-5 text-[rgb(148_163_184)]",
          icon: "mt-0.5 h-5 w-5 shrink-0",
          success:
            "border-emerald-300/80 bg-emerald-950/80 text-emerald-300",
          error:
            "border-rose-300/80 bg-rose-950/80 text-rose-300",
          warning:
            "border-amber-300/80 bg-amber-950/80 text-amber-300",
          info: "border-sky-300/80 bg-sky-950/80 text-sky-300",
          actionButton:
            "rounded-lg bg-sky-400 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-sky-300",
          cancelButton:
            "rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700",
          closeButton:
            "right-2 top-2 h-6 w-6 rounded-md border-0 text-slate-500 opacity-0 transition-opacity hover:bg-slate-800 hover:text-slate-100 group-hover:opacity-100",
        },
      }}
    />
  );
}
