import { useState } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import * as authApi from '@/api/auth.api';
import { ConfirmDialog } from '@/components/admin/ConfirmDialog';
import { SettingsSection } from '@/components/dashboard/SettingsSection';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { PasswordInput } from '@/components/ui/password-input';
import { useAuth } from '@/context/AuthContext';
import { ERROR_CODES } from '@/utils/apiError';

const FIELD_ID = 'delete-account-check';

/** The receipts are with the donations, and only their owner can open them. */
function PrintFirst() {
  return (
    <p>
      <strong className="font-semibold">Print your receipts first.</strong> Nobody can open them
      after that. They are in{' '}
      <Link
        to="/dashboard?tab=donations"
        // The area around it can be hit too, so that it is large enough for a finger
        className="relative underline underline-offset-3 after:absolute after:-inset-x-2 after:-inset-y-3 hover:decoration-2"
      >
        My donations
      </Link>
      .
    </p>
  );
}

function List({ title, children }) {
  return (
    <section>
      <h3 className="font-semibold">{title}</h3>
      <ul className="mt-1 list-disc space-y-1 pl-5">{children}</ul>
    </section>
  );
}

/**
 * Erases the account for good, which also ends every session. What happens is
 * in backend/services/personalData.js. Change the texts here and on the privacy
 * page together with it.
 *
 * The server asks who it is: for the password, or for the email address of
 * people who only use Google.
 */
function DeleteAccountSection() {
  const { user, clearSession } = useAuth();
  const [isAsking, setIsAsking] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [typed, setTyped] = useState('');
  // { isWrong, message }: wrong is what was typed, or else something failed
  const [problem, setProblem] = useState(null);

  // Nothing that was typed stays when the question is closed
  const ask = (isOpen) => {
    setTyped('');
    setProblem(null);
    setIsAsking(isOpen);
  };

  const handleDelete = async () => {
    setIsDeleting(true);
    setProblem(null);
    try {
      await authApi.deleteMe(user.googleOnly ? { email: typed } : { password: typed });
      toast.success('Account deleted');
      ask(false);
      await clearSession();
    } catch (err) {
      const isWrong = err.code === ERROR_CODES.FORBIDDEN;
      setProblem({ isWrong, message: err.message });
      if (isWrong) document.getElementById(FIELD_ID)?.focus();
    } finally {
      setIsDeleting(false);
    }
  };

  const CheckInput = user?.googleOnly ? Input : PasswordInput;

  return (
    <SettingsSection
      title="Delete account"
      description="This erases your details for good. We ask you once more, and say what is erased and what stays."
    >
      <div className="space-y-5 text-sm">
        <PrintFirst />
        <Button variant="outline" className="max-sm:w-full" onClick={() => ask(true)}>
          Delete my account
        </Button>
      </div>

      <ConfirmDialog
        open={isAsking}
        onOpenChange={ask}
        title="Delete your account?"
        description="This can't be undone. Nobody can bring your account back."
        confirmLabel="Yes, delete my account"
        look="destructive"
        isLong
        disabled={typed === ''}
        loading={isDeleting}
        error={problem && !problem.isWrong && problem.message}
        onConfirm={handleDelete}
      >
        <div className="rounded-md bg-muted px-3 py-2.5"><PrintFirst /></div>
        <List title="This is erased">
          <li>Your name, email address, phone number and password</li>
          <li>Your pickup addresses, and your payout and contact details</li>
          <li>Your notifications</li>
        </List>
        <List title="This stays">
          <li>What you gave, pledged, joined and started, under the name “Deleted user”</li>
          <li>The texts and photos of your campaigns (closed ones stay public)</li>
          <li>Your name in notifications that others already have, for up to 90 days</li>
        </List>
        <p>
          Your live campaigns are hidden for good, your open pledges are cancelled, and your places
          in open campaigns are free for others.
        </p>
        <div className="border-t border-border pt-4">
          <Field
            id={FIELD_ID}
            label={user?.googleOnly ? 'Type your email address' : 'Enter your password'}
            hint={user?.googleOnly ? 'The one of your Google account, to show that it is you.' : 'To show that it is you.'}
            error={problem?.isWrong && problem.message}
          >
            {(props) => (
              <CheckInput
                {...props}
                {...(user?.googleOnly
                  ? { type: 'email', autoComplete: 'off' }
                  : { autoComplete: 'current-password' })}
                value={typed}
                onChange={(event) => setTyped(event.target.value)}
                readOnly={isDeleting}
              />
            )}
          </Field>
        </div>
      </ConfirmDialog>
    </SettingsSection>
  );
}

export { DeleteAccountSection };
