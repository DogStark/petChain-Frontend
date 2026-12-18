import { isAxiosError } from "axios";
import {
  Calendar,
  Share2,
  Star,
  MapPin,
  Clock,
  Phone,
  Mail,
  ArrowLeft,
  Loader2,
  AlertCircle,
  WifiOff,
} from "lucide-react";
import Head from "next/head";
import Link from "next/link";
import { useRouter } from "next/router";
import React, { useState, useEffect, useCallback, useRef } from "react";

import BookingModal from "@/components/Appointments/BookingModal";
import LocationMap from "@/components/Clinics/LocationMap";
import ReviewSection from "@/components/Clinics/ReviewSection";
import ServiceList from "@/components/Clinics/ServiceList";
import StaffList from "@/components/Clinics/StaffList";
import StaleIndicator from "@/components/Clinics/StaleIndicator";
import HeaderComponent from "@/components/Header";
import { clinicsAPI } from "@/lib/api/clinicsAPI";
import type { Clinic } from "@/types/clinic";
import { getClinicOpenStatus } from "@/utils/clinicHours";

type Tab = "services" | "staff" | "reviews" | "location";

const TAB_LABELS: { id: Tab; label: string }[] = [
  { id: "services", label: "Services" },
  { id: "staff", label: "Our Team" },
  { id: "reviews", label: "Reviews" },
  { id: "location", label: "Location" },
];

const REFRESH_INTERVAL_MS = 5 * 60 * 1000; // 5 minutes

