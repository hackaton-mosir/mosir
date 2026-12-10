import type { ReactNode } from "react";

export default function TabTemplate({ children }: { readonly children: ReactNode }) {
  return <div className="portal-tab-content flex min-w-0 flex-1 flex-col">{children}</div>;
}
