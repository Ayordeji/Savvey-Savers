'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  CheckCircle2, Circle, BarChart3, Plus, Trash2, Info, CalendarDays, Bell, Lock, PartyPopper,
} from 'lucide-react';
import OnboardingStepper from '@/components/onboarding/OnboardingStepper';
import OnboardingFooter from '@/components/onboarding/OnboardingFooter';
import { MAX_MONTHLY_SAVING_PER_MEMBER } from '@/lib/commitmentLimits';
import { ONBOARDING_CYCLE_YEAR, UNALLOCATED_MONTH, onboardingSeenKey } from '@/lib/onboarding';

export type OnboardingStage = 'READY' | 'AWAITING' | 'COMPLETE';

type CommitmentSummary = {
  id: string;
  displayId: string;
  amount: number;
  goal: string;
  collectionMonth: string;
  collectionYear: number;
};

type Props = {
  stage: OnboardingStage;
  user: { id: string; firstName: string; membershipFeeConfirmed: boolean };
  commitments: CommitmentSummary[];
};

const GREEN = '#1F5E3B';
const COMMITMENT_MONTHS = 12;

const gbp = (n: number) =>
  `£${n.toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/* ---------- small presentational helpers ---------- */

function Card({ children, tint = false }: { children: React.ReactNode; tint?: boolean }) {
  return (
    <div style={{
      backgroundColor: tint ? '#EEF5EF' : '#FFFFFF',
      border: `1px solid ${tint ? '#D3E6D8' : '#ECE8E2'}`,
      borderRadius: '14px',
      padding: '16px 18px',
    }}>
      {children}
    </div>
  );
}

function Row({ label, value, highlight }: { label: string; value: React.ReactNode; highlight?: boolean }) {
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', gap: '12px', padding: '7px 0', borderBottom: '1px solid #F1EEE8', fontSize: '0.86rem' }}>
      <span style={{ color: '#374151' }}>{label}</span>
      <span style={{ fontWeight: 700, color: highlight ? '#B45309' : '#111827', textAlign: 'right' }}>{value}</span>
    </div>
  );
}

function PrimaryButton({ children, onClick, disabled, type = 'button' }: { children: React.ReactNode; onClick?: () => void; disabled?: boolean; type?: 'button' | 'submit' }) {
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      style={{
        width: '100%',
        marginTop: '20px',
        padding: '14px',
        borderRadius: '12px',
        border: 'none',
        backgroundColor: disabled ? '#9CB5A6' : GREEN,
        color: '#FFFFFF',
        fontWeight: 700,
        fontSize: '0.95rem',
        cursor: disabled ? 'not-allowed' : 'pointer',
      }}
    >
      {children}
    </button>
  );
}

function Title({ children, sub }: { children: React.ReactNode; sub?: React.ReactNode }) {
  return (
    <div style={{ textAlign: 'center', marginBottom: '18px' }}>
      <h1 style={{ fontSize: '1.45rem', fontWeight: 800, fontFamily: 'var(--font-family-title)', color: '#111827', margin: 0, lineHeight: 1.25 }}>
        {children}
      </h1>
      {sub && <p style={{ fontSize: '0.88rem', color: '#374151', margin: '8px 0 0', lineHeight: 1.5 }}>{sub}</p>}
    </div>
  );
}

function BigTick() {
  return (
    <div style={{ display: 'flex', justifyContent: 'center', margin: '4px 0 16px' }}>
      <div style={{ width: '96px', height: '96px', borderRadius: '50%', backgroundColor: '#DDEEE2', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <CheckCircle2 size={64} color="#FFFFFF" fill={GREEN} strokeWidth={2} />
      </div>
    </div>
  );
}

function NextItem({ icon, title, text }: { icon: React.ReactNode; title: string; text: string }) {
  return (
    <div style={{ display: 'flex', gap: '12px', alignItems: 'flex-start' }}>
      <div style={{ color: GREEN, flexShrink: 0, marginTop: '2px' }}>{icon}</div>
      <div style={{ fontSize: '0.84rem', color: '#374151', lineHeight: 1.45 }}>
        <strong style={{ color: '#111827' }}>{title}</strong> – {text}
      </div>
    </div>
  );
}

function SlotBreakdown({ commitments, showMonth }: { commitments: CommitmentSummary[]; showMonth: boolean }) {
  if (commitments.length < 2) return null;
  return (
    <div style={{ marginTop: '10px' }}>
      <div style={{ fontSize: '0.78rem', fontWeight: 700, color: '#4B5563', margin: '4px 0 6px', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Your slots</div>
      {commitments.map((c, i) => (
        <div key={c.id} style={{ display: 'flex', justifyContent: 'space-between', gap: '10px', fontSize: '0.8rem', padding: '5px 0', color: '#374151', borderBottom: '1px dashed #ECE8E2' }}>
          <span>Slot {i + 1} · {c.goal}{showMonth ? ` · ${c.collectionMonth} ${c.collectionYear}` : ''}</span>
          <span style={{ fontWeight: 700, color: '#111827' }}>{gbp(c.amount)}</span>
        </div>
      ))}
    </div>
  );
}

/* ---------- main flow ---------- */

export default function OnboardingFlow({ stage, user, commitments }: Props) {
  const router = useRouter();
  const [view, setView] = useState<'READY' | 'COMMITMENT'>('READY');

  // "Onboarding Complete" is shown once per device; after that go straight to the dashboard
  const [completeChecked, setCompleteChecked] = useState(stage !== 'COMPLETE');
  useEffect(() => {
    if (stage !== 'COMPLETE') return;
    if (localStorage.getItem(onboardingSeenKey(user.id))) {
      router.replace('/dashboard');
    } else {
      setCompleteChecked(true);
    }
  }, [stage, user.id, router]);

  const totals = useMemo(() => {
    const monthly = commitments.reduce((s, c) => s + c.amount, 0);
    return { monthly, harvest: monthly * COMMITMENT_MONTHS };
  }, [commitments]);

  let content: React.ReactNode = null;

  if (stage === 'READY' && view === 'READY') {
    content = (
      <>
        <OnboardingStepper current={3} />
        <BigTick />
        <Title sub="You've successfully completed your personal details and account security.">
          Your Account is Ready!
        </Title>
        <Card tint>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '12px' }}>
            <BarChart3 size={22} color={GREEN} />
            <h2 style={{ fontSize: '1.05rem', fontWeight: 800, color: '#111827', margin: 0 }}>What&apos;s next?</h2>
          </div>
          {[
            { label: 'Personal details', state: 'Completed' },
            { label: 'Account security', state: 'Completed' },
            { label: 'Savings commitment', state: 'Next' },
          ].map((item) => (
            <div key={item.label} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '8px 0', borderTop: '1px solid #D3E6D8', fontSize: '0.86rem' }}>
              <span style={{ display: 'flex', alignItems: 'center', gap: '10px', color: '#111827', fontWeight: 600 }}>
                {item.state === 'Completed'
                  ? <CheckCircle2 size={18} color="#FFFFFF" fill={GREEN} />
                  : <Circle size={18} color="#6B7280" />}
                {item.label}
              </span>
              <span style={{ color: item.state === 'Completed' ? GREEN : '#B45309', fontWeight: 700, fontSize: '0.8rem' }}>{item.state}</span>
            </div>
          ))}
          <p style={{ fontSize: '0.84rem', color: '#374151', margin: '10px 0 0', lineHeight: 1.5 }}>
            Now set up your savings commitment to tell us how much you&apos;d like to save and your savings goal.
          </p>
        </Card>
        <PrimaryButton onClick={() => setView('COMMITMENT')}>Set Up My Savings Commitment</PrimaryButton>
      </>
    );
  } else if (stage === 'READY' && view === 'COMMITMENT') {
    content = <CommitmentForm onBack={() => setView('READY')} onSubmitted={() => router.refresh()} />;
  } else if (stage === 'AWAITING') {
    content = (
      <>
        <OnboardingStepper current={4} />
        <Title sub="Your savings commitment has been successfully submitted. We're now allocating your collection month(s).">
          Awaiting Collection Month Allocation
        </Title>
        <Card>
          <h2 style={{ fontSize: '1rem', fontWeight: 800, color: '#111827', margin: '0 0 6px' }}>Your Savings Commitment</h2>
          <Row label="Monthly contribution" value={gbp(totals.monthly)} />
          <Row label={commitments.length > 1 ? 'Savings goals' : 'Savings goal'} value={Array.from(new Set(commitments.map((c) => c.goal))).join(', ')} />
          <Row label="Number of slots" value={commitments.length} />
          <Row label="Commitment period" value={`${COMMITMENT_MONTHS} months`} />
          <Row label="Collection month" value="Awaiting allocation" highlight />
          <SlotBreakdown commitments={commitments} showMonth={false} />
        </Card>

        <h2 style={{ fontSize: '1.05rem', fontWeight: 800, color: '#111827', margin: '20px 0 12px' }}>What happens next?</h2>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <NextItem icon={<CalendarDays size={20} />} title="We'll allocate your collection month" text="the Savvey Savers team will complete your savings arrangement." />
          <NextItem icon={<Bell size={20} />} title="We'll notify you" text="you'll receive an email once your collection month has been allocated." />
          <NextItem icon={<Lock size={20} />} title="Your dashboard will become available" text="you can then access your personalised savings information." />
        </div>

        <div style={{ marginTop: '18px' }}>
          {user.membershipFeeConfirmed ? (
            <div style={{ display: 'flex', gap: '10px', alignItems: 'center', backgroundColor: '#FFF8E6', border: '1px solid #F5E1A4', borderRadius: '12px', padding: '12px 14px', fontSize: '0.85rem', color: '#111827', fontWeight: 600 }}>
              <Info size={18} color="#B45309" /> No further action is required from you at this stage.
            </div>
          ) : (
            <div style={{ display: 'flex', gap: '10px', alignItems: 'flex-start', backgroundColor: '#FFF8E6', border: '1px solid #F5E1A4', borderRadius: '12px', padding: '12px 14px', fontSize: '0.85rem', color: '#111827', lineHeight: 1.45 }}>
              <Info size={18} color="#B45309" style={{ flexShrink: 0, marginTop: '1px' }} />
              <span>
                <strong>Membership fee outstanding.</strong> Your collection month will be allocated once your membership fee has been confirmed by the admin team. If you&apos;ve already paid, no action is needed.
              </span>
            </div>
          )}
        </div>
      </>
    );
  } else if (stage === 'COMPLETE' && completeChecked) {
    const allocated = commitments.filter((c) => c.collectionMonth && c.collectionMonth !== UNALLOCATED_MONTH);
    const months = Array.from(new Set(allocated.map((c) => `${c.collectionMonth} ${c.collectionYear}`)));
    content = (
      <>
        <OnboardingStepper current={4} allDone />
        <Title>Onboarding Complete!</Title>
        <div style={{ display: 'flex', justifyContent: 'center', margin: '0 0 12px' }}>
          <div style={{ width: '84px', height: '84px', borderRadius: '50%', backgroundColor: '#FDF1DC', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <PartyPopper size={44} color="#C2410C" />
          </div>
        </div>
        <p style={{ textAlign: 'center', fontSize: '0.88rem', color: '#374151', margin: '0 0 18px', lineHeight: 1.5 }}>
          Your collection month has been allocated and your membership setup is complete.
        </p>
        <Card>
          <h2 style={{ fontSize: '1rem', fontWeight: 800, color: '#111827', margin: '0 0 6px' }}>Your Savings Arrangement</h2>
          <Row label="Monthly contribution" value={gbp(totals.monthly)} />
          <Row label={commitments.length > 1 ? 'Savings goals' : 'Savings goal'} value={Array.from(new Set(commitments.map((c) => c.goal))).join(', ')} />
          <Row label="Number of slots" value={commitments.length} />
          <Row label="Commitment period" value={`${COMMITMENT_MONTHS} months`} />
          <Row label={months.length > 1 ? 'Collection months' : 'Collection month'} value={<span style={{ color: GREEN }}>{months.join(', ')}</span>} />
          <SlotBreakdown commitments={commitments} showMonth />
        </Card>

        <h2 style={{ fontSize: '1.05rem', fontWeight: 800, color: '#111827', margin: '20px 0 12px' }}>What happens now?</h2>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', fontSize: '0.86rem', color: '#111827' }}>
          {[
            'Your personalised dashboard is now ready.',
            'Each month you’ll receive a Contribution Notice by email with the amount due and payment details.',
            'Once your payment is confirmed, you’ll receive a Contribution Receipt.',
          ].map((t) => (
            <div key={t} style={{ display: 'flex', gap: '10px', alignItems: 'flex-start', lineHeight: 1.45 }}>
              <CheckCircle2 size={18} color="#FFFFFF" fill={GREEN} style={{ flexShrink: 0 }} />
              <span>{t}</span>
            </div>
          ))}
        </div>

        <PrimaryButton
          onClick={() => {
            localStorage.setItem(onboardingSeenKey(user.id), new Date().toISOString());
            router.push('/dashboard');
          }}
        >
          Go to My Dashboard
        </PrimaryButton>
      </>
    );
  }

  return (
    <div style={{ minHeight: '100vh', display: 'flex', justifyContent: 'center', alignItems: 'flex-start', backgroundColor: 'var(--bg-main)', padding: '28px 14px', fontFamily: 'var(--font-family-body)' }}>
      <div style={{ width: '100%', maxWidth: '520px', backgroundColor: 'var(--bg-surface)', borderRadius: '24px', padding: '26px 22px', boxShadow: 'var(--shadow-lg)' }}>
        <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '16px' }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo_new-removebg-preview.png" alt="Savvey Savers Collective" style={{ width: '58px', height: '58px', objectFit: 'contain' }} />
        </div>
        {content ?? (
          <div style={{ display: 'flex', justifyContent: 'center', padding: '40px 0' }}>
            <div className="loading-spinner" />
          </div>
        )}
        <OnboardingFooter />
      </div>
    </div>
  );
}

/* ---------- Step 3: savings commitment form ---------- */

type Slot = { amount: string; goal: string };

function CommitmentForm({ onBack, onSubmitted }: { onBack: () => void; onSubmitted: () => void }) {
  const [amounts, setAmounts] = useState<string[]>([]);
  const [goals, setGoals] = useState<string[]>([]);
  const [slots, setSlots] = useState<Slot[]>([{ amount: '', goal: '' }]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    fetch('/api/admin/settings')
      .then((r) => r.json())
      .then((data) => {
        const amts = (Array.isArray(data.commitmentAmounts) ? data.commitmentAmounts : [])
          .filter((a: { enabled?: boolean }) => a.enabled !== false)
          .map((a: { amount: string | number }) => String(a.amount));
        const gls = (Array.isArray(data.savingGoals) ? data.savingGoals : [])
          .filter((g: { enabled?: boolean }) => g.enabled !== false)
          .map((g: { goal?: string; name?: string }) => g.goal || g.name || '')
          .filter(Boolean);
        setAmounts(amts);
        setGoals(gls);
      })
      .catch(() => setError('Could not load savings options. Please refresh the page.'));
  }, []);

  const monthlyTotal = slots.reduce((s, sl) => s + (parseFloat(sl.amount) || 0), 0);
  const overCap = monthlyTotal > MAX_MONTHLY_SAVING_PER_MEMBER;
  const incomplete = slots.some((sl) => !sl.amount || !sl.goal);

  const updateSlot = (idx: number, patch: Partial<Slot>) =>
    setSlots((prev) => prev.map((sl, i) => (i === idx ? { ...sl, ...patch } : sl)));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (incomplete) {
      setError('Please choose a monthly contribution and savings goal for each slot.');
      return;
    }
    if (overCap) {
      setError(`Your combined monthly contribution can't be more than ${gbp(MAX_MONTHLY_SAVING_PER_MEMBER)}.`);
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch('/api/admin/commitments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          slots: slots.map((sl) => ({ amount: sl.amount, goal: sl.goal })),
          amount: slots[0].amount,
          goal: slots[0].goal,
          collectionMonth: UNALLOCATED_MONTH,
          collectionYear: String(ONBOARDING_CYCLE_YEAR),
        }),
      });
      if (res.ok) {
        onSubmitted();
      } else {
        const data = await res.json().catch(() => ({}));
        setError(data.error || 'Could not submit your commitment. Please try again.');
        setSubmitting(false);
      }
    } catch {
      setError('A network error occurred. Please try again.');
      setSubmitting(false);
    }
  };

  const selectStyle: React.CSSProperties = { width: '100%', padding: '11px 12px', borderRadius: '10px', border: '1px solid #D6D3CC', backgroundColor: '#FFFFFF', fontSize: '0.9rem', color: '#111827' };
  const labelStyle: React.CSSProperties = { display: 'block', fontSize: '0.8rem', fontWeight: 600, color: '#374151', margin: '10px 0 5px' };

  return (
    <form onSubmit={handleSubmit}>
      <OnboardingStepper current={3} />
      <Title sub={`Create one or more savings slots, up to a combined monthly contribution of ${gbp(MAX_MONTHLY_SAVING_PER_MEMBER)}.`}>
        Savings Commitment
      </Title>

      {error && (
        <div style={{ backgroundColor: '#FEF2F2', border: '1px solid #FECACA', color: '#B91C1C', borderRadius: '10px', padding: '10px 14px', fontSize: '0.84rem', marginBottom: '14px', fontWeight: 500 }}>
          {error}
        </div>
      )}

      <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
        {slots.map((sl, idx) => (
          <div key={idx} style={{ border: '1px solid #ECE8E2', borderRadius: '14px', overflow: 'hidden', backgroundColor: '#FFFFFF' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', backgroundColor: '#EEF5EF', padding: '9px 14px' }}>
              <span style={{ fontWeight: 800, fontSize: '0.88rem', color: '#111827' }}>Slot {idx + 1}</span>
              {slots.length > 1 && (
                <button type="button" onClick={() => setSlots((prev) => prev.filter((_, i) => i !== idx))} aria-label={`Remove slot ${idx + 1}`} style={{ background: 'none', border: 'none', color: '#B91C1C', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: '0.78rem', fontWeight: 600 }}>
                  <Trash2 size={14} /> Remove
                </button>
              )}
            </div>
            <div style={{ padding: '4px 14px 14px' }}>
              <label style={labelStyle}>Monthly contribution *</label>
              <select required value={sl.amount} onChange={(e) => updateSlot(idx, { amount: e.target.value })} style={selectStyle}>
                <option value="">Select amount</option>
                {amounts.map((a) => <option key={a} value={a}>{gbp(Number(a))}</option>)}
              </select>
              <label style={labelStyle}>Savings goal *</label>
              <select required value={sl.goal} onChange={(e) => updateSlot(idx, { goal: e.target.value })} style={selectStyle}>
                <option value="">Select goal</option>
                {goals.map((g) => <option key={g} value={g}>{g}</option>)}
              </select>
              <label style={labelStyle}>Commitment period</label>
              <div style={{ ...selectStyle, backgroundColor: '#F7F6F3', color: '#374151' }}>{COMMITMENT_MONTHS} months (January – December {ONBOARDING_CYCLE_YEAR})</div>
            </div>
          </div>
        ))}
      </div>

      <button
        type="button"
        onClick={() => setSlots((prev) => [...prev, { amount: '', goal: prev[prev.length - 1]?.goal || '' }])}
        disabled={overCap}
        style={{ marginTop: '12px', display: 'inline-flex', alignItems: 'center', gap: '6px', background: 'none', border: 'none', color: overCap ? '#9CA3AF' : GREEN, fontWeight: 700, fontSize: '0.86rem', cursor: overCap ? 'not-allowed' : 'pointer', padding: 0 }}
      >
        <Plus size={16} /> Add another slot
      </button>

      <div style={{ marginTop: '16px', backgroundColor: '#FFF8E6', border: '1px solid #F5E1A4', borderRadius: '14px', padding: '14px 16px' }}>
        <h2 style={{ fontSize: '0.95rem', fontWeight: 800, color: '#B45309', margin: '0 0 6px' }}>Your commitment summary</h2>
        <Row label="Monthly contribution" value={<span style={{ color: overCap ? '#B91C1C' : '#111827' }}>{gbp(monthlyTotal)}</span>} />
        <Row label="Commitment period" value={`${COMMITMENT_MONTHS} months`} />
        <Row label="Number of slots" value={slots.length} />
        <div style={{ marginTop: '10px' }}>
          <div style={{ fontSize: '0.8rem', fontWeight: 700, color: '#B45309' }}>Expected Harvest Payout</div>
          <div style={{ fontSize: '1.6rem', fontWeight: 800, color: '#111827' }}>{gbp(monthlyTotal * COMMITMENT_MONTHS)}</div>
        </div>
        {overCap && (
          <div style={{ marginTop: '6px', fontSize: '0.8rem', color: '#B91C1C', fontWeight: 600 }}>
            This is over the {gbp(MAX_MONTHLY_SAVING_PER_MEMBER)} monthly maximum. Please reduce or remove a slot.
          </div>
        )}
      </div>

      <div style={{ display: 'flex', gap: '10px', alignItems: 'flex-start', marginTop: '14px', fontSize: '0.8rem', color: '#374151', lineHeight: 1.45 }}>
        <Info size={16} style={{ flexShrink: 0, marginTop: '1px' }} />
        <span>Your monthly contributions continue throughout the savings year, including after you receive your Harvest Payout. Your collection month is allocated by the Savvey Savers team.</span>
      </div>

      <div style={{ display: 'flex', gap: '10px' }}>
        <button type="button" onClick={onBack} style={{ flex: 1, marginTop: '20px', padding: '14px', borderRadius: '12px', border: '1px solid #D6D3CC', backgroundColor: '#FFFFFF', color: '#111827', fontWeight: 700, cursor: 'pointer' }}>
          Back
        </button>
        <div style={{ flex: 2 }}>
          <PrimaryButton type="submit" disabled={submitting || overCap}>
            {submitting ? 'Submitting...' : 'Submit Commitment'}
          </PrimaryButton>
        </div>
      </div>
    </form>
  );
}
