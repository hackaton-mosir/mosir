import { StaffLogin } from "@/components/panel/staff-login";
import { LoginScreen } from "@/components/panel/login";

export default function Page() {
  return process.env.DEV_MODULES === "1" ? <LoginScreen /> : <StaffLogin />;
}
