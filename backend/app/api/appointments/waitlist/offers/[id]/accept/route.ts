import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";

const OFFER_EXPIRY_MS = 30 * 60 * 1000;

export async function POST(
  _req: NextRequest,
  { params }: { params: { id: string } }
) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const offerId = params.id;

  try {
    const result = await prisma.$transaction(async (tx) => {
      const offer = await tx.waitlistOffer.findUnique({
        where: { id: offerId },
        include: { waitlistEntry: true, slot: true },
      });

      if (!offer) {
        return { status: 404, body: { error: "Offer not found" } };
      }

      if (offer.waitlistEntry.userId !== session.user.id) {
        return { status: 403, body: { error: "Forbidden" } };
      }

      if (offer.status !== "PENDING") {
        return {
          status: 409,
          body: { error: `Offer is no longer pending (${offer.status})` },
        };
      }

      const expiresAt = new Date(offer.createdAt.getTime() + OFFER_EXPIRY_MS);
      if (expiresAt.getTime() <= Date.now()) {
        await tx.waitlistOffer.update({
          where: { id: offer.id },
          data: { status: "EXPIRED" },
        });
        return { status: 410, body: { error: "Offer has expired" } };
      }

      if (offer.slot.status !== "OPEN") {
        return { status: 409, body: { error: "Slot is no longer available" } };
      }

      const appointment = await tx.appointment.create({
        data: {
          slotId: offer.slotId,
          userId: session.user.id,
          status: "CONFIRMED",
        },
      });

      await tx.slot.update({
        where: { id: offer.slotId },
        data: { status: "BOOKED" },
      });

      await tx.waitlistOffer.update({
        where: { id: offer.id },
        data: { status: "ACCEPTED", respondedAt: new Date() },
      });

      await tx.waitlistEntry.delete({
        where: { id: offer.waitlistEntryId },
      });

      return {
        status: 200,
        body: { appointment, offerId: offer.id },
      };
    });

    return NextResponse.json(result.body, { status: result.status });
  } catch (error) {
    console.error("Failed to accept waitlist offer", error);
    return NextResponse.json(
      { error: "Failed to accept waitlist offer" },
      { status: 500 }
    );
  }
}
