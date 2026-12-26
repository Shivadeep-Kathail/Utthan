import { useEffect, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import { LayoutDashboard, Megaphone, Bell, Users } from 'lucide-react';

import { useAuth } from '@/context/AuthContext';
import { TYPE_ICONS } from '@/components/campaigns/typeIcons';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { MyCampaignsTab } from '@/components/dashboard/MyCampaignsTab';
import { MyDonationsTab } from '@/components/dashboard/MyDonationsTab';
import { ParticipationTab } from '@/components/dashboard/ParticipationTab';
import { NotificationsTab } from '@/components/dashboard/NotificationsTab';

const TABS = ['campaigns', 'donations', 'participation', 'notifications'];

/**
 * User dashboard page — tabbed container for activity data.
 *
 * Restructured: account-settings components moved to /profile (ProfilePage).
 * Tabs:
 *  - My Campaigns  → Phase 4b (list, edit, delete own campaigns)
 *  - My Donations  → Phase 6a (monetary donations + goods pledges)
 *  - Participation → Phase 6a (campaigns joined)
 *  - Notifications → Phase 8c (stored notifications)
 *
 * The open tab is in the address (?tab=), so the bell and the notifications
 * can link to it.
 */
function DashboardPage() {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const requested = searchParams.get('tab');
  const tab = TABS.includes(requested) ? requested : TABS[0];

  // On a phone, the open tab may be outside of the row that scrolls sideways
  const tabRow = useRef(null);
  useEffect(() => {
    tabRow.current
      .querySelector('[aria-selected="true"]')
      ?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [tab]);

  return (
    <section className="space-y-6 py-8">
      {/* Header */}
      <div className="flex items-center gap-3">
        <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10">
          <LayoutDashboard className="size-5 text-primary" aria-hidden="true" />
        </div>
        <div className="min-w-0">
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            Welcome, {user?.name?.split(' ')[0]}
          </h1>
          <p className="text-sm text-muted-foreground">
            Track your campaigns, donations, and notifications.
          </p>
        </div>
      </div>

      {/* Tabbed content */}
      <Tabs
        value={tab}
        onValueChange={(next) =>
          setSearchParams({ tab: next }, { replace: true, preventScrollReset: true })
        }
      >
        {/* Scrolls sideways on phones, where the tabs don't fit */}
        <div ref={tabRow} className="-mx-1 overflow-x-auto p-1">
          <TabsList>
            <TabsTrigger value="campaigns">
              <Megaphone className="size-4" data-icon="inline-start" aria-hidden="true" />
              My Campaigns
            </TabsTrigger>
            <TabsTrigger value="donations">
              <TYPE_ICONS.fundraising className="size-4" data-icon="inline-start" aria-hidden="true" />
              My Donations
            </TabsTrigger>
            <TabsTrigger value="participation">
              <Users className="size-4" data-icon="inline-start" aria-hidden="true" />
              Participation
            </TabsTrigger>
            <TabsTrigger value="notifications">
              <Bell className="size-4" data-icon="inline-start" aria-hidden="true" />
              Notifications
            </TabsTrigger>
          </TabsList>
        </div>

        <TabsContent value="campaigns">
          <MyCampaignsTab />
        </TabsContent>

        <TabsContent value="donations">
          <MyDonationsTab />
        </TabsContent>

        <TabsContent value="participation">
          <ParticipationTab />
        </TabsContent>

        <TabsContent value="notifications">
          <NotificationsTab />
        </TabsContent>
      </Tabs>
    </section>
  );
}

export default DashboardPage;
