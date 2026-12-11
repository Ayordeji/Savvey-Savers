'use client';

import { useState, useEffect } from 'react';
import { zipSync } from 'fflate';
import { FileText, Download, Search, Filter, ChevronLeft, ChevronRight, Loader2, X, CalendarDays } from 'lucide-react';

interface DocumentItem {
  id: string;
  docRef: string;
  type: 'CN' | 'CR' | 'FI' | 'HS';
  title: string;
  period: string;
  issueDate: string;
  amount: number;
  memberId: string;
  memberName: string;
  memberDisplayId: string;
  downloadUrl: string;
}

type TypeFilter = 'ALL' | 'CN' | 'CR' | 'FI' | 'HS';

const MAX_BULK = 200;
const BULK_CONCURRENCY = 4;
const GREEN = '#0E4F45';

/** Year of a document, taken from its period ("March 2026", "2026"). */
const docYear = (d: DocumentItem) => d.period.match(/(\d{4})\s*$/)?.[1] || '';

/** Saves a file in the background, without leaving the page. */
function saveBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

async function fetchPdf(doc: DocumentItem): Promise<Blob> {
  const res = await fetch(doc.downloadUrl, { credentials: 'same-origin' });
  if (!res.ok) throw new Error(`Failed to download ${doc.docRef}`);
  return res.blob();
}

