import { PublicShell } from "@/components/public-shell";
// Publication and stock are read for each request, including signed-in admins.
export const dynamic = "force-dynamic";
export default function Layout({ children }: { children: React.ReactNode }) {
  return <PublicShell>{children}</PublicShell>;
}
