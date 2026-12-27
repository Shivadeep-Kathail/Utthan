import { useState } from 'react';
import { toast } from 'sonner';
import * as authApi from '@/api/auth.api';
import { ConfirmDialog } from '@/components/admin/ConfirmDialog';
import { SettingsSection } from '@/components/dashboard/SettingsSection';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/context/AuthContext';

/** Closes the account, which also ends every session. */
function DeleteAccountSection() {
  const { user, clearSession } = useAuth();
  const [isAsking, setIsAsking] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  const handleDelete = async () => {
    setIsDeleting(true);
    try {
      await authApi.deleteMe();
      toast.success('Account deleted');
      setIsAsking(false);
      await clearSession();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <SettingsSection
      title="Delete account"
      description="You will be logged out, and you won't be able to log in again."
    >
      <ul className="mb-5 list-disc space-y-1 pl-5 text-sm">
        <li>Your live campaigns will be hidden.</li>
        <li>Your open pledges will be cancelled.</li>
        <li>Your places in open campaigns will be freed for others.</li>
        <li>Your details, and the records of your campaigns and donations, will be kept.</li>
      </ul>
      <Button variant="outline" className="max-sm:w-full" onClick={() => setIsAsking(true)}>
        Delete my account
      </Button>

      <ConfirmDialog
        open={isAsking}
        onOpenChange={setIsAsking}
        title="Delete your account?"
        description="You will be logged out, and you won't be able to log in again. Your live campaigns will be hidden, your open pledges will be cancelled, and your places in open campaigns will be freed for others. Your details, and the records of your campaigns and donations, will be kept."
        subject={{ label: 'Account', name: user?.email }}
        confirmLabel="Yes, delete my account"
        look="destructive"
        loading={isDeleting}
        onConfirm={handleDelete}
      />
    </SettingsSection>
  );
}

export { DeleteAccountSection };
