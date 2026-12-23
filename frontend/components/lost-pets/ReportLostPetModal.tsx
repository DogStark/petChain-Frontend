"use client";

import { useState } from "react";
import { MapPin, X } from "lucide-react";

interface ReportLostPetModalProps {
  petId: string;
  petName?: string;
  isOpen: boolean;
  onClose: () => void;
  onSubmitted?: (report: LostPetReportPayload) => void;
}

export interface LostPetReportPayload {
  petId: string;
  lastSeenLocation: { lat: number; lng: number; address?: string };
  lastSeenAt: string;
  distinguishingFeatures: string;
  contactName: string;
  contactPhone: string;
  contactEmail?: string;
  alertRadiusKm: number;
}

const DEFAULT_RADIUS_KM = 5;

export default function ReportLostPetModal({
  petId,
  petName,
  isOpen,
  onClose,
  onSubmitted,
}: ReportLostPetModalProps) {
  const [lat, setLat] = useState<string>("");
  const [lng, setLng] = useState<string>("");
  const [address, setAddress] = useState<string>("");
  const [lastSeenAt, setLastSeenAt] = useState<string>("");
  const [features, setFeatures] = useState<string>("");
  const [contactName, setContactName] = useState<string>("");
  const [contactPhone, setContactPhone] = useState<string>("");
  const [contactEmail, setContactEmail] = useState<string>("");
  const [radiusKm, setRadiusKm] = useState<number>(DEFAULT_RADIUS_KM);
  const [locating, setLocating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (!isOpen) return null;

  const handleUseCurrentLocation = () => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setError("Geolocation is not available in this browser.");
      return;
    }
    setLocating(true);
    setError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLat(pos.coords.latitude.toFixed(6));
        setLng(pos.coords.longitude.toFixed(6));
        setLocating(false);
      },
      () => {
        setError("Unable to retrieve your location. Please enter it manually.");
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const validate = (): string | null => {
    const parsedLat = Number(lat);
    const parsedLng = Number(lng);
    if (!lat || !lng || Number.isNaN(parsedLat) || Number.isNaN(parsedLng)) {
      return "Please provide the last seen location (latitude and longitude).";
    }
    if (parsedLat < -90 || parsedLat > 90 || parsedLng < -180 || parsedLng > 180) {
      return "Coordinates are out of range.";
    }
    if (!lastSeenAt) return "Please provide the date and time the pet was last seen.";
    if (!features.trim()) return "Please describe distinguishing features.";
    if (!contactName.trim()) return "Please provide a contact name.";
    if (!contactPhone.trim() && !contactEmail.trim()) {
      return "Please provide at least one contact method (phone or email).";
    }
    if (!radiusKm || radiusKm <= 0) return "Alert radius must be greater than 0 km.";
    return null;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const validationError = validate();
    if (validationError) {
      setError(validationError);
      return;
    }
    setError(null);
    setSubmitting(true);
    const payload: LostPetReportPayload = {
      petId,
      lastSeenLocation: {
        lat: Number(lat),
        lng: Number(lng),
        address: address.trim() || undefined,
      },
      lastSeenAt: new Date(lastSeenAt).toISOString(),
      distinguishingFeatures: features.trim(),
      contactName: contactName.trim(),
      contactPhone: contactPhone.trim(),
      contactEmail: contactEmail.trim() || undefined,
      alertRadiusKm: radiusKm,
    };
    try {
      onSubmitted?.(payload);
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="report-lost-pet-title"
    >
      <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-lg bg-white p-6 shadow-xl">
        <div className="mb-4 flex items-center justify-between">
          <h2 id="report-lost-pet-title" className="text-lg font-semibold">
            Report {petName ? petName : "Pet"} as Lost
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-gray-500 hover:bg-gray-100"
            aria-label="Close"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <fieldset className="space-y-2">
            <legend className="flex items-center gap-1 text-sm font-medium text-gray-700">
              <MapPin className="h-4 w-4" /> Last seen location
            </legend>
            <button
              type="button"
              onClick={handleUseCurrentLocation}
              disabled={locating}
              className="rounded border border-gray-300 px-3 py-1.5 text-sm hover:bg-gray-50 disabled:opacity-50"
            >
              {locating ? "Locating..." : "Use my current location"}
            </button>
            <div className="grid grid-cols-2 gap-2">
              <input
                type="number"
                step="any"
                placeholder="Latitude"
                value={lat}
                onChange={(e) => setLat(e.target.value)}
                className="rounded border border-gray-300 px-3 py-2 text-sm"
                required
              />
              <input
                type="number"
                step="any"
                placeholder="Longitude"
                value={lng}
                onChange={(e) => setLng(e.target.value)}
                className="rounded border border-gray-300 px-3 py-2 text-sm"
                required
              />
            </div>
            <input
              type="text"
              placeholder="Address or landmark (optional)"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              className="w-full rounded border border-gray-300 px-3 py-2 text-sm"
            />
          </fieldset>

          <div>
            <label htmlFor="last-seen-at" className="block text-sm font-medium text-gray-700">
              Date and time last seen
            </label>
            <input
              id="last-seen-at"
              type="datetime-local"
              value={lastSeenAt}
              onChange={(e) => setLastSeenAt(e.target.value)}
              className="mt-1 w-full rounded border border-gray-300 px-3 py-2 text-sm"
              required
            />
          </div>

          <div>
            <label htmlFor="features" className="block text-sm font-medium text-gray-700">
              Distinguishing features
            </label>
            <textarea
              id="features"
              rows={3}
              value={features}
              onChange={(e) => setFeatures(e.target.value)}
              placeholder="Collar color, markings, scars, temperament..."
              className="mt-1 w-full rounded border border-gray-300 px-3 py-2 text-sm"
              required
            />
          </div>

          <fieldset className="space-y-2">
            <legend className="text-sm font-medium text-gray-700">Contact information</legend>
            <input
              type="text"
              placeholder="Your name"
              value={contactName}
              onChange={(e) => setContactName(e.target.value)}
              className="w-full rounded border border-gray-300 px-3 py-2 text-sm"
              required
            />
            <input
              type="tel"
              placeholder="Phone number"
              value={contactPhone}
              onChange={(e) => setContactPhone(e.target.value)}
              className="w-full rounded border border-gray-300 px-3 py-2 text-sm"
            />
            <input
              type="email"
              placeholder="Email address"
              value={contactEmail}
              onChange={(e) => setContactEmail(e.target.value)}
              className="w-full rounded border border-gray-300 px-3 py-2 text-sm"
            />
          </fieldset>

          <div>
            <label htmlFor="alert-radius" className="block text-sm font-medium text-gray-700">
              Community alert radius: {radiusKm} km
            </label>
            <input
              id="alert-radius"
              type="range"
              min={1}
              max={50}
              step={1}
              value={radiusKm}
              onChange={(e) => setRadiusKm(Number(e.target.value))}
              className="mt-1 w-full"
            />
            <p className="text-xs text-gray-500">
              Community members within this radius will receive a push notification.
            </p>
          </div>

          {error && (
            <p className="rounded bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">
              {error}
            </p>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded border border-gray-300 px-4 py-2 text-sm hover:bg-gray-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-50"
            >
              {submitting ? "Submitting..." : "Send Community Alert"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
