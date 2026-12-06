import { headers } from "next/headers";
import { hostnameFromHostHeader } from "@/lib/public-routes";
import type { Metadata } from "next";
import { LoginForm } from "@/components/auth/login-form";

export const metadata: Metadata = {
  title: "تسجيل الدخول | OrderSawa"
};

export default async function LoginPage() {
  const request = await headers();
  const host = hostnameFromHostHeader(request.get("x-forwarded-host") ?? request.get("host"));
  return <LoginForm adminPortal={host.toLowerCase().startsWith("admin.")} />;
}
