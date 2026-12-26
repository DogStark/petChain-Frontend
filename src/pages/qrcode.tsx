import {
  QrCode,
  RefreshCw,
  ToggleLeft,
  ToggleRight,
  BarChart2,
  Download,
  ArrowLeft,
  Plus,
  AlertCircle,
  Printer,
} from 'lucide-react';
import type { GetServerSideProps } from 'next';
import Head from 'next/head';
import { useRouter } from 'next/router';
import { QRCodeSVG } from 'qrcode.react';
import React, { useState, useEffect, useCallback } from 'react';

import ProtectedRoute from '@/components/ProtectedRoute';
import Dialog from '@/components/ui/Dialog';
import type { QRCodeRecord, ScanAnalytics } from '@/lib/api/qrcodeAPI';
import { qrcodeAPI } from '@/lib/api/qrcodeAPI';


export const dynamic = 'force-dynamic';

function QRCard({
  qr,
  onToggle,
  onRegenerate,
  onSelect,
  isRotating,
}: {
  qr: QRCodeRecord;
  onToggle: (qr: QRCodeRecord) => void;
  onRegenerate: (qr: QRCodeRecord) => void;
  onSelect: (qr: QRCodeRecord) => void;
  isRotating: boolean;
}) {
  // Stable per-pet link (#1649): edits to the pet profile never require a new
  // tag, and regenerating the tag code does not break printed tags.
  const scanUrl = `${typeof window !== 'undefined' ? window.location.origin : ''}/scan/${qr.petId}`;

  const download = () => {
    const svg = document.getElementById(`qr-svg-${qr.qrCodeId}`);
    if (!svg) return;
    const blob = new Blob([new XMLSerializer().serializeToString(svg)], { type: 'image/svg+xml' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `petchain-qr-${qr.qrCodeId}.svg`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <div
      className={`bg-white rounded-2xl shadow border p-5 flex flex-col gap-4 ${!qr.isActive ? 'opacity-60' : ''}`}
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-xs text-gray-400 font-mono truncate max-w-[180px]">{qr.qrCodeId}</p>
          <p className="text-xs text-gray-500 mt-1">
            Scans: <span className="font-bold text-gray-800">{qr.scanCount}</span>
          </p>
        </div>
        <span
          className={`text-xs font-bold px-2 py-1 rounded-full ${qr.isActive ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-500'}`}
        >
          {qr.isActive ? 'Active' : 'Inactive'}
        </span>
      </div>

      <div className="flex justify-center print:block">
        <div className="p-3 bg-white rounded-xl border border-gray-100 shadow-inner print:border-none print:shadow-none print:p-0">
          <QRCodeSVG
            id={`qr-svg-${qr.qrCodeId}`}
            value={scanUrl}
            size={140}
            level="H"
            includeMargin
            className="print:w-[2in] print:h-[2in]"
          />
        </div>
      </div>

      <div className="flex gap-2 flex-wrap print:hidden">
        <button
          onClick={() => onToggle(qr)}
          className="flex items-center gap-1 text-xs px-3 py-2 rounded-full border border-gray-200 hover:bg-gray-50 transition-all"
        >
          {qr.isActive ? (
            <ToggleRight size={14} className="text-green-600" />
          ) : (
            <ToggleLeft size={14} />
          )}
          {qr.isActive ? 'Revoke tag' : 'Reactivate'}
        </button>
        <button
          onClick={() => onRegenerate(qr)}
          disabled={isRotating}
          aria-describedby={`replace-help-${qr.qrCodeId}`}
          className="flex items-center gap-1 text-xs px-3 py-2 rounded-full border border-gray-200 hover:bg-gray-50 disabled:opacity-50 transition-all"
        >
          <RefreshCw size={14} /> {isRotating ? 'Replacing...' : 'Replace tag'}
        </button>
        <p id={`replace-help-${qr.qrCodeId}`} className="sr-only">
          Replaces this QR tag with a new active code and makes the old tag unavailable.
        </p>
        <button
          onClick={download}
          className="flex items-center gap-1 text-xs px-3 py-2 rounded-full border border-gray-200 hover:bg-gray-50 transition-all"
        >
          <Download size={14} /> Download
        </button>
        <button
          onClick={() => onSelect(qr)}
          className="flex items-center gap-1 text-xs px-3 py-2 rounded-full bg-gray-900 text-white hover:bg-gray-700 transition-all"
        >
          <BarChart2 size={14} /> Analytics
        </button>
      </div>
    </div>
  );
}

function AnalyticsPanel({ qrCodeId, onClose }: { qrCodeId: string; onClose: () => void }) {
  const [analytics, setAnalytics] = useState<ScanAnalytics | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    qrcodeAPI
      .getAnalytics(qrCodeId)
      .then(setAnalytics)
      .finally(() => setLoading(false));
  }, [qrCodeId]);

  return (
    <Dialog
      isOpen
      onClose={onClose}
      titleId="qr-analytics-title"
      className="bg-white rounded-2xl shadow-2xl w-full max-w-md max-h-[80vh] overflow-y-auto p-6"
    >
      <div className="flex items-center justify-between mb-4">
        <h2 id="qr-analytics-title" className="text-lg font-bold flex items-center gap-2">
          <BarChart2 size={20} aria-hidden="true" /> QR Analytics
        </h2>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close QR analytics"
          className="text-gray-600 hover:text-gray-800 text-xl font-bold rounded p-1"
        >
          ×
        </button>
      </div>

        {loading ? (
          <div className="flex justify-center py-8">
            <div className="animate-spin rounded-full h-8 w-8 border-4 border-gray-900 border-t-transparent" />
          </div>
        ) : analytics ? (
          <div className="space-y-4">
            <div className="bg-gray-50 rounded-xl p-4 text-center">
              <p className="text-3xl font-black text-gray-900">{analytics.totalScans}</p>
              <p className="text-sm text-gray-500">Total Scans</p>
            </div>

            {analytics.scansByDevice.length > 0 && (
              <div>
                <h3 className="text-sm font-bold text-gray-700 mb-2">By Device</h3>
                <div className="space-y-1">
                  {analytics.scansByDevice.map((d) => (
                    <div
                      key={d.deviceType}
                      className="flex justify-between text-sm bg-gray-50 rounded-lg px-3 py-2"
                    >
                      <span className="capitalize">{d.deviceType || 'Unknown'}</span>
                      <span className="font-bold">{d.count}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {analytics.scansByLocation.length > 0 && (
              <div>
                <h3 className="text-sm font-bold text-gray-700 mb-2">By Location</h3>
                <div className="space-y-1">
                  {analytics.scansByLocation.map((l) => (
                    <div
                      key={`${l.city}-${l.country}`}
                      className="flex justify-between text-sm bg-gray-50 rounded-lg px-3 py-2"
                    >
                      <span>
                        {l.city}, {l.country}
                      </span>
                      <span className="font-bold">{l.count}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {analytics.recentScans.length > 0 && (
              <div>
                <h3 className="text-sm font-bold text-gray-700 mb-2">Recent Scans</h3>
                <div className="space-y-1">
                  {analytics.recentScans.slice(0, 5).map((s) => (
                    <div
                      key={s.id}
                      className="text-xs text-gray-500 bg-gray-50 rounded-lg px-3 py-2 flex justify-between"
                    >
                      <span>{s.city ? `${s.city}, ${s.country}` : 'Unknown location'}</span>
                      <span>{new Date(s.scannedAt).toLocaleDateString()}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        ) : (
          <p className="text-center text-gray-500 py-8">No analytics data available.</p>
        )}
    </Dialog>
  );
}

export default function QRCodePage() {
  const router = useRouter();
  const { petId } = router.query;

  const [qrcodes, setQrcodes] = useState<QRCodeRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [rotatingQR, setRotatingQR] = useState<string | null>(null);
  const [selectedQR, setSelectedQR] = useState<string | null>(null);

  const load = useCallback(async (pid: string) => {
    try {
      setLoading(true);
      const data = await qrcodeAPI.getByPetId(pid);
      setQrcodes(data);
    } catch {
      setError('Failed to load QR codes');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (petId && typeof petId === 'string') load(petId);
  }, [petId, load]);

  const handleCreate = async () => {
    if (!petId || typeof petId !== 'string') return;
    setCreating(true);
    try {
      setError(null);
      setStatus(null);
      const qr = await qrcodeAPI.create(petId);
      setQrcodes((prev) => [qr, ...prev]);
      setStatus(`New tag ${qr.qrCodeId} is active and ready to use.`);
    } catch {
      setError('Failed to create QR code');
    } finally {
      setCreating(false);
    }
  };

  const handleToggle = async (qr: QRCodeRecord) => {
    try {
      setError(null);
      setStatus(null);
      const updated = await qrcodeAPI.update(qr.qrCodeId, { isActive: !qr.isActive });
      setQrcodes((prev) => prev.map((q) => (q.qrCodeId === qr.qrCodeId ? updated : q)));
      setStatus(
        updated.isActive
          ? `Tag ${updated.qrCodeId} is active again.`
          : `Tag ${updated.qrCodeId} has been revoked and will not show emergency details.`,
      );
    } catch {
      setError('Failed to update QR code');
    }
  };

  const handleRegenerate = async (qr: QRCodeRecord) => {
    if (
      !confirm(
        "Replace this tag's code? Tags printed with the pet link keep working. Older tags printed with the code link stop working and must be reprinted. You'll get a notification about the change.",
      )
    ) {
      return;
    }
    const oldQrCodeId = qr.qrCodeId;
    setRotatingQR(oldQrCodeId);
    try {
      setError(null);
      setStatus(null);
      const updated = await qrcodeAPI.regenerate(oldQrCodeId);
      setQrcodes((prev) => {
        const replaced = prev.map((q) =>
          q.qrCodeId === oldQrCodeId || q.id === qr.id ? updated : q,
        );
        return replaced.some((q) => q.qrCodeId === updated.qrCodeId)
          ? replaced
          : [updated, ...prev.filter((q) => q.qrCodeId !== oldQrCodeId)];
      });
      setStatus(
        `Replacement tag ${updated.qrCodeId} is active. Links using the old code ${oldQrCodeId} no longer work; ` +
          'tags that link to the pet page keep working.',
      );
    } catch {
      setError('Failed to replace QR tag');
    } finally {
      setRotatingQR(null);
    }
  };

  return (
    <ProtectedRoute>
      <Head>
        <title>QR Code Tags — PetChain</title>
        <style type="text/css" media="print">
          {`
            @page { size: auto;  margin: 10mm; }
            body { background: white !important; }
            * { -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
            .print-only { display: none; }
            @media print {
              .no-print { display: none !important; }
              .print-only { display: block !important; }
              .qr-grid-print {
                display: grid !important;
                grid-template-columns: repeat(2, 1fr) !important;
                gap: 20px !important;
                background: white !important;
              }
              .qr-card-print {
                page-break-inside: avoid;
                border: 2px dashed #ccc !important;
                box-shadow: none !important;
                padding: 20px !important;
              }
            }
          `}
        </style>
      </Head>
      <div className="min-h-screen bg-gray-50 print:bg-white">
        <div className="max-w-2xl mx-auto px-4 py-8 print:max-w-none print:p-0">
          <button
            onClick={() => router.back()}
            className="flex items-center gap-2 text-sm text-gray-500 hover:text-gray-800 mb-6 transition-all no-print"
          >
            <ArrowLeft size={16} /> Back
          </button>

          <div className="flex items-center justify-between mb-6 no-print">
            <h1 className="text-2xl font-black flex items-center gap-2">
              <QrCode size={24} /> QR Code Tags
            </h1>
            <div className="flex gap-2">
              <button
                onClick={() => window.print()}
                disabled={qrcodes.length === 0}
                className="flex items-center gap-2 bg-white border border-gray-200 text-gray-700 px-4 py-2 rounded-full text-sm font-semibold hover:bg-gray-50 disabled:opacity-50 transition-all"
              >
                <Printer size={16} /> Print Tags
              </button>
              <button
                onClick={handleCreate}
                disabled={creating || !petId}
                className="flex items-center gap-2 bg-gray-900 text-white px-4 py-2 rounded-full text-sm font-semibold hover:bg-gray-700 disabled:opacity-50 transition-all"
              >
                <Plus size={16} /> {creating ? 'Creating…' : 'New QR Code'}
              </button>
            </div>
          </div>

          {error && (
            <div
              role="alert"
              className="flex items-center gap-2 bg-red-50 border border-red-200 text-red-700 rounded-xl px-4 py-3 mb-4 text-sm"
            >
              <AlertCircle size={16} /> {error}
              <button
                onClick={() => setError(null)}
                aria-label="Dismiss error"
                className="ml-auto font-bold"
              >
                ×
              </button>
            </div>
          )}

          {status && (
            <div
              role="status"
              aria-live="polite"
              className="bg-green-50 border border-green-200 text-green-700 rounded-xl px-4 py-3 mb-4 text-sm font-semibold"
            >
              {status}
            </div>
          )}

          {loading ? (
            <div className="flex justify-center py-16">
              <div className="animate-spin rounded-full h-10 w-10 border-4 border-gray-900 border-t-transparent" />
            </div>
          ) : qrcodes.length === 0 ? (
            <div className="text-center py-16 text-gray-400">
              <QrCode size={48} className="mx-auto mb-4 opacity-30" />
              <p className="font-semibold">No QR codes yet</p>
              <p className="text-sm mt-1">Create one to generate a scannable pet tag</p>
            </div>
          ) : (
            <>
              <div className="print-only text-center mb-8">
                <h1 className="text-3xl font-black">Pet Identity Tags</h1>
                <p className="text-gray-600 mt-2">Cut along the dotted lines and attach to pet collar</p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 qr-grid-print">
                {qrcodes.map((qr) => (
                  <div key={qr.qrCodeId} className="qr-card-print">
                    <QRCard
                      qr={qr}
                      onToggle={handleToggle}
                      onRegenerate={handleRegenerate}
                      onSelect={(q) => setSelectedQR(q.qrCodeId)}
                      isRotating={rotatingQR === qr.qrCodeId}
                    />
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      </div>

      {selectedQR && <AnalyticsPanel qrCodeId={selectedQR} onClose={() => setSelectedQR(null)} />}
    </ProtectedRoute>
  );
}

export const getServerSideProps: GetServerSideProps = async () => {
  return {
    props: {},
  };
};
