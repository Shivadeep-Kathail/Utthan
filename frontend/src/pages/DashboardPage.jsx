import { useEffect, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Bell, LayoutDashboard, Megaphone, Users } from 'lucide-react';
import { getMyCampaigns } from '@/api/campaigns.api';
import { getMyPledges } from '@/api/goodsDonations.api';
import { TYPE_ICONS } from '@/components/campaigns/typeIcons';
import { ManagePanel } from '@/components/dashboard/ManagePanel';
import { MyCampaignsTab } from '@/components/dashboard/MyCampaignsTab';
import { MyDonationsTab } from '@/components/dashboard/MyDonationsTab';
import { NotificationsTab } from '@/components/dashboard/NotificationsTab';
import { Overview } from '@/components/dashboard/Overview';
import { ParticipationTab } from '@/components/dashboard/ParticipationTab';
import { SectionPicker } from '@/components/dashboard/SectionPicker';
import { JoinedLabel } from '@/components/ui/joined';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useAuth } from '@/context/AuthContext';
import { useNotifications } from '@/context/notifications';
import { useList } from '@/hooks/useList';
import { useMediaQuery, WIDE } from '@/hooks/useMediaQuery';
import { useQuestion } from '@/hooks/useQuestion';
import { isFocusLost } from '@/utils/focus';

const SECTIONS = [
  { value: 'overview', label: 'Overview', icon: LayoutDashboard },
  { value: 'campaigns', label: 'My campaigns', icon: Megaphone },
  { value: 'donations', label: 'My donations', icon: TYPE_ICONS.fundraising },
  { value: 'participation', label: 'Participation', icon: Users },
  { value: 'notifications', label: 'Notifications', icon: Bell },
];

const loadCampaigns = async () => (await getMyCampaigns()).data?.campaigns ?? [];
const loadPledges = async () => (await getMyPledges()).data?.donations ?? [];

/**
 * What somebody does on Utthan: what needs them now, and then their campaigns,
 * donations, places and notifications. Their account is on ProfilePage.
 *
 * The open section is in the address (?tab=), so the bell and the notifications
 * can link to it. One about a released pledge also has its id (?pledge=). Below
 * 960px they are chosen in a menu instead of tabs.
 */
function DashboardPage() {
  const { user } = useAuth();
  const { unread } = useNotifications();
  const hasTabs = useMediaQuery(WIDE);
  const [searchParams, setSearchParams] = useSearchParams();
  const requested = searchParams.get('tab');
  const section = SECTIONS.find(({ value }) => value === requested) ?? SECTIONS[0];
  const { value: tab, label } = section;

  // Two sections need these, so they aren't loaded again between them
  const campaigns = useList(loadCampaigns, tab === 'overview' || tab === 'campaigns');
  const pledges = useList(loadPledges, tab === 'overview' || tab === 'donations');

  const open = (next) => {
    if (next !== tab) setSearchParams({ tab: next }, { replace: true, preventScrollReset: true });
  };

  // A link on the overview goes with it. The focus is then on the new section
  const panel = useRef(null);
  const lastTab = useRef(tab);
  useEffect(() => {
    if (lastTab.current === tab) return;
    lastTab.current = tab;
    if (isFocusLost()) panel.current.focus({ preventScroll: true });
  }, [tab]);

  // Which campaign is managed. The panel keeps it while it closes
  const managing = useQuestion();
  const opener = useRef(null);
  const manage = (campaign, need) => {
    opener.current = document.activeElement;
    managing.ask({ id: campaign._id, need });
  };

  // Its row may also go after the panel was closed, when the new list is there
  const { list: campaignList } = campaigns;
  useEffect(() => {
    if (!opener.current || opener.current.isConnected || !isFocusLost()) return;
    opener.current = null;
    panel.current.focus({ preventScroll: true });
  }, [campaignList]);

  const content = {
    overview: () => (
      <Overview campaigns={campaigns} pledges={pledges} unread={unread} onManage={manage} />
    ),
    campaigns: () => <MyCampaignsTab campaigns={campaigns} onManage={manage} />,
    donations: () => <MyDonationsTab pledges={pledges} chosenId={searchParams.get('pledge')} />,
    participation: () => <ParticipationTab />,
    notifications: () => <NotificationsTab />,
  };

  return (
    <div className="pt-2">
      <h1 className="text-3xl font-semibold [overflow-wrap:anywhere] md:text-4xl">
        Welcome, {user?.name?.split(' ')[0]}
      </h1>

      <Tabs value={tab} onValueChange={open} className="mt-6 gap-6">
        {hasTabs ? (
          <TabsList variant="joined" aria-label="Sections">
            {SECTIONS.map(({ value, label: name, icon: Icon }) => (
              <TabsTrigger key={value} variant="joined" value={value}>
                <Icon aria-hidden="true" />
                <JoinedLabel text={name} />
                {value === 'notifications' && unread > 0 && (
                  // As close to the name as another word
                  <span className="-ml-1 font-normal text-muted-foreground">
                    {' '}{unread}<span className="sr-only"> unread</span>
                  </span>
                )}
              </TabsTrigger>
            ))}
          </TabsList>
        ) : (
          <SectionPicker sections={SECTIONS} value={tab} onChange={open} />
        )}

        {/* Without tabs it is a part of the page like any other */}
        <TabsContent
          ref={panel}
          key={tab}
          value={tab}
          {...(!hasTabs && { role: 'region', 'aria-label': label })}
        >
          <h2 className="sr-only">{label}</h2>
          {content[tab]()}
        </TabsContent>
      </Tabs>

      <ManagePanel
        campaign={campaignList?.find(({ _id }) => _id === managing.about?.id)}
        firstNeed={managing.about?.need}
        open={managing.isOpen}
        onOpenChange={(isOpen) => { if (!isOpen) managing.close(); }}
        onChange={campaigns.reload}
        // What opened it may be gone, such as "1 pledge to collect"
        finalFocus={() => (opener.current?.isConnected ? opener.current : panel.current)}
      />
    </div>
  );
}

export default DashboardPage;
