import { PDFDocument, StandardFonts, rgb, PDFFont, PDFPage } from 'pdf-lib';
import { BusinessProfileConfig } from './sscDocuments';

const BRAND_GREEN = rgb(14 / 255, 79 / 255, 69 / 255); // #0E4F45
const BRAND_GOLD = rgb(212 / 255, 175 / 255, 55 / 255); // #D4AF37
const LIGHT_GREEN_BG = rgb(234 / 255, 245 / 255, 238 / 255); // #EAF5EE
const LIGHT_ALT_BG = rgb(248 / 255, 250 / 255, 252 / 255); // #F8FAFC
const CREAM_BG = rgb(250 / 255, 249 / 255, 246 / 255); // #FAF9F6
const BORDER_COLOR = rgb(226 / 255, 232 / 255, 240 / 255); // #E2E8F0
const TEXT_DARK = rgb(15 / 255, 23 / 255, 42 / 255); // #0F172A
const TEXT_MUTED = rgb(100 / 255, 116 / 255, 139 / 255); // #64748B
const TEXT_WARN = rgb(180 / 255, 83 / 255, 9 / 255); // #B45309
const WHITE = rgb(1, 1, 1);

function sanitizeWinAnsi(text: string): string {
  return String(text ?? '')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u00D7/g, 'x')
    .replace(/\u2022/g, '*')
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, '');
}

