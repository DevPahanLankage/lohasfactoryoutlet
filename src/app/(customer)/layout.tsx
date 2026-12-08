import { PublicShell } from "@/components/public-shell";
import { requireUser } from "@/features/auth/server/guards";
export default async function Layout({ children }: { children: React.ReactNode }) {
  // Authenticate before a nested loading boundary can start a streamed response.
  // Pages and services still repeat authorization; this preserves HTTP redirects.
  await requireUser();
  return <PublicShell>{children}</PublicShell>;
}
