import { requireAdminPage } from "@/features/auth/server/guards";
import { AdminShell } from "@/features/admin/components/admin-shell";

export const dynamic = "force-dynamic";

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { user } = await requireAdminPage();
  return (
    <AdminShell email={user.email ?? "Administrator"}>{children}</AdminShell>
  );
}
