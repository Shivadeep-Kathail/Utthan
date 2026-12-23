import { LayoutDashboard, Megaphone, Heart, Bell, Users } from 'lucide-react';

import { useAuth } from '@/context/AuthContext';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { MyCampaignsTab } from '@/components/dashboard/MyCampaignsTab';
import { MyDonationsTab } from '@/components/dashboard/MyDonationsTab';
import { ParticipationTab } from '@/components/dashboard/ParticipationTab';

/**
 * User dashboard page — tabbed container for activity data.
 *
 * Restructured: account-settings components moved to /profile (ProfilePage).
 * Tabs:
 *  - My Campaigns  → Phase 4b (list, edit, delete own campaigns)
 *  - My Donations  → Phase 6a (monetary donations + goods pledges)
 *  - Participation → Phase 6a (campaigns joined)
 *  - Notifications → Phase 8 content (Socket.io-based)
 */
function DashboardPage() {
  const { user } = useAuth();

  return (
    <section className="space-y-6 py-8">
      {/* Header */}
      <div className="flex items-center gap-3">
        <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10">
          <LayoutDashboard className="size-5 text-primary" aria-hidden="true" />
        </div>
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            Welcome, {user?.name?.split(' ')[0]}
          </h1>
          <p className="text-sm text-muted-foreground">
            Track your campaigns, donations, and notifications.
          </p>
        </div>
      </div>

      {/* Tabbed content */}
      <Tabs defaultValue="campaigns">
        {/* Scrolls sideways on phones, where the tabs don't fit */}
        <div className="overflow-x-auto pb-1">
          <TabsList>
            <TabsTrigger value="campaigns">
              <Megaphone className="size-4" data-icon="inline-start" aria-hidden="true" />
              My Campaigns
            </TabsTrigger>
            <TabsTrigger value="donations">
              <Heart className="size-4" data-icon="inline-start" aria-hidden="true" />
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
          <div className="flex min-h-[40vh] items-center justify-center rounded-lg border border-dashed border-border p-8">
            <p className="text-sm text-muted-foreground">
              Real-time notifications will appear here. Coming soon.
            </p>
          </div>
        </TabsContent>
      </Tabs>
    </section>
  );
}

export default DashboardPage;
