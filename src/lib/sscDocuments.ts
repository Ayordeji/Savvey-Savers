import { db } from '@/lib/db';

export interface BusinessProfileConfig {
  legalName: string;
  tradingName: string;
  address: string;
  contactEmail: string;
  bankAccountName: string;
  sortCode: string;
  accountNumber: string;
  vatNumber: string;
  vatRate: number;
  baseMembershipFee: number;
  additionalSlotAdminFee: number;
}

export const DEFAULT_BUSINESS_PROFILE: BusinessProfileConfig = {
  legalName: 'Savvey Savers Network Limited',
  tradingName: 'Savvey Savers Collective',
  address: '',
  contactEmail: 'admin@savveysavers.com',
  bankAccountName: 'Savvey Savers Network Limited',
  sortCode: '',
  accountNumber: '',
  vatNumber: '',
  vatRate: 0,
  baseMembershipFee: 35.99,
  additionalSlotAdminFee: 10,
};

export async function getBusinessProfile(): Promise<BusinessProfileConfig> {
  try {
    const setting = await db.setting.findUnique({ where: { key: 'businessProfile' } });
    if (setting?.value && typeof setting.value === 'object') {
      return { ...DEFAULT_BUSINESS_PROFILE, ...(setting.value as Partial<BusinessProfileConfig>) };
    }
  } catch (e) {
    console.warn('Failed to fetch businessProfile setting:', e);
  }
  return DEFAULT_BUSINESS_PROFILE;
}

export function getPostcodeSuffix(postCode?: string | null): string {
  if (!postCode) return 'N/A';
  const cleaned = postCode.replace(/\s+/g, '').toUpperCase();
  if (cleaned.length <= 3) return cleaned || 'N/A';
  return cleaned.slice(-3);
}

export function formatSscDocRef(
  prefix: 'SSC-CN' | 'SSC-CR' | 'SSC-FI' | 'SSC-HS',
  year: number,
  monthNum1To12: number,
  idSuffix: string
): string {
  const ym = `${year}${String(monthNum1To12).padStart(2, '0')}`;
  const cleanId = idSuffix.replace(/[^A-Za-z0-9]/g, '').slice(-6).toUpperCase() || '0001';
  return `${prefix}-${ym}-${cleanId}`;
}

export function getLastDayOfMonthFormatted(year: number, monthName: string): string {
  const monthNames = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December'
  ];
  const idx = monthNames.findIndex(m => m.toLowerCase() === monthName.toLowerCase());
  const monthIdx = idx === -1 ? new Date().getMonth() : idx;
  const lastDay = new Date(year, monthIdx + 1, 0);
  return lastDay.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
}

