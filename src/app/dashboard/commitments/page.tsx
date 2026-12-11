'use client';

import { useState, useEffect, useRef, Fragment, Suspense } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import { Search, Plus, Eye, Edit, Trash2, X, MoreVertical, BellRing, Check, PoundSterling, Calendar, ChevronDown, ChevronUp, ExternalLink, Banknote, ReceiptText, FileText, CheckCircle, Wallet, ArrowRight, ShieldCheck, Mail, Send } from 'lucide-react';
import { useDialog } from '@/context/DialogContext';
import PaginationControls from '../PaginationControls';
import styles from './commitments.module.css';
import { MAX_MONTHLY_SAVING_PER_MEMBER, COUNTED_COMMITMENT_STATUSES } from '@/lib/commitmentLimits';

interface Commitment {
  id: string;
  displayId?: string;
  memberId: string;
  memberName: string;
  amount: number;
  goal: string;
  collectionMonth: string;
  collectionYear: number;
  endDate: string;
  status: 'ACTIVE' | 'PENDING' | 'COMPLETED' | 'CANCELLED' | 'NOT_YET_STARTED';
  createdAt: string;
  payments?: Payment[];
  harvestAmount?: number | null;
  harvestReleasedAt?: string | null;
}

interface Payment {
  id: string;
  commitmentId: string;
  amount: number;
  month: string;
  year: number;
  status: 'PENDING' | 'CONFIRMED';
  createdAt: string;
  receiptUrl?: string | null;
}

interface User {
  id: string;
  name: string;
  email?: string;
  role: string;
  invitationId?: string;
}

export default function SavingsCommitmentsPage() {
  return (
    <Suspense fallback={<div>Loading commitments...</div>}>
      <CommitmentsContent />
    </Suspense>
  );
}

