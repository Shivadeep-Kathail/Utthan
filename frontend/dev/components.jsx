import { useState } from 'react';
import { Package } from 'lucide-react';
import { ConfirmDialog } from '@/components/admin/ConfirmDialog';
import { Pager } from '@/components/admin/Pager';
import { MyDonations } from '@/components/campaigns/MyDonations';
import { PledgeTrack } from '@/components/campaigns/PledgeTrack';
import { StitchLegend, StitchTrack } from '@/components/campaigns/StitchTrack';
import { EmptyState } from '@/components/feedback/EmptyState';
import { ErrorSummary, FieldError } from '@/components/feedback/FieldError';
import { Notice } from '@/components/feedback/Notice';
import { Button } from '@/components/ui/button';
import { DatePicker } from '@/components/ui/date-picker';
import { Drawer, DrawerContent, DrawerTrigger } from '@/components/ui/drawer';
import { Input } from '@/components/ui/input';
import { PasswordInput } from '@/components/ui/password-input';
import { QuantityField } from '@/components/ui/quantity-field';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';
import { StatusTag } from '@/components/ui/status-tag';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { getCollectionDays } from '@/utils/donations';
import { formatCurrency } from '@/utils/format';
import { isDarkTheme, setDarkTheme } from '@/utils/theme';
import { withUnit } from '@/utils/units';

const inKg = (amount) => withUnit(amount, 'kg');

function Section({ title, children }) {
  return (
    <section className="border-t border-border py-8">
      <h2 className="mb-5 text-2xl font-semibold">{title}</h2>
      {children}
    </section>
  );
}

function Case({ title, isWide = false, children }) {
  return (
    <div className={isWide ? 'mb-6' : 'mb-6 max-w-2xl'}>
      <h3 className="mb-1 text-sm text-muted-foreground">{title}</h3>
      {children}
    </div>
  );
}

function Stitches() {
  const [chosen, setChosen] = useState(2);
  const [pledged, setPledged] = useState(0);
  const others = { goal: 40, given: 20, promised: 8 };
  const left = others.goal - others.given - others.promised - pledged;

  return (
    <Section title="Stitches">
      <StitchLegend
        className="mb-6"
        kinds={['given', 'promised', 'mine', 'needed', 'selected']}
      />
      <Case title="Blankets: choose some, then pledge them">
        <p className="text-xl font-semibold">
          {left} to go{chosen > 0 && `, ${left - chosen} after your pledge`}
        </p>
        <StitchTrack
          need="goods"
          goal={others.goal}
          given={others.given}
          promised={others.promised + pledged}
          mine={{ promised: pledged, selected: Math.min(chosen, left) }}
        />
        <div className="mt-4 flex flex-wrap items-start gap-3">
          <QuantityField name="Blankets" value={chosen} onChange={setChosen} max={left} />
          <Button
            disabled={chosen === 0 || chosen > left}
            onClick={() => { setPledged(pledged + chosen); setChosen(0); }}
          >
            Pledge {chosen} × Blankets
          </Button>
        </div>
      </Case>
      <Case title="₹2,50,000, you gave ₹2,500: your stitch is at least 6px wide">
        <StitchTrack
          need="money" goal={250000} given={162500} mine={{ given: 2500 }}
          format={formatCurrency}
        />
      </Case>
      <Case title="₹20,000, you gave ₹1">
        <StitchTrack
          need="money" goal={20000} given={15001} mine={{ given: 1 }}
          format={formatCurrency}
        />
      </Case>
      <Case title="50 kg rice, you gave 5 kg and promised 3 kg">
        <StitchTrack
          need="goods" goal={50} given={20} promised={9}
          mine={{ given: 5, promised: 3 }} format={inKg}
        />
      </Case>
      <Case title="25 places, you joined">
        <StitchTrack need="people" goal={25} given={11} mine={{ given: 1 }} />
      </Case>
      <Case title="No gifts yet">
        <StitchTrack need="money" goal={5000000} mine={{}} format={formatCurrency} />
      </Case>
      <Case title="Goal reached, nobody can give">
        <StitchTrack need="people" goal={18} given={18} />
      </Case>
    </Section>
  );
}

