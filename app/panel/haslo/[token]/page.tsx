import { Suspense } from "react";
import { PasswordScreen } from "@/components/panel/password";
export const metadata = { title: "Ustaw hasło · Sport po dzwonku", referrer: "no-referrer", robots: { index: false, follow: false } };
async function Password({ params }: { params: Promise<{ token: string }> }) { const { token } = await params; return <PasswordScreen token={token} />; }
export default function Page(props: { params: Promise<{ token: string }> }) { return <Suspense fallback={<p>Ładowanie…</p>}><Password {...props} /></Suspense>; }
