import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Lock, Trash2, UserRound } from 'lucide-react';
import { ChangePasswordForm } from '@/components/dashboard/ChangePasswordForm';
import { DeleteAccountSection } from '@/components/dashboard/DeleteAccountSection';
import { SectionPicker } from '@/components/dashboard/SectionPicker';
import { SetPasswordSection } from '@/components/dashboard/SetPasswordSection';
import { UpdateProfileForm } from '@/components/dashboard/UpdateProfileForm';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useAuth } from '@/context/AuthContext';
import { useMediaQuery, WIDE } from '@/hooks/useMediaQuery';
import { useProfileForm } from '@/hooks/useProfileForm';

/** Something in this section is typed and not saved. */
function UnsavedDot() {
  return (
    <span className="flex items-center self-center">
      <span className="size-2 rounded-full bg-foreground" aria-hidden="true" />
      <span className="sr-only"> not saved</span>
    </span>
  );
}

/**
 * Somebody's own account, one section at a time. What they do on Utthan is on
 * DashboardPage.
 *
 * The open section is in the address (?section=). It is chosen in a menu at the
 * left, and below 960px in the same picker as on the dashboard. What is typed in
 * the details stays while another section is open. Passwords don't: their form
 * goes, with everything in it.
 */
function ProfilePage() {
  const { user } = useAuth();
  const hasMenu = useMediaQuery(WIDE);
  const [searchParams, setSearchParams] = useSearchParams();
  const details = useProfileForm();
  const [isLinkSent, setIsLinkSent] = useState(false);

  const sections = [
    {
      value: 'details',
      label: 'Your details',
      icon: UserRound,
      mark: details.isUnsaved && <UnsavedDot />,
      content: <UpdateProfileForm form={details} />,
    },
    user?.googleOnly
      ? {
        value: 'password',
        label: 'Set a password',
        icon: Lock,
        content: <SetPasswordSection isSent={isLinkSent} onSent={() => setIsLinkSent(true)} />,
      }
      : { value: 'password', label: 'Password', icon: Lock, content: <ChangePasswordForm /> },
    { value: 'delete', label: 'Delete account', icon: Trash2, content: <DeleteAccountSection /> },
  ];
  const requested = searchParams.get('section');
  const { value: section, label, content } =
    sections.find(({ value }) => value === requested) ?? sections[0];

  const open = (next) => {
    if (next === section) return;
    setSearchParams({ section: next }, { replace: true, preventScrollReset: true });
  };

  return (
    <div className="pt-2">
      <h1 className="text-3xl font-semibold md:text-4xl">Profile</h1>

      <Tabs
        orientation={hasMenu ? 'vertical' : 'horizontal'}
        value={section}
        onValueChange={open}
        className={hasMenu ? 'mt-12 gap-12 min-[75rem]:gap-14' : 'mt-6 gap-6'}
      >
        {hasMenu ? (
          <TabsList variant="menu" aria-label="Sections">
            {sections.map(({ value, label: name, icon: Icon, mark }) => (
              <TabsTrigger
                key={value}
                variant="menu"
                value={value}
                // 24px away from the others, with the 4px between all of them
                className={value === 'delete' && 'mt-5'}
              >
                <Icon aria-hidden="true" />
                {name}
                {mark}
              </TabsTrigger>
            ))}
          </TabsList>
        ) : (
          <SectionPicker sections={sections} value={section} onChange={open} />
        )}

        {/* A little longer than any section, so it is the same in all of them.
            It grows with error messages, and where a text needs one more line */}
        {hasMenu && (
          <div className="min-h-120 w-px shrink-0 bg-border" aria-hidden="true" data-slot="divider" />
        )}

        {/* Without the menu it is a part of the page like any other */}
        <TabsContent
          key={section}
          value={section}
          className="max-w-140 min-w-0"
          {...(!hasMenu && { role: 'region', 'aria-label': label })}
        >
          {content}
        </TabsContent>
      </Tabs>
    </div>
  );
}

export default ProfilePage;
