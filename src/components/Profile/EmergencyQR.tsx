import React, { useEffect, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { Download, Share2, ExternalLink } from 'lucide-react';
import { qrcodeAPI, QRCodeRecord } from '@/lib/api/qrcodeAPI';
import { downloadQRCode, QRDownloadFormat } from '@/lib/downloads/qrDownload';
import { EmergencyPassOptions } from './EmergencyPassOptions';

interface EmergencyQRProps {
  petId: string;
  petName: string;
}

export const EmergencyQR: React.FC<EmergencyQRProps> = ({ petId, petName }) => {
  const [record, setRecord] = useState<QRCodeRecord | null>(null);
  const [format, setFormat] = useState<QRDownloadFormat>('png');
  const [downloadError, setDownloadError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    qrcodeAPI
      .getByPetId(petId)
      .then((list) => {
        if (!cancelled) setRecord(list.find((r) => r.isActive) ?? list[0] ?? null);
      })
      .catch(() => {
        if (!cancelled) setRecord(null);
      });
    return () => {
      cancelled = true;
    };
  }, [petId]);

  const emergencyUrl = `${typeof window !== 'undefined' ? window.location.origin : ''}/pets/${petId}/emergency`;

  const downloadQR = async () => {
    const svg = document.getElementById(`qr-${petId}`);
    if (!(svg instanceof SVGSVGElement)) return;

    setDownloadError(null);
    try {
      await downloadQRCode({ svgElement: svg, petName, petId, format });
    } catch {
      setDownloadError(`Could not create the ${format.toUpperCase()} file. Please try again.`);
    }
  };

  return (
    <div className="bg-white rounded-3xl p-6 shadow-lg border border-red-100 flex flex-col items-center gap-6">
      <div className="text-center">
        <h3 className="text-xl font-bold text-gray-900 mb-2">Emergency Access QR</h3>
        <p className="text-sm text-gray-500">
          Scan to view {petName}&apos;s emergency records instantly
        </p>
      </div>

      <div className="p-4 bg-white rounded-2xl shadow-inner border border-gray-100">
        <QRCodeSVG
          id={`qr-${petId}`}
          value={emergencyUrl}
          size={200}
          level="H"
          includeMargin={true}
          imageSettings={{
            src: '/PETCHAIN.jpeg',
            x: undefined,
            y: undefined,
            height: 40,
            width: 40,
            excavate: true,
          }}
        />
      </div>

      <div className="flex gap-3 w-full">
        <select
          aria-label="QR code file format"
          value={format}
          onChange={(e) => setFormat(e.target.value as QRDownloadFormat)}
          className="rounded-full border border-gray-200 px-3 py-3 text-sm font-semibold text-gray-700 bg-white"
        >
          <option value="png">PNG</option>
          <option value="svg">SVG</option>
        </select>
        <button
          onClick={downloadQR}
          className="flex-1 flex items-center justify-center gap-2 bg-gray-900 text-white rounded-full py-3 text-sm font-semibold hover:bg-gray-800 transition-all"
        >
          <Download size={16} /> Download
        </button>
        <a
          href={emergencyUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="flex items-center justify-center gap-2 bg-red-50 text-red-600 border border-red-100 rounded-full px-6 py-3 text-sm font-semibold hover:bg-red-100 transition-all"
        >
          <ExternalLink size={16} /> Preview
        </a>
      </div>
      {downloadError && (
        <p role="alert" className="text-xs text-red-600 -mt-4">
          {downloadError}
        </p>
      )}

      <EmergencyPassOptions
        petId={petId}
        petName={petName}
        emergencyUrl={emergencyUrl}
        record={record}
        onRequestWalletPass={record ? () => qrcodeAPI.getWalletPass(record.qrCodeId) : undefined}
      />

      <div className="mt-2 text-xs text-gray-400 flex items-center gap-1">
        <Share2 size={12} /> Share this link with pet sitters or family
      </div>
    </div>
  );
};
