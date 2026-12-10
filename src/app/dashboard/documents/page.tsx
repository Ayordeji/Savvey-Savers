'use client';

import { useState, useEffect } from 'react';
import { FileText, Download, Search, Filter } from 'lucide-react';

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

export default function DocumentsPage() {
  const [documents, setDocuments] = useState<DocumentItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [typeFilter, setTypeFilter] = useState<'ALL' | 'CN' | 'CR' | 'FI' | 'HS'>('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  useEffect(() => {
    fetch('/api/documents')
      .then((res) => (res.ok ? res.json() : { documents: [] }))
      .then((data) => setDocuments(data.documents || []))
      .catch((err) => console.error('Failed to load documents:', err))
      .finally(() => setLoading(false));
  }, []);

  const filteredDocs = documents.filter((d) => {
    if (typeFilter !== 'ALL' && d.type !== typeFilter) return false;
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

  const badgeColors: Record<string, { bg: string; color: string; label: string }> = {
    CN: { bg: '#FEF3C7', color: '#92400E', label: 'Notice' },
    CR: { bg: '#DCFCE7', color: '#166534', label: 'Receipt' },
    FI: { bg: '#E0F2FE', color: '#075985', label: 'Fee Invoice' },
    HS: { bg: '#EDE9FE', color: '#5B21B6', label: 'Harvest Statement' },
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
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
        <div style={{ position: 'relative', flex: '1 1 240px', maxWidth: '340px' }}>
          <Search size={16} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: '#9CA3AF' }} />
          <input
            type="text"
            placeholder="Search by reference, period, or member..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            style={{ width: '100%', padding: '9px 12px 9px 36px', borderRadius: '8px', border: '1px solid #E5E7EB', fontSize: '0.85rem', outline: 'none', boxSizing: 'border-box' }}
          />
        </div>

        <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center' }}>
          <Filter size={14} style={{ color: '#6B7280', marginRight: '4px' }} />
          {[
            { key: 'ALL', label: 'All' },
            { key: 'CN', label: 'Notices' },
            { key: 'CR', label: 'Receipts' },
            { key: 'FI', label: 'Fee Invoices' },
            { key: 'HS', label: 'Harvests' },
          ].map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setTypeFilter(tab.key as any)}
              style={{
                padding: '6px 12px',
                borderRadius: '8px',
                border: typeFilter === tab.key ? '1px solid #0E4F45' : '1px solid #E5E7EB',
                backgroundColor: typeFilter === tab.key ? '#0E4F45' : '#FFFFFF',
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
            <div style={{ fontSize: '0.82rem', marginTop: '4px' }}>Documents will appear here as notices, receipts, invoices, and harvest statements are issued.</div>
          </div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ backgroundColor: '#FAF9F6', borderBottom: '1px solid #ECE8E2' }}>
                  <th style={{ padding: '12px 16px', textAlign: 'left', fontSize: '0.74rem', fontWeight: 700, color: '#6B7280', textTransform: 'uppercase' }}>Reference</th>
                  <th style={{ padding: '12px 16px', textAlign: 'left', fontSize: '0.74rem', fontWeight: 700, color: '#6B7280', textTransform: 'uppercase' }}>Document</th>
                  <th style={{ padding: '12px 16px', textAlign: 'left', fontSize: '0.74rem', fontWeight: 700, color: '#6B7280', textTransform: 'uppercase' }}>Member</th>
                  <th style={{ padding: '12px 16px', textAlign: 'left', fontSize: '0.74rem', fontWeight: 700, color: '#6B7280', textTransform: 'uppercase' }}>Period</th>
                  <th style={{ padding: '12px 16px', textAlign: 'right', fontSize: '0.74rem', fontWeight: 700, color: '#6B7280', textTransform: 'uppercase' }}>Amount</th>
                  <th style={{ padding: '12px 16px', textAlign: 'right', fontSize: '0.74rem', fontWeight: 700, color: '#6B7280', textTransform: 'uppercase' }}>PDF</th>
                </tr>
              </thead>
              <tbody>
                {filteredDocs.map((doc) => {
                  const badge = badgeColors[doc.type] || badgeColors.CN;
                  return (
                    <tr key={doc.id} style={{ borderBottom: '1px solid #F3F4F6' }}>
                      <td style={{ padding: '12px 16px', fontSize: '0.82rem', fontWeight: 700, color: '#0E4F45', whiteSpace: 'nowrap' }}>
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
                        <a
                          href={doc.downloadUrl}
                          download={`${doc.docRef}.pdf`}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '6px',
                            padding: '7px 12px',
                            borderRadius: '8px',
                            backgroundColor: '#EAF5EE',
                            color: '#0E4F45',
                            fontWeight: 700,
                            fontSize: '0.78rem',
                            textDecoration: 'none',
                            border: '1px solid #D5E5DB',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          <Download size={14} />
                          <span>Download PDF</span>
                        </a>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
