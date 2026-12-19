import { randomUUID } from "crypto";

export const WAITLIST_OFFER_TTL_MS = 30 * 60 * 1000;

export type WaitlistOfferStatus = "pending" | "accepted" | "declined" | "expired";

export interface WaitlistOffer {
  id: string;
  appointmentId: string;
  slotId: string;
  userId: string;
  status: WaitlistOfferStatus;
  createdAt: string;
  expiresAt: string;
  respondedAt?: string;
}

export interface WaitlistEntry {
  id: string;
  appointmentId: string;
  userId: string;
  position: number;
  createdAt: string;
}

export interface WaitlistOfferNotification {
  title: string;
  body: string;
  offerId: string;
  expiresAt: string;
  actions: Array<{
    label: "Accept" | "Decline";
    action: "accept" | "decline";
    deepLink: string;
  }>;
}

export interface WaitlistOfferStore {
  getOffer(offerId: string): Promise<WaitlistOffer | null>;
  saveOffer(offer: WaitlistOffer): Promise<void>;
  getWaitlist(appointmentId: string): Promise<WaitlistEntry[]>;
  saveWaitlist(appointmentId: string, entries: WaitlistEntry[]): Promise<void>;
  bookSlot(appointmentId: string, slotId: string, userId: string): Promise<void>;
  freeSlot(appointmentId: string, slotId: string): Promise<void>;
  notify(userId: string, notification: WaitlistOfferNotification): Promise<void>;
}

export function buildOfferDeepLink(offerId: string, action: "accept" | "decline"): string {
  return `/appointments/waitlist/offers/${encodeURIComponent(offerId)}?action=${action}`;
}

export function buildOfferNotification(offer: WaitlistOffer): WaitlistOfferNotification {
  return {
    title: "A slot is available",
    body: "A slot you were waiting for is now available. Accept within 30 minutes to book it.",
    offerId: offer.id,
    expiresAt: offer.expiresAt,
    actions: [
      { label: "Accept", action: "accept", deepLink: buildOfferDeepLink(offer.id, "accept") },
      { label: "Decline", action: "decline", deepLink: buildOfferDeepLink(offer.id, "decline") },
    ],
  };
}

export function getOfferRemainingMs(offer: WaitlistOffer, now: Date = new Date()): number {
  return Math.max(0, new Date(offer.expiresAt).getTime() - now.getTime());
}

export function isOfferExpired(offer: WaitlistOffer, now: Date = new Date()): boolean {
  return offer.status === "expired" || getOfferRemainingMs(offer, now) <= 0;
}

function reindexWaitlist(entries: WaitlistEntry[]): WaitlistEntry[] {
  return [...entries]
    .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime())
    .map((entry, index) => ({ ...entry, position: index + 1 }));
}

export async function createWaitlistOffer(
  store: WaitlistOfferStore,
  input: { appointmentId: string; slotId: string; userId: string },
  now: Date = new Date()
): Promise<WaitlistOffer> {
  const offer: WaitlistOffer = {
    id: randomUUID(),
    appointmentId: input.appointmentId,
    slotId: input.slotId,
    userId: input.userId,
    status: "pending",
    createdAt: now.toISOString(),
    expiresAt: new Date(now.getTime() + WAITLIST_OFFER_TTL_MS).toISOString(),
  };
  await store.saveOffer(offer);
  await store.notify(offer.userId, buildOfferNotification(offer));
  return offer;
}

export async function acceptWaitlistOffer(
  store: WaitlistOfferStore,
  offerId: string,
  now: Date = new Date()
): Promise<WaitlistOffer> {
  const offer = await store.getOffer(offerId);
  if (!offer) {
    throw new Error("Waitlist offer not found");
  }
  if (offer.status !== "pending") {
    throw new Error(`Waitlist offer is already ${offer.status}`);
  }
  if (isOfferExpired(offer, now)) {
    const expired: WaitlistOffer = { ...offer, status: "expired", respondedAt: now.toISOString() };
    await store.saveOffer(expired);
    throw new Error("Waitlist offer has expired");
  }

  await store.bookSlot(offer.appointmentId, offer.slotId, offer.userId);

  const waitlist = await store.getWaitlist(offer.appointmentId);
  const remaining = waitlist.filter((entry) => entry.userId !== offer.userId);
  await store.saveWaitlist(offer.appointmentId, reindexWaitlist(remaining));

  const accepted: WaitlistOffer = { ...offer, status: "accepted", respondedAt: now.toISOString() };
  await store.saveOffer(accepted);
  return accepted;
}

export async function declineWaitlistOffer(
  store: WaitlistOfferStore,
  offerId: string,
  now: Date = new Date()
): Promise<WaitlistOffer> {
  const offer = await store.getOffer(offerId);
  if (!offer) {
    throw new Error("Waitlist offer not found");
  }
  if (offer.status !== "pending") {
    throw new Error(`Waitlist offer is already ${offer.status}`);
  }

  const declined: WaitlistOffer = { ...offer, status: "declined", respondedAt: now.toISOString() };
  await store.saveOffer(declined);

  await store.freeSlot(offer.appointmentId, offer.slotId);

  const waitlist = await store.getWaitlist(offer.appointmentId);
  const remaining = waitlist.filter((entry) => entry.userId !== offer.userId);
  const reindexed = reindexWaitlist(remaining);
  await store.saveWaitlist(offer.appointmentId, reindexed);

  const next = reindexed[0];
  if (next) {
    await createWaitlistOffer(
      store,
      { appointmentId: offer.appointmentId, slotId: offer.slotId, userId: next.userId },
      now
    );
  }

  return declined;
}

export async function expireWaitlistOffer(
  store: WaitlistOfferStore,
  offerId: string,
  now: Date = new Date()
): Promise<WaitlistOffer> {
  const offer = await store.getOffer(offerId);
  if (!offer) {
    throw new Error("Waitlist offer not found");
  }
  if (offer.status !== "pending") {
    return offer;
  }
  if (!isOfferExpired(offer, now)) {
    return offer;
  }

  const expired: WaitlistOffer = { ...offer, status: "expired", respondedAt: now.toISOString() };
  await store.saveOffer(expired);
  await store.freeSlot(offer.appointmentId, offer.slotId);

  const waitlist = await store.getWaitlist(offer.appointmentId);
  const remaining = waitlist.filter((entry) => entry.userId !== offer.userId);
  const reindexed = reindexWaitlist(remaining);
  await store.saveWaitlist(offer.appointmentId, reindexed);

  const next = reindexed[0];
  if (next) {
    await createWaitlistOffer(
      store,
      { appointmentId: offer.appointmentId, slotId: offer.slotId, userId: next.userId },
      now
    );
  }

  return expired;
}
