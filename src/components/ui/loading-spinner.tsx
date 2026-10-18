import { Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";

type LoadingSpinnerProps = {
  className?: string;
  size?: number;
  label?: string;
};

export function LoadingSpinner({
  className,
  size = 24,
  label = "Chargement...",
}: LoadingSpinnerProps) {
  return (
    <div className={cn("flex items-center justify-center gap-2", className)}>
      <Loader2 className="animate-spin text-slate-400" size={size} />
      {label ? (
        <span className="text-sm text-slate-400">{label}</span>
      ) : null}
    </div>
  );
}
