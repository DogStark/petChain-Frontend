import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';

interface PetProfile {
  id: string;
  name: string;
  species?: string;
  breed?: string;
  bio?: string;
  description?: string;
  photoUrl?: string;
  profilePhoto?: string;
  avatarUrl?: string;
}

async function getPet(id: string): Promise<PetProfile | null> {
  try {
    const res = await fetch(`${API_BASE_URL}/api/pets/${id}`, {
      next: { revalidate: 300 },
    });
    if (!res.ok) return null;
    return (await res.json()) as PetProfile;
  } catch {
    return null;
  }
}

function getPetImageUrl(pet: PetProfile): string | undefined {
  const raw = pet.photoUrl || pet.profilePhoto || pet.avatarUrl;
  if (!raw) return undefined;
  if (/^https?:\/\//i.test(raw)) return raw;
  const cdnBase = process.env.NEXT_PUBLIC_CDN_URL || API_BASE_URL;
  return `${cdnBase.replace(/\/$/, '')}/${raw.replace(/^\//, '')}`;
}

export async function generateMetadata({
  params,
}: {
  params: { id: string };
}): Promise<Metadata> {
  const pet = await getPet(params.id);

  if (!pet) {
    return {
      title: 'Pet Profile Not Found',
      description: 'This pet profile could not be found.',
    };
  }

  const title = `${pet.name}${pet.breed ? ` - ${pet.breed}` : pet.species ? ` - ${pet.species}` : ''}`;
  const description =
    pet.bio ||
    pet.description ||
    `View ${pet.name}'s profile on our pet care platform.`;
  const image = getPetImageUrl(pet);

  return {
    title,
    description,
    openGraph: {
      title,
      description,
      type: 'profile',
      url: `/pets/${pet.id}`,
      ...(image ? { images: [{ url: image, alt: pet.name }] } : {}),
    },
    twitter: {
      card: image ? 'summary_large_image' : 'summary',
      title,
      description,
      ...(image ? { images: [image] } : {}),
    },
  };
}

export default async function PetProfileLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: { id: string };
}) {
  const pet = await getPet(params.id);
  if (!pet) {
    notFound();
  }

  return <>{children}</>;
}
