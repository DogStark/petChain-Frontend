import { useCallback, useEffect, useMemo, useState } from 'react';

export type VetCertificate = {
  id: string;
  vetId: string;
  licenseType: string;
  issuingAuthority: string;
  expiryDate: string;
  verificationDate?: string | null;
  verified: boolean;
  status?: 'verified' | 'pending' | 'expired' | string;
};

export type VetVerificationState = {
  status: 'verified' | 'pending' | 'expired';
  certificate: VetCertificate | null;
  isExpired: boolean;
  isVerified: boolean;
};

export function isCertificateExpired(certificate: VetCertificate | null | undefined): boolean {
  if (!certificate?.expiryDate) return false;
  const expiry = new Date(certificate.expiryDate);
  if (Number.isNaN(expiry.getTime())) return false;
  return expiry.getTime() < Date.now();
}

export function getVetVerificationState(
  certificates: VetCertificate[] | null | undefined,
): VetVerificationState {
  const list = certificates ?? [];
  const verified = list.filter((cert) => cert.verified || cert.status === 'verified');
  const active = verified.find((cert) => !isCertificateExpired(cert));

  if (active) {
    return {
      status: 'verified',
      certificate: active,
      isExpired: false,
      isVerified: true,
    };
  }

  const expired = verified.find((cert) => isCertificateExpired(cert));
  if (expired) {
    return {
      status: 'expired',
      certificate: expired,
      isExpired: true,
      isVerified: false,
    };
  }

  return {
    status: 'pending',
    certificate: list[0] ?? null,
    isExpired: false,
    isVerified: false,
  };
}

export function useVetCertificates(vetId?: string | null) {
  const [certificates, setCertificates] = useState<VetCertificate[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!vetId) {
      setCertificates([]);
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const response = await fetch(`/api/vets/${encodeURIComponent(vetId)}/certificates`);
      if (!response.ok) {
        throw new Error('Failed to load vet certificates');
      }
      const data = await response.json();
      const list: VetCertificate[] = Array.isArray(data)
        ? data
        : Array.isArray(data?.certificates)
          ? data.certificates
          : [];
      setCertificates(list);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load vet certificates');
      setCertificates([]);
    } finally {
      setLoading(false);
    }
  }, [vetId]);

  useEffect(() => {
    void load();
  }, [load]);

  const verification = useMemo(
    () => getVetVerificationState(certificates),
    [certificates],
  );

  return {
    certificates,
    loading,
    error,
    reload: load,
    ...verification,
  };
}