function formatGbp(amount: number): string {
  return `£${Number(amount || 0).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function renderDocumentShell(title: string, subtitle: string, innerHtml: string, disclaimer: string): string {
  return `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #1E293B; max-width: 600px; margin: 0 auto;">
      <div style="border-bottom: 3px solid #0E4F45; padding-bottom: 12px; margin-bottom: 18px;">
        <h2 style="margin: 0; font-size: 20px; font-weight: 800; color: #0E4F45;">${title}</h2>
        <p style="margin: 4px 0 0 0; font-size: 13px; color: #64748B; font-weight: 600;">${subtitle}</p>
      </div>
      ${innerHtml}
      <div style="margin-top: 20px; padding: 12px 14px; background-color: #FAF9F6; border: 1px solid #ECE8E2; border-radius: 8px; font-size: 12px; color: #475569; line-height: 1.55;">
        ${disclaimer}
      </div>
    </div>
  `;
}

function renderKeyValueTable(rows: Array<[string, string]>): string {
  return `
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse: collapse; margin-bottom: 18px; border: 1px solid #E2E8F0; border-radius: 8px; overflow: hidden;">
      ${rows.map(([k, v], i) => `
        <tr style="background-color: ${i % 2 === 0 ? '#FFFFFF' : '#F8FAFC'};">
          <td style="padding: 9px 12px; font-size: 13px; font-weight: 600; color: #475569; border-bottom: 1px solid #E2E8F0; width: 46%;">${k}</td>
          <td style="padding: 9px 12px; font-size: 13px; font-weight: 600; color: #0F172A; border-bottom: 1px solid #E2E8F0;">${v}</td>
        </tr>
      `).join('')}
    </table>
  `;
}

export function buildContributionNoticeHtml(params: {
  docRef: string;
  issueDate: string;
  memberName: string;
  memberDisplayId: string;
  postcodeSuffix: string;
  contributionPeriod: string;
  dueDate: string;
  slots: Array<{ slotId: string; amount: number }>;
  previousOutstanding?: number;
  profile: BusinessProfileConfig;
}): string {
  const prevOut = params.previousOutstanding || 0;
  const totalDue = params.slots.reduce((s, x) => s + x.amount, 0) + prevOut;

  const metaTable = renderKeyValueTable([
    ['Document reference', params.docRef],
    ['Issue date', params.issueDate],
    ['Member name / ID', `${params.memberName} / ${params.memberDisplayId}`],
    ['Postcode (last 3 characters)', params.postcodeSuffix],
    ['Contribution period', params.contributionPeriod],
    ['Payment due date', params.dueDate],
  ]);

  const breakdownTable = `
    <h3 style="margin: 0 0 8px 0; font-size: 14px; font-weight: 700; color: #0E4F45;">Payment breakdown</h3>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse: collapse; margin-bottom: 18px; border: 1px solid #E2E8F0;">
      <tr style="background-color: #0E4F45; color: #FFFFFF;">
        <th align="left" style="padding: 9px 12px; font-size: 12px; font-weight: 700;">Description</th>
        <th align="right" style="padding: 9px 12px; font-size: 12px; font-weight: 700;">Amount (GBP)</th>
      </tr>
      ${params.slots.map(slot => `
        <tr>
          <td style="padding: 9px 12px; font-size: 13px; color: #1E293B; border-bottom: 1px solid #E2E8F0;">Savings contribution &ndash; ${slot.slotId}</td>
          <td align="right" style="padding: 9px 12px; font-size: 13px; font-weight: 600; color: #1E293B; border-bottom: 1px solid #E2E8F0;">${formatGbp(slot.amount)}</td>
        </tr>
      `).join('')}
      ${prevOut > 0 ? `
        <tr>
          <td style="padding: 9px 12px; font-size: 13px; color: #B45309; border-bottom: 1px solid #E2E8F0;">Previous outstanding contributions</td>
          <td align="right" style="padding: 9px 12px; font-size: 13px; font-weight: 600; color: #B45309; border-bottom: 1px solid #E2E8F0;">${formatGbp(prevOut)}</td>
        </tr>
      ` : ''}
      <tr style="background-color: #EAF5EE;">
        <td style="padding: 10px 12px; font-size: 14px; font-weight: 700; color: #0E4F45;">Total contribution due</td>
        <td align="right" style="padding: 10px 12px; font-size: 14px; font-weight: 800; color: #0E4F45;">${formatGbp(totalDue)}</td>
      </tr>
    </table>
  `;

  const bankTable = `
    <h3 style="margin: 0 0 8px 0; font-size: 14px; font-weight: 700; color: #0E4F45;">Payment instructions</h3>
    ${renderKeyValueTable([
      ['Account name', params.profile.bankAccountName || params.profile.legalName],
      ['Sort code', params.profile.sortCode || 'Contact Admin'],
      ['Account number', params.profile.accountNumber || 'Contact Admin'],
      ['Payment reference', params.memberDisplayId],
    ])}
  `;

  return renderDocumentShell(
    'Monthly Contribution Notice',
    'Scheduled savings contribution',
    `${metaTable}${breakdownTable}${bankTable}`,
    'This notice records scheduled contributions under the member’s rotational savings arrangement. Contributions are administered for participating members and are not payment for goods or services supplied by SSC. Payment is due on the last day of the month.'
  );
}

export function buildContributionReceiptHtml(params: {
  docRef: string;
  issueDate: string;
  memberName: string;
  memberDisplayId: string;
  postcodeSuffix: string;
  contributionPeriod: string;
  paymentReceivedOn: string;
  slots: Array<{ slotId: string; amount: number }>;
  relatedNoticeRef: string;
  outstandingBalance?: number;
}): string {
  const totalReceived = params.slots.reduce((s, x) => s + x.amount, 0);
  const outstanding = params.outstandingBalance || 0;

  const metaTable = renderKeyValueTable([
    ['Document reference', params.docRef],
    ['Issue date', params.issueDate],
    ['Member name / ID', `${params.memberName} / ${params.memberDisplayId}`],
    ['Postcode (last 3 characters)', params.postcodeSuffix],
    ['Contribution period', params.contributionPeriod],
    ['Payment received on', params.paymentReceivedOn],
  ]);

  const breakdownTable = `
    <h3 style="margin: 0 0 8px 0; font-size: 14px; font-weight: 700; color: #0E4F45;">Payment breakdown</h3>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse: collapse; margin-bottom: 18px; border: 1px solid #E2E8F0;">
      <tr style="background-color: #0E4F45; color: #FFFFFF;">
        <th align="left" style="padding: 9px 12px; font-size: 12px; font-weight: 700;">Description</th>
        <th align="right" style="padding: 9px 12px; font-size: 12px; font-weight: 700;">Amount (GBP)</th>
      </tr>
      ${params.slots.map(slot => `
        <tr>
          <td style="padding: 9px 12px; font-size: 13px; color: #1E293B; border-bottom: 1px solid #E2E8F0;">Savings contribution &ndash; ${slot.slotId}</td>
          <td align="right" style="padding: 9px 12px; font-size: 13px; font-weight: 600; color: #1E293B; border-bottom: 1px solid #E2E8F0;">${formatGbp(slot.amount)}</td>
        </tr>
      `).join('')}
      <tr style="background-color: #EAF5EE;">
        <td style="padding: 10px 12px; font-size: 14px; font-weight: 700; color: #0E4F45;">Total received</td>
        <td align="right" style="padding: 10px 12px; font-size: 14px; font-weight: 800; color: #0E4F45;">${formatGbp(totalReceived)}</td>
      </tr>
    </table>
  `;

  const reconTable = `
    <h3 style="margin: 0 0 8px 0; font-size: 14px; font-weight: 700; color: #0E4F45;">Reconciliation details</h3>
    ${renderKeyValueTable([
      ['Related contribution notice', params.relatedNoticeRef],
      ['Outstanding contribution balance', formatGbp(outstanding)],
    ])}
  `;

  return renderDocumentShell(
    'Contribution Receipt',
    'Confirmation of funds received',
    `${metaTable}${breakdownTable}${reconTable}`,
    'This receipt confirms funds received and reconciled by SSC under the member’s rotational savings arrangement. Savings contributions are distinct from membership and administration fees.'
  );
}

export function buildFeeInvoiceHtml(params: {
  docRef: string;
  issueDate: string;
  memberName: string;
  memberDisplayId: string;
  postcodeSuffix: string;
  membershipYear: number;
  dueDate: string;
  baseFee: number;
  additionalSlotQty: number;
  additionalSlotFeePerUnit: number;
  vatAmount?: number;
  profile: BusinessProfileConfig;
}): string {
  const adminTotal = params.additionalSlotQty * params.additionalSlotFeePerUnit;
  const vat = params.vatAmount || 0;
  const totalPayable = params.baseFee + adminTotal + vat;

  const metaTable = renderKeyValueTable([
    ['Document reference', params.docRef],
    ['Issue date', params.issueDate],
    ['Member name / ID', `${params.memberName} / ${params.memberDisplayId}`],
    ['Postcode (last 3 characters)', params.postcodeSuffix],
    ['Membership year', String(params.membershipYear)],
    ['Payment due date', params.dueDate],
  ]);

  const breakdownTable = `
    <h3 style="margin: 0 0 8px 0; font-size: 14px; font-weight: 700; color: #0E4F45;">Payment breakdown</h3>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse: collapse; margin-bottom: 18px; border: 1px solid #E2E8F0;">
      <tr style="background-color: #0E4F45; color: #FFFFFF;">
        <th align="left" style="padding: 9px 12px; font-size: 12px; font-weight: 700;">Description</th>
        <th align="right" style="padding: 9px 12px; font-size: 12px; font-weight: 700;">Amount (GBP)</th>
      </tr>
      <tr>
        <td style="padding: 9px 12px; font-size: 13px; color: #1E293B; border-bottom: 1px solid #E2E8F0;">Annual membership fee</td>
        <td align="right" style="padding: 9px 12px; font-size: 13px; font-weight: 600; color: #1E293B; border-bottom: 1px solid #E2E8F0;">${formatGbp(params.baseFee)}</td>
      </tr>
      <tr>
        <td style="padding: 9px 12px; font-size: 13px; color: #1E293B; border-bottom: 1px solid #E2E8F0;">Additional slot administration fee &ndash; ${params.additionalSlotQty} &times; ${formatGbp(params.additionalSlotFeePerUnit)}</td>
        <td align="right" style="padding: 9px 12px; font-size: 13px; font-weight: 600; color: #1E293B; border-bottom: 1px solid #E2E8F0;">${formatGbp(adminTotal)}</td>
      </tr>
      <tr>
        <td style="padding: 9px 12px; font-size: 13px; color: #1E293B; border-bottom: 1px solid #E2E8F0;">VAT (if applicable)</td>
        <td align="right" style="padding: 9px 12px; font-size: 13px; font-weight: 600; color: #1E293B; border-bottom: 1px solid #E2E8F0;">${formatGbp(vat)}</td>
      </tr>
      <tr style="background-color: #EAF5EE;">
        <td style="padding: 10px 12px; font-size: 14px; font-weight: 700; color: #0E4F45;">Total fees payable</td>
        <td align="right" style="padding: 10px 12px; font-size: 14px; font-weight: 800; color: #0E4F45;">${formatGbp(totalPayable)}</td>
      </tr>
    </table>
  `;

  const bankTable = `
    <h3 style="margin: 0 0 8px 0; font-size: 14px; font-weight: 700; color: #0E4F45;">Payment instructions</h3>
    ${renderKeyValueTable([
      ['Account name', params.profile.bankAccountName || params.profile.legalName],
      ['Sort code', params.profile.sortCode || 'Contact Admin'],
      ['Account number', params.profile.accountNumber || 'Contact Admin'],
      ['Payment reference', params.memberDisplayId],
    ])}
  `;

  return renderDocumentShell(
    'Membership &amp; Administration Fee Invoice',
    'SSC administrative services',
    `${metaTable}${breakdownTable}${bankTable}`,
    'This invoice relates solely to membership and administration services. Monthly savings contributions are excluded.'
  );
}

export function buildHarvestStatementHtml(params: {
  docRef: string;
  issueDate: string;
  memberName: string;
  memberDisplayId: string;
  postcodeSuffix: string;
  harvestPeriod: string;
  paymentDate: string;
  slots: Array<{ slotId: string; amount: number }>;
  deductionAmount?: number;
  deductionNote?: string;
}): string {
  const gross = params.slots.reduce((s, x) => s + x.amount, 0);
  const deduction = params.deductionAmount || 0;
  const netPaid = Math.max(0, gross - deduction);

  const metaTable = renderKeyValueTable([
    ['Document reference', params.docRef],
    ['Issue date', params.issueDate],
    ['Member name / ID', `${params.memberName} / ${params.memberDisplayId}`],
    ['Postcode (last 3 characters)', params.postcodeSuffix],
    ['Harvest period', params.harvestPeriod],
    ['Payment date', params.paymentDate],
  ]);

  const breakdownTable = `
    <h3 style="margin: 0 0 8px 0; font-size: 14px; font-weight: 700; color: #0E4F45;">Payment breakdown</h3>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse: collapse; margin-bottom: 18px; border: 1px solid #E2E8F0;">
      <tr style="background-color: #0E4F45; color: #FFFFFF;">
        <th align="left" style="padding: 9px 12px; font-size: 12px; font-weight: 700;">Description</th>
        <th align="right" style="padding: 9px 12px; font-size: 12px; font-weight: 700;">Amount (GBP)</th>
      </tr>
      ${params.slots.map(slot => `
        <tr>
          <td style="padding: 9px 12px; font-size: 13px; color: #1E293B; border-bottom: 1px solid #E2E8F0;">Allocated harvest &ndash; ${slot.slotId}</td>
          <td align="right" style="padding: 9px 12px; font-size: 13px; font-weight: 600; color: #1E293B; border-bottom: 1px solid #E2E8F0;">${formatGbp(slot.amount)}</td>
        </tr>
      `).join('')}
      ${deduction > 0 ? `
        <tr>
          <td style="padding: 9px 12px; font-size: 13px; color: #B45309; border-bottom: 1px solid #E2E8F0;">Less: agreed deductions${params.deductionNote ? ` (${params.deductionNote})` : ''}</td>
          <td align="right" style="padding: 9px 12px; font-size: 13px; font-weight: 600; color: #B45309; border-bottom: 1px solid #E2E8F0;">(${formatGbp(deduction)})</td>
        </tr>
      ` : ''}
      <tr style="background-color: #EAF5EE;">
        <td style="padding: 10px 12px; font-size: 14px; font-weight: 700; color: #0E4F45;">Net harvest paid</td>
        <td align="right" style="padding: 10px 12px; font-size: 14px; font-weight: 800; color: #0E4F45;">${formatGbp(netPaid)}</td>
      </tr>
    </table>
  `;

  return renderDocumentShell(
    'Harvest Payment Statement',
    'Confirmation of savings payout',
    `${metaTable}${breakdownTable}`,
    'This statement records the distribution of pooled savings to the member under the rotational savings arrangement. The harvest is not investment interest or a dividend. Remaining scheduled contributions continue to be payable under the membership agreement.'
  );
}
