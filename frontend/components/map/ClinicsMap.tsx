"use client";

import { useEffect, useMemo, useState } from "react";

export interface LostPetReport {
  id: string;
  petId: string;
  petName: string;
  species?: string;
  lastSeenLocation: { lat: number; lng: number; address?: string };
  lastSeenAt: string;
  distinguishingFeatures?: string;
  contactInfo: string;
  radiusKm?: number;
  status: "active" | "found";
}

export interface Clinic {
  id: string;
  name: string;
  location: { lat: number; lng: number };
  address?: string;
}

interface ClinicsMapProps {
  clinics?: Clinic[];
  lostPetReports?: LostPetReport[];
  onSelectLostPet?: (report: LostPetReport) => void;
  onMarkAsFound?: (report: LostPetReport) => void;
  defaultRadiusKm?: number;
}

const DEFAULT_RADIUS_KM = 10;

function toRadians(deg: number): number {
  return (deg * Math.PI) / 180;
}

function distanceKm(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number }
): number {
  const R = 6371;
  const dLat = toRadians(b.lat - a.lat);
  const dLng = toRadians(b.lng - a.lng);
  const lat1 = toRadians(a.lat);
  const lat2 = toRadians(b.lat);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export default function ClinicsMap({
  clinics = [],
  lostPetReports = [],
  onSelectLostPet,
  onMarkAsFound,
  defaultRadiusKm = DEFAULT_RADIUS_KM,
}: ClinicsMapProps) {
  const [showLostPets, setShowLostPets] = useState(true);
  const [radiusKm, setRadiusKm] = useState(defaultRadiusKm);
  const [selectedReportId, setSelectedReportId] = useState<string | null>(null);

  const activeReports = useMemo(
    () => lostPetReports.filter((r) => r.status === "active"),
    [lostPetReports]
  );

  const selectedReport = useMemo(
    () => activeReports.find((r) => r.id === selectedReportId) ?? null,
    [activeReports, selectedReportId]
  );

  const nearbyReports = useMemo(() => {
    if (!selectedReport) return [];
    return activeReports.filter(
      (r) =>
        r.id !== selectedReport.id &&
        distanceKm(selectedReport.lastSeenLocation, r.lastSeenLocation) <=
          radiusKm
    );
  }, [activeReports, selectedReport, radiusKm]);

  useEffect(() => {
    if (selectedReportId && !activeReports.some((r) => r.id === selectedReportId)) {
      setSelectedReportId(null);
    }
  }, [activeReports, selectedReportId]);

  const handleSelect = (report: LostPetReport) => {
    setSelectedReportId(report.id);
    onSelectLostPet?.(report);
  };

  const handleMarkAsFound = (report: LostPetReport) => {
    onMarkAsFound?.(report);
    if (selectedReportId === report.id) {
      setSelectedReportId(null);
    }
  };

  return (
    <div className="clinics-map">
      <div className="clinics-map__controls">
        <label className="clinics-map__layer-toggle">
          <input
            type="checkbox"
            checked={showLostPets}
            onChange={(e) => setShowLostPets(e.target.checked)}
          />
          Show lost pets
        </label>
        <label className="clinics-map__radius">
          Alert radius (km)
          <input
            type="number"
            min={1}
            value={radiusKm}
            onChange={(e) => setRadiusKm(Math.max(1, Number(e.target.value) || 1))}
          />
        </label>
      </div>

      <div className="clinics-map__canvas" role="application" aria-label="Clinics and lost pets map">
        <ul className="clinics-map__clinics" aria-label="Clinics layer">
          {clinics.map((clinic) => (
            <li key={clinic.id} className="clinics-map__clinic-pin">
              <span className="clinics-map__pin-label">{clinic.name}</span>
              {clinic.address && (
                <span className="clinics-map__pin-address">{clinic.address}</span>
              )}
            </li>
          ))}
        </ul>

        {showLostPets && (
          <ul className="clinics-map__lost-pets" aria-label="Lost pets layer">
            {activeReports.map((report) => (
              <li
                key={report.id}
                className={
                  "clinics-map__lost-pet-pin" +
                  (selectedReportId === report.id ? " is-selected" : "")
                }
              >
                <button type="button" onClick={() => handleSelect(report)}>
                  <span className="clinics-map__pin-label">
                    {report.petName}
                    {report.species ? ` (${report.species})` : ""}
                  </span>
                  <span className="clinics-map__pin-address">
                    {report.lastSeenLocation.address ??
                      `${report.lastSeenLocation.lat.toFixed(4)}, ${report.lastSeenLocation.lng.toFixed(4)}`}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {selectedReport && (
        <div className="clinics-map__lost-pet-detail">
          <h3>{selectedReport.petName}</h3>
          <p>
            Last seen: {new Date(selectedReport.lastSeenAt).toLocaleString()}
          </p>
          {selectedReport.distinguishingFeatures && (
            <p>Features: {selectedReport.distinguishingFeatures}</p>
          )}
          <p>Contact: {selectedReport.contactInfo}</p>
          <p>
            {nearbyReports.length} other active report(s) within {radiusKm} km
          </p>
          <button
            type="button"
            onClick={() => handleMarkAsFound(selectedReport)}
          >
            Mark as Found
          </button>
        </div>
      )}
    </div>
  );
}
