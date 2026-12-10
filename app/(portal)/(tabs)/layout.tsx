import { BottomNav } from "@/components/portal/bottom-nav/BottomNav";

export default function TabsLayout({ children }: LayoutProps<"/">) {
  return <>
    {children}
    <BottomNav />
  </>;
}
