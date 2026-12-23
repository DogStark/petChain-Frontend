import React, { useState, useEffect, useCallback } from 'react';
import Head from 'next/head';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { GetServerSideProps } from 'next';
import { useAuth } from '../contexts/AuthContext';
import { userAPI, ActivityLog } from '../lib/api/userAPI';
import styles from '../styles/pages/ActivityLogPage.module.css';
import { getRelativeTime } from '../utils/dateRange';
import { formatDateTime } from '../utils/formatDate';

export const dynamic = 'force-dynamic';

const ACTION_TYPES = [
  'all',
  'login',
  'logout',
  'password_change',
  'profile_update',
  'pet_create',
  'pet_update',
  'pet_delete',
  'appointment_create',
  'appointment_update',
  'medical_record_create',
  'file_upload',
  'session_revoke',
  'two_factor_enable',
  'two_factor_disable',
  'account_deactivate',
  'data_export',
];

const ACTION_ICONS: Record<string, string> = {
  login: '🔐',
  logout: '🚪',
  password_change: '🔑',
  profile_update: '✏️',
  pet_create: '🐾',
  pet_update: '🐾',
  pet_delete: '🗑️',
  appointment_create: '📅',
  appointment_update: '📅',
  medical_record_create: '📋',
  file_upload: '📎',
  session_revoke: '🛡️',
  two_factor_enable: '🔒',
  two_factor_disable: '🔓',
  account_deactivate: '⚠️',
  data_export: '📤',
};

const RETENTION_DAYS = 90;

interface ActivityLogExportOptions {
  entries: ActivityLog[];
  dateFrom?: string;
  dateTo?: string;
  filter: string;
}

function isWithinRetention(dateStr: string): boolean {
  return Date.now() - new Date(dateStr).getTime() <= RETENTION_DAYS * 24 * 60 * 60 * 1000;
}

