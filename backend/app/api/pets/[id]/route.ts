import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";

type RouteContext = { params: { id: string } };

export async function GET(_req: NextRequest, { params }: RouteContext) {
  const session = await getServerSession(authOptions);
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const pet = await prisma.pet.findUnique({
    where: { id: params.id },
    include: { owner: true },
  });

  if (!pet) {
    return NextResponse.json({ error: "Pet not found" }, { status: 404 });
  }

  return NextResponse.json(pet);
}

export async function PATCH(req: NextRequest, { params }: RouteContext) {
  const session = await getServerSession(authOptions);
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await req.json();
  const { isActive, ...rest } = body ?? {};

  const existing = await prisma.pet.findUnique({ where: { id: params.id } });
  if (!existing) {
    return NextResponse.json({ error: "Pet not found" }, { status: 404 });
  }

  const data: Record<string, unknown> = { ...rest };

  if (typeof isActive === "boolean") {
    data.isActive = isActive;
    data.deactivatedAt = isActive ? null : new Date();
  }

  const updated = await prisma.pet.update({
    where: { id: params.id },
    data,
  });

  if (typeof isActive === "boolean" && existing.isActive !== isActive) {
    await prisma.auditLog.create({
      data: {
        action: isActive ? "PET_REACTIVATED" : "PET_DEACTIVATED",
        entityType: "Pet",
        entityId: updated.id,
        userId: session.user.id,
        metadata: {
          petName: updated.name,
          previousState: existing.isActive,
          newState: isActive,
        },
      },
    });
  }

  return NextResponse.json(updated);
}

export async function DELETE(_req: NextRequest, { params }: RouteContext) {
  const session = await getServerSession(authOptions);
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const existing = await prisma.pet.findUnique({ where: { id: params.id } });
  if (!existing) {
    return NextResponse.json({ error: "Pet not found" }, { status: 404 });
  }

  await prisma.pet.delete({ where: { id: params.id } });

  return NextResponse.json({ success: true });
}