export default function DocumentsPage() {
  const [documents, setDocuments] = useState<DocumentItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('ALL');
  const [yearFilter, setYearFilter] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);

  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [downloading, setDownloading] = useState<Set<string>>(new Set());
  const [bulkProgress, setBulkProgress] = useState<{ done: number; total: number } | null>(null);
  const [notice, setNotice] = useState<{ kind: 'error' | 'info'; text: string } | null>(null);

  useEffect(() => {
    fetch('/api/documents')
      .then((res) => (res.ok ? res.json() : { documents: [] }))
      .then((data) => {
        const docs: DocumentItem[] = data.documents || [];
        setDocuments(docs);
        // Open on the current year (or the latest year that has documents).
        const years = Array.from(new Set(docs.map(docYear).filter(Boolean))).sort().reverse();
        const thisYear = String(new Date().getFullYear());
        if (years.length > 0) setYearFilter(years.includes(thisYear) ? thisYear : years[0]);
      })
      .catch((err) => console.error('Failed to load documents:', err))
      .finally(() => setLoading(false));
  }, []);

  const years = Array.from(new Set(documents.map(docYear).filter(Boolean))).sort().reverse();

  const filteredDocs = documents.filter((d) => {
    if (typeFilter !== 'ALL' && d.type !== typeFilter) return false;
    if (yearFilter !== 'ALL' && docYear(d) !== yearFilter) return false;
    const q = searchQuery.toLowerCase().trim();
    if (!q) return true;
    return (
      d.docRef.toLowerCase().includes(q) ||
      d.title.toLowerCase().includes(q) ||
      d.period.toLowerCase().includes(q) ||
      d.memberName.toLowerCase().includes(q) ||
      d.memberDisplayId.toLowerCase().includes(q)
    );
  });

  const totalPages = Math.max(1, Math.ceil(filteredDocs.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const pageStart = (currentPage - 1) * pageSize;
  const pagedDocs = filteredDocs.slice(pageStart, pageStart + pageSize);

  // Compact list of page numbers, e.g. 1 … 4 5 6 … 20
  const pageNumbers: (number | '…')[] = [];
  for (let n = 1; n <= totalPages; n++) {
    if (n === 1 || n === totalPages || Math.abs(n - currentPage) <= 1) pageNumbers.push(n);
    else if (pageNumbers[pageNumbers.length - 1] !== '…') pageNumbers.push('…');
  }

  const goToPage = (n: number) => {
    setPage(n);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // ---------- Selection ----------
  const allOnPageSelected = pagedDocs.length > 0 && pagedDocs.every((d) => selected.has(d.id));
  const someOnPageSelected = pagedDocs.some((d) => selected.has(d.id));

  const toggleOne = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const togglePage = () =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (allOnPageSelected) pagedDocs.forEach((d) => next.delete(d.id));
      else pagedDocs.forEach((d) => next.add(d.id));
      return next;
    });

  const selectAllMatching = () => setSelected(new Set(filteredDocs.slice(0, MAX_BULK).map((d) => d.id)));

  // ---------- Downloads ----------
  const downloadOne = async (doc: DocumentItem) => {
    setNotice(null);
    setDownloading((prev) => new Set(prev).add(doc.id));
    try {
      saveBlob(await fetchPdf(doc), `${doc.docRef}.pdf`);
    } catch {
      setNotice({ kind: 'error', text: `Couldn't download ${doc.docRef}. Please try again.` });
    } finally {
      setDownloading((prev) => {
        const next = new Set(prev);
        next.delete(doc.id);
        return next;
      });
    }
  };

  const downloadSelected = async () => {
    const docs = documents.filter((d) => selected.has(d.id));
    if (docs.length === 0) return;
    if (docs.length === 1) return downloadOne(docs[0]);
    if (docs.length > MAX_BULK) {
      setNotice({ kind: 'error', text: `Please select up to ${MAX_BULK} documents at a time.` });
      return;
    }

    setNotice(null);
    setBulkProgress({ done: 0, total: docs.length });
    const files: Record<string, Uint8Array> = {};
    const failed: string[] = [];
    let done = 0;
    let cursor = 0;

    const worker = async () => {
      while (cursor < docs.length) {
        const doc = docs[cursor++];
        try {
          const bytes = new Uint8Array(await (await fetchPdf(doc)).arrayBuffer());
          let name = `${doc.docRef}.pdf`;
          for (let i = 2; files[name]; i++) name = `${doc.docRef}-${i}.pdf`;
          files[name] = bytes;
        } catch {
          failed.push(doc.docRef);
        }
        done++;
        setBulkProgress({ done, total: docs.length });
      }
    };

    try {
      await Promise.all(Array.from({ length: Math.min(BULK_CONCURRENCY, docs.length) }, worker));
      if (Object.keys(files).length > 0) {
        // PDFs are already compressed, so store them as they are.
        const zipped = zipSync(files, { level: 0 });
        const stamp = new Date().toISOString().slice(0, 10);
        saveBlob(new Blob([zipped as BlobPart], { type: 'application/zip' }), `Savvey-Savers-Documents-${stamp}.zip`);
      }
      if (failed.length > 0) {
        setNotice({ kind: 'error', text: `${failed.length} of ${docs.length} documents couldn't be downloaded: ${failed.slice(0, 5).join(', ')}${failed.length > 5 ? '…' : ''}` });
      } else {
        setNotice({ kind: 'info', text: `${docs.length} documents downloaded as one ZIP file.` });
        setSelected(new Set());
      }
    } finally {
      setBulkProgress(null);
    }
  };

  // ---------- Styles ----------
  const pageButtonStyle = (active: boolean, disabled = false): React.CSSProperties => ({
    minWidth: '34px',
    height: '34px',
    padding: '0 8px',
    borderRadius: '8px',
    border: active ? `1px solid ${GREEN}` : '1px solid #E5E7EB',
    backgroundColor: active ? GREEN : '#FFFFFF',
    color: active ? '#FFFFFF' : disabled ? '#D1D5DB' : '#374151',
    fontSize: '0.8rem',
    fontWeight: 600,
    cursor: disabled ? 'not-allowed' : 'pointer',
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
  });

  const thStyle: React.CSSProperties = { padding: '12px 16px', textAlign: 'left', fontSize: '0.74rem', fontWeight: 700, color: '#6B7280', textTransform: 'uppercase' };
  const checkboxStyle: React.CSSProperties = { width: '16px', height: '16px', accentColor: GREEN, cursor: 'pointer' };

  const badgeColors: Record<string, { bg: string; color: string; label: string }> = {
    CN: { bg: '#FEF3C7', color: '#92400E', label: 'Notice' },
    CR: { bg: '#DCFCE7', color: '#166534', label: 'Receipt' },
    FI: { bg: '#E0F2FE', color: '#075985', label: 'Fee Invoice' },
    HS: { bg: '#EDE9FE', color: '#5B21B6', label: 'Harvest Statement' },
  };

  const selectedCount = selected.size;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      <style>{`@keyframes docs-spin { to { transform: rotate(360deg) } } .docs-spin { animation: docs-spin 0.9s linear infinite }`}</style>

      <div>
        <h2 style={{ fontSize: '1.6rem', fontWeight: 800, color: '#111827', margin: 0, fontFamily: 'var(--font-family-title)' }}>
          Statements &amp; Documents
        </h2>
        <p style={{ color: '#6B7280', fontSize: '0.88rem', margin: '4px 0 0 0' }}>
          Download official PDF copies of your Monthly Contribution Notices, Contribution Receipts, Fee Invoices, and Harvest Statements.
        </p>
      </div>

      {/* Filters */}
      <div style={{ backgroundColor: '#FFFFFF', border: '1px solid #ECE8E2', borderRadius: '14px', padding: '14px 16px', display: 'flex', flexWrap: 'wrap', gap: '12px', alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', flex: '1 1 320px', alignItems: 'center' }}>
          <div style={{ position: 'relative', flex: '1 1 220px', maxWidth: '340px' }}>
            <Search size={16} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: '#9CA3AF' }} />
            <input
              type="text"
              placeholder="Search by reference, period, or member..."
              value={searchQuery}
              onChange={(e) => { setSearchQuery(e.target.value); setPage(1); }}
              style={{ width: '100%', padding: '9px 12px 9px 36px', borderRadius: '8px', border: '1px solid #E5E7EB', fontSize: '0.85rem', outline: 'none', boxSizing: 'border-box' }}
            />
          </div>
          <label style={{ position: 'relative', display: 'inline-flex', alignItems: 'center' }}>
            <CalendarDays size={15} style={{ position: 'absolute', left: '10px', color: '#6B7280', pointerEvents: 'none' }} />
            <select
              aria-label="Filter by year"
              value={yearFilter}
              onChange={(e) => { setYearFilter(e.target.value); setPage(1); }}
              style={{ padding: '9px 12px 9px 32px', borderRadius: '8px', border: '1px solid #E5E7EB', fontSize: '0.85rem', backgroundColor: '#FFFFFF', color: '#111827', fontWeight: 600, cursor: 'pointer' }}
            >
              <option value="ALL">All years</option>
              {years.map((y) => <option key={y} value={y}>{y}</option>)}
            </select>
          </label>
        </div>

        <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center' }}>
          <Filter size={14} style={{ color: '#6B7280', marginRight: '4px' }} />
          {([
            { key: 'ALL', label: 'All' },
            { key: 'CN', label: 'Notices' },
            { key: 'CR', label: 'Receipts' },
            { key: 'FI', label: 'Fee Invoices' },
            { key: 'HS', label: 'Harvests' },
          ] as { key: TypeFilter; label: string }[]).map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => { setTypeFilter(tab.key); setPage(1); }}
              style={{
                padding: '6px 12px',
                borderRadius: '8px',
                border: typeFilter === tab.key ? `1px solid ${GREEN}` : '1px solid #E5E7EB',
                backgroundColor: typeFilter === tab.key ? GREEN : '#FFFFFF',
                color: typeFilter === tab.key ? '#FFFFFF' : '#374151',
                fontSize: '0.78rem',
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Selection bar */}
      {selectedCount > 0 && (
        <div style={{ position: 'sticky', top: '8px', zIndex: 5, display: 'flex', flexWrap: 'wrap', gap: '10px', alignItems: 'center', justifyContent: 'space-between', backgroundColor: '#EAF5EE', border: '1px solid #CFE3D6', borderRadius: '12px', padding: '10px 14px' }}>
          <div style={{ fontSize: '0.85rem', color: '#14532D', display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap' }}>
            <strong>{selectedCount} selected</strong>
            {selectedCount < Math.min(filteredDocs.length, MAX_BULK) && (
              <button type="button" onClick={selectAllMatching} style={{ background: 'none', border: 'none', color: GREEN, fontWeight: 600, cursor: 'pointer', padding: 0, textDecoration: 'underline', fontSize: '0.85rem' }}>
                Select all {Math.min(filteredDocs.length, MAX_BULK)} {filteredDocs.length > MAX_BULK ? '(max)' : 'matching'}
              </button>
            )}
            <button type="button" onClick={() => setSelected(new Set())} style={{ background: 'none', border: 'none', color: '#6B7280', cursor: 'pointer', padding: 0, display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: '0.85rem' }}>
              <X size={14} /> Clear
            </button>
          </div>
          <button
            type="button"
            onClick={downloadSelected}
            disabled={!!bulkProgress}
            style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', padding: '9px 16px', borderRadius: '8px', border: 'none', backgroundColor: bulkProgress ? '#6B9C8A' : GREEN, color: '#FFFFFF', fontWeight: 700, fontSize: '0.84rem', cursor: bulkProgress ? 'wait' : 'pointer' }}
          >
            {bulkProgress ? (
              <><Loader2 size={15} className="docs-spin" /> Preparing {bulkProgress.done} of {bulkProgress.total}…</>
            ) : (
              <><Download size={15} /> {selectedCount === 1 ? 'Download selected' : `Download ${selectedCount} as ZIP`}</>
            )}
          </button>
        </div>
      )}

      {notice && (
        <div role="status" style={{ display: 'flex', justifyContent: 'space-between', gap: '10px', alignItems: 'center', padding: '10px 14px', borderRadius: '10px', fontSize: '0.85rem', backgroundColor: notice.kind === 'error' ? '#FEE2E2' : '#ECFDF5', color: notice.kind === 'error' ? '#B91C1C' : '#065F46' }}>
          <span>{notice.text}</span>
          <button type="button" aria-label="Dismiss" onClick={() => setNotice(null)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'inherit', padding: 0 }}><X size={15} /></button>
        </div>
      )}

      {/* Table */}
      <div style={{ backgroundColor: '#FFFFFF', border: '1px solid #ECE8E2', borderRadius: '14px', overflow: 'hidden' }}>
        {loading ? (
          <div style={{ padding: '40px', textAlign: 'center', color: '#6B7280', fontSize: '0.9rem' }}>
            Loading documents...
          </div>
        ) : filteredDocs.length === 0 ? (
          <div style={{ padding: '48px 24px', textAlign: 'center', color: '#6B7280' }}>
            <FileText size={32} style={{ margin: '0 auto 10px', opacity: 0.4 }} />
            <div style={{ fontWeight: 600, fontSize: '0.95rem', color: '#374151' }}>No documents found</div>
            <div style={{ fontSize: '0.82rem', marginTop: '4px' }}>
              {documents.length > 0 ? 'Try another year, type or search.' : 'Documents will appear here as notices, receipts, invoices, and harvest statements are issued.'}
            </div>
          </div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ backgroundColor: '#FAF9F6', borderBottom: '1px solid #ECE8E2' }}>
                  <th style={{ ...thStyle, width: '40px', paddingRight: 0 }}>
                    <input
                      type="checkbox"
                      aria-label="Select all on this page"
                      checked={allOnPageSelected}
                      ref={(el) => { if (el) el.indeterminate = !allOnPageSelected && someOnPageSelected; }}
                      onChange={togglePage}
                      style={checkboxStyle}
                    />
                  </th>
                  <th style={thStyle}>Reference</th>
                  <th style={thStyle}>Document</th>
                  <th style={thStyle}>Member</th>
                  <th style={thStyle}>Period</th>
                  <th style={{ ...thStyle, textAlign: 'right' }}>Amount</th>
                  <th style={{ ...thStyle, textAlign: 'right' }}>PDF</th>
                </tr>
              </thead>
              <tbody>
                {pagedDocs.map((doc) => {
                  const badge = badgeColors[doc.type] || badgeColors.CN;
                  const isSelected = selected.has(doc.id);
                  const isDownloading = downloading.has(doc.id);
                  return (
                    <tr key={doc.id} style={{ borderBottom: '1px solid #F3F4F6', backgroundColor: isSelected ? '#F4FAF6' : undefined }}>
                      <td style={{ padding: '12px 0 12px 16px' }}>
                        <input type="checkbox" aria-label={`Select ${doc.docRef}`} checked={isSelected} onChange={() => toggleOne(doc.id)} style={checkboxStyle} />
                      </td>
                      <td style={{ padding: '12px 16px', fontSize: '0.82rem', fontWeight: 700, color: GREEN, whiteSpace: 'nowrap' }}>
                        {doc.docRef}
                      </td>
                      <td style={{ padding: '12px 16px' }}>
                        <div style={{ fontSize: '0.86rem', fontWeight: 600, color: '#111827' }}>{doc.title}</div>
                        <span style={{ display: 'inline-block', marginTop: '2px', padding: '1px 7px', borderRadius: '999px', fontSize: '0.68rem', fontWeight: 700, backgroundColor: badge.bg, color: badge.color }}>
                          {badge.label}
                        </span>
                      </td>
                      <td style={{ padding: '12px 16px', fontSize: '0.82rem', color: '#374151' }}>
                        <div style={{ fontWeight: 600 }}>{doc.memberName}</div>
                        <div style={{ fontSize: '0.72rem', color: '#6B7280' }}>{doc.memberDisplayId}</div>
                      </td>
                      <td style={{ padding: '12px 16px', fontSize: '0.82rem', color: '#374151' }}>
                        <div>{doc.period}</div>
                        <div style={{ fontSize: '0.72rem', color: '#6B7280' }}>Issued {doc.issueDate}</div>
                      </td>
                      <td style={{ padding: '12px 16px', textAlign: 'right', fontSize: '0.86rem', fontWeight: 700, color: '#111827', whiteSpace: 'nowrap' }}>
                        £{doc.amount.toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </td>
                      <td style={{ padding: '12px 16px', textAlign: 'right' }}>
                        <button
                          type="button"
                          onClick={() => downloadOne(doc)}
                          disabled={isDownloading}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '6px',
                            padding: '7px 12px',
                            borderRadius: '8px',
                            backgroundColor: '#EAF5EE',
                            color: GREEN,
                            fontWeight: 700,
                            fontSize: '0.78rem',
                            border: '1px solid #D5E5DB',
                            whiteSpace: 'nowrap',
                            cursor: isDownloading ? 'wait' : 'pointer',
                            opacity: isDownloading ? 0.75 : 1,
                          }}
                        >
                          {isDownloading ? <Loader2 size={14} className="docs-spin" /> : <Download size={14} />}
                          <span>{isDownloading ? 'Downloading…' : 'Download PDF'}</span>
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {!loading && filteredDocs.length > 0 && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '12px', alignItems: 'center', justifyContent: 'space-between', padding: '14px 16px', borderTop: '1px solid #ECE8E2' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', fontSize: '0.8rem', color: '#6B7280', flexWrap: 'wrap' }}>
              <span>
                Showing <strong style={{ color: '#111827' }}>{(pageStart + 1).toLocaleString('en-GB')}–{Math.min(pageStart + pageSize, filteredDocs.length).toLocaleString('en-GB')}</strong> of{' '}
                <strong style={{ color: '#111827' }}>{filteredDocs.length.toLocaleString('en-GB')}</strong>
              </span>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                Rows per page
                <select
                  value={pageSize}
                  onChange={(e) => { setPageSize(Number(e.target.value)); setPage(1); }}
                  style={{ padding: '5px 8px', borderRadius: '8px', border: '1px solid #E5E7EB', fontSize: '0.8rem', backgroundColor: '#FFFFFF' }}
                >
                  {[10, 25, 50, 100].map((n) => <option key={n} value={n}>{n}</option>)}
                </select>
              </label>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
              <button type="button" aria-label="Previous page" disabled={currentPage === 1} onClick={() => goToPage(currentPage - 1)} style={pageButtonStyle(false, currentPage === 1)}>
                <ChevronLeft size={16} />
              </button>
              {pageNumbers.map((n, i) =>
                n === '…' ? (
                  <span key={`gap-${i}`} style={{ padding: '0 4px', color: '#9CA3AF', fontSize: '0.8rem' }}>…</span>
                ) : (
                  <button key={n} type="button" aria-current={n === currentPage ? 'page' : undefined} onClick={() => goToPage(n)} style={pageButtonStyle(n === currentPage)}>
                    {n}
                  </button>
                )
              )}
              <button type="button" aria-label="Next page" disabled={currentPage === totalPages} onClick={() => goToPage(currentPage + 1)} style={pageButtonStyle(false, currentPage === totalPages)}>
                <ChevronRight size={16} />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
