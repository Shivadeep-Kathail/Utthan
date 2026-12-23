import { Users } from 'lucide-react';

/**
 * Admin User Management — placeholder for Phase 7b.
 */
function AdminUsersPage() {
  return (
    <div className="flex min-h-[40vh] items-center justify-center rounded-lg border border-dashed border-border p-8">
      <div className="flex flex-col items-center gap-3 text-center">
        <div className="flex size-12 items-center justify-center rounded-full bg-muted">
          <Users className="size-6 text-muted-foreground" aria-hidden="true" />
        </div>
        <div className="space-y-1">
          <h2 className="text-base font-semibold text-foreground">User Management</h2>
          <p className="text-sm text-muted-foreground">
            User management is coming soon.
          </p>
        </div>
      </div>
    </div>
  );
}

export default AdminUsersPage;
