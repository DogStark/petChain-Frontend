import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";

const OFFER_EXPIRY_MS = 30 * 60 * 1000;

export async function POST(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const offerId = params.id;
    const offer = await prisma.waitlistOffer.findUnique({
      where: { id: offerId },
      include: { waitlistEntry: true },
    });

    if (!offer) {
      return NextResponse.json({ error: "Offer not found" }, { status: 404 });
    }

    if (offer.waitlistEntry.userId !== session.user.id) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    if (offer.status !== "PENDING") {
      return NextResponse.json(
        { error: "Offer is no longer pending" },
        { status: 409 }
      );
    }

    const now = new Date();
    const expired = now.getTime() - offer.createdAt.getTime() > OFFER_EXPIRY_MS;

    await prisma.$transaction(async (tx) => {
      await tx.waitlistOffer.update({
        where: { id: offerId },
        data: {
          status: expired ? "EXPIRED" : "DECLINED",
          respondedAt: now,
        },
      });

      // Remove the declining user from the waitlist so the slot is freed
      await tx.waitlistEntry.delete({
        where: { id: offer.waitlistEntryId },
      });

      // Recompute positions for remaining waitlisted entries for this slot
      const remaining = await tx.waitlistEntry.findMany({
        where: { slotId: offer.slotId },
        orderBy: { createdAt: "asc" },
      });

      for (let i = 0; i < remaining.length; i++) {
        if (remaining[i].position !== i + 1) {
          await tx.waitlistEntry.update({
            where: { id: remaining[i].id },
            data: { position: i + 1 },
          });
        }
      }

      // Offer the freed slot to the next waitlisted person, if any
      const nextEntry = remaining[0];
      if (nextEntry) {
        await tx.waitlistOffer.create({
          data: {
            slotId: offer.slotId,
            waitlistEntryId: nextEntry.id,
            status: "PENDING",
            expiresAt: new Date(now.getTime() + OFFER_EXPIRY_MS),
          },
        });
      }
    });

    return NextResponse.json({ success: true, status: expired ? "EXPIRED" : "DECLINED" });
  } catch (error) {
    console.error("Error declining waitlist offer:", error);
    return NextResponse.json(
      { error: "Failed to decline offer" },
      { status: 500 }
    );
  }
}
