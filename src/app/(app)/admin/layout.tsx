import { requireRole } from "@/lib/auth";
import { AdminShell } from "@/components/admin/AdminShell";
import { contadoresDoPainel } from "@/lib/staff";

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const profile = await requireRole("admin");
  const contadores = await contadoresDoPainel();
  return (
    <AdminShell name={profile.full_name} permissions={(profile as any).permissions ?? null} contadores={contadores}>
      {children}
    </AdminShell>
  );
}