function Buttons() {
  const [look, setLook] = useState(null);

  return (
    <Section title="Buttons and questions">
      <div className="flex flex-wrap gap-3">
        <Button>Donate money</Button>
        <Button variant="outline">Choose pickup day</Button>
        <Button variant="secondary">Quiet, filled</Button>
        <Button variant="ghost">Quiet</Button>
        <Button variant="link">A link</Button>
        <Button state="sending">Send</Button>
        <Button disabled>Disabled</Button>
      </div>
      <div className="mt-4 flex flex-wrap gap-3">
        <Button variant="outline" onClick={() => setLook('strong')}>Cancel pledge</Button>
        <Button variant="outline" onClick={() => setLook('destructive')}>
          Delete my account
        </Button>
      </div>
      <ConfirmDialog
        key={look}
        open={look !== null}
        onOpenChange={(open) => { if (!open) setLook(null); }}
        title={look === 'strong' ? 'Cancel this pledge?' : 'Delete your account?'}
        description="The last button is dark for something serious, and orange-red only when something is deleted for good."
        subject={{ label: 'Example', name: '2 × Blankets, 5 kg Rice' }}
        confirmLabel={look === 'strong' ? 'Cancel pledge' : 'Yes, delete my account'}
        cancelLabel="Keep it"
        look={look ?? 'strong'}
        onConfirm={() => setLook(null)}
      />
    </Section>
  );
}

function Fields() {
  const [amount, setAmount] = useState({ zero: 0, most: 12, over: 15 });
  const [day, setDay] = useState('');
  const { first, last } = getCollectionDays();
  const change = (name) => (value) => setAmount({ ...amount, [name]: value });

  return (
    <Section title="Fields">
      <div className="mb-8 flex flex-wrap items-start gap-x-8 gap-y-5">
        <Case title="Nothing chosen">
          <QuantityField name="Blankets" value={amount.zero} onChange={change('zero')} max={12} />
        </Case>
        <Case title="As many as possible">
          <QuantityField name="Rice" unit="kg" value={amount.most} onChange={change('most')} max={12} />
        </Case>
        <Case title="Too many typed">
          <QuantityField name="Books" value={amount.over} onChange={change('over')} max={12} />
        </Case>
        <Case title="Disabled">
          <QuantityField name="Tents" value={0} onChange={() => {}} disabled />
        </Case>
      </div>
      <div className="grid max-w-2xl gap-5 sm:grid-cols-2">
        <div>
          <label htmlFor="dev-address" className="mb-1 block text-sm font-semibold">Pickup address</label>
          <Input id="dev-address" placeholder="House, street, city" />
        </div>
        <div>
          <span id="dev-day-label" className="mb-1 block text-sm font-semibold">Preferred day</span>
          <DatePicker
            id="dev-day" labelId="dev-day-label" value={day} onChange={setDay}
            min={first} max={last}
          />
        </div>
        <div>
          <label htmlFor="dev-upi" className="mb-1 block text-sm font-semibold">UPI ID</label>
          <Input id="dev-upi" defaultValue="meera" aria-invalid aria-describedby="dev-upi-error" />
          <FieldError id="dev-upi-error" className="mt-1.5">
            Enter a UPI ID such as name@bank.
          </FieldError>
        </div>
        <div>
          <label htmlFor="dev-password" className="mb-1 block text-sm font-semibold">Password</label>
          <PasswordInput id="dev-password" defaultValue="an example" />
        </div>
        <div>
          <span id="dev-sort" className="mb-1 block text-sm font-semibold">Sort</span>
          <Select defaultValue="new" items={{ new: 'Newest first', close: 'Closest to its goal' }}>
            <SelectTrigger aria-labelledby="dev-sort" className="w-full"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="new">Newest first</SelectItem>
              <SelectItem value="close">Closest to its goal</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div>
          <label htmlFor="dev-off" className="mb-1 block text-sm font-semibold">Disabled</label>
          <Input id="dev-off" disabled defaultValue="Can't be changed" />
        </div>
        <div className="sm:col-span-2">
          <label htmlFor="dev-story" className="mb-1 block text-sm font-semibold">Your story</label>
          <Textarea id="dev-story" placeholder="What happened, and what is needed?" />
        </div>
      </div>
    </Section>
  );
}

function Messages() {
  const [attempt, setAttempt] = useState(0);

  return (
    <Section title="Messages">
      <div className="grid max-w-2xl gap-3">
        <Notice title="This is your campaign" action={<Button variant="outline">End campaign</Button>}>
          You can follow what comes in below.
        </Notice>
        <Notice look="success" title="Goal reached">
          This campaign received everything it asked for.
        </Notice>
        <Notice look="warning" title="Payout details not set">
          Add them so we can send you the money.
        </Notice>
        <Notice look="error" title="This campaign was rejected">
          Please add a photo of the place.
        </Notice>
        <Button variant="outline" className="w-fit" onClick={() => setAttempt(attempt + 1)}>
          Show an error summary
        </Button>
        {attempt > 0 && (
          <ErrorSummary
            key={attempt}
            errors={[
              { id: 'dev-address', message: 'Enter the pickup address.' },
              { id: 'dev-upi', message: 'Enter a UPI ID such as name@bank.' },
            ]}
          />
        )}
        <div className="flex flex-wrap gap-2">
          <StatusTag tone="success">Active</StatusTag>
          <StatusTag tone="warning">Pending</StatusTag>
          <StatusTag tone="error">Rejected</StatusTag>
          <StatusTag>Closed</StatusTag>
          <StatusTag tone="done">Collected</StatusTag>
        </div>
        <EmptyState
          icon={Package}
          title="No pledges yet"
          action={<Button variant="outline">See campaigns</Button>}
        >
          Goods you promise are listed here until they are collected.
        </EmptyState>
        <Pager page={2} totalPages={7} total={64} noun="campaign" onChange={() => {}} />
      </div>
    </Section>
  );
}

