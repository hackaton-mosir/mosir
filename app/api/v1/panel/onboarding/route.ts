import { route } from "@/src/server/http";
import { onboardingView } from "@/src/server/onboarding";
export const GET = route({ auth: { permission: "facility.onboard" }, handler: (_input, ctx) => onboardingView(ctx) });