function formatGbp(amount: number): string {
  return `£${Number(amount || 0).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function wrapLines(text: string, font: PDFFont, fontSize: number, maxWidth: number): string[] {
  const words = sanitizeWinAnsi(text).split(/\s+/);
  const lines: string[] = [];
  let current = '';
  for (const w of words) {
    const candidate = current ? `${current} ${w}` : w;
    if (font.widthOfTextAtSize(candidate, fontSize) <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = w;
    }
  }
  if (current) lines.push(current);
  return lines;
}

class SscPdfBuilder {
  private doc!: PDFDocument;
  private page!: PDFPage;
  private font!: PDFFont;
  private fontBold!: PDFFont;
  private y = 0;
  private readonly margin = 46;
  private readonly pageWidth = 595.28; // A4
  private readonly pageHeight = 841.89;
  private readonly contentWidth = 595.28 - 92;

  async init(title: string, subtitle: string, profile?: BusinessProfileConfig) {
    this.doc = await PDFDocument.create();
    this.font = await this.doc.embedFont(StandardFonts.Helvetica);
    this.fontBold = await this.doc.embedFont(StandardFonts.HelveticaBold);
    this.page = this.doc.addPage([this.pageWidth, this.pageHeight]);

    // Top Brand Header Banner
    const headerH = 74;
    this.page.drawRectangle({
      x: 0,
      y: this.pageHeight - headerH,
      width: this.pageWidth,
      height: headerH,
      color: BRAND_GREEN,
    });
    // Gold accent line
    this.page.drawRectangle({
      x: 0,
      y: this.pageHeight - headerH - 3,
      width: this.pageWidth,
      height: 3,
      color: BRAND_GOLD,
    });

    const orgName = sanitizeWinAnsi(profile?.tradingName || 'SAVVEY SAVERS COLLECTIVE').toUpperCase();
    this.page.drawText(orgName, {
      x: this.margin,
      y: this.pageHeight - 34,
      size: 16,
      font: this.fontBold,
      color: WHITE,
    });
    this.page.drawText('OFFICIAL ACCOUNT & TRANSACTION DOCUMENT', {
      x: this.margin,
      y: this.pageHeight - 52,
      size: 8.5,
      font: this.fontBold,
      color: rgb(153 / 255, 246 / 255, 228 / 255),
    });

    this.y = this.pageHeight - headerH - 34;

    // Document Title & Subtitle
    this.page.drawText(sanitizeWinAnsi(title), {
      x: this.margin,
      y: this.y,
      size: 18,
      font: this.fontBold,
      color: BRAND_GREEN,
    });
    this.y -= 16;
    this.page.drawText(sanitizeWinAnsi(subtitle), {
      x: this.margin,
      y: this.y,
      size: 10.5,
      font: this.fontBold,
      color: TEXT_MUTED,
    });
    this.y -= 10;
    this.page.drawLine({
      start: { x: this.margin, y: this.y },
      end: { x: this.pageWidth - this.margin, y: this.y },
      thickness: 1.5,
      color: BRAND_GREEN,
    });
    this.y -= 18;
  }

  drawSectionHeading(heading: string) {
    this.y -= 4;
    this.page.drawText(sanitizeWinAnsi(heading), {
      x: this.margin,
      y: this.y,
      size: 11.5,
      font: this.fontBold,
      color: BRAND_GREEN,
    });
    this.y -= 10;
  }

  drawKeyValueTable(rows: Array<[string, string]>) {
    const rowH = 22;
    const col1W = this.contentWidth * 0.45;
    rows.forEach(([k, v], idx) => {
      const bg = idx % 2 === 0 ? WHITE : LIGHT_ALT_BG;
      this.page.drawRectangle({
        x: this.margin,
        y: this.y - rowH,
        width: this.contentWidth,
        height: rowH,
        color: bg,
        borderColor: BORDER_COLOR,
        borderWidth: 0.75,
      });
      this.page.drawText(sanitizeWinAnsi(k), {
        x: this.margin + 10,
        y: this.y - 15,
        size: 9.5,
        font: this.fontBold,
        color: TEXT_MUTED,
      });
      this.page.drawText(sanitizeWinAnsi(v), {
        x: this.margin + col1W,
        y: this.y - 15,
        size: 9.5,
        font: this.fontBold,
        color: TEXT_DARK,
      });
      this.y -= rowH;
    });
    this.y -= 14;
  }

  drawBreakdownTable(
    items: Array<{ label: string; amount: string; warn?: boolean }>,
    totalRow: { label: string; amount: string }
  ) {
    const rowH = 22;
    // Header
    this.page.drawRectangle({
      x: this.margin,
      y: this.y - rowH,
      width: this.contentWidth,
      height: rowH,
      color: BRAND_GREEN,
    });
    this.page.drawText('Description', {
      x: this.margin + 10,
      y: this.y - 14.5,
      size: 9.5,
      font: this.fontBold,
      color: WHITE,
    });
    const amtHdr = 'Amount (GBP)';
    const hdrW = this.fontBold.widthOfTextAtSize(amtHdr, 9.5);
    this.page.drawText(amtHdr, {
      x: this.margin + this.contentWidth - 10 - hdrW,
      y: this.y - 14.5,
      size: 9.5,
      font: this.fontBold,
      color: WHITE,
    });
    this.y -= rowH;

    // Items
    for (const item of items) {
      this.page.drawRectangle({
        x: this.margin,
        y: this.y - rowH,
        width: this.contentWidth,
        height: rowH,
        color: WHITE,
        borderColor: BORDER_COLOR,
        borderWidth: 0.75,
      });
      const color = item.warn ? TEXT_WARN : TEXT_DARK;
      this.page.drawText(sanitizeWinAnsi(item.label), {
        x: this.margin + 10,
        y: this.y - 14.5,
        size: 9.5,
        font: this.font,
        color,
      });
      const cleanAmt = sanitizeWinAnsi(item.amount);
      const amtW = this.fontBold.widthOfTextAtSize(cleanAmt, 9.5);
      this.page.drawText(cleanAmt, {
        x: this.margin + this.contentWidth - 10 - amtW,
        y: this.y - 14.5,
        size: 9.5,
        font: this.fontBold,
        color,
      });
      this.y -= rowH;
    }

    // Total Row
    const totalH = 25;
    this.page.drawRectangle({
      x: this.margin,
      y: this.y - totalH,
      width: this.contentWidth,
      height: totalH,
      color: LIGHT_GREEN_BG,
      borderColor: BORDER_COLOR,
      borderWidth: 0.75,
    });
    this.page.drawText(sanitizeWinAnsi(totalRow.label), {
      x: this.margin + 10,
      y: this.y - 16.5,
      size: 10.5,
      font: this.fontBold,
      color: BRAND_GREEN,
    });
    const cleanTot = sanitizeWinAnsi(totalRow.amount);
    const totW = this.fontBold.widthOfTextAtSize(cleanTot, 10.5);
    this.page.drawText(cleanTot, {
      x: this.margin + this.contentWidth - 10 - totW,
      y: this.y - 16.5,
      size: 10.5,
      font: this.fontBold,
      color: BRAND_GREEN,
    });
    this.y -= totalH + 14;
  }

  drawDisclaimer(text: string, profile?: BusinessProfileConfig) {
    const lines = wrapLines(text, this.font, 8.8, this.contentWidth - 24);
    const boxH = lines.length * 13 + 18;
    this.y -= 4;
    this.page.drawRectangle({
      x: this.margin,
      y: this.y - boxH,
      width: this.contentWidth,
      height: boxH,
      color: CREAM_BG,
      borderColor: BORDER_COLOR,
      borderWidth: 0.75,
    });
    let textY = this.y - 14;
    for (const ln of lines) {
      this.page.drawText(ln, {
        x: this.margin + 12,
        y: textY,
        size: 8.8,
        font: this.font,
        color: TEXT_MUTED,
      });
      textY -= 13;
    }

    // Bottom legal footer
    const footerText = sanitizeWinAnsi(
      `${profile?.legalName || 'Savvey Savers Network Limited'}  |  ${profile?.contactEmail || 'admin@savveysavers.com'}  |  www.savveysavers.com`
    );
    const fw = this.font.widthOfTextAtSize(footerText, 8);
    this.page.drawText(footerText, {
      x: (this.pageWidth - fw) / 2,
      y: 28,
      size: 8,
      font: this.font,
      color: TEXT_MUTED,
    });
  }

  async toBuffer(): Promise<Buffer> {
    const bytes = await this.doc.save();
    return Buffer.from(bytes);
  }
}

export async function generateContributionNoticePdf(params: {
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
}): Promise<Buffer> {
  const b = new SscPdfBuilder();
  await b.init('Monthly Contribution Notice', 'Scheduled savings contribution', params.profile);
  b.drawKeyValueTable([
    ['Document reference', params.docRef],
    ['Issue date', params.issueDate],
    ['Member name / ID', `${params.memberName} / ${params.memberDisplayId}`],
    ['Postcode (last 3 characters)', params.postcodeSuffix],
    ['Contribution period', params.contributionPeriod],
    ['Payment due date', params.dueDate],
  ]);

  const prevOut = params.previousOutstanding || 0;
  const totalDue = params.slots.reduce((s, x) => s + x.amount, 0) + prevOut;
  const items: Array<{ label: string; amount: string; warn?: boolean }> = params.slots.map((s) => ({
    label: `Savings contribution - ${s.slotId}`,
    amount: formatGbp(s.amount),
  }));
  if (prevOut > 0) {
    items.push({ label: 'Previous outstanding contributions', amount: formatGbp(prevOut), warn: true });
  }
  b.drawSectionHeading('Payment breakdown');
  b.drawBreakdownTable(items, { label: 'Total contribution due', amount: formatGbp(totalDue) });

  b.drawSectionHeading('Payment instructions');
  b.drawKeyValueTable([
    ['Account name', params.profile.bankAccountName || params.profile.legalName],
    ['Sort code', params.profile.sortCode || 'Contact Admin'],
    ['Account number', params.profile.accountNumber || 'Contact Admin'],
    ['Payment reference', params.memberDisplayId],
  ]);

  b.drawDisclaimer(
    "This notice records scheduled contributions under the member's rotational savings arrangement. Contributions are administered for participating members and are not payment for goods or services supplied by SSC. Payment is due on the last day of the month.",
    params.profile
  );
  return b.toBuffer();
}

export async function generateContributionReceiptPdf(params: {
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
  profile?: BusinessProfileConfig;
}): Promise<Buffer> {
  const b = new SscPdfBuilder();
  await b.init('Contribution Receipt', 'Confirmation of funds received', params.profile);
  b.drawKeyValueTable([
    ['Document reference', params.docRef],
    ['Issue date', params.issueDate],
    ['Member name / ID', `${params.memberName} / ${params.memberDisplayId}`],
    ['Postcode (last 3 characters)', params.postcodeSuffix],
    ['Contribution period', params.contributionPeriod],
    ['Payment received on', params.paymentReceivedOn],
  ]);

  const totalReceived = params.slots.reduce((s, x) => s + x.amount, 0);
  b.drawSectionHeading('Payment breakdown');
  b.drawBreakdownTable(
    params.slots.map((s) => ({ label: `Savings contribution - ${s.slotId}`, amount: formatGbp(s.amount) })),
    { label: 'Total received', amount: formatGbp(totalReceived) }
  );

  b.drawSectionHeading('Reconciliation details');
  b.drawKeyValueTable([
    ['Related contribution notice', params.relatedNoticeRef],
    ['Outstanding contribution balance', formatGbp(params.outstandingBalance || 0)],
  ]);

  b.drawDisclaimer(
    "This receipt confirms funds received and reconciled by SSC under the member's rotational savings arrangement. Savings contributions are distinct from membership and administration fees.",
    params.profile
  );
  return b.toBuffer();
}

export async function generateFeeInvoicePdf(params: {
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
}): Promise<Buffer> {
  const b = new SscPdfBuilder();
  await b.init('Membership & Administration Fee Invoice', 'SSC administrative services', params.profile);
  b.drawKeyValueTable([
    ['Document reference', params.docRef],
    ['Issue date', params.issueDate],
    ['Member name / ID', `${params.memberName} / ${params.memberDisplayId}`],
    ['Postcode (last 3 characters)', params.postcodeSuffix],
    ['Membership year', String(params.membershipYear)],
    ['Payment due date', params.dueDate],
  ]);

  const adminTotal = params.additionalSlotQty * params.additionalSlotFeePerUnit;
  const vat = params.vatAmount || 0;
  const totalPayable = params.baseFee + adminTotal + vat;

  b.drawSectionHeading('Payment breakdown');
  b.drawBreakdownTable(
    [
      { label: 'Annual membership fee', amount: formatGbp(params.baseFee) },
      {
        label: `Additional slot administration fee - ${params.additionalSlotQty} x ${formatGbp(params.additionalSlotFeePerUnit)}`,
        amount: formatGbp(adminTotal),
      },
      { label: 'VAT (if applicable)', amount: formatGbp(vat) },
    ],
    { label: 'Total fees payable', amount: formatGbp(totalPayable) }
  );

  b.drawSectionHeading('Payment instructions');
  b.drawKeyValueTable([
    ['Account name', params.profile.bankAccountName || params.profile.legalName],
    ['Sort code', params.profile.sortCode || 'Contact Admin'],
    ['Account number', params.profile.accountNumber || 'Contact Admin'],
    ['Payment reference', params.memberDisplayId],
  ]);

  b.drawDisclaimer(
    'This invoice relates solely to membership and administration services. Monthly savings contributions are excluded.',
    params.profile
  );
  return b.toBuffer();
}

export async function generateHarvestStatementPdf(params: {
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
  profile?: BusinessProfileConfig;
}): Promise<Buffer> {
  const b = new SscPdfBuilder();
  await b.init('Harvest Payment Statement', 'Confirmation of savings payout', params.profile);
  b.drawKeyValueTable([
    ['Document reference', params.docRef],
    ['Issue date', params.issueDate],
    ['Member name / ID', `${params.memberName} / ${params.memberDisplayId}`],
    ['Postcode (last 3 characters)', params.postcodeSuffix],
    ['Harvest period', params.harvestPeriod],
    ['Payment date', params.paymentDate],
  ]);

  const gross = params.slots.reduce((s, x) => s + x.amount, 0);
  const deduction = params.deductionAmount || 0;
  const netPaid = Math.max(0, gross - deduction);

  const items: Array<{ label: string; amount: string; warn?: boolean }> = params.slots.map((s) => ({
    label: `Allocated harvest - ${s.slotId}`,
    amount: formatGbp(s.amount),
  }));
  if (deduction > 0) {
    items.push({
      label: `Less: agreed deductions${params.deductionNote ? ` (${params.deductionNote})` : ''}`,
      amount: `(${formatGbp(deduction)})`,
      warn: true,
    });
  }

  b.drawSectionHeading('Payment breakdown');
  b.drawBreakdownTable(items, { label: 'Net harvest paid', amount: formatGbp(netPaid) });

  b.drawDisclaimer(
    'This statement records the distribution of pooled savings to the member under the rotational savings arrangement. The harvest is not investment interest or a dividend. Remaining scheduled contributions continue to be payable under the membership agreement.',
    params.profile
  );
  return b.toBuffer();
}