const PLEDGE = {
  createdAt: '2026-12-26T10:00:00Z',
  preferredCollectionDate: '2027-01-02T00:00:00Z',
};

function Pledges() {
  return (
    <Section title="Pledges">
      <div className="grid max-w-3xl gap-5 md:grid-cols-2">
        {['pledged', 'collected', 'released', 'cancelled'].map((status) => (
          <div key={status} className="rounded-xl border border-border bg-card p-4">
            <h3 className="mb-3 text-lg font-semibold">2 × Blankets, 5 kg Rice</h3>
            <PledgeTrack pledge={{ ...PLEDGE, status }} viewer="donor">
              {status === 'pledged' && (
                <Button variant="outline" size="sm">Cancel pledge</Button>
              )}
            </PledgeTrack>
          </div>
        ))}
      </div>
    </Section>
  );
}

/** Donations of these amounts, one a day. A negative one was refunded. */
const giveDaily = (...amounts) =>
  amounts.map((amount, i) => ({
    _id: String(i),
    amount: Math.abs(amount),
    status: amount < 0 ? 'refunded' : 'captured',
    paidAt: new Date(2026, 11, i + 1).toISOString(),
  }));

function Donations() {
  const open = { status: 'active', amountNeeded: 50000, amountRaised: 7500 };
  return (
    <Section title="Your donations">
      {[
        ['One donation', giveDaily(2500), open],
        ['Three donations', giveDaily(500, 1000, 1000), open],
        ['Six donations', giveDaily(200, 300, 300, 400, 500, 800), open],
        ['One was refunded', giveDaily(500, -2000, 1000), open],
        ['All were refunded', giveDaily(-2000), open],
        ['Goal reached', giveDaily(500, 2000), { ...open, amountRaised: 50000 }],
        ['Ended early', giveDaily(2500), { ...open, status: 'closed' }],
        ['Without a goal, as on the dashboard', giveDaily(500, 2000), { title: 'Books' }],
      ].map(([title, donations, campaign], i) => (
        <Case key={title} title={title} isWide={i < 4}>
          <MyDonations donations={donations} campaign={campaign} />
        </Case>
      ))}
    </Section>
  );
}

function Rest() {
  return (
    <Section title="Tabs and drawer">
      <Tabs defaultValue="all" className="mb-5">
        <div className="-mx-1 overflow-x-auto p-1">
          <TabsList>
            <TabsTrigger value="all">All</TabsTrigger>
            <TabsTrigger value="money">Fundraising</TabsTrigger>
            <TabsTrigger value="goods">Goods donation</TabsTrigger>
          </TabsList>
        </div>
        <TabsContent value="all">Everything</TabsContent>
        <TabsContent value="money">Only money</TabsContent>
        <TabsContent value="goods">Only goods</TabsContent>
      </Tabs>
      <Drawer>
        <DrawerTrigger render={<Button variant="outline" />}>Open a drawer</DrawerTrigger>
        <DrawerContent title="Filters">
          <p className="pb-4">Filters and the menu open like this on phones.</p>
          <Button className="w-full">Show 64 campaigns</Button>
        </DrawerContent>
      </Drawer>
    </Section>
  );
}

function Components() {
  const [isDark, setIsDark] = useState(isDarkTheme);
  const switchTheme = () => {
    setDarkTheme(!isDark);
    setIsDark(!isDark);
  };

  return (
    <main className="mx-auto max-w-[1120px] px-4 py-8 md:px-9">
      <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-3xl font-semibold md:text-4xl">
          <span className="font-wordmark">Utthan</span> components
        </h1>
        <Button variant="outline" onClick={switchTheme}>
          {isDark ? 'Light' : 'Dark'} theme
        </Button>
      </div>
      <Stitches />
      <Buttons />
      <Fields />
      <Messages />
      <Pledges />
      <Donations />
      <Rest />
    </main>
  );
}

export { Components };