function escapePdfText(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

function buildActivityLogPdf({ entries, dateFrom, dateTo, filter }: ActivityLogExportOptions): Blob {
  const lines: string[] = [];
  lines.push('PetChain Activity Log');
  lines.push(`Filter: ${filter === 'all' ? 'All' : filter.replace(/_/g, ' ')}`);
  if (dateFrom || dateTo) {
    lines.push(`Date range: ${dateFrom || 'start'} to ${dateTo || 'now'}`);
  }
  lines.push(`Exported: ${formatDateTime(new Date().toISOString())}`);
  lines.push('');

  if (entries.length === 0) {
    lines.push('No activity entries in the selected range.');
  }

  entries.forEach((log) => {
    lines.push(`${formatDateTime(log.createdAt)} - ${log.activityType.replace(/_/g, ' ')}`);
    if (log.description) lines.push(`  ${log.description}`);
    const meta: string[] = [];
    if (log.ipAddress) meta.push(`IP: ${log.ipAddress}`);
    if (log.deviceId) meta.push(`Device: ${log.deviceId}`);
    if (log.isSuspicious) meta.push('Suspicious');
    if (meta.length > 0) lines.push(`  ${meta.join(' | ')}`);
    lines.push('');
  });

  const pageWidth = 612;
  const pageHeight = 792;
  const margin = 48;
  const lineHeight = 14;
  const maxLinesPerPage = Math.floor((pageHeight - margin * 2) / lineHeight);
  const pages: string[][] = [];
  for (let i = 0; i < lines.length; i += maxLinesPerPage) {
    pages.push(lines.slice(i, i + maxLinesPerPage));
  }
  if (pages.length === 0) pages.push(['PetChain Activity Log']);

  const objects: string[] = [];
  const pageObjectIds: number[] = [];
  const fontObjectId = 3;
  let nextId = 4;

  pages.forEach((pageLines) => {
    const content = pageLines
      .map((line, idx) => {
        const y = pageHeight - margin - idx * lineHeight;
        return `BT /F1 10 Tf ${margin} ${y} Td (${escapePdfText(line)}) Tj ET`;
      })
      .join('\n');
    const contentId = nextId++;
    const pageId = nextId++;
    objects[contentId] = `<< /Length ${content.length} >>\nstream\n${content}\nendstream`;
    objects[pageId] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageWidth} ${pageHeight}] /Resources << /Font << /F1 ${fontObjectId} 0 R >> >> /Contents ${contentId} 0 R >>`;
    pageObjectIds.push(pageId);
  });

  objects[1] = '<< /Type /Catalog /Pages 2 0 R >>';
  objects[2] = `<< /Type /Pages /Kids [${pageObjectIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageObjectIds.length} >>`;
  objects[fontObjectId] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>';

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [];
  for (let id = 1; id < nextId; id++) {
    offsets[id] = pdf.length;
    pdf += `${id} 0 obj\n${objects[id]}\nendobj\n`;
  }
  const xrefOffset = pdf.length;
  pdf += `xref\n0 ${nextId}\n0000000000 65535 f \n`;
  for (let id = 1; id < nextId; id++) {
    pdf += `${String(offsets[id]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${nextId} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;

  return new Blob([pdf], { type: 'application/pdf' });
}

export default function ActivityLogPage() {
  const { isAuthenticated } = useAuth();
  const router = useRouter();
  const [logs, setLogs] = useState<ActivityLog[]>([]);
  const [filter, setFilter] = useState('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [offset, setOffset] = useState(0);
  const [hasMore, setHasMore] = useState(true);
  const LIMIT = 20;

  const loadLogs = useCallback(
    async (reset = false) => {
      try {
        setLoading(true);
        setError(null);
        const currentOffset = reset ? 0 : offset;
        const data = await userAPI.getActivity(
          LIMIT,
          currentOffset,
          filter === 'all' ? undefined : filter
        );
        const retained = data.filter((l) => isWithinRetention(l.createdAt));
        if (reset) {
          setLogs(retained);
          setOffset(LIMIT);
        } else {
          setLogs((prev) => [...prev, ...retained]);
          setOffset((prev) => prev + LIMIT);
        }
        setHasMore(data.length === LIMIT);
      } catch (err: unknown) {
        if (err?.response?.status === 401) {
          router.push('/login');
          return;
        }
        setError(err?.message || 'Failed to load activity logs');
      } finally {
        setLoading(false);
      }
    },
    [filter, offset, router]
  );

  useEffect(() => {
    if (!isAuthenticated) {
      router.push('/login');
      return;
    }
    loadLogs(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAuthenticated, filter]);

  const visibleLogs = logs.filter((log) => {
    const created = new Date(log.createdAt).getTime();
    if (dateFrom && created < new Date(`${dateFrom}T00:00:00`).getTime()) return false;
    if (dateTo && created > new Date(`${dateTo}T23:59:59.999`).getTime()) return false;
    return true;
  });

  const handleExport = async () => {
    try {
      setExporting(true);
      const blob = await userAPI.exportActivityLogs();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `activity-log-${new Date().toISOString().split('T')[0]}.csv`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (err: unknown) {
      setError(err?.message || 'Export failed');
    } finally {
      setExporting(false);
    }
  };

  const handleExportPdf = () => {
    try {
      setExportingPdf(true);
      const blob = buildActivityLogPdf({
        entries: visibleLogs,
        dateFrom: dateFrom || undefined,
        dateTo: dateTo || undefined,
        filter,
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `activity-log-${new Date().toISOString().split('T')[0]}.pdf`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (err: unknown) {
      setError(err?.message || 'PDF export failed');
    } finally {
      setExportingPdf(false);
    }
  };

  return (
    <>
      <Head>
        <title>Activity Log - PetChain</title>
        <meta name="description" content="View your account activity history" />
      </Head>

      <div className={styles.page}>
        <div className={styles.container}>
          <div className={styles.header}>
            <div>
              <h1 className={styles.title}>Activity Log</h1>
              <p className={styles.subtitle}>
                Audit trail of your account actions · last {RETENTION_DAYS} days
              </p>
            </div>
            <div>
              <button
                className={styles.exportBtn}
                onClick={handleExport}
                disabled={exporting || loading}
              >
                {exporting ? 'Exporting…' : '⬇ Export CSV'}
              </button>
              <button
                className={styles.exportBtn}
                onClick={handleExportPdf}
                disabled={exportingPdf || loading}
                aria-label="Export activity log as PDF"
              >
                {exportingPdf ? 'Exporting…' : '⬇ Export PDF'}
              </button>
            </div>
          </div>

          {/* Filter bar */}
          <div className={styles.filterBar}>
            {ACTION_TYPES.map((type) => (
              <button
                key={type}
                className={`${styles.filterChip} ${filter === type ? styles.active : ''}`}
                onClick={() => setFilter(type)}
              >
                {type === 'all' ? 'All' : type.replace(/_/g, ' ')}
              </button>
            ))}
          </div>

          <div className={styles.filterBar}>
            <label>
              From{' '}
              <input
                type="date"
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
                aria-label="Filter activity log from date"
              />
            </label>
            <label>
              To{' '}
              <input
                type="date"
                value={dateTo}
                onChange={(e) => setDateTo(e.target.value)}
                aria-label="Filter activity log to date"
              />
            </label>
          </div>

          {error && <div className={styles.error}>{error}</div>}

          {/* Timeline */}
          <div className={styles.timeline}>
            {visibleLogs.length === 0 && !loading && (
              <div className={styles.empty}>No activity found for this filter.</div>
            )}

            {visibleLogs.map((log, i) => (
              <div key={log.id} className={styles.entry}>
                <div className={styles.iconCol}>
                  <span className={styles.icon}>{ACTION_ICONS[log.activityType] ?? '📌'}</span>
                  {i < visibleLogs.length - 1 && <div className={styles.line} />}
                </div>
                <div className={styles.body}>
                  <div className={styles.entryHeader}>
                    <span className={styles.actionType}>{log.activityType.replace(/_/g, ' ')}</span>
                    {log.isSuspicious && (
                      <span className={styles.suspiciousBadge}>⚠ Suspicious</span>
                    )}
                    <span className={styles.time}>{getRelativeTime(log.createdAt)}</span>
                  </div>
                  {log.description && <p className={styles.description}>{log.description}</p>}
                  <div className={styles.meta}>
                    {log.ipAddress && <span>IP: {log.ipAddress}</span>}
                    {log.deviceId && <span>Device: {log.deviceId}</span>}
                    <span title={formatDateTime(log.createdAt)}>
                      {formatDateTime(log.createdAt)}
                    </span>
                  </div>
                </div>
              </div>
            ))}

            {loading && <div className={styles.loadingRow}>Loading…</div>}

            {!loading && hasMore && logs.length > 0 && (
              <button className={styles.loadMoreBtn} onClick={() => loadLogs(false)}>
                Load more
              </button>
            )}
          </div>

          <div className={styles.retentionNote}>
            Activity logs are retained for {RETENTION_DAYS} days per our data retention policy.
          </div>

          <div className={styles.backLink}>
            <Link href="/account-settings">← Back to Account Settings</Link>
          </div>
        </div>
      </div>
    </>
  );
}

export const getServerSideProps: GetServerSideProps = async () => {
  return {
    props: {},
  };
};
