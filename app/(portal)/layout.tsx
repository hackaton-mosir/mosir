import { SiteHeader } from "@/components/portal/site-header/SiteHeader";

export default function PortalLayout({ children }: LayoutProps<"/">) {
  // Each page owns a local Suspense boundary for instant sibling navigations.
  return <>
    <SiteHeader />
    {children}
  </>;
}
