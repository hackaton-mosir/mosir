import { CircleAlert } from "lucide-react";

export function FieldError({ id, children }: { id: string; children: React.ReactNode }) {
  return (
    <p id={id} role="alert" className="flex items-center gap-1.5 text-sm font-medium text-destructive">
      <CircleAlert className="size-4" aria-hidden /> {children}
    </p>
  );
}
