import React, { useState } from 'react';

export interface MedicalRecord {
  id: string;
  title?: string;
  description?: string;
  date?: string;
  verified?: boolean;
  vetName?: string;
  clinic?: string;
  licenseNumber?: string;
  transactionHash?: string;
  verifiedAt?: string;
}

interface MedicalRecordCardProps {
  record: MedicalRecord;
}

const STELLAR_EXPLORER_TX_URL = 'https://stellar.expert/explorer/public/tx/';

const MedicalRecordCard: React.FC<MedicalRecordCardProps> = ({ record }) => {
  const [showProvenance, setShowProvenance] = useState(false);

  const isVerified = Boolean(record.verified);

  return (
    <div className="medical-record-card">
      <div className="medical-record-card__header">
        <h3 className="medical-record-card__title">{record.title}</h3>
        {isVerified ? (
          <button
            type="button"
            className="medical-record-card__badge medical-record-card__badge--verified"
            onClick={() => setShowProvenance((prev) => !prev)}
            aria-expanded={showProvenance}
          >
            Verified by
          </button>
        ) : (
          <span className="medical-record-card__badge medical-record-card__badge--self-reported">
            Self-reported
          </span>
        )}
      </div>

      {record.description && (
        <p className="medical-record-card__description">{record.description}</p>
      )}

      {record.date && (
        <p className="medical-record-card__date">{record.date}</p>
      )}

      {isVerified && showProvenance && (
        <div className="medical-record-card__provenance" role="region" aria-label="Record provenance">
          <h4 className="medical-record-card__provenance-title">Provenance</h4>
          <dl className="medical-record-card__provenance-list">
            {record.vetName && (
              <div>
                <dt>Vet</dt>
                <dd>{record.vetName}</dd>
              </div>
            )}
            {record.clinic && (
              <div>
                <dt>Clinic</dt>
                <dd>{record.clinic}</dd>
              </div>
            )}
            {record.licenseNumber && (
              <div>
                <dt>License number</dt>
                <dd>{record.licenseNumber}</dd>
              </div>
            )}
            {record.transactionHash && (
              <div>
                <dt>Transaction hash</dt>
                <dd>
                  <a
                    href={`${STELLAR_EXPLORER_TX_URL}${record.transactionHash}`}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    {record.transactionHash}
                  </a>
                </dd>
              </div>
            )}
            {record.verifiedAt && (
              <div>
                <dt>Timestamp</dt>
                <dd>{record.verifiedAt}</dd>
              </div>
            )}
          </dl>
        </div>
      )}
    </div>
  );
};

export default MedicalRecordCard;