function CommitmentsContent() {
  const searchParams = useSearchParams();
  const dialog = useDialog();
  const [currentUser, setCurrentUser] = useState<{ id: string; role: 'ADMIN' | 'MEMBER'; displayId?: string; email?: string; name?: string; } | null>(null);
  const [commitments, setCommitments] = useState<Commitment[]>([]);
  const [paymentsMap, setPaymentsMap] = useState<Record<string, Payment[]>>({});
  const [users, setUsers] = useState<User[]>([]);

  // Selection & Bulk Delete states
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [isBulkDeleting, setIsBulkDeleting] = useState(false);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');

  const handleResetFilters = () => {
    setSearchQuery('');
    setStatusFilter('');
    setMonthFilter('');
    setYearFilter(new Date().getFullYear().toString());
    setCurrentPage(1);
  };
  const [yearFilter, setYearFilter] = useState(() => new Date().getFullYear().toString());
  const [sendEmailNotification, setSendEmailNotification] = useState(true);
  const [loading, setLoading] = useState(true);

  // Members: if nothing exists in the default (current) year but commitments exist in
  // another year (e.g. the 2027 cycle), switch the year filter so they can see them.
  const autoYearApplied = useRef(false);
  useEffect(() => {
    if (autoYearApplied.current || loading || currentUser?.role !== 'MEMBER' || commitments.length === 0) return;
    autoYearApplied.current = true;
    const years = commitments.map((c) => Number(c.collectionYear)).filter((y) => !Number.isNaN(y));
    if (years.length > 0 && !years.includes(Number(yearFilter))) {
      setYearFilter(String(Math.max(...years)));
    }
  }, [loading, currentUser, commitments, yearFilter]);

  // Settings configs
  const [goals, setGoals] = useState<{ name: string; enabled: boolean }[]>([]);
  const [amounts, setAmounts] = useState<{ amount: number; enabled: boolean }[]>([]);

  // UI expansion states
  const [openDropdownId, setOpenDropdownId] = useState<string | null>(null);

  // Modal states
  const [activeModal, setActiveModal] = useState<'NONE' | 'ADD' | 'EDIT' | 'REMINDER' | 'PAST_PAYMENT' | 'VIEW_COMMITMENT' | 'BULK_CONFIRM' | 'HARVEST_RELEASE'>('NONE');
  const [harvestTargetCmt, setHarvestTargetCmt] = useState<Commitment | null>(null);
  const [harvestHasDeductions, setHarvestHasDeductions] = useState(false);
  const [harvestDeductionAmount, setHarvestDeductionAmount] = useState('');
  const [harvestDeductionNote, setHarvestDeductionNote] = useState('');
  const [harvestSubmitting, setHarvestSubmitting] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [selectedCmt, setSelectedCmt] = useState<Commitment | null>(null);
  const cmtDrawerRef = useRef<HTMLDivElement>(null);
  const [viewCmtPayments, setViewCmtPayments] = useState<Payment[]>([]);
  const [viewCmtLoading, setViewCmtLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [formSubmitting, setFormSubmitting] = useState(false);
  const [selectedMonthsToConfirm, setSelectedMonthsToConfirm] = useState<string[]>([]);
  const [isConfirmingMonths, setIsConfirmingMonths] = useState(false);
  const [isEditingGoal, setIsEditingGoal] = useState(false);
  const [drawerGoal, setDrawerGoal] = useState('');
  const [isSavingGoal, setIsSavingGoal] = useState(false);
  const router = useRouter();

  useEffect(() => {
    if (errorMsg) {
      const timer = setTimeout(() => setErrorMsg(''), 5000);
      return () => clearTimeout(timer);
    }
  }, [errorMsg]);

  useEffect(() => {
    if (!openDropdownId) return;
    const handleOutsideClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      if (!target.closest(`.${styles.actionsDropdown}`)) {
        setOpenDropdownId(null);
      }
    };
    document.addEventListener('click', handleOutsideClick);
    return () => document.removeEventListener('click', handleOutsideClick);
  }, [openDropdownId]);

  // Add/Edit Commitment Fields
  const [formSaverId, setFormSaverId] = useState('');
  const [formAmount, setFormAmount] = useState('');
  const [formGoal, setFormGoal] = useState('');
  const [formSlots, setFormSlots] = useState<Array<{ amount: string; goal: string }>>([{ amount: '100', goal: '' }]);
  const [formMonth, setFormMonth] = useState('January');
  const [formYear, setFormYear] = useState('2027');
  const [formStatus, setFormStatus] = useState<'ACTIVE' | 'PENDING' | 'COMPLETED' | 'CANCELLED' | 'NOT_YET_STARTED'>('ACTIVE');

  // Reminder fields — now supports bulk (multiple commitments) and template selection
  const [reminderCmtIds, setReminderCmtIds] = useState<string[]>([]);
  const [reminderTemplateId, setReminderTemplateId] = useState<'14' | '27'>('27');

  // Past payment fields
  const [pastPayMonth, setPastPayMonth] = useState('January');
  const [pastPayCollectionMonth, setPastPayCollectionMonth] = useState('January');
  const [pastPaySendNotification, setPastPaySendNotification] = useState<'yes' | 'no'>('yes');
  const [receiptFile, setReceiptFile] = useState<File | null>(null);

  const months = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December'
  ];

  // Bulk confirm payment fields
  const [bulkConfirmMonth, setBulkConfirmMonth] = useState<string>(() => {
    const now = new Date();
    const prevMonthIdx = now.getMonth() - 1;
    const monthsArr = [
      'January', 'February', 'March', 'April', 'May', 'June',
      'July', 'August', 'September', 'October', 'November', 'December'
    ];
    return monthsArr[prevMonthIdx >= 0 ? prevMonthIdx : 11];
  });
  const [bulkConfirmYear, setBulkConfirmYear] = useState<string>(() => new Date().getFullYear().toString());
  const [bulkConfirmSendEmail, setBulkConfirmSendEmail] = useState<'yes' | 'no'>('yes');
  const [bulkConfirmSubmitting, setBulkConfirmSubmitting] = useState(false);

  const fetchInitialData = async () => {
    try {
      // Parallelize all initial fetches concurrently
      const [sessRes, meRes, cmtRes, settingsRes] = await Promise.all([
        fetch('/api/auth/session'),
        fetch('/api/admin/users'),
        fetch('/api/admin/commitments'),
        fetch('/api/admin/settings')
      ]);

      // 1. Session & Role
      if (sessRes.ok) {
        const sessData = await sessRes.json();
        if (sessData.loggedIn && sessData.user) {
          setCurrentUser(sessData.user);
        } else {
          setCurrentUser({ id: 'member', role: 'MEMBER' });
        }
      } else {
        setCurrentUser({ id: 'member', role: 'MEMBER' });
      }

      // 2. Users list
      if (meRes.ok) {
        const uList = await meRes.json();
        if (Array.isArray(uList)) {
          setUsers(uList.filter((u: any) => u.role === 'MEMBER'));
        }
      }

      // 3. Settings
      if (settingsRes.ok) {
        const sData = await settingsRes.json();
        setGoals(sData.savingGoals?.filter((g: any) => g.enabled) || []);
        setAmounts(sData.commitmentAmounts?.filter((a: any) => a.enabled) || []);
      }

      // 4. Commitments + Payments (payments are already embedded in c.payments from backend)
      if (cmtRes.ok) {
        const cmtData = await cmtRes.json();
        if (Array.isArray(cmtData)) {
          setCommitments(cmtData);

          const initialPaymentsMap: Record<string, Payment[]> = {};
          cmtData.forEach((c: any) => {
            initialPaymentsMap[c.id] = Array.isArray(c.payments) ? c.payments : [];
          });
          setPaymentsMap(initialPaymentsMap);
        }
      }
    } catch (err) {
      console.error('Error fetching commitments page data:', err);
    } finally {
      setLoading(false);
    }
  };

  const fetchPayments = async (cmtId: string) => {
    try {
      const res = await fetch(`/api/admin/payments?commitmentId=${cmtId}`);
      if (res.ok) {
        const data = await res.json();
        setPaymentsMap((prev) => ({ ...prev, [cmtId]: data }));
        setViewCmtPayments(data);
      }
    } catch (err) {
      console.error('Error fetching payments:', err);
    }
  };

  useEffect(() => {
    fetchInitialData();
  }, []);


  const handleOpenAddModal = () => {
    setErrorMsg('');
    const defaultAmt = amounts[0]?.amount.toString() || '100';
    const defaultGoal = goals[0]?.name || 'Savings';
    setFormSaverId(users[0]?.id || '');
    setFormAmount(defaultAmt);
    setFormGoal(defaultGoal);
    setFormSlots([{ amount: defaultAmt, goal: defaultGoal }]);
    setFormMonth(currentUser?.role === 'MEMBER' ? 'To be allocated' : 'January');
    setFormYear(currentUser?.role === 'ADMIN' ? '2026' : '2027');
    setActiveModal('ADD');
  };

  const handleOpenReminderModal = (presetTemplate?: '14' | '27' | any) => {
    setErrorMsg('');
    const chosenTemplate: '14' | '27' = presetTemplate === '14' || presetTemplate === '27' ? presetTemplate : '27';
    setReminderTemplateId(chosenTemplate);
    if (selectedIds.length > 0) {
      setReminderCmtIds([...selectedIds]);
    } else {
      // Pre-select active commitments that do not have a confirmed payment for current month
      const currentMonth = new Date().toLocaleString('en-GB', { month: 'long' });
      const currentYr = new Date().getFullYear();
      const unpaidCmts = commitments.filter(c => {
        if (c.status !== 'ACTIVE' && c.status !== 'PENDING') return false;
        const cPayments = paymentsMap[c.id] || [];
        const hasConfirmed = cPayments.some(
          p => p.month?.toLowerCase() === currentMonth.toLowerCase() && p.year === currentYr && p.status === 'CONFIRMED'
        );
        return !hasConfirmed;
      }).map(c => c.id);

      setReminderCmtIds(unpaidCmts.length > 0 ? unpaidCmts : commitments.filter(c => c.status === 'ACTIVE').map(c => c.id));
    }
    setActiveModal('REMINDER');
  };

  const handleOpenBulkConfirmModal = () => {
    if (selectedIds.length === 0) return;
    setErrorMsg('');
    setActiveModal('BULK_CONFIRM');
  };

  const handleBulkConfirmSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedIds.length === 0) return;
    setErrorMsg('');
    setBulkConfirmSubmitting(true);

    try {
      const res = await fetch('/api/admin/commitments/action', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'BULK_CONFIRM_PAYMENTS',
          commitmentIds: selectedIds,
          month: bulkConfirmMonth,
          year: bulkConfirmYear,
          sendNotification: bulkConfirmSendEmail === 'yes',
          sendEmail: bulkConfirmSendEmail === 'yes'
        })
      });

      const data = await res.json();
      if (res.ok) {
        await fetchInitialData();
        setActiveModal('NONE');
        setSelectedIds([]);
        let msg = `Successfully confirmed payments for ${data.confirmedCount} commitment(s) for ${bulkConfirmMonth} ${bulkConfirmYear}.`;
        if (data.alreadyConfirmedCount > 0) {
          msg += ` (${data.alreadyConfirmedCount} commitment(s) were already confirmed for this month and skipped).`;
        }
        await dialog.alert('Payments Confirmed', msg);
      } else {
        setErrorMsg(data.error || 'Failed to confirm payments.');
      }
    } catch (err) {
      console.error('Bulk confirm error:', err);
      setErrorMsg('A network error occurred while confirming payments.');
    } finally {
      setBulkConfirmSubmitting(false);
    }
  };

  const handleOpenViewCommitmentModal = async (cmt: Commitment) => {
    setSelectedCmt(cmt);
    setIsEditingGoal(false);
    setDrawerGoal(cmt.goal && cmt.goal !== 'Savings Goal' ? cmt.goal : 'Savings');
    setSelectedMonthsToConfirm([]);
    setViewCmtPayments(paymentsMap[cmt.id] || []);
    setViewCmtLoading(true);
    setDrawerOpen(true);
    if (typeof window !== 'undefined' && window.innerWidth < 1024) {
      setTimeout(() => {
        cmtDrawerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 80);
    }
    try {
      const res = await fetch(`/api/admin/payments?commitmentId=${cmt.id}`);
      if (res.ok) {
        const data = await res.json();
        setViewCmtPayments(data);
        setPaymentsMap((prev) => ({ ...prev, [cmt.id]: data }));
      }
    } catch (err) {
      console.error('Error fetching payments for view:', err);
    } finally {
      setViewCmtLoading(false);
    }
  };

  const handleOpenPastPaymentModal = (cmt: Commitment) => {
    setErrorMsg('');
    setSelectedCmt(cmt);
    setPastPayMonth('January');
    setPastPayCollectionMonth(cmt.collectionMonth || 'January');
    setPastPaySendNotification('no');
    setReceiptFile(null);
    setActiveModal('PAST_PAYMENT');
    setOpenDropdownId(null);
  };

  const handleOpenEditModal = (cmt: Commitment) => {
    setErrorMsg('');
    setSelectedCmt(cmt);
    setFormAmount(cmt.amount.toString());
    setFormGoal(cmt.goal && cmt.goal !== 'Savings Goal' ? cmt.goal : (goals[0]?.name || 'Savings'));
    setFormMonth(cmt.collectionMonth);
    setFormYear(cmt.collectionYear.toString());
    setFormStatus(cmt.status);
    setActiveModal('EDIT');
    setOpenDropdownId(null);
  };

  // Monthly saving cap (per member, per cycle year) shown in the Add modal
  const addTargetMemberId = currentUser?.role === 'ADMIN' ? formSaverId : currentUser?.id;
  const addTargetYear = currentUser?.role === 'MEMBER' ? '2027' : String(formYear);
  const existingMonthlyTotal = commitments
    .filter((c) => c.memberId === addTargetMemberId && String(c.collectionYear) === addTargetYear && COUNTED_COMMITMENT_STATUSES.includes(String(c.status)))
    .reduce((sum, c) => sum + (Number(c.amount) || 0), 0);
  const newSlotsMonthlyTotal = formSlots.reduce((sum, s) => sum + (parseFloat(s.amount) || 0), 0);
  const projectedMonthlyTotal = existingMonthlyTotal + newSlotsMonthlyTotal;
  const exceedsMonthlyCap = projectedMonthlyTotal > MAX_MONTHLY_SAVING_PER_MEMBER;
  const formatGbp = (n: number) => `£${n.toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  const handleAddSubmit = async (requestCollection: boolean) => {
    setErrorMsg('');
    if (exceedsMonthlyCap) {
      setErrorMsg(`The maximum a member can save is ${formatGbp(MAX_MONTHLY_SAVING_PER_MEMBER)} per month. Please reduce the slot amounts.`);
      return;
    }
    if (currentUser?.role === 'ADMIN' && !formSaverId) {
      setErrorMsg('Please select a member.');
      return;
    }

    setFormSubmitting(true);

    try {
      const res = await fetch('/api/admin/commitments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          memberId: currentUser?.role === 'ADMIN' ? formSaverId : undefined,
          slots: formSlots.map((s) => ({
            amount: s.amount,
            goal: s.goal || formSlots[0]?.goal || goals[0]?.name || 'Savings'
          })),
          amount: formSlots[0]?.amount || formAmount,
          goal: formSlots[0]?.goal || formGoal,
          collectionMonth: currentUser?.role === 'MEMBER' ? 'To be allocated' : formMonth,
          collectionYear: currentUser?.role === 'MEMBER' ? '2027' : formYear,
          requestCollection
        }),
      });

      if (res.ok) {
        // Refresh commitments
        const res2 = await fetch('/api/admin/commitments');
        if (res2.ok) {
          setCommitments(await res2.json());
        }
        // Show the year the new commitment belongs to, so it is visible straight away
        setYearFilter(currentUser?.role === 'MEMBER' ? '2027' : String(formYear));
        setActiveModal('NONE');
      } else {
        const data = await res.json();
        setErrorMsg(data.error || 'Failed to create commitment.');
      }
    } catch (err) {
      setErrorMsg('A network error occurred.');
    } finally {
      setFormSubmitting(false);
    }
  };

  const handleEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    if (!selectedCmt) return;

    setFormSubmitting(true);
    try {
      const res = await fetch('/api/admin/commitments', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: selectedCmt.id,
          amount: formAmount,
          goal: formGoal,
          collectionMonth: formMonth,
          collectionYear: formYear,
          status: formStatus
        })
      });

      if (res.ok) {
        // Refresh
        const res2 = await fetch('/api/admin/commitments');
        if (res2.ok) {
          setCommitments(await res2.json());
        }
        setActiveModal('NONE');
      } else {
        const data = await res.json();
        setErrorMsg(data.error || 'Failed to update commitment.');
      }
    } catch (err) {
      setErrorMsg('A network error occurred.');
    } finally {
      setFormSubmitting(false);
    }
  };

  const handleReminderSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    if (reminderCmtIds.length === 0) {
      setErrorMsg('Please select at least one savings commitment to send a reminder for.');
      return;
    }

    setFormSubmitting(true);
    let successCount = 0;
    let failCount = 0;

    try {
      for (const cmtId of reminderCmtIds) {
        const cmt = commitments.find((c) => c.id === cmtId);
        if (!cmt) continue;
        const res = await fetch('/api/admin/commitments/action', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'SEND_REMINDER',
            memberId: cmt.memberId,
            commitmentId: cmtId,
            templateId: reminderTemplateId
          })
        });
        if (res.ok) successCount++;
        else failCount++;
      }

      const reminderLabel = reminderTemplateId === '27' ? 'overdue payment reminder' : 'payment reminder';
      if (failCount === 0) {
        await dialog.alert('Reminders Dispatched', `Successfully sent ${successCount} ${reminderLabel}${successCount > 1 ? 's' : ''}!`);
      } else {
        await dialog.alert('Partial Success', `Sent ${successCount} ${reminderLabel}s successfully. ${failCount} failed.`);
      }
      setActiveModal('NONE');
    } catch (err) {
      setErrorMsg('A network error occurred.');
    } finally {
      setFormSubmitting(false);
    }
  };

  const handlePastPaymentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    if (!selectedCmt) return;

    setFormSubmitting(true);
    try {
      const res = await fetch('/api/admin/commitments/action', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'RECORD_PAST_PAYMENT',
          commitmentId: selectedCmt.id,
          month: pastPayMonth,
          year: selectedCmt.collectionYear,
          amount: selectedCmt.amount,
          collectionMonth: pastPayCollectionMonth,
          sendNotification: pastPaySendNotification === 'yes'
        })
      });

      if (res.ok) {
        fetchPayments(selectedCmt.id);
        setActiveModal('NONE');
        router.refresh();
        await dialog.alert('Success', 'Past payment recorded successfully.');
      } else {
        const data = await res.json();
        setErrorMsg(data.error || 'Failed to record payment.');
      }
    } catch (err) {
      setErrorMsg('A network error occurred.');
    } finally {
      setFormSubmitting(false);
    }
  };

  const handleConfirmPayment = async (paymentId: string | undefined, commitmentId: string) => {
    const emailNoticeText = sendEmailNotification
      ? 'A confirmation email receipt will be sent to the member.'
      : 'Confirmation email is muted (no email will be sent).';
    if (!(await dialog.confirm('Confirm Payment', `Confirm receipt of this contribution payment? ${emailNoticeText}`, 'Proceed', 'Cancel'))) return;
    try {
      const res = await fetch('/api/admin/commitments/action', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'CONFIRM_PAYMENT',
          paymentId: paymentId || undefined,
          commitmentId,
          sendNotification: sendEmailNotification,
          sendEmail: sendEmailNotification
        })
      });

      if (res.ok) {
        // Refresh commitments
        const res2 = await fetch('/api/admin/commitments');
        if (res2.ok) {
          setCommitments(await res2.json());
        }
        await fetchPayments(commitmentId);
        await dialog.alert('Success', 'Payment confirmed successfully. The commitment now shows as Payment Done.');
      } else {
        const data = await res.json();
        await dialog.alert('Error', data.error || 'Failed to confirm payment.');
      }
    } catch (err) {
      console.error('Error confirming payment:', err);
      await dialog.alert('Error', 'A network error occurred while confirming payment.');
    }
  };

  const handleReleaseHarvest = (cmtId: string) => {
    setOpenDropdownId(null);
    const cmt = commitments.find((c) => c.id === cmtId) || selectedCmt;
    if (!cmt) return;
    setHarvestTargetCmt(cmt);
    setHarvestHasDeductions(false);
    setHarvestDeductionAmount('');
    setHarvestDeductionNote('');
    setErrorMsg('');
    setActiveModal('HARVEST_RELEASE');
  };

  const handleConfirmHarvestRelease = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!harvestTargetCmt) return;
    setErrorMsg('');

    const targetTotal = (Number(harvestTargetCmt.amount) || 0) * 12;
    const deduction = harvestHasDeductions ? Math.max(0, parseFloat(harvestDeductionAmount) || 0) : 0;
    if (harvestHasDeductions && deduction > targetTotal) {
      setErrorMsg('Deduction amount cannot exceed the target harvest total.');
      return;
    }

    setHarvestSubmitting(true);
    try {
      const res = await fetch('/api/admin/commitments/action', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'RELEASE_HARVEST',
          commitmentId: harvestTargetCmt.id,
          deductionAmount: deduction,
          deductionNote: harvestHasDeductions ? harvestDeductionNote.trim() : ''
        })
      });

      if (res.ok) {
        const res2 = await fetch('/api/admin/commitments');
        if (res2.ok) {
          const freshList = await res2.json();
          setCommitments(freshList);
          if (selectedCmt && selectedCmt.id === harvestTargetCmt.id) {
            const freshSelected = freshList.find((c: any) => c.id === harvestTargetCmt.id);
            if (freshSelected) {
              setSelectedCmt(freshSelected);
            }
          }
        }
        setActiveModal('NONE');
        router.refresh();
        await dialog.alert('Success', 'Harvest payout released, statement recorded, and member notified.');
      } else {
        const data = await res.json();
        setErrorMsg(data.error || 'Failed to release harvest payout.');
      }
    } catch (err) {
      console.error('Error releasing harvest:', err);
      setErrorMsg('A network error occurred while releasing harvest.');
    } finally {
      setHarvestSubmitting(false);
    }
  };

  const handleToggleMonthProgress = async (mName: string, mIdx: number) => {
    if (!selectedCmt || currentUser?.role !== 'ADMIN') return;
    
    const fullMonthName = months.find(m => m.toLowerCase().startsWith(mName.toLowerCase())) || mName;
    const cmtPayments = paymentsMap[selectedCmt.id] || viewCmtPayments || [];
    const existingPayment = cmtPayments.find(p => 
      p.month?.toLowerCase().startsWith(mName.toLowerCase()) && p.status === 'CONFIRMED'
    );
    const isPaid = !!existingPayment;

    if (isPaid) {
      const confirmRemove = await dialog.confirm(
        'Update Payment Progress',
        `${fullMonthName} ${selectedCmt.collectionYear} is currently marked as PAID (£${Number(selectedCmt.amount).toFixed(2)}). Do you want to unmark this payment?`,
        'Unmark Payment',
        'Keep As Paid'
      );
      if (!confirmRemove) return;

      try {
        const res = await fetch('/api/admin/commitments/action', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'UNMARK_PAYMENT',
            commitmentId: selectedCmt.id,
            paymentId: existingPayment?.id,
            month: fullMonthName,
            year: selectedCmt.collectionYear
          })
        });
        if (res.ok) {
          await fetchPayments(selectedCmt.id);
          await fetchInitialData();
          await dialog.alert('Payment Updated', `${fullMonthName} payment has been unmarked.`);
        } else {
          const errData = await res.json();
          await dialog.alert('Error', errData.error || 'Failed to unmark payment.');
        }
      } catch (err) {
        console.error(err);
        await dialog.alert('Error', 'A network error occurred while unmarking payment.');
      }
    } else {
      const emailNoticeText = sendEmailNotification ? ' (Confirmation email will be sent)' : ' (Email confirmation is muted)';
      const confirmAdd = await dialog.confirm(
        'Confirm Payment Progress',
        `Mark payment for ${fullMonthName} ${selectedCmt.collectionYear} (£${Number(selectedCmt.amount).toFixed(2)}) as received for ${selectedCmt.memberName}?${emailNoticeText}`,
        'Confirm Payment',
        'Cancel'
      );
      if (!confirmAdd) return;

      try {
        const res = await fetch('/api/admin/commitments/action', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'RECORD_PAST_PAYMENT',
            commitmentId: selectedCmt.id,
            month: fullMonthName,
            year: selectedCmt.collectionYear,
            amount: selectedCmt.amount,
            sendNotification: sendEmailNotification ? 'yes' : 'no',
            sendEmail: sendEmailNotification
          })
        });
        if (res.ok) {
          await fetchPayments(selectedCmt.id);
          await fetchInitialData();
          await dialog.alert('Payment Recorded', `Payment for ${fullMonthName} ${selectedCmt.collectionYear} recorded successfully.`);
        } else {
          const data = await res.json();
          await dialog.alert('Error', data.error || 'Failed to record payment.');
        }
      } catch (err) {
        console.error(err);
        await dialog.alert('Error', 'A network error occurred while recording payment.');
      }
    }
  };

  const handleToggleMonthSelection = (mName: string) => {
    setSelectedMonthsToConfirm(prev =>
      prev.includes(mName) ? prev.filter(m => m !== mName) : [...prev, mName]
    );
  };

  const handleSelectAllDueMonths = () => {
    if (!selectedCmt) return;
    const cmtPayments = paymentsMap[selectedCmt.id] || viewCmtPayments || [];
    const cYear = Number(selectedCmt.collectionYear) || currentYearNum;
    const now = new Date();
    const currentYear = now.getFullYear();
    const currentMonthIdx = now.getMonth();

    let maxIdx = 11;
    if (cYear === currentYear) {
      maxIdx = currentMonthIdx;
    } else if (cYear > currentYear) {
      maxIdx = -1;
    }

    if (maxIdx < 0) return;

    const unconfirmedDue = monthNamesList.filter((mName, mIdx) => {
      if (mIdx > maxIdx) return false;
      const isPaid = cmtPayments.some(p => p.month?.toLowerCase().startsWith(mName.toLowerCase()) && p.status === 'CONFIRMED');
      return !isPaid;
    });

    setSelectedMonthsToConfirm(unconfirmedDue);
  };

  const handleConfirmSelectedMonths = async () => {
    if (!selectedCmt || currentUser?.role !== 'ADMIN' || selectedMonthsToConfirm.length === 0) return;

    const sortedSelected = [...selectedMonthsToConfirm].sort((a, b) => {
      const aIdx = monthNamesList.indexOf(a);
      const bIdx = monthNamesList.indexOf(b);
      return aIdx - bIdx;
    });

    const fullNames = sortedSelected.map(mName => months.find(m => m.toLowerCase().startsWith(mName.toLowerCase())) || mName);
    const totalAmount = sortedSelected.length * Number(selectedCmt.amount);

    const confirm = await dialog.confirm(
      'Confirm Multiple Payments',
      `Mark payments for ${fullNames.join(', ')} ${selectedCmt.collectionYear} (Total: £${totalAmount.toFixed(2)}) as received for ${selectedCmt.memberName}?\n\n(Confirmation email receipts will be dispatched to the member).`,
      `Confirm ${sortedSelected.length} Payment${sortedSelected.length > 1 ? 's' : ''}`,
      'Cancel'
    );
    if (!confirm) return;

    setIsConfirmingMonths(true);
    try {
      let successCount = 0;
      for (const mName of sortedSelected) {
        const fullMonthName = months.find(m => m.toLowerCase().startsWith(mName.toLowerCase())) || mName;
        const res = await fetch('/api/admin/commitments/action', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'RECORD_PAST_PAYMENT',
            commitmentId: selectedCmt.id,
            month: fullMonthName,
            year: selectedCmt.collectionYear,
            amount: selectedCmt.amount,
            sendNotification: 'yes',
            sendEmail: true
          })
        });
        if (res.ok) {
          successCount++;
        }
      }

      await fetchPayments(selectedCmt.id);
      await fetchInitialData();
      setSelectedMonthsToConfirm([]);
      await dialog.alert(
        'Payments Recorded',
        `Successfully confirmed payments for ${successCount} month${successCount > 1 ? 's' : ''} for ${selectedCmt.memberName}.`
      );
    } catch (err) {
      console.error('Error confirming batch payments:', err);
      await dialog.alert('Error', 'A network error occurred while confirming payments.');
    } finally {
      setIsConfirmingMonths(false);
    }
  };

  const handleDeleteCommitment = async (cmt: Commitment) => {
    setOpenDropdownId(null);
    const isCancelled = cmt.status === 'CANCELLED';
    
    if (isCancelled) {
      if (!(await dialog.confirm('Permanently Delete Commitment', 'Are you sure you want to PERMANENTLY delete this savings commitment? This action cannot be undone and it will be removed from all records.'))) return;
    } else {
      if (!(await dialog.confirm('Cancel Savings Commitment', 'Are you sure you want to cancel this savings commitment? The record will be safely archived.'))) return;
    }

    try {
      const res = await fetch(`/api/admin/commitments?id=${cmt.id}`, {
        method: 'DELETE'
      });

      if (res.ok) {
        // Refresh
        const res2 = await fetch('/api/admin/commitments');
        if (res2.ok) {
          setCommitments(await res2.json());
        }
        router.refresh();
        await dialog.alert('Success', isCancelled ? 'Commitment permanently deleted.' : 'Commitment cancelled successfully.');
      } else {
        const data = await res.json();
        await dialog.alert('Delete Failed', data.error || 'Failed to delete commitment.');
      }
    } catch (err) {
      console.error('Error deleting commitment:', err);
      await dialog.alert('Error', 'A network error occurred while deleting commitment.');
    }
  };

  const handleSelectAll = (checked: boolean) => {
    if (checked) {
      setSelectedIds(filteredCommitments.map((c) => c.id));
    } else {
      setSelectedIds([]);
    }
  };

  const handleSelectCommitment = (id: string, checked: boolean) => {
    if (checked) {
      setSelectedIds([...selectedIds, id]);
    } else {
      setSelectedIds(selectedIds.filter((item) => item !== id));
    }
  };

  const handleBulkDelete = async () => {
    if (selectedIds.length === 0) return;
    const confirmDelete = await dialog.confirm(
      'Delete Selected Commitments',
      `Are you sure you want to delete ${selectedIds.length} selected savings commitments? They will be safely archived under Deleted Records.`
    );
    if (!confirmDelete) return;

    setIsBulkDeleting(true);
    try {
      const res = await fetch(`/api/admin/commitments?ids=${selectedIds.join(',')}`, {
        method: 'DELETE'
      });
      if (res.ok) {
        setSelectedIds([]);
        const res2 = await fetch('/api/admin/commitments');
        if (res2.ok) {
          setCommitments(await res2.json());
        }
      } else {
        const data = await res.json();
        await dialog.alert('Bulk Delete Failed', data.error || 'Failed to delete commitments.');
      }
    } catch (err) {
      await dialog.alert('Error', 'A network error occurred while deleting commitments.');
    } finally {
      setIsBulkDeleting(false);
    }
  };

  const [statusFilter, setStatusFilter] = useState('');
  const [monthFilter, setMonthFilter] = useState('');

  useEffect(() => {
    const m = searchParams.get('month');
    const y = searchParams.get('year');
    const s = searchParams.get('status');
    const id = searchParams.get('id');
    const search = searchParams.get('search');
    if (m) setMonthFilter(m);
    if (y) setYearFilter(y);
    if (s) setStatusFilter(s);
    if (search) setSearchQuery(search);
    if (id && commitments.length > 0) {
      const match = commitments.find(c => c.id === id || c.displayId === id);
      if (match) {
        handleOpenViewCommitmentModal(match);
      }
    }
  }, [searchParams, commitments]);

  const currentYearNum = new Date().getFullYear();

  const toggleDropdown = (cmtId: string) => {
    const isOpening = openDropdownId !== cmtId;
    setOpenDropdownId(isOpening ? cmtId : null);
    if (isOpening && !paymentsMap[cmtId]) {
      fetchPayments(cmtId);
    }
  };

  const [sortConfig, setSortConfig] = useState<{ key: string; direction: 'asc' | 'desc' } | null>({ key: 'id', direction: 'desc' });

  const requestSort = (key: string) => {
    let direction: 'asc' | 'desc' = 'asc';
    if (sortConfig && sortConfig.key === key && sortConfig.direction === 'asc') {
      direction = 'desc';
    }
    setSortConfig({ key, direction });
  };  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(10);

  const filteredCommitments = commitments.filter((c) => {
    if (currentUser?.role === 'MEMBER') {
      const myKeys = [
        currentUser.id,
        currentUser.displayId,
        currentUser.email,
        currentUser.name
      ].filter(Boolean).map(k => String(k).toLowerCase().trim());

      const cMemberId = c.memberId ? String(c.memberId).toLowerCase().trim() : '';
      const cMemberName = c.memberName ? String(c.memberName).toLowerCase().trim() : '';

      const isMyCmt = myKeys.includes(cMemberId) || myKeys.includes(cMemberName);
      if (!isMyCmt) return false;
    }

    const q = searchQuery.toLowerCase().trim();
    const matchesSearch = !q ||
      c.memberName.toLowerCase().includes(q) ||
      c.goal.toLowerCase().includes(q) ||
      c.id.toLowerCase().includes(q);

    let matchesMonthYear = true;
    if (monthFilter || yearFilter) {
      const matchesPayoutMonth = !monthFilter || c.collectionMonth === monthFilter;
      const matchesPayoutYear = !yearFilter || c.collectionYear.toString() === yearFilter;
      matchesMonthYear = matchesPayoutMonth && matchesPayoutYear;
    }

    let matchesStatus = true;
    if (statusFilter === 'OUTSTANDING') {
      if (c.status !== 'ACTIVE') {
        matchesStatus = false;
      } else {
        const cYear = Number(c.collectionYear) || currentYearNum;
        const now = new Date();
        const currentYear = now.getFullYear();
        const currentMonthIdx = now.getMonth();
        
        let maxMonthIdx = -1;
        if (cYear < currentYear) {
          maxMonthIdx = 11;
        } else if (cYear === currentYear) {
          maxMonthIdx = currentMonthIdx - 1; // Prior completed calendar months only (e.g. October when in November)
        } else {
          maxMonthIdx = -1;
        }

        if (maxMonthIdx < 0) {
          matchesStatus = false;
        } else {
          const cPayments: Payment[] = (paymentsMap && paymentsMap[c.id] && paymentsMap[c.id].length > 0)
            ? paymentsMap[c.id]
            : (c.payments || []);
          const confirmedPayments = cPayments.filter(
            (p: Payment) => p.status === 'CONFIRMED' && (Number(p.year) === cYear || !p.year)
          );
          const confirmedCount = confirmedPayments.length;
          const confirmedMonthNames = new Set<string>(
            confirmedPayments.map((p: Payment) => (p.month || '').toLowerCase().trim())
          );

          let hasUnconfirmedDueMonth = false;
          for (let m = 0; m <= maxMonthIdx; m++) {
            const mName = months[m].toLowerCase();
            const isConfirmed = m < confirmedCount || confirmedMonthNames.has(mName) || 
              Array.from(confirmedMonthNames).some((cm: string) => cm.startsWith(mName.slice(0, 3)));
            if (!isConfirmed) {
              hasUnconfirmedDueMonth = true;
              break;
            }
          }
          matchesStatus = hasUnconfirmedDueMonth;
        }
      }
    } else if (statusFilter) {
      matchesStatus = c.status === statusFilter;
    }

    return matchesSearch && matchesMonthYear && matchesStatus;
  });

  const sortedCommitments = [...filteredCommitments].sort((a, b) => {
    if (!sortConfig) return 0;
    const { key, direction } = sortConfig;
    
    let aVal: any = a[key as keyof typeof a];
    let bVal: any = b[key as keyof typeof b];

    if (key === 'id') {
      aVal = a.displayId || a.id || '';
      bVal = b.displayId || b.id || '';
    }
    
    if (key === 'memberName') {
      aVal = (a.memberName && a.memberName !== 'Unknown Member')
        ? a.memberName
        : (users.find(u => u.id === a.memberId || u.invitationId === a.memberId || u.name?.toLowerCase() === a.memberName?.toLowerCase())?.name || 'Member');
      bVal = (b.memberName && b.memberName !== 'Unknown Member')
        ? b.memberName
        : (users.find(u => u.id === b.memberId || u.invitationId === b.memberId || u.name?.toLowerCase() === b.memberName?.toLowerCase())?.name || 'Member');
    }
    
    if (typeof aVal === 'string' && typeof bVal === 'string') {
      return direction === 'asc' 
        ? aVal.localeCompare(bVal, undefined, { numeric: true, sensitivity: 'base' })
        : bVal.localeCompare(aVal, undefined, { numeric: true, sensitivity: 'base' });
    }
    
    if (aVal < bVal) return direction === 'asc' ? -1 : 1;
    if (aVal > bVal) return direction === 'asc' ? 1 : -1;
    return 0;
  });

  const totalPages = Math.max(1, Math.ceil(sortedCommitments.length / itemsPerPage));
  const paginatedCommitments = sortedCommitments.slice((currentPage - 1) * itemsPerPage, currentPage * itemsPerPage);

  const getActiveCommitmentsForMember = (memberId: string) => {
    return commitments.filter((c) => c.memberId === memberId && (c.status === 'ACTIVE' || c.status === 'PENDING'));
  };

  // KPI card metrics (responds to all active filters: status, month, year, search)
  const kpiCommitments = filteredCommitments;

  const activeCommitmentsCount = kpiCommitments.filter(c => c.status === 'ACTIVE').length;
  const totalCommittedValue = kpiCommitments
    .filter(c => c.status === 'ACTIVE' || c.status === 'COMPLETED')
    .reduce((sum, c) => sum + (Number(c.amount) || 0) * 12, 0);

  const kpiCommitmentIds = new Set(kpiCommitments.map(c => c.id));
  const totalCollectedValue = Object.entries(paymentsMap)
    .filter(([cmtId]) => kpiCommitmentIds.has(cmtId))
    .flatMap(([, payments]) => payments)
    .filter(p => p.status === 'CONFIRMED' && (!yearFilter || p.year?.toString() === yearFilter || !p.year))
    .reduce((sum, p) => sum + (Number(p.amount) || 0), 0);

  const completedPayoutsCount = kpiCommitments.filter(c =>
    Boolean(c.harvestReleasedAt || (c.harvestAmount && Number(c.harvestAmount) > 0) || c.status === 'COMPLETED')
  ).length;
  const totalPayoutsTarget = kpiCommitments.length;

  const filterLabel = [
    statusFilter ? (statusFilter === 'OUTSTANDING' ? 'Outstanding' : statusFilter) : '',
    monthFilter,
    yearFilter
  ].filter(Boolean).join(' ');

  const monthNamesList = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  const selectedCommitmentsList = commitments.filter((c) => selectedIds.includes(c.id));
  const selectedCommitmentsTotal = selectedCommitmentsList.reduce((sum, c) => sum + (Number(c.amount) || 0), 0);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
      {/* Page Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '16px' }}>
        <div>
          <h2 style={{ fontSize: '1.75rem', fontWeight: 800, color: '#111827', margin: 0, fontFamily: 'var(--font-family-title)' }}>
            {currentUser?.role === 'MEMBER' ? 'My Savings Commitments' : 'Savings Commitments'}
          </h2>
          <p style={{ color: '#6B7280', fontSize: '0.88rem', marginTop: '4px', margin: 0 }}>
            {currentUser?.role === 'MEMBER'
              ? 'Your active pool commitments, payout dates, and monthly contribution tracking.'
              : 'Active pool commitments, payout dates, and monthly contribution tracking.'}
          </p>
        </div>

        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center' }}>
          {selectedIds.length > 0 && currentUser?.role === 'ADMIN' && (
            <button
              onClick={handleBulkDelete}
              disabled={isBulkDeleting}
              style={{
                backgroundColor: '#EF4444',
                color: '#FFFFFF',
                border: 'none',
                borderRadius: '10px',
                padding: '9px 16px',
                fontWeight: 600,
                fontSize: '0.82rem',
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                cursor: 'pointer'
              }}
            >
              <Trash2 size={15} />
              <span>{isBulkDeleting ? 'Deleting...' : `Delete (${selectedIds.length})`}</span>
            </button>
          )}

          {selectedIds.length > 0 && currentUser?.role === 'ADMIN' && (
            <button
              onClick={handleOpenReminderModal}
              style={{
                backgroundColor: '#FFFFFF',
                color: '#374151',
                border: '1px solid #ECE8E2',
                borderRadius: '10px',
                padding: '9px 16px',
                fontWeight: 600,
                fontSize: '0.82rem',
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                cursor: 'pointer'
              }}
            >
              <BellRing size={15} />
              <span>Send Reminders ({selectedIds.length})</span>
            </button>
          )}

          {selectedIds.length > 0 && currentUser?.role === 'ADMIN' && (
            <button
              onClick={handleOpenBulkConfirmModal}
              style={{
                backgroundColor: '#2E5A44',
                color: '#FFFFFF',
                border: 'none',
                borderRadius: '10px',
                padding: '9px 16px',
                fontWeight: 600,
                fontSize: '0.82rem',
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                cursor: 'pointer',
                boxShadow: '0 2px 4px rgba(46, 90, 68, 0.2)'
              }}
            >
              <CheckCircle size={15} />
              <span>Confirm Payments ({selectedIds.length})</span>
            </button>
          )}

          {currentUser?.role === 'ADMIN' && selectedIds.length === 0 && (
            <button
              onClick={handleOpenReminderModal}
              style={{
                backgroundColor: '#FFFFFF',
                color: '#374151',
                border: '1px solid #ECE8E2',
                borderRadius: '10px',
                padding: '9px 16px',
                fontWeight: 600,
                fontSize: '0.82rem',
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                cursor: 'pointer'
              }}
            >
              <Mail size={15} />
              <span>Send Payment Reminder</span>
            </button>
          )}

          <button
            onClick={handleOpenAddModal}
            style={{
              backgroundColor: '#2E5A44',
              color: '#FFFFFF',
              border: 'none',
              borderRadius: '10px',
              padding: '9px 18px',
              fontWeight: 600,
              fontSize: '0.82rem',
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              cursor: 'pointer'
            }}
          >
            <Plus size={16} />
            <span>{currentUser?.role === 'MEMBER' ? 'Create New Savings Commitment' : 'New Savings Commitment'}</span>
            <ChevronDown size={14} style={{ opacity: 0.8 }} />
          </button>
        </div>
      </div>

      {/* Getting started guidance for new members */}
      {currentUser?.role === 'MEMBER' && !loading && commitments.length === 0 && (
        <div style={{ backgroundColor: '#F0F7F3', border: '1px solid #CFE3D7', borderRadius: '16px', padding: '20px 22px' }}>
          <h3 style={{ fontSize: '1.05rem', fontWeight: 700, color: '#1F3D2E', margin: '0 0 6px 0' }}>
            Welcome! Here&apos;s how to get started
          </h3>
          <p style={{ fontSize: '0.85rem', color: '#374151', margin: '0 0 14px 0', lineHeight: 1.5 }}>
            You don&apos;t have a savings commitment yet. Follow these steps to join the 2027 savings cycle.
          </p>
          <ol style={{ margin: 0, paddingLeft: '20px', display: 'flex', flexDirection: 'column', gap: '10px', fontSize: '0.85rem', color: '#111827', lineHeight: 1.5 }}>
            <li>Tap <strong>Create New Savings Commitment</strong> above.</li>
            <li>Choose your <strong>savings goal</strong> and <strong>monthly amount</strong>. You can add more than one slot, up to <strong>£4,000 per month</strong> in total.</li>
            <li>Your collection (payout) month will show as <strong>To be allocated</strong>. The admin team will assign your month and let you know.</li>
            <li>Each month you&apos;ll receive a <strong>Contribution Notice</strong> by email with the amount due and payment details. Once your payment is confirmed, a <strong>Contribution Receipt</strong> is sent to you.</li>
            <li>Download your notices, receipts and statements at any time from <strong>My Documents</strong>.</li>
          </ol>
          <button
            onClick={handleOpenAddModal}
            style={{ marginTop: '16px', backgroundColor: '#2E5A44', color: '#FFFFFF', border: 'none', borderRadius: '10px', padding: '10px 18px', fontWeight: 600, fontSize: '0.85rem', display: 'inline-flex', alignItems: 'center', gap: '6px', cursor: 'pointer' }}
          >
            <Plus size={16} />
            <span>Create My First Commitment</span>
          </button>
        </div>
      )}

      {/* Hidden for first-time members with no commitments, so they only see the getting-started guidance */}
      {!(currentUser?.role === 'MEMBER' && !loading && commitments.length === 0) && (
      <>
      {/* 4 KPI Progress Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '16px' }}>
        {/* Card 1: Active Commitments */}
        <div style={{ backgroundColor: '#FFFFFF', border: '1px solid #ECE8E2', borderRadius: '16px', padding: '20px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: '0.82rem', fontWeight: 600, color: '#6B7280' }}>Active Commitments</span>
            <div style={{ width: '32px', height: '32px', borderRadius: '50%', backgroundColor: '#EAF5EE', color: '#2E7D32', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <CheckCircle size={16} />
            </div>
          </div>
          <div style={{ fontSize: '1.75rem', fontWeight: 800, color: '#111827', lineHeight: 1 }}>
            {activeCommitmentsCount}
          </div>
          <span style={{ fontSize: '0.75rem', color: '#6B7280' }}>
            {filterLabel ? `${filterLabel} active commitments` : 'All active commitments'}
          </span>
        </div>

        {/* Card 2: Total Committed Value */}
        <div style={{ backgroundColor: '#FFFFFF', border: '1px solid #ECE8E2', borderRadius: '16px', padding: '20px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: '0.82rem', fontWeight: 600, color: '#6B7280' }}>Total Committed Value</span>
            <div style={{ width: '32px', height: '32px', borderRadius: '50%', backgroundColor: '#EAF5EE', color: '#2E7D32', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <Wallet size={16} />
            </div>
          </div>
          <div style={{ fontSize: '1.75rem', fontWeight: 800, color: '#111827', lineHeight: 1 }}>
            £{totalCommittedValue.toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </div>
          <span style={{ fontSize: '0.75rem', color: '#6B7280' }}>
            {filterLabel ? `${filterLabel} committed value` : 'Annual committed value'}
          </span>
        </div>

        {/* Card 3: Total Collected / Total Paid into Pot */}
        <div style={{ backgroundColor: '#FFFFFF', border: '1px solid #ECE8E2', borderRadius: '16px', padding: '20px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: '0.82rem', fontWeight: 600, color: '#6B7280' }}>
              {currentUser?.role === 'MEMBER' ? 'Total Paid into Pot' : 'Total Collected'}
            </span>
            <div style={{ width: '32px', height: '32px', borderRadius: '50%', backgroundColor: '#EAF5EE', color: '#2E7D32', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <PoundSterling size={16} />
            </div>
          </div>
          <div style={{ fontSize: '1.75rem', fontWeight: 800, color: '#111827', lineHeight: 1 }}>
            £{totalCollectedValue.toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </div>
          <span style={{ fontSize: '0.75rem', color: '#6B7280' }}>
            {currentUser?.role === 'MEMBER'
              ? (filterLabel ? `${filterLabel} total paid` : 'Total paid into pot')
              : (filterLabel ? `${filterLabel} total collection` : 'Total cycle collection')}
          </span>
        </div>

        {/* Card 4: Payouts Completed / Payouts Received */}
        <div style={{ backgroundColor: '#FFFFFF', border: '1px solid #ECE8E2', borderRadius: '16px', padding: '20px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: '0.82rem', fontWeight: 600, color: '#6B7280' }}>
              {currentUser?.role === 'MEMBER' ? 'Payouts Received' : 'Payouts Completed'}
            </span>
            <div style={{ width: '32px', height: '32px', borderRadius: '50%', backgroundColor: '#EAF5EE', color: '#2E7D32', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <Calendar size={16} />
            </div>
          </div>
          <div style={{ fontSize: '1.75rem', fontWeight: 800, color: '#111827', lineHeight: 1 }}>
            {completedPayoutsCount} / {totalPayoutsTarget}
          </div>
          <span style={{ fontSize: '0.75rem', color: '#6B7280' }}>
            {currentUser?.role === 'MEMBER'
              ? (filterLabel ? `${filterLabel} payouts received` : 'Payouts received')
              : (filterLabel ? `${filterLabel} completed payouts` : 'Completed payouts')}
          </span>
        </div>
      </div>

      {/* Filter Bar */}
      <div style={{
        backgroundColor: '#FFFFFF',
        borderRadius: '16px',
        border: '1px solid #ECE8E2',
        padding: '14px 18px',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        flexWrap: 'wrap',
        gap: '12px'
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flex: 1, flexWrap: 'wrap' }}>
          <div style={{ position: 'relative', flex: '1 1 240px', minWidth: '200px' }}>
            <Search size={16} style={{ position: 'absolute', left: '12px', top: '10px', color: '#9CA3AF' }} />
            <input
              type="text"
              placeholder="Search by member, pool, or ID..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              style={{
                width: '100%',
                padding: '8px 12px 8px 36px',
                borderRadius: '10px',
                border: '1px solid #ECE8E2',
                fontSize: '0.85rem',
                backgroundColor: '#FAF9F6',
                color: '#111827',
                outline: 'none'
              }}
            />
          </div>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            style={{
              padding: '8px 14px',
              fontSize: '0.82rem',
              borderRadius: '10px',
              border: '1px solid #ECE8E2',
              backgroundColor: '#FAF9F6',
              color: '#374151',
              fontWeight: 500,
              cursor: 'pointer'
            }}
          >
            <option value="">Statuses: All</option>
            <option value="OUTSTANDING">Outstanding Payments</option>
            <option value="ACTIVE">Active</option>
            <option value="COMPLETED">Completed</option>
            <option value="NOT_YET_STARTED">Not Started</option>
            <option value="CANCELLED">Cancelled</option>
            <option value="PENDING">Pending</option>
          </select>

          <select
            value={monthFilter}
            onChange={(e) => setMonthFilter(e.target.value)}
            style={{
              padding: '8px 14px',
              fontSize: '0.82rem',
              borderRadius: '10px',
              border: '1px solid #ECE8E2',
              backgroundColor: '#FAF9F6',
              color: '#374151',
              fontWeight: 500,
              cursor: 'pointer'
            }}
          >
            <option value="">Payout Month: All</option>
            {months.map(m => (
              <option key={m} value={m}>{m}</option>
            ))}
          </select>

          <select
            value={yearFilter}
            onChange={(e) => setYearFilter(e.target.value)}
            style={{
              padding: '8px 14px',
              fontSize: '0.82rem',
              borderRadius: '10px',
              border: '1px solid #ECE8E2',
              backgroundColor: '#FAF9F6',
              color: '#374151',
              fontWeight: 500,
              cursor: 'pointer'
            }}
          >
            <option value="">Payout Year: All</option>
            {(currentUser?.role === 'MEMBER'
              // Members only see the cycle years they have commitments in
              ? Array.from(new Set(commitments.map((c) => Number(c.collectionYear)).filter((y) => !Number.isNaN(y)))).sort((x, y) => x - y)
              : [2024, 2025, 2026, 2027, 2028, 2029, 2030]
            ).map((y) => (
              <option key={y} value={String(y)}>{y}</option>
            ))}
          </select>

          {(searchQuery || statusFilter || monthFilter || yearFilter) && (
            <button
              onClick={handleResetFilters}
              style={{
                background: 'none',
                border: 'none',
                color: '#D97746',
                fontSize: '0.82rem',
                fontWeight: 600,
                cursor: 'pointer',
                padding: '4px 8px'
              }}
            >
              Reset
            </button>
          )}
        </div>

        {selectedIds.length > 0 && currentUser?.role === 'ADMIN' && (
          <div style={{ fontSize: '0.82rem', color: '#6B7280', fontWeight: 600 }}>
            {selectedIds.length} selected
          </div>
        )}
      </div>

      {/* Main Content Area: Table + Slide-Out Drawer */}
      <div className="dashboard-table-drawer-container" style={{ display: 'flex', gap: '24px', alignItems: 'flex-start' }}>
        {/* Left Side: Table */}
        <div style={{ flex: 1, minWidth: 0, width: '100%' }}>
          {loading ? (
            <div className="glass-panel flex-center" style={{ height: '300px', flexDirection: 'column', gap: '16px' }}>
              <div className="loading-spinner"></div>
              <span style={{ color: 'var(--text-muted)' }}>Loading Commitments...</span>
            </div>
          ) : (
            <div className="table-container" style={{ backgroundColor: '#FFFFFF', borderRadius: '16px', border: '1px solid #ECE8E2', overflow: 'hidden' }}>
              <table className="custom-table" style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead>
                  <tr style={{ backgroundColor: '#FAF9F6', borderBottom: '1px solid #ECE8E2' }}>
                    {currentUser?.role === 'ADMIN' && (
                      <th style={{ width: '36px', textAlign: 'center', padding: '14px 10px' }}>
                        <input
                          type="checkbox"
                          checked={selectedIds.length > 0 && selectedIds.length === filteredCommitments.length}
                          ref={el => { if (el) el.indeterminate = selectedIds.length > 0 && selectedIds.length < filteredCommitments.length; }}
                          onChange={(e) => handleSelectAll(e.target.checked)}
                          style={{ width: '16px', height: '16px', accentColor: '#2E5A44', cursor: 'pointer' }}
                        />
                      </th>
                    )}
                    <th style={{ padding: '14px 16px', textAlign: 'left', fontSize: '0.75rem', fontWeight: 700, color: '#6B7280', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                      MEMBER
                    </th>
                    <th style={{ padding: '14px 16px', textAlign: 'left', fontSize: '0.75rem', fontWeight: 700, color: '#6B7280', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                      COMMITMENT ID
                    </th>
                    <th style={{ padding: '14px 16px', textAlign: 'left', fontSize: '0.75rem', fontWeight: 700, color: '#6B7280', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                      MONTHLY AMOUNT
                    </th>
                    <th style={{ padding: '14px 16px', textAlign: 'left', fontSize: '0.75rem', fontWeight: 700, color: '#6B7280', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                      TOTAL TARGET
                    </th>
                    <th style={{ padding: '14px 16px', textAlign: 'left', fontSize: '0.75rem', fontWeight: 700, color: '#6B7280', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                      PAYOUT DATE
                    </th>
                    <th style={{ padding: '14px 16px', textAlign: 'left', fontSize: '0.75rem', fontWeight: 700, color: '#6B7280', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                      PROGRESS
                    </th>
                    <th style={{ padding: '14px 16px', textAlign: 'left', fontSize: '0.75rem', fontWeight: 700, color: '#6B7280', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                      STATUS
                    </th>
                    <th style={{ padding: '14px 16px', textAlign: 'right', fontSize: '0.75rem', fontWeight: 700, color: '#6B7280', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                      ACTION
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {paginatedCommitments.length === 0 ? (
                    <tr>
                      <td colSpan={currentUser?.role === 'ADMIN' ? 9 : 8} style={{ textAlign: 'center', padding: '40px', color: '#9CA3AF', fontSize: '0.88rem' }}>
                        No savings commitments match your criteria.
                      </td>
                    </tr>
                  ) : (
                    paginatedCommitments.map((c, idx) => {
                      const isBottomRow = idx >= 2 && paginatedCommitments.length >= 4 && idx >= paginatedCommitments.length - 2;
                      const displayMemberName = (c.memberName && c.memberName !== 'Unknown Member')
                        ? c.memberName
                        : (users.find(u => u.id === c.memberId || u.invitationId === c.memberId || u.name?.toLowerCase() === c.memberName?.toLowerCase())?.name || 'Member');

                      const memberUser = users.find(u => u.id === c.memberId || u.name?.toLowerCase() === c.memberName?.toLowerCase());
                      const memberEmail = memberUser?.email || `${c.memberName.toLowerCase().replace(/\s+/g, '.')}@example.com`;
                      const initials = c.memberName.split(' ').filter(Boolean).map(n => n[0]).join('').substring(0, 2).toUpperCase() || 'MB';

                      const cmtPayments = paymentsMap[c.id] || [];
                      const paidMonthsCount = cmtPayments.filter(p => p.status === 'CONFIRMED').length;
                      const progressPct = Math.min(100, Math.round((paidMonthsCount / 12) * 100));

                      const formatStatusText = (st: string) => {
                        if (st === 'NOT_YET_STARTED') return 'Not Started';
                        if (st === 'ACTIVE') return 'Active';
                        if (st === 'COMPLETED') return 'Completed';
                        if (st === 'PENDING') return 'Pending';
                        if (st === 'CANCELLED') return 'Cancelled';
                        return st;
                      };

                      const isRowSelected = selectedCmt?.id === c.id && drawerOpen;

                      return (
                        <Fragment key={c.id}>
                          <tr
                            onClick={() => handleOpenViewCommitmentModal(c)}
                            style={{
                              cursor: 'pointer',
                              borderBottom: '1px solid #ECE8E2',
                              backgroundColor: isRowSelected ? '#FAF9F6' : undefined,
                              transition: 'background-color 0.15s ease'
                            }}
                          >
                            {currentUser?.role === 'ADMIN' && (
                              <td style={{ textAlign: 'center', padding: '14px 10px' }} onClick={(e) => e.stopPropagation()}>
                                <input
                                  type="checkbox"
                                  checked={selectedIds.includes(c.id)}
                                  onChange={(e) => handleSelectCommitment(c.id, e.target.checked)}
                                  style={{ width: '16px', height: '16px', accentColor: '#2E5A44', cursor: 'pointer' }}
                                />
                              </td>
                            )}

                            {/* Member Details */}
                            <td style={{ padding: '14px 16px' }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                                <div style={{
                                  width: '36px',
                                  height: '36px',
                                  borderRadius: '50%',
                                  backgroundColor: '#1B4332',
                                  color: '#FFFFFF',
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  fontWeight: 700,
                                  fontSize: '0.85rem',
                                  flexShrink: 0
                                }}>
                                  {initials}
                                </div>
                                <div>
                                  <div style={{ fontWeight: 600, color: '#111827', fontSize: '0.88rem' }}>
                                    {displayMemberName}
                                  </div>
                                  <div style={{ fontSize: '0.75rem', color: '#6B7280' }}>
                                    {memberEmail}
                                  </div>
                                </div>
                              </div>
                            </td>

                            {/* Commitment ID */}
                            <td style={{ padding: '14px 16px' }}>
                              <span style={{
                                padding: '3px 8px',
                                borderRadius: '6px',
                                fontSize: '0.78rem',
                                fontWeight: 700,
                                fontFamily: 'monospace',
                                backgroundColor: '#EAF5EE',
                                color: '#0c4e43'
                              }}>
                                {c.displayId || c.id}
                              </span>
                            </td>

                            {/* Monthly Amount */}
                            <td style={{ padding: '14px 16px', fontWeight: 600, color: '#111827', fontSize: '0.88rem' }}>
                              £{Number(c.amount).toFixed(2)}
                            </td>

                            {/* Total Target */}
                            <td style={{ padding: '14px 16px', fontWeight: 600, color: '#111827', fontSize: '0.88rem' }}>
                              £{(Number(c.amount) * 12).toFixed(2)}
                            </td>

                            {/* Payout Date */}
                            <td style={{ padding: '14px 16px', color: '#4B5563', fontSize: '0.85rem' }}>
                              {c.collectionMonth} {c.collectionYear}
                            </td>

                            {/* Progress */}
                            <td style={{ padding: '14px 16px' }}>
                              <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', minWidth: '110px' }}>
                                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.72rem', color: '#6B7280' }}>
                                  <span>{paidMonthsCount}/12 mos</span>
                                  <span style={{ fontWeight: 600 }}>{progressPct}%</span>
                                </div>
                                <div style={{ width: '100%', height: '6px', backgroundColor: '#ECE8E2', borderRadius: '9999px', overflow: 'hidden' }}>
                                  <div style={{ width: `${progressPct}%`, height: '100%', backgroundColor: '#2E5A44', borderRadius: '9999px' }} />
                                </div>
                              </div>
                            </td>

                            {/* Status */}
                            <td style={{ padding: '14px 16px' }}>
                              <span style={{
                                padding: '3px 8px',
                                borderRadius: '9999px',
                                fontSize: '0.72rem',
                                fontWeight: 600,
                                backgroundColor: c.status === 'ACTIVE' ? '#EAF5EE' : c.status === 'COMPLETED' ? '#EBF5FF' : c.status === 'CANCELLED' ? '#FEE2E2' : '#F3F4F6',
                                color: c.status === 'ACTIVE' ? '#2E7D32' : c.status === 'COMPLETED' ? '#2563EB' : c.status === 'CANCELLED' ? '#DC2626' : '#4B5563'
                              }}>
                                {formatStatusText(c.status)}
                              </span>
                            </td>

                            {/* Action dropdown */}
                            <td style={{ padding: '14px 16px', textAlign: 'right', position: 'relative' }} onClick={(e) => e.stopPropagation()}>
                              <div className={styles.actionsDropdown}>
                                <button onClick={() => toggleDropdown(c.id)} className={styles.dropdownTrigger}>
                                  <MoreVertical size={16} />
                                </button>
                                {openDropdownId === c.id && (
                                  <div className={`${styles.dropdownMenu} ${isBottomRow ? styles.dropdownMenuUp : ''}`}>
                                    <button onClick={() => { handleOpenViewCommitmentModal(c); setOpenDropdownId(null); }} className={styles.dropdownItem}>
                                      <Eye size={14} />
                                      <span>View Commitment</span>
                                    </button>
                                    {currentUser?.role === 'ADMIN' && (
                                      <>
                                        <button onClick={() => { handleOpenEditModal(c); setOpenDropdownId(null); }} className={styles.dropdownItem}>
                                          <Edit size={14} />
                                          <span>Edit</span>
                                        </button>
                                        
                                        {c.status !== 'CANCELLED' && (
                                          paymentsMap[c.id] === undefined ? (
                                            <button disabled className={styles.dropdownItem} style={{ opacity: 0.4, cursor: 'not-allowed' }}>
                                              <ReceiptText size={14} />
                                              <span>Loading...</span>
                                            </button>
                                          ) : (
                                            paymentsMap[c.id].some(p => p.status === 'PENDING') ? (
                                              <button onClick={() => {
                                                const pending = paymentsMap[c.id]?.find(p => p.status === 'PENDING');
                                                handleConfirmPayment(pending?.id, c.id);
                                                setOpenDropdownId(null);
                                              }} className={styles.dropdownItem}>
                                                <ReceiptText size={14} />
                                                <span>Confirm Payment Receipt</span>
                                              </button>
                                            ) : (
                                              <button disabled className={styles.dropdownItem} style={{ opacity: 1, cursor: 'not-allowed', color: '#16a34a' }}>
                                                <ReceiptText size={14} color="#16a34a" />
                                                <span>Payment Done</span>
                                              </button>
                                            )
                                          )
                                        )}

                                        {c.status !== 'CANCELLED' && (
                                          <button onClick={() => { handleOpenPastPaymentModal(c); setOpenDropdownId(null); }} className={styles.dropdownItem}>
                                            <FileText size={14} />
                                            <span>Payment For Past Month</span>
                                          </button>
                                        )}

                                        {c.status !== 'CANCELLED' && (() => {
                                          const isHarvestReleased = Boolean(c.harvestReleasedAt || (c.harvestAmount && Number(c.harvestAmount) > 0));
                                          if (isHarvestReleased) {
                                            return (
                                              <button disabled className={styles.dropdownItem} style={{ opacity: 1, cursor: 'default', color: '#16a34a', fontWeight: 600 }}>
                                                <CheckCircle size={14} color="#16a34a" />
                                                <span>Harvest Paid Out (£{((Number(c.amount) || 0) * 12).toLocaleString('en-GB', { minimumFractionDigits: 2 })})</span>
                                              </button>
                                            );
                                          }
                                          return (
                                            <button onClick={() => { handleReleaseHarvest(c.id); setOpenDropdownId(null); }} className={styles.dropdownItem}>
                                              <Banknote size={14} />
                                              <span>Release Harvest</span>
                                            </button>
                                          );
                                        })()}

                                        <button onClick={() => { handleDeleteCommitment(c); setOpenDropdownId(null); }} className={`${styles.dropdownItem} ${styles.dropdownItemDanger}`}>
                                          <X size={14} color="#dc2626" />
                                          <span style={{ color: '#dc2626' }}>
                                            {c.status === 'CANCELLED' ? 'Delete Permanently' : 'Cancel'}
                                          </span>
                                        </button>
                                      </>
                                    )}
                                  </div>
                                )}
                              </div>
                            </td>
                          </tr>
                        </Fragment>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          )}

          {/* Pagination Controls */}
          <div style={{ marginTop: '16px' }}>
            <PaginationControls
              currentPage={currentPage}
              totalPages={totalPages}
              totalItems={sortedCommitments.length}
              itemsPerPage={itemsPerPage}
              onPageChange={setCurrentPage}
              onItemsPerPageChange={(num) => { setItemsPerPage(num); setCurrentPage(1); }}
              itemLabel="savings commitment"
            />
          </div>
        </div>

        {/* Right Side: Slide-Out Commitment Details Drawer (Matches Screenshot 3) */}
        {drawerOpen && selectedCmt && (
          <div
            ref={cmtDrawerRef}
            className="dashboard-drawer"
            style={{
              width: '440px',
              maxWidth: '100%',
              backgroundColor: '#FFFFFF',
              borderRadius: '20px',
              border: '1px solid #ECE8E2',
              boxShadow: '0 10px 30px rgba(0, 0, 0, 0.08)',
              padding: '24px',
              display: 'flex',
              flexDirection: 'column',
              gap: '20px',
              position: 'sticky',
              top: '80px',
              flexShrink: 0
            }}
          >
            {/* Drawer Header */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 style={{ fontSize: '1.1rem', fontWeight: 700, color: '#111827', margin: 0, fontFamily: 'var(--font-family-title)' }}>
                Commitment Details
              </h3>
              <button
                onClick={() => setDrawerOpen(false)}
                style={{ background: 'none', border: 'none', color: '#9CA3AF', cursor: 'pointer', padding: '4px' }}
              >
                <X size={20} />
              </button>
            </div>

            {/* Member Header */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '14px', flex: 1, minWidth: 0 }}>
                  <div style={{
                    width: '50px',
                    height: '50px',
                    borderRadius: '50%',
                    backgroundColor: '#1B4332',
                    color: '#FFFFFF',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontWeight: 700,
                    fontSize: '1.2rem',
                    flexShrink: 0
                  }}>
                    {selectedCmt.memberName.split(' ').filter(Boolean).map(n => n[0]).join('').substring(0, 2).toUpperCase() || 'MB'}
                  </div>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                      <span style={{ fontSize: '1.05rem', fontWeight: 700, color: '#111827', wordBreak: 'break-word' }}>
                        {selectedCmt.memberName}
                      </span>
                      <span style={{
                        padding: '2px 8px',
                        borderRadius: '9999px',
                        fontSize: '0.7rem',
                        fontWeight: 600,
                        backgroundColor: selectedCmt.status === 'ACTIVE' ? '#EAF5EE' : selectedCmt.status === 'COMPLETED' ? '#EBF5FF' : selectedCmt.status === 'CANCELLED' ? '#FEE2E2' : '#F3F4F6',
                        color: selectedCmt.status === 'ACTIVE' ? '#2E7D32' : selectedCmt.status === 'COMPLETED' ? '#2563EB' : selectedCmt.status === 'CANCELLED' ? '#DC2626' : '#4B5563'
                      }}>
                        {selectedCmt.status === 'NOT_YET_STARTED' ? 'Not Started' : selectedCmt.status === 'ACTIVE' ? 'Active' : selectedCmt.status === 'COMPLETED' ? 'Completed' : selectedCmt.status === 'CANCELLED' ? 'Cancelled' : selectedCmt.status}
                      </span>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginTop: '2px', flexWrap: 'wrap' }}>
                      <span style={{ fontFamily: 'monospace', fontSize: '0.75rem', color: '#0c4e43', fontWeight: 700, backgroundColor: '#EAF5EE', padding: '1px 6px', borderRadius: '4px' }}>
                        {selectedCmt.displayId || selectedCmt.id}
                      </span>
                      {currentUser?.role === 'ADMIN' && isEditingGoal ? (
                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                          <span style={{ fontSize: '0.75rem', color: '#6B7280' }}>&bull; Goal:</span>
                          <select
                            value={drawerGoal}
                            onChange={(e) => setDrawerGoal(e.target.value)}
                            style={{
                              fontSize: '0.75rem',
                              padding: '2px 6px',
                              borderRadius: '6px',
                              border: '1.5px solid #2E5A44',
                              backgroundColor: '#FFFFFF',
                              color: '#111827',
                              fontWeight: 600,
                              outline: 'none'
                            }}
                          >
                            {goals.map(g => (
                              <option key={g.name} value={g.name}>{g.name}</option>
                            ))}
                          </select>
                          <button
                            type="button"
                            disabled={isSavingGoal}
                            onClick={async () => {
                              if (!drawerGoal || !selectedCmt) return;
                              setIsSavingGoal(true);
                              try {
                                const res = await fetch('/api/admin/commitments', {
                                  method: 'PUT',
                                  headers: { 'Content-Type': 'application/json' },
                                  body: JSON.stringify({ id: selectedCmt.id, goal: drawerGoal })
                                });
                                if (res.ok) {
                                  setSelectedCmt(prev => prev ? { ...prev, goal: drawerGoal } : prev);
                                  setCommitments(prev => prev.map(c => c.id === selectedCmt.id ? { ...c, goal: drawerGoal } : c));
                                  setIsEditingGoal(false);
                                }
                              } catch (e) {
                                console.error(e);
                              } finally {
                                setIsSavingGoal(false);
                              }
                            }}
                            style={{
                              padding: '2px 8px',
                              fontSize: '0.7rem',
                              fontWeight: 700,
                              backgroundColor: '#2E5A44',
                              color: '#FFFFFF',
                              border: 'none',
                              borderRadius: '4px',
                              cursor: 'pointer'
                            }}
                          >
                            {isSavingGoal ? '...' : 'Save'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setIsEditingGoal(false)}
                            style={{
                              padding: '2px 6px',
                              fontSize: '0.7rem',
                              fontWeight: 600,
                              backgroundColor: '#F3F4F6',
                              color: '#4B5563',
                              border: 'none',
                              borderRadius: '4px',
                              cursor: 'pointer'
                            }}
                          >
                            ✕
                          </button>
                        </div>
                      ) : (
                        <span style={{ fontSize: '0.75rem', color: '#6B7280', display: 'inline-flex', alignItems: 'center', gap: '3px' }}>
                          &bull; Goal: <strong style={{ color: '#111827' }}>{(selectedCmt.goal && selectedCmt.goal !== 'Savings Goal') ? selectedCmt.goal : 'Savings'}</strong>
                          {currentUser?.role === 'ADMIN' && (
                            <button
                              type="button"
                              onClick={() => {
                                setDrawerGoal((selectedCmt.goal && selectedCmt.goal !== 'Savings Goal') ? selectedCmt.goal : (goals[0]?.name || 'Savings'));
                                setIsEditingGoal(true);
                              }}
                              style={{
                                background: 'none',
                                border: 'none',
                                color: '#2E5A44',
                                cursor: 'pointer',
                                padding: '1px 3px',
                                display: 'inline-flex',
                                alignItems: 'center',
                                borderRadius: '3px'
                              }}
                              title="Edit Savings Goal"
                            >
                              <Edit size={11} />
                            </button>
                          )}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Direct Action Link to Member Details Page */}
                <button
                  type="button"
                  onClick={() => {
                    if (currentUser?.role === 'ADMIN') {
                      router.push(`/dashboard/users?search=${encodeURIComponent(selectedCmt.memberName)}&userId=${encodeURIComponent(selectedCmt.memberId || '')}&openView=true`);
                    } else {
                      router.push('/dashboard/profile');
                    }
                  }}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '5px',
                    padding: '6px 12px',
                    borderRadius: '8px',
                    fontSize: '0.76rem',
                    fontWeight: 600,
                    backgroundColor: '#F0FDF4',
                    color: '#166534',
                    border: '1px solid #BBF7D0',
                    cursor: 'pointer',
                    whiteSpace: 'nowrap',
                    flexShrink: 0
                  }}
                  title={currentUser?.role === 'ADMIN' ? 'Go to member details on the Members page' : 'Go to your profile'}
                >
                  <ExternalLink size={13} />
                  <span>{currentUser?.role === 'ADMIN' ? 'Member Profile' : 'My Profile'}</span>
                </button>
              </div>
            </div>

            {/* 4 Key Metrics (2x2 grid) */}
            {(() => {
              const cmtPayments = paymentsMap[selectedCmt.id] || viewCmtPayments || [];
              const paidTotal = cmtPayments.filter(p => p.status === 'CONFIRMED').reduce((s, p) => s + (Number(p.amount) || 0), 0);
              const paidCount = cmtPayments.filter(p => p.status === 'CONFIRMED').length;
              const progressPercent = Math.min(100, Math.round((paidCount / 12) * 100));

              return (
                <>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                    <div style={{ backgroundColor: '#FAF9F6', borderRadius: '12px', padding: '12px 14px', border: '1px solid #ECE8E2' }}>
                      <div style={{ fontSize: '0.72rem', color: '#6B7280', fontWeight: 500 }}>Monthly Contribution</div>
                      <div style={{ fontSize: '1.25rem', fontWeight: 800, color: '#111827', marginTop: '4px' }}>
                        £{Number(selectedCmt.amount).toFixed(2)}
                      </div>
                    </div>

                    <div style={{ backgroundColor: '#FAF9F6', borderRadius: '12px', padding: '12px 14px', border: '1px solid #ECE8E2' }}>
                      <div style={{ fontSize: '0.72rem', color: '#6B7280', fontWeight: 500 }}>Total Committed</div>
                      <div style={{ fontSize: '1.25rem', fontWeight: 800, color: '#111827', marginTop: '4px' }}>
                        £{(Number(selectedCmt.amount) * 12).toFixed(2)}
                      </div>
                    </div>

                    <div style={{ backgroundColor: '#FAF9F6', borderRadius: '12px', padding: '12px 14px', border: '1px solid #ECE8E2' }}>
                      <div style={{ fontSize: '0.72rem', color: '#6B7280', fontWeight: 500 }}>Payout Month</div>
                      <div style={{ fontSize: '1.05rem', fontWeight: 800, color: '#2E5A44', marginTop: '4px' }}>
                        {selectedCmt.collectionMonth} {selectedCmt.collectionYear}
                      </div>
                    </div>

                    <div style={{ backgroundColor: '#FAF9F6', borderRadius: '12px', padding: '12px 14px', border: '1px solid #ECE8E2' }}>
                      <div style={{ fontSize: '0.72rem', color: '#6B7280', fontWeight: 500 }}>
                        {currentUser?.role === 'MEMBER' ? 'Total Paid into Pot' : 'Total Collected'}
                      </div>
                      <div style={{ fontSize: '1.25rem', fontWeight: 800, color: '#111827', marginTop: '4px' }}>
                        £{paidTotal.toFixed(2)}
                      </div>
                      <div style={{ fontSize: '0.7rem', color: '#2E7D32', fontWeight: 600, marginTop: '2px' }}>
                        {progressPercent}% completed
                      </div>
                    </div>
                  </div>

                  {/* Payment Progress Tracker (12 Month Pills with Multi-Select) */}
                  <div style={{ backgroundColor: '#FAF9F6', borderRadius: '14px', padding: '16px', border: '1px solid #ECE8E2' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px', flexWrap: 'wrap', gap: '8px' }}>
                      <div>
                        <span style={{ fontSize: '0.8rem', fontWeight: 700, color: '#111827' }}>Payment Progress</span>
                        <span style={{ fontSize: '0.72rem', color: '#6B7280', marginLeft: '8px' }}>
                          {paidCount} of 12 completed
                        </span>
                      </div>
                      {currentUser?.role === 'ADMIN' && (
                        <div style={{ display: 'flex', gap: '6px' }}>
                          <button
                            type="button"
                            onClick={handleSelectAllDueMonths}
                            style={{
                              padding: '4px 8px',
                              fontSize: '0.7rem',
                              fontWeight: 600,
                              backgroundColor: '#EAF5EE',
                              color: '#2E5A44',
                              border: '1px solid #A7F3D0',
                              borderRadius: '6px',
                              cursor: 'pointer'
                            }}
                          >
                            Select All Due
                          </button>
                          {selectedMonthsToConfirm.length > 0 && (
                            <button
                              type="button"
                              onClick={() => setSelectedMonthsToConfirm([])}
                              style={{
                                padding: '4px 8px',
                                fontSize: '0.7rem',
                                fontWeight: 600,
                                backgroundColor: '#F3F4F6',
                                color: '#4B5563',
                                border: '1px solid #E5E7EB',
                                borderRadius: '6px',
                                cursor: 'pointer'
                              }}
                            >
                              Clear
                            </button>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Muted Email Receipt Info */}
                    <div style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '8px',
                      padding: '8px 12px',
                      backgroundColor: '#F9FAFB',
                      borderRadius: '8px',
                      marginBottom: '12px',
                      border: '1px solid #E5E7EB',
                      fontSize: '0.72rem',
                      color: '#6B7280'
                    }}>
                      <Mail size={13} style={{ color: '#9CA3AF' }} />
                      <span>Email receipts are muted. Members access payment receipts directly on their portal.</span>
                    </div>

                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '8px' }}>
                      {monthNamesList.map((mName, mIdx) => {
                        const isPaid = cmtPayments.some(p => p.month?.toLowerCase().startsWith(mName.toLowerCase()) && p.status === 'CONFIRMED');
                        const isSelected = selectedMonthsToConfirm.includes(mName);
                        const now = new Date();
                        const currentYear = now.getFullYear();
                        const currentMonthIdx = now.getMonth();
                        const cYear = Number(selectedCmt.collectionYear) || currentYear;
                        const isCurrentDue = !isPaid && (cYear < currentYear || (cYear === currentYear && mIdx <= currentMonthIdx));

                        return (
                          <button
                            key={mName}
                            type="button"
                            onClick={() => {
                              if (currentUser?.role !== 'ADMIN') return;
                              if (isPaid) {
                                handleToggleMonthProgress(mName, mIdx);
                              } else {
                                handleToggleMonthSelection(mName);
                              }
                            }}
                            title={currentUser?.role === 'ADMIN' ? (isPaid ? `Click to unmark ${mName}` : isSelected ? `Deselect ${mName}` : `Select ${mName} to confirm`) : undefined}
                            style={{
                              padding: '8px 4px',
                              borderRadius: '8px',
                              textAlign: 'center',
                              fontSize: '0.72rem',
                              fontWeight: 600,
                              backgroundColor: isSelected ? '#2E5A44' : isPaid ? '#EAF5EE' : isCurrentDue ? '#FEF3C7' : '#FFFFFF',
                              border: isSelected ? '1.5px solid #1E3D2F' : isPaid ? '1px solid #A7F3D0' : isCurrentDue ? '1px solid #FCD34D' : '1px solid #E5E7EB',
                              color: isSelected ? '#FFFFFF' : isPaid ? '#2E7D32' : isCurrentDue ? '#B45309' : '#9CA3AF',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              gap: '3px',
                              cursor: currentUser?.role === 'ADMIN' ? 'pointer' : 'default',
                              transition: 'all 0.15s ease',
                              outline: 'none',
                              boxShadow: isSelected ? '0 2px 4px rgba(46, 90, 68, 0.25)' : 'none'
                            }}
                          >
                            {(isPaid || isSelected) && <Check size={11} strokeWidth={3} />}
                            <span>{mName}</span>
                          </button>
                        );
                      })}
                    </div>

                    {/* Batch Confirmation Action Bar */}
                    {selectedMonthsToConfirm.length > 0 && currentUser?.role === 'ADMIN' && (
                      <div style={{
                        marginTop: '12px',
                        padding: '12px',
                        backgroundColor: '#F0FDF4',
                        border: '1.5px solid #86EFAC',
                        borderRadius: '10px',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '8px'
                      }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <span style={{ fontSize: '0.8rem', fontWeight: 700, color: '#166534' }}>
                            {selectedMonthsToConfirm.length} Month{selectedMonthsToConfirm.length > 1 ? 's' : ''} Selected
                          </span>
                          <span style={{ fontSize: '0.85rem', fontWeight: 800, color: '#166534' }}>
                            £{(selectedMonthsToConfirm.length * Number(selectedCmt.amount)).toFixed(2)}
                          </span>
                        </div>
                        <div style={{ fontSize: '0.72rem', color: '#15803D' }}>
                          Selected: {selectedMonthsToConfirm.join(', ')}
                        </div>
                        <button
                          type="button"
                          onClick={handleConfirmSelectedMonths}
                          disabled={isConfirmingMonths}
                          style={{
                            backgroundColor: '#2E5A44',
                            color: '#FFFFFF',
                            border: 'none',
                            borderRadius: '8px',
                            padding: '9px 14px',
                            fontWeight: 700,
                            fontSize: '0.8rem',
                            cursor: isConfirmingMonths ? 'not-allowed' : 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            gap: '6px',
                            opacity: isConfirmingMonths ? 0.7 : 1
                          }}
                        >
                          <Check size={14} />
                          <span>{isConfirmingMonths ? 'Confirming Payments...' : `Confirm ${selectedMonthsToConfirm.length} Payment${selectedMonthsToConfirm.length > 1 ? 's' : ''}`}</span>
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Payment History List */}
                  <div>
                    <div style={{ fontSize: '0.8rem', fontWeight: 700, color: '#111827', marginBottom: '10px' }}>
                      Payment History
                    </div>
                    {viewCmtLoading ? (
                      <div style={{ padding: '16px', textAlign: 'center', color: '#9CA3AF', fontSize: '0.8rem' }}>Loading payments...</div>
                    ) : cmtPayments.length === 0 ? (
                      <div style={{ padding: '16px', backgroundColor: '#FAF9F6', borderRadius: '10px', textAlign: 'center', color: '#9CA3AF', fontSize: '0.78rem' }}>
                        No payments logged yet for this commitment.
                      </div>
                    ) : (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', maxHeight: '180px', overflowY: 'auto' }}>
                        {cmtPayments.map((pay) => (
                          <div
                            key={pay.id}
                            style={{
                              backgroundColor: '#FAF9F6',
                              borderRadius: '10px',
                              padding: '10px 14px',
                              border: '1px solid #ECE8E2',
                              display: 'flex',
                              justifyContent: 'space-between',
                              alignItems: 'center'
                            }}
                          >
                            <div>
                              <div style={{ fontWeight: 600, fontSize: '0.8rem', color: '#111827' }}>
                                {pay.month} {pay.year}
                              </div>
                              <div style={{ fontSize: '0.7rem', color: '#9CA3AF', marginTop: '2px' }}>
                                {pay.createdAt ? new Date(pay.createdAt).toLocaleDateString('en-GB') : '—'} &bull; Direct Debit
                              </div>
                            </div>
                            <div style={{ textAlign: 'right' }}>
                              <div style={{ fontWeight: 700, fontSize: '0.85rem', color: '#111827' }}>
                                £{Number(pay.amount).toFixed(2)}
                              </div>
                              <span style={{
                                padding: '1px 6px',
                                borderRadius: '9999px',
                                fontSize: '0.65rem',
                                fontWeight: 600,
                                backgroundColor: pay.status === 'CONFIRMED' ? '#EAF5EE' : '#FEF3C7',
                                color: pay.status === 'CONFIRMED' ? '#2E7D32' : '#B45309'
                              }}>
                                {pay.status === 'CONFIRMED' ? 'Confirmed' : 'Pending'}
                              </span>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Admin Action Buttons */}
                  {currentUser?.role === 'ADMIN' && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginTop: '4px' }}>
                      {/* Direct Member Profile Action */}
                      <button
                        type="button"
                        onClick={() => {
                          if (currentUser?.role === 'ADMIN') {
                            router.push(`/dashboard/users?search=${encodeURIComponent(selectedCmt.memberName)}&userId=${encodeURIComponent(selectedCmt.memberId || '')}&openView=true`);
                          } else {
                            router.push('/dashboard/profile');
                          }
                        }}
                        style={{
                          width: '100%',
                          padding: '9px',
                          backgroundColor: '#F0FDF4',
                          color: '#166534',
                          border: '1px solid #BBF7D0',
                          borderRadius: '10px',
                          fontSize: '0.82rem',
                          fontWeight: 600,
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: '6px'
                        }}
                      >
                        <ExternalLink size={14} />
                        <span>{currentUser?.role === 'ADMIN' ? "View Member's Full Profile" : "View My Profile"}</span>
                      </button>

                      {/* Edit Commitment Details */}
                      <button
                        type="button"
                        onClick={() => handleOpenEditModal(selectedCmt)}
                        style={{
                          width: '100%',
                          padding: '9px',
                          backgroundColor: '#FFFFFF',
                          color: '#2E5A44',
                          border: '1px solid #2E5A44',
                          borderRadius: '10px',
                          fontSize: '0.82rem',
                          fontWeight: 600,
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: '6px'
                        }}
                      >
                        <Edit size={14} />
                        <span>Edit Commitment Details</span>
                      </button>

                      <button
                        onClick={() => {
                          const pending = cmtPayments.find(p => p.status === 'PENDING');
                          handleConfirmPayment(pending?.id, selectedCmt.id);
                        }}
                        style={{
                          width: '100%',
                          padding: '10px',
                          backgroundColor: '#2E5A44',
                          color: '#FFFFFF',
                          border: 'none',
                          borderRadius: '10px',
                          fontSize: '0.82rem',
                          fontWeight: 600,
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: '6px'
                        }}
                      >
                        <CheckCircle size={15} />
                        <span>Confirm Monthly Payment</span>
                      </button>

                      <button
                        onClick={() => handleOpenPastPaymentModal(selectedCmt)}
                        style={{
                          width: '100%',
                          padding: '9px',
                          backgroundColor: '#FFFFFF',
                          color: '#374151',
                          border: '1px solid #ECE8E2',
                          borderRadius: '10px',
                          fontSize: '0.82rem',
                          fontWeight: 600,
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: '6px'
                        }}
                      >
                        <Plus size={15} />
                        <span>Add Past Payment</span>
                      </button>

                      {Boolean(selectedCmt.harvestReleasedAt || (selectedCmt.harvestAmount && Number(selectedCmt.harvestAmount) > 0)) ? (
                        <div style={{
                          width: '100%',
                          padding: '10px 14px',
                          backgroundColor: '#EAF5EE',
                          color: '#15803D',
                          border: '1.5px solid #A7F3D0',
                          borderRadius: '10px',
                          fontSize: '0.82rem',
                          fontWeight: 700,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: '6px'
                        }}>
                          <CheckCircle size={15} />
                          <span>Harvest Paid Out (£{((Number(selectedCmt.amount) || 0) * 12).toLocaleString('en-GB', { minimumFractionDigits: 2 })})</span>
                        </div>
                      ) : (
                        <button
                          onClick={() => handleReleaseHarvest(selectedCmt.id)}
                          style={{
                            width: '100%',
                            padding: '9px',
                            backgroundColor: '#FFFBEB',
                            color: '#B45309',
                            border: '1px solid #FCD34D',
                            borderRadius: '10px',
                            fontSize: '0.82rem',
                            fontWeight: 600,
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            gap: '6px'
                          }}
                        >
                          <Banknote size={15} />
                          <span>Complete Harvest Payout</span>
                        </button>
                      )}

                      <button
                        onClick={() => handleDeleteCommitment(selectedCmt)}
                        style={{
                          width: '100%',
                          padding: '8px',
                          backgroundColor: 'transparent',
                          color: '#DC2626',
                          border: '1px solid rgba(220, 38, 38, 0.3)',
                          borderRadius: '10px',
                          fontSize: '0.8rem',
                          fontWeight: 600,
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: '6px'
                        }}
                      >
                        <Trash2 size={14} />
                        <span>Terminate Commitment</span>
                      </button>
                    </div>
                  )}
                </>
              );
            })()}
          </div>
        )}
      </div>
      </>
      )}

      {/* --- ADD COMMITMENT MODAL --- */}
      {activeModal === 'ADD' && (
        <div className="modal-overlay" onClick={(e) => { if (e.target === e.currentTarget) setActiveModal('NONE'); }}>
          <div className="modal-content">
            <button onClick={() => setActiveModal('NONE')} style={{ position: 'absolute', right: '20px', top: '20px', color: 'var(--text-muted)' }}>
              <X size={20} />
            </button>
            <h3 style={{ fontSize: '1.25rem', fontWeight: 700, marginBottom: '18px', fontFamily: 'var(--font-family-title)' }}>
              New Savings Commitment
            </h3>

            {errorMsg && (
              <div style={{ backgroundColor: 'var(--status-error-bg)', color: 'var(--status-error)', border: '1px solid rgba(239, 68, 68, 0.2)', padding: '10px', borderRadius: '6px', fontSize: '0.85rem', marginBottom: '16px' }}>
                {errorMsg}
              </div>
            )}

            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              {currentUser?.role === 'ADMIN' && (
                <div className="form-group" style={{ margin: 0 }}>
                  <select value={formSaverId} onChange={(e) => setFormSaverId(e.target.value)} className="form-select">
                    <option value="">Select a member...</option>
                    {users.map((u) => (
                      <option key={u.id} value={u.id}>{u.name}</option>
                    ))}
                  </select>
                </div>
              )}

              {/* Multi-Slot Configuration (no slot limit; total capped per month) */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <label className="form-label" style={{ margin: 0 }}>
                    Commitment Slots ({formSlots.length})
                  </label>
                  {!exceedsMonthlyCap && (
                    <button
                      type="button"
                      onClick={() => {
                        const defaultAmt = amounts[0]?.amount.toString() || '100';
                        setFormSlots((prev) => [...prev, { amount: defaultAmt, goal: '' }]);
                      }}
                      style={{
                        background: 'none',
                        border: 'none',
                        color: '#0E4F45',
                        fontWeight: 700,
                        fontSize: '0.78rem',
                        cursor: 'pointer',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '4px',
                        padding: '2px 4px'
                      }}
                    >
                      <Plus size={14} /> Add Slot
                    </button>
                  )}
                </div>

                {formSlots.map((slot, idx) => (
                  <div
                    key={idx}
                    style={{
                      backgroundColor: '#FAF9F6',
                      border: '1px solid #ECE8E2',
                      borderRadius: '10px',
                      padding: '12px',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '8px'
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ fontSize: '0.75rem', fontWeight: 700, color: '#0E4F45', textTransform: 'uppercase', letterSpacing: '0.03em' }}>
                        Slot {idx + 1}
                      </span>
                      {formSlots.length > 1 && (
                        <button
                          type="button"
                          onClick={() => setFormSlots((prev) => prev.filter((_, i) => i !== idx))}
                          style={{ background: 'none', border: 'none', color: '#DC2626', fontSize: '0.72rem', fontWeight: 600, cursor: 'pointer', padding: '0 4px' }}
                        >
                          Remove
                        </button>
                      )}
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                      <div>
                        <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, color: '#4B5563', marginBottom: '4px' }}>
                          Amount (£)
                        </label>
                        <select
                          value={slot.amount}
                          onChange={(e) => {
                            const val = e.target.value;
                            setFormSlots((prev) => prev.map((s, i) => (i === idx ? { ...s, amount: val } : s)));
                          }}
                          className="form-select"
                        >
                          {amounts.map((a) => (
                            <option key={a.amount} value={a.amount}>£{a.amount}</option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, color: '#4B5563', marginBottom: '4px' }}>
                          Savings Goal {idx > 0 ? '(Optional)' : ''}
                        </label>
                        <select
                          value={slot.goal}
                          onChange={(e) => {
                            const val = e.target.value;
                            setFormSlots((prev) => prev.map((s, i) => (i === idx ? { ...s, goal: val } : s)));
                          }}
                          className="form-select"
                        >
                          {idx > 0 && <option value="">Same as Slot 1</option>}
                          {goals.map((g) => (
                            <option key={g.name} value={g.name}>{g.name}</option>
                          ))}
                        </select>
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                <div className="form-group" style={{ margin: 0 }}>
                  <label className="form-label">Collection Month</label>
                  {currentUser?.role === 'ADMIN' ? (
                    <select value={formMonth} onChange={(e) => setFormMonth(e.target.value)} className="form-select">
                      {months.map((m) => (
                        <option key={m} value={m}>{m}</option>
                      ))}
                    </select>
                  ) : (
                    <input
                      type="text"
                      disabled
                      value="To be allocated"
                      className="form-input"
                      style={{ backgroundColor: '#F3F4F6', color: '#6B7280', cursor: 'not-allowed' }}
                    />
                  )}
                </div>
                <div className="form-group" style={{ margin: 0 }}>
                  <label className="form-label">Collection Year</label>
                  {currentUser?.role === 'ADMIN' ? (
                    <select value={formYear} onChange={(e) => setFormYear(e.target.value)} className="form-select">
                      <option value="2026">2026</option>
                      <option value="2027">2027</option>
                      <option value="2028">2028</option>
                    </select>
                  ) : (
                    <select value={formYear || '2027'} onChange={(e) => setFormYear(e.target.value)} className="form-select">
                      <option value="2027">2027</option>
                    </select>
                  )}
                </div>
              </div>

              {/* Monthly total vs £4,000 cap */}
              <div style={{ backgroundColor: exceedsMonthlyCap ? '#FEF2F2' : '#F0F7F3', border: `1px solid ${exceedsMonthlyCap ? '#FECACA' : '#CFE3D7'}`, borderRadius: '10px', padding: '10px 14px', fontSize: '0.8rem', color: '#111827', lineHeight: 1.5 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700 }}>
                  <span>Total monthly saving</span>
                  <span>{formatGbp(projectedMonthlyTotal)} / {formatGbp(MAX_MONTHLY_SAVING_PER_MEMBER)}</span>
                </div>
                {existingMonthlyTotal > 0 && (
                  <div style={{ color: '#4B5563' }}>Includes {formatGbp(existingMonthlyTotal)} from existing {addTargetYear} commitments.</div>
                )}
                {exceedsMonthlyCap ? (
                  <div style={{ color: '#B91C1C', fontWeight: 600 }}>This is over the {formatGbp(MAX_MONTHLY_SAVING_PER_MEMBER)} monthly maximum. Please reduce or remove a slot.</div>
                ) : (
                  <div style={{ color: '#4B5563' }}>You can add as many slots as you like, up to {formatGbp(MAX_MONTHLY_SAVING_PER_MEMBER)} per month in total.</div>
                )}
              </div>

              <div style={{ marginTop: '12px' }}>
                <button
                  onClick={() => handleAddSubmit(false)}
                  disabled={formSubmitting || exceedsMonthlyCap}
                  className="btn btn-primary"
                  style={{ width: '100%', padding: '12px 24px', fontWeight: 600 }}
                >
                  {formSubmitting ? 'Saving...' : 'Save Record'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* --- DISPATCH REMINDER MODAL --- */}
      {activeModal === 'REMINDER' && (
        <div className="modal-overlay" onClick={(e) => { if (e.target === e.currentTarget) setActiveModal('NONE'); }}>
          <div className="modal-content">
            <button onClick={() => setActiveModal('NONE')} style={{ position: 'absolute', right: '20px', top: '20px', color: 'var(--text-muted)', background: 'none', border: 'none', cursor: 'pointer' }}>
              <X size={20} />
            </button>
            <h3 style={{ fontSize: '1.25rem', fontWeight: 700, marginBottom: '6px', fontFamily: 'var(--font-family-title)' }}>
              Monthly Payment Reminder
            </h3>
            <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem', marginBottom: '20px' }}>
              {reminderCmtIds.length > 0
                ? `Send payment reminders to ${reminderCmtIds.length} selected commitment${reminderCmtIds.length > 1 ? 's' : ''}.`
                : 'Select savings commitments to send reminders for.'}
            </p>

            {errorMsg && (
              <div style={{ backgroundColor: 'var(--status-error-bg)', color: 'var(--status-error)', border: '1px solid rgba(239, 68, 68, 0.2)', padding: '10px', borderRadius: '6px', fontSize: '0.85rem', marginBottom: '16px' }}>
                {errorMsg}
              </div>
            )}

            <form onSubmit={handleReminderSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              {/* Template Selection */}
              <div className="form-group" style={{ margin: 0 }}>
                <label className="form-label" style={{ marginBottom: '8px', display: 'block' }}>Reminder Template</label>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                  <button
                    type="button"
                    onClick={() => setReminderTemplateId('27')}
                    style={{
                      padding: '10px 12px',
                      borderRadius: '10px',
                      border: reminderTemplateId === '27' ? '2px solid #D97706' : '1px solid var(--border-color)',
                      backgroundColor: reminderTemplateId === '27' ? '#FEF3C7' : 'var(--bg-surface)',
                      color: reminderTemplateId === '27' ? '#92400E' : 'var(--text-main)',
                      fontWeight: 700,
                      fontSize: '0.8rem',
                      cursor: 'pointer',
                      textAlign: 'left',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '2px'
                    }}
                  >
                    <span>Overdue Payment Notice</span>
                    <span style={{ fontSize: '0.7rem', fontWeight: 400, opacity: 0.85 }}>Template 27 (Urgent Notice)</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setReminderTemplateId('14')}
                    style={{
                      padding: '10px 12px',
                      borderRadius: '10px',
                      border: reminderTemplateId === '14' ? '2px solid #2E5A44' : '1px solid var(--border-color)',
                      backgroundColor: reminderTemplateId === '14' ? 'rgba(46,90,68,0.1)' : 'var(--bg-surface)',
                      color: reminderTemplateId === '14' ? '#2E5A44' : 'var(--text-main)',
                      fontWeight: 700,
                      fontSize: '0.8rem',
                      cursor: 'pointer',
                      textAlign: 'left',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '2px'
                    }}
                  >
                    <span>Due Payment Reminder</span>
                    <span style={{ fontSize: '0.7rem', fontWeight: 400, opacity: 0.85 }}>Template 14 (Friendly Notice)</span>
                  </button>
                </div>
              </div>

              {/* Multi-select commitments */}
              <div className="form-group" style={{ margin: 0 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                  <label className="form-label" style={{ margin: 0 }}>Recipients</label>
                  <div style={{ display: 'flex', gap: '8px' }}>
                    <button
                      type="button"
                      onClick={() => {
                        const currentMonth = new Date().toLocaleString('en-GB', { month: 'long' });
                        const currentYr = new Date().getFullYear();
                        const unpaid = commitments.filter(c => {
                          if (c.status !== 'ACTIVE' && c.status !== 'PENDING') return false;
                          const cPay = paymentsMap[c.id] || [];
                          return !cPay.some(p => p.month?.toLowerCase() === currentMonth.toLowerCase() && p.year === currentYr && p.status === 'CONFIRMED');
                        }).map(c => c.id);
                        setReminderCmtIds(unpaid);
                      }}
                      style={{ background: 'none', border: 'none', color: '#D97706', fontSize: '0.75rem', fontWeight: 700, cursor: 'pointer', padding: 0 }}
                    >
                      Select Unpaid This Month
                    </button>
                    <span style={{ color: 'var(--border-color)' }}>•</span>
                    <button
                      type="button"
                      onClick={() => {
                        const activeIds = commitments.filter(c => c.status === 'ACTIVE' || c.status === 'PENDING').map(c => c.id);
                        if (reminderCmtIds.length === activeIds.length) {
                          setReminderCmtIds([]);
                        } else {
                          setReminderCmtIds(activeIds);
                        }
                      }}
                      style={{ background: 'none', border: 'none', color: 'var(--primary)', fontSize: '0.75rem', fontWeight: 600, cursor: 'pointer', padding: 0 }}
                    >
                      {reminderCmtIds.length > 0 ? 'Clear' : 'Select All'}
                    </button>
                  </div>
                </div>

                <div style={{ border: '1px solid var(--border-color)', borderRadius: '8px', maxHeight: '240px', overflowY: 'auto', backgroundColor: 'var(--bg-surface)' }}>
                  {commitments.filter((c) => c.status === 'ACTIVE' || c.status === 'PENDING').map((c) => {
                    const isChecked = reminderCmtIds.includes(c.id);
                    return (
                      <label
                        key={c.id}
                        style={{
                          display: 'flex', alignItems: 'center', gap: '10px',
                          padding: '10px 14px', cursor: 'pointer',
                          borderBottom: '1px solid var(--border-color)',
                          backgroundColor: isChecked ? 'rgba(46,58,78,0.08)' : 'transparent'
                        }}
                      >
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={(e) => {
                            if (e.target.checked) {
                              setReminderCmtIds((prev) => [...prev, c.id]);
                            } else {
                              setReminderCmtIds((prev) => prev.filter((id) => id !== c.id));
                            }
                          }}
                          style={{ width: '16px', height: '16px', accentColor: reminderTemplateId === '27' ? '#D97706' : '#2e3a4e', flexShrink: 0 }}
                        />
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '2px', flex: 1 }}>
                          <span style={{ fontWeight: 600, fontSize: '0.85rem', color: 'var(--text-main)' }}>{c.memberName}</span>
                          <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                            {c.displayId || c.id} • £{c.amount}/mo • Payout: {c.collectionMonth} {c.collectionYear}
                          </span>
                        </div>
                        <span style={{ fontWeight: 700, fontSize: '0.85rem', color: 'var(--text-main)' }}>
                          £{c.amount}
                        </span>
                      </label>
                    );
                  })}
                </div>
                {reminderCmtIds.length > 0 && (
                  <p style={{ fontSize: '0.78rem', color: reminderTemplateId === '27' ? '#D97706' : 'var(--primary)', marginTop: '6px', fontWeight: 600 }}>
                    {reminderCmtIds.length} commitment{reminderCmtIds.length > 1 ? 's' : ''} selected
                  </p>
                )}
              </div>

              <div style={{ display: 'flex', gap: '12px', marginTop: '8px' }}>
                <button type="button" onClick={() => setActiveModal('NONE')} className="btn btn-secondary" style={{ flex: 1 }}>
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={formSubmitting || reminderCmtIds.length === 0}
                  className="btn btn-primary"
                  style={{
                    flex: 1.2,
                    backgroundColor: reminderTemplateId === '27' ? '#D97706' : undefined,
                    borderColor: reminderTemplateId === '27' ? '#D97706' : undefined
                  }}
                >
                  <BellRing size={16} />
                  <span>
                    {formSubmitting
                      ? 'Sending...'
                      : reminderTemplateId === '27'
                      ? `Send ${reminderCmtIds.length > 1 ? `${reminderCmtIds.length} Overdue Notices` : 'Overdue Notice'}`
                      : `Send ${reminderCmtIds.length > 1 ? `${reminderCmtIds.length} Reminders` : 'Reminder'}`}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}



      {/* --- PAYMENT FOR PAST MONTH MODAL --- */}
      {activeModal === 'PAST_PAYMENT' && selectedCmt && (
        <div className="modal-overlay" onClick={(e) => { if (e.target === e.currentTarget) setActiveModal('NONE'); }}>
          <div className="modal-content">
            <button onClick={() => setActiveModal('NONE')} style={{ position: 'absolute', right: '20px', top: '20px', color: 'var(--text-muted)', background: 'none', border: 'none', cursor: 'pointer' }}>
              <X size={20} />
            </button>
            <h3 style={{ fontSize: '1.25rem', fontWeight: 700, marginBottom: '6px', fontFamily: 'var(--font-family-title)' }}>
              Payment for Past Month
            </h3>
            <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem', marginBottom: '20px' }}>
              Record a historical monthly payment for <strong>{selectedCmt.memberName}</strong> — {selectedCmt.displayId || selectedCmt.id}.
            </p>

            {errorMsg && (
              <div style={{ backgroundColor: 'var(--status-error-bg)', color: 'var(--status-error)', border: '1px solid rgba(239, 68, 68, 0.2)', padding: '10px', borderRadius: '6px', fontSize: '0.85rem', marginBottom: '16px' }}>
                {errorMsg}
              </div>
            )}

            <form onSubmit={handlePastPaymentSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              {/* Payment: Month's Payment */}
              <div className="form-group" style={{ margin: 0 }}>
                <label className="form-label">Month&apos;s Payment</label>
                <select value={pastPayMonth} onChange={(e) => setPastPayMonth(e.target.value)} className="form-select" required>
                  {months.map((m) => (
                    <option key={m} value={m}>{m}</option>
                  ))}
                </select>
              </div>

              {/* Collection Month */}
              <div className="form-group" style={{ margin: 0 }}>
                <label className="form-label">Collection Month</label>
                <select value={pastPayCollectionMonth} onChange={(e) => setPastPayCollectionMonth(e.target.value)} className="form-select">
                  {months.map((m) => (
                    <option key={m} value={m}>{m}</option>
                  ))}
                </select>
              </div>

              {/* Send Notification */}
              <div className="form-group" style={{ margin: 0 }}>
                <label className="form-label">Send Confirmation Email</label>
                <select value={pastPaySendNotification} onChange={(e) => setPastPaySendNotification(e.target.value as 'yes' | 'no')} className="form-select">
                  <option value="no">No — Record payment silently without email</option>
                  <option value="yes">Yes — Dispatch email receipt to member</option>
                </select>
              </div>

              <div style={{ display: 'flex', gap: '12px', marginTop: '8px' }}>
                <button type="button" onClick={() => setActiveModal('NONE')} className="btn btn-secondary" style={{ flex: 1 }}>
                  Cancel
                </button>
                <button type="submit" disabled={formSubmitting} className="btn btn-primary" style={{ flex: 1 }}>
                  {formSubmitting ? 'Saving...' : 'Submit'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* --- EDIT COMMITMENT MODAL --- */}
      {activeModal === 'EDIT' && selectedCmt && (
        <div className="modal-overlay" onClick={(e) => { if (e.target === e.currentTarget) setActiveModal('NONE'); }}>
          <div className="modal-content">
            <button onClick={() => setActiveModal('NONE')} style={{ position: 'absolute', right: '20px', top: '20px', color: 'var(--text-muted)' }}>
              <X size={20} />
            </button>
            <h3 style={{ fontSize: '1.25rem', fontWeight: 700, marginBottom: '6px', fontFamily: 'var(--font-family-title)' }}>
              Edit Commitment Details
            </h3>
            <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem', marginBottom: '20px' }}>
              Modify settings for commitment cycle ID: {selectedCmt.displayId || selectedCmt.id}.
            </p>

            {errorMsg && (
              <div style={{ backgroundColor: 'var(--status-error-bg)', color: 'var(--status-error)', border: '1px solid rgba(239, 68, 68, 0.2)', padding: '10px', borderRadius: '6px', fontSize: '0.85rem', marginBottom: '16px' }}>
                {errorMsg}
              </div>
            )}

            <form onSubmit={handleEditSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div className="form-group" style={{ margin: 0 }}>
                <label className="form-label">Savings Target Goal</label>
                <select value={formGoal} onChange={(e) => setFormGoal(e.target.value)} className="form-select">
                  {goals.map((g) => (
                    <option key={g.name} value={g.name}>{g.name}</option>
                  ))}
                </select>
              </div>

              <div className="form-group" style={{ margin: 0 }}>
                <label className="form-label">Savings Monthly Amount (£)</label>
                <select value={formAmount} onChange={(e) => setFormAmount(e.target.value)} className="form-select">
                  {amounts.map((a) => (
                    <option key={a.amount} value={a.amount}>£{a.amount}</option>
                  ))}
                </select>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                <div className="form-group" style={{ margin: 0 }}>
                  <label className="form-label">Collection Month</label>
                  <select value={formMonth} onChange={(e) => setFormMonth(e.target.value)} className="form-select">
                    {months.map((m) => (
                      <option key={m} value={m}>{m}</option>
                    ))}
                  </select>
                </div>
                <div className="form-group" style={{ margin: 0 }}>
                  <label className="form-label">Collection Year</label>
                  <select value={formYear} onChange={(e) => setFormYear(e.target.value)} className="form-select">
                    <option value="2024">2024</option>
                    <option value="2025">2025</option>
                    <option value="2026">2026</option>
                    <option value="2027">2027</option>
                    <option value="2028">2028</option>
                  </select>
                </div>
              </div>

              <div className="form-group" style={{ margin: 0 }}>
                <label className="form-label">Cycle Status</label>
                <select value={formStatus} onChange={(e) => setFormStatus(e.target.value as any)} className="form-select">
                  <option value="ACTIVE">ACTIVE</option>
                  <option value="PENDING">PENDING</option>
                  {(parseInt(formYear) < new Date().getFullYear() || formStatus === 'COMPLETED') && (
                    <option value="COMPLETED">COMPLETED</option>
                  )}
                  {formStatus === 'CANCELLED' && (
                    <option value="CANCELLED">CANCELLED</option>
                  )}
                </select>
              </div>

              <div style={{ display: 'flex', gap: '12px', marginTop: '12px' }}>
                <button type="button" onClick={() => setActiveModal('NONE')} className="btn btn-secondary" style={{ flex: 1 }}>
                  Cancel
                </button>
                <button type="submit" disabled={formSubmitting} className="btn btn-primary" style={{ flex: 1 }}>
                  {formSubmitting ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* --- BULK CONFIRM PAYMENTS MODAL --- */}
      {activeModal === 'BULK_CONFIRM' && (
        <div className="modal-overlay" onClick={(e) => { if (e.target === e.currentTarget) setActiveModal('NONE'); }}>
          <div className="modal-content" style={{ maxWidth: '560px' }}>
            <button
              onClick={() => setActiveModal('NONE')}
              style={{ position: 'absolute', right: '20px', top: '20px', color: 'var(--text-muted)', background: 'none', border: 'none', cursor: 'pointer' }}
            >
              <X size={20} />
            </button>
            <h3 style={{ fontSize: '1.25rem', fontWeight: 700, marginBottom: '6px', fontFamily: 'var(--font-family-title)' }}>
              Confirm Multiple Payments
            </h3>
            <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem', marginBottom: '20px' }}>
              Record and confirm contribution payments for <strong>{selectedIds.length}</strong> selected commitment{selectedIds.length > 1 ? 's' : ''}.
            </p>

            {errorMsg && (
              <div style={{ backgroundColor: 'var(--status-error-bg)', color: 'var(--status-error)', border: '1px solid rgba(239, 68, 68, 0.2)', padding: '10px', borderRadius: '6px', fontSize: '0.85rem', marginBottom: '16px' }}>
                {errorMsg}
              </div>
            )}

            <form onSubmit={handleBulkConfirmSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              {/* Payment Month & Year in Grid */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                <div className="form-group" style={{ margin: 0 }}>
                  <label className="form-label">Payment Month</label>
                  <select
                    value={bulkConfirmMonth}
                    onChange={(e) => setBulkConfirmMonth(e.target.value)}
                    className="form-select"
                    required
                  >
                    {months.map((m) => (
                      <option key={m} value={m}>{m}</option>
                    ))}
                  </select>
                </div>

                <div className="form-group" style={{ margin: 0 }}>
                  <label className="form-label">Payment Year</label>
                  <select
                    value={bulkConfirmYear}
                    onChange={(e) => setBulkConfirmYear(e.target.value)}
                    className="form-select"
                    required
                  >
                    {[2025, 2026, 2027, 2028].map((y) => (
                      <option key={y} value={y.toString()}>{y}</option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Send Confirmation Email */}
              <div className="form-group" style={{ margin: 0 }}>
                <label className="form-label">Send Confirmation Email</label>
                <select
                  value={bulkConfirmSendEmail}
                  onChange={(e) => setBulkConfirmSendEmail(e.target.value as 'yes' | 'no')}
                  className="form-select"
                >
                  <option value="yes">Yes — Dispatch email notification & receipt to members</option>
                  <option value="no">No — Record payment silently without email</option>
                </select>
              </div>

              {/* Selected Commitments List Preview */}
              <div className="form-group" style={{ margin: 0 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                  <label className="form-label" style={{ margin: 0 }}>
                    Selected Commitments ({selectedIds.length})
                  </label>
                  <span style={{ fontSize: '0.78rem', color: '#6B7280' }}>
                    Total: <strong style={{ color: '#111827' }}>£{selectedCommitmentsTotal.toFixed(2)}</strong>
                  </span>
                </div>

                <div style={{ border: '1px solid #ECE8E2', borderRadius: '10px', maxHeight: '190px', overflowY: 'auto', backgroundColor: '#FAF9F6' }}>
                  {selectedCommitmentsList.map((c) => {
                    const cPayments = (paymentsMap[c.id] && paymentsMap[c.id].length > 0) ? paymentsMap[c.id] : (c.payments || []);
                    const isAlreadyConfirmed = cPayments.some(
                      (p) => p.month?.toLowerCase() === bulkConfirmMonth.toLowerCase() &&
                             Number(p.year) === Number(bulkConfirmYear) &&
                             p.status === 'CONFIRMED'
                    );
                    const isPending = cPayments.some(
                      (p) => p.month?.toLowerCase() === bulkConfirmMonth.toLowerCase() &&
                             Number(p.year) === Number(bulkConfirmYear) &&
                             p.status === 'PENDING'
                    );

                    return (
                      <div
                        key={c.id}
                        style={{
                          padding: '10px 14px',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          borderBottom: '1px solid #ECE8E2',
                          gap: '12px'
                        }}
                      >
                        <div style={{ minWidth: 0, flex: 1 }}>
                          <div style={{ fontWeight: 600, fontSize: '0.85rem', color: '#111827' }}>
                            {c.memberName || 'Member'}
                          </div>
                          <div style={{ fontSize: '0.74rem', color: '#6B7280' }}>
                            {c.displayId || c.id} &bull; Monthly: £{Number(c.amount).toFixed(2)}
                          </div>
                        </div>
                        <div style={{ flexShrink: 0 }}>
                          {isAlreadyConfirmed ? (
                            <span style={{ fontSize: '0.72rem', padding: '2px 8px', borderRadius: '9999px', backgroundColor: '#EAF5EE', color: '#15803D', fontWeight: 600 }}>
                              Already Paid (Skip)
                            </span>
                          ) : isPending ? (
                            <span style={{ fontSize: '0.72rem', padding: '2px 8px', borderRadius: '9999px', backgroundColor: '#FEF3C7', color: '#B45309', fontWeight: 600 }}>
                              Pending Receipt
                            </span>
                          ) : (
                            <span style={{ fontSize: '0.72rem', padding: '2px 8px', borderRadius: '9999px', backgroundColor: '#F3F4F6', color: '#374151', fontWeight: 600 }}>
                              Will Record & Confirm
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Action buttons */}
              <div style={{ display: 'flex', gap: '12px', marginTop: '8px' }}>
                <button
                  type="button"
                  onClick={() => setActiveModal('NONE')}
                  className="btn btn-secondary"
                  style={{ flex: 1 }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={bulkConfirmSubmitting}
                  className="btn btn-primary"
                  style={{ flex: 1, backgroundColor: '#2E5A44', borderColor: '#2E5A44' }}
                >
                  {bulkConfirmSubmitting ? 'Confirming...' : `Confirm ${selectedIds.length} Payment${selectedIds.length > 1 ? 's' : ''}`}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* --- COMPLETE HARVEST PAYOUT MODAL (WITH DEDUCTIONS) --- */}
      {activeModal === 'HARVEST_RELEASE' && harvestTargetCmt && (
        <div className="modal-overlay" onClick={(e) => { if (e.target === e.currentTarget) setActiveModal('NONE'); }}>
          <div className="modal-content" style={{ maxWidth: '460px' }}>
            <button onClick={() => setActiveModal('NONE')} style={{ position: 'absolute', right: '20px', top: '20px', color: 'var(--text-muted)', background: 'none', border: 'none', cursor: 'pointer' }}>
              <X size={20} />
            </button>
            <h3 style={{ fontSize: '1.25rem', fontWeight: 700, marginBottom: '6px', fontFamily: 'var(--font-family-title)' }}>
              Complete Harvest Payout
            </h3>
            <p style={{ color: 'var(--text-muted)', fontSize: '0.84rem', marginBottom: '16px' }}>
              Release harvest for <strong>{harvestTargetCmt.memberName}</strong> ({harvestTargetCmt.displayId || harvestTargetCmt.id} &bull; {harvestTargetCmt.collectionMonth} {harvestTargetCmt.collectionYear}).
            </p>

            {errorMsg && (
              <div style={{ backgroundColor: 'var(--status-error-bg)', color: 'var(--status-error)', border: '1px solid rgba(239, 68, 68, 0.2)', padding: '10px', borderRadius: '6px', fontSize: '0.84rem', marginBottom: '14px' }}>
                {errorMsg}
              </div>
            )}

            <form onSubmit={handleConfirmHarvestRelease} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              {(() => {
                const targetTotal = (Number(harvestTargetCmt.amount) || 0) * 12;
                const deductionVal = harvestHasDeductions ? Math.max(0, parseFloat(harvestDeductionAmount) || 0) : 0;
                const netPayout = Math.max(0, targetTotal - deductionVal);
                return (
                  <>
                    <div style={{ backgroundColor: '#FAF9F6', border: '1px solid #ECE8E2', borderRadius: '10px', padding: '12px 14px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ fontSize: '0.84rem', color: '#4B5563', fontWeight: 600 }}>Target Harvest Total</span>
                      <strong style={{ fontSize: '1.05rem', color: '#111827' }}>£{targetTotal.toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong>
                    </div>

                    <div>
                      <label style={{ display: 'block', fontSize: '0.84rem', fontWeight: 600, color: '#374151', marginBottom: '8px' }}>
                        Are any deductions being made from this harvest?
                      </label>
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                        <button
                          type="button"
                          onClick={() => setHarvestHasDeductions(false)}
                          style={{
                            padding: '8px 12px',
                            borderRadius: '8px',
                            border: !harvestHasDeductions ? '2px solid #0E4F45' : '1px solid #D1D5DB',
                            backgroundColor: !harvestHasDeductions ? '#EAF5EE' : '#FFFFFF',
                            color: !harvestHasDeductions ? '#0E4F45' : '#374151',
                            fontWeight: 600,
                            fontSize: '0.84rem',
                            cursor: 'pointer'
                          }}
                        >
                          No Deductions
                        </button>
                        <button
                          type="button"
                          onClick={() => setHarvestHasDeductions(true)}
                          style={{
                            padding: '8px 12px',
                            borderRadius: '8px',
                            border: harvestHasDeductions ? '2px solid #D97706' : '1px solid #D1D5DB',
                            backgroundColor: harvestHasDeductions ? '#FFFBEB' : '#FFFFFF',
                            color: harvestHasDeductions ? '#92400E' : '#374151',
                            fontWeight: 600,
                            fontSize: '0.84rem',
                            cursor: 'pointer'
                          }}
                        >
                          Yes, Add Deduction
                        </button>
                      </div>
                    </div>

                    {harvestHasDeductions && (
                      <div style={{ backgroundColor: '#FFFBEB', border: '1px solid #FDE68A', borderRadius: '10px', padding: '12px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
                        <div>
                          <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: '#92400E', marginBottom: '4px' }}>
                            Deduction Amount (£) *
                          </label>
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            max={targetTotal}
                            required
                            value={harvestDeductionAmount}
                            onChange={(e) => setHarvestDeductionAmount(e.target.value)}
                            placeholder="e.g. 250.00"
                            className="form-input"
                          />
                        </div>
                        <div>
                          <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: '#92400E', marginBottom: '4px' }}>
                            Reason / Note (Optional)
                          </label>
                          <input
                            type="text"
                            value={harvestDeductionNote}
                            onChange={(e) => setHarvestDeductionNote(e.target.value)}
                            placeholder="e.g. Late payment fee / outstanding balance"
                            className="form-input"
                          />
                        </div>
                      </div>
                    )}

                    <div style={{ backgroundColor: '#EAF5EE', border: '1px solid #BBF7D0', borderRadius: '10px', padding: '14px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ fontSize: '0.88rem', color: '#0E4F45', fontWeight: 700 }}>Net Harvest Paid</span>
                      <strong style={{ fontSize: '1.25rem', color: '#0E4F45' }}>£{netPayout.toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong>
                    </div>
                  </>
                );
              })()}

              <div style={{ display: 'flex', gap: '10px', marginTop: '6px' }}>
                <button
                  type="button"
                  onClick={() => setActiveModal('NONE')}
                  className="btn btn-secondary"
                  style={{ flex: 1 }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={harvestSubmitting}
                  className="btn btn-primary"
                  style={{ flex: 1, backgroundColor: '#0E4F45', borderColor: '#0E4F45' }}
                >
                  {harvestSubmitting ? 'Releasing...' : 'Confirm & Release Payout'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