export default function ClinicProfile() {
  const router = useRouter();
  const { id } = router.query;

  const [clinic, setClinic] = useState<Clinic | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isOffline, setIsOffline] = useState(
    typeof navigator !== "undefined" ? !navigator.onLine : false,
  );

  const [activeTab, setActiveTab] = useState<Tab>("services");
  const [isBookingOpen, setBookingOpen] = useState(false);
  const [shareConfirmed, setShareConfirmed] = useState(false);

  const refreshTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const loadClinic = useCallback(
    async (clinicId: string, background = false) => {
      if (!background) {
        setLoading(true);
      } else {
        setIsRefreshing(true);
      }
      setError(null);
      setNotFound(false);
      try {
        const data = await clinicsAPI.getClinicById(clinicId);
        setClinic(data);
        setLastUpdated(new Date());
      } catch (err) {
        if (isAxiosError(err) && err.response?.status === 404) {
          setNotFound(true);
        } else if (!background) {
          setError("Failed to load clinic details. Please try again.");
        }
      } finally {
        setLoading(false);
        setIsRefreshing(false);
      }
    },
    [],
  );

  const startRefreshTimer = useCallback(() => {
    if (refreshTimerRef.current) clearInterval(refreshTimerRef.current);
    refreshTimerRef.current = setInterval(() => {
      if (typeof id === "string" && !isOffline) {
        loadClinic(id, true);
      }
    }, REFRESH_INTERVAL_MS);
  }, [id, isOffline, loadClinic]);

  useEffect(() => {
    if (!router.isReady) return;
    if (typeof id === "string") {
      loadClinic(id);
    }
  }, [router.isReady, id, loadClinic]);

  useEffect(() => {
    if (clinic) {
      startRefreshTimer();
    }
    return () => {
      if (refreshTimerRef.current) clearInterval(refreshTimerRef.current);
    };
  }, [clinic, startRefreshTimer]);

  useEffect(() => {
    const handleOnline = () => setIsOffline(false);
    const handleOffline = () => setIsOffline(true);
    const handleVisibility = () => {
      if (typeof id === "string" && !document.hidden && !isOffline) {
        loadClinic(id, true);
      }
    };
    const handleFocus = () => {
      if (typeof id === "string" && !isOffline) {
        loadClinic(id, true);
      }
    };

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    document.addEventListener("visibilitychange", handleVisibility);
    window.addEventListener("focus", handleFocus);

    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
      document.removeEventListener("visibilitychange", handleVisibility);
      window.removeEventListener("focus", handleFocus);
    };
  }, [id, isOffline, loadClinic]);

  /** Web Share API with clipboard-copy fallback */
  const handleShare = useCallback(async () => {
    const url =
      typeof window !== "undefined" ? window.location.href : "";
    const title = clinic ? `${clinic.name} — PetChain` : "PetChain Clinic";
    const text = clinic
      ? `Check out ${clinic.name} on PetChain!`
      : "Check out this clinic on PetChain!";

    if (typeof navigator !== "undefined" && navigator.share) {
      try {
        await navigator.share({ title, text, url });
        return;
      } catch {
        // User cancelled or share failed — fall through to clipboard copy
      }
    }

    // Clipboard fallback
    try {
      await navigator.clipboard.writeText(url);
      setShareConfirmed(true);
      setTimeout(() => setShareConfirmed(false), 2500);
    } catch {
      // Last-resort: prompt
      window.prompt("Copy this link:", url);
    }
  }, [clinic]);

  // ── Loading state ──────────────────────────────────────────────────────────
  if (loading) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-pink-50 via-blue-50 to-green-50 flex flex-col font-sans">
        <Head>
          <title>Loading clinic details… | PetChain</title>
        </Head>
        <HeaderComponent />
        <main className="flex-grow flex flex-col items-center justify-center gap-4 text-gray-500">
          <Loader2 className="w-12 h-12 animate-spin text-blue-400" />
          <p className="font-medium">Loading clinic details…</p>
        </main>
      </div>
    );
  }

  // ── Not found ──────────────────────────────────────────────────────────────
  if (notFound) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-pink-50 via-blue-50 to-green-50 flex flex-col font-sans">
        <Head>
          <title>Clinic not found | PetChain</title>
        </Head>
        <HeaderComponent />
        <main className="flex-grow flex flex-col items-center justify-center gap-6 text-center px-4">
          <AlertCircle className="w-16 h-16 text-pink-400" />
          <h1 className="text-3xl font-black text-blue-900">Clinic not found</h1>
          <p className="text-gray-500 max-w-sm">
            The clinic you are looking for does not exist or may have been removed.
          </p>
          <Link
            href="/clinics"
            className="px-6 py-3 bg-blue-600 text-white font-bold rounded-full hover:bg-blue-700 transition-colors shadow-lg"
          >
            Browse all clinics
          </Link>
        </main>
      </div>
    );
  }

  // ── Error state ────────────────────────────────────────────────────────────
  if (error || !clinic) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-pink-50 via-blue-50 to-green-50 flex flex-col font-sans">
        <Head>
          <title>Error | PetChain</title>
        </Head>
        <HeaderComponent />
        <main className="flex-grow flex flex-col items-center justify-center gap-6 text-center px-4">
          <AlertCircle className="w-16 h-16 text-red-400" />
          <h1 className="text-2xl font-black text-blue-900">
            Something went wrong
          </h1>
          <p className="text-gray-500 max-w-sm">{error}</p>
          <button
            onClick={() => typeof id === "string" && loadClinic(id)}
            className="px-6 py-3 bg-blue-600 text-white font-bold rounded-full hover:bg-blue-700 transition-colors shadow-lg"
          >
            Retry
          </button>
        </main>
      </div>
    );
  }

  // ── Clinic profile ─────────────

  const openStatus = getClinicOpenStatus(clinic);

  return (
    <div className="min-h-screen bg-gradient-to-br from-pink-50 via-blue-50 to-green-50 flex flex-col font-sans">
      <Head>
        <title>{clinic.name} | PetChain</title>
      </Head>
      <HeaderComponent />

      <main className="flex-grow max-w-5xl w-full mx-auto px-4 py-8">
        <Link
          href="/clinics"
          className="inline-flex items-center gap-2 text-blue-700 font-semibold mb-6 hover:underline"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to clinics
        </Link>

        <section className="bg-white rounded-3xl shadow-xl p-6 sm:p-8 mb-8">
          <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
            <div>
              <h1 className="text-3xl font-black text-blue-900">{clinic.name}</h1>
              <p className="text-gray-500 mt-1">{clinic.address}</p>
              <div className="flex items-center gap-2 mt-3">
                <Star className="w-4 h-4 text-yellow-400 fill-yellow-400" />
                <span className="font-semibold text-blue-900">
                  {clinic.rating ?? "—"}
                </span>
                <span
                  className={`ml-2 text-sm font-semibold ${
                    openStatus.isOpen ? "text-green-600" : "text-red-500"
                  }`}
                >
                  {openStatus.isOpen ? "Open now" : "Closed"}
                </span>
              </div>
            </div>
            <div className="flex items-center gap-3">
              <button
                onClick={handleShare}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-full border border-blue-200 text-blue-700 font-semibold hover:bg-blue-50 transition-colors"
              >
                <Share2 className="w-4 h-4" />
                {shareConfirmed ? "Link copied!" : "Share"}
              </button>
              <button
                onClick={() => setBookingOpen(true)}
                className="inline-flex items-center gap-2 px-5 py-2 rounded-full bg-blue-600 text-white font-bold hover:bg-blue-700 transition-colors shadow-lg"
              >
                <Calendar className="w-4 h-4" />
                Book
              </button>
            </div>
          </div>

          <div className="flex flex-wrap gap-4 mt-6 text-sm text-gray-600">
            {clinic.phone && (
              <span className="inline-flex items-center gap-2">
                <Phone className="w-4 h-4 text-blue-400" />
                {clinic.phone}
              </span>
            )}
            {clinic.email && (
              <span className="inline-flex items-center gap-2">
                <Mail className="w-4 h-4 text-blue-400" />
                {clinic.email}
              </span>
            )}
            {clinic.address && (
              <span className="inline-flex items-center gap-2">
                <MapPin className="w-4 h-4 text-blue-400" />
                {clinic.address}
              </span>
            )}
            <span className="inline-flex items-center gap-2">
              <Clock className="w-4 h-4 text-blue-400" />
              {openStatus.label}
            </span>
          </div>

          {isOffline && (
            <div className="mt-4 inline-flex items-center gap-2 text-sm text-amber-600">
              <WifiOff className="w-4 h-4" />
              You are offline — showing cached data.
            </div>
          )}
          {lastUpdated && (
            <div className="mt-4">
              <StaleIndicator
                lastUpdated={lastUpdated}
                isRefreshing={isRefreshing}
                onRefresh={() => typeof id === "string" && loadClinic(id, true)}
              />
            </div>
          )}
        </section>

        <div
          role="tablist"
          aria-label="Clinic sections"
          className="flex flex-wrap gap-2 mb-6"
        >
          {TAB_LABELS.map((tab) => (
            <button
              key={tab.id}
              role="tab"
              aria-selected={activeTab === tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`px-5 py-2 rounded-full font-semibold transition-colors ${
                activeTab === tab.id
                  ? "bg-blue-600 text-white shadow-lg"
                  : "bg-white text-blue-700 hover:bg-blue-50"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <section className="bg-white rounded-3xl shadow-xl p-6 sm:p-8">
          {activeTab === "services" && <ServiceList clinicId={clinic.id} />}
          {activeTab === "staff" && <StaffList clinicId={clinic.id} />}
          {activeTab === "reviews" && <ReviewSection clinicId={clinic.id} />}
          {activeTab === "location" && <LocationMap clinic={clinic} />}
        </section>
      </main>

      <BookingModal
        isOpen={isBookingOpen}
        onClose={() => setBookingOpen(false)}
        clinicId={clinic.id}
      />
    </div>
  );
}
