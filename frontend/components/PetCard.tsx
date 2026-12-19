import Image from 'next/image';
import Link from 'next/link';

export interface PetCardProps {
  id: string;
  name: string;
  photoUrl?: string | null;
  species?: string;
  breed?: string;
  age?: number;
  priority?: boolean;
}

export default function PetCard({
  id,
  name,
  photoUrl,
  species,
  breed,
  age,
  priority = false,
}: PetCardProps) {
  const src = photoUrl || '/images/pet-placeholder.png';

  return (
    <Link
      href={`/pets/${id}`}
      className="block overflow-hidden rounded-lg border border-gray-200 bg-white shadow-sm transition hover:shadow-md"
    >
      <div className="relative aspect-square w-full bg-gray-100">
        <Image
          src={src}
          alt={`Photo of ${name}`}
          fill
          sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 25vw"
          className="object-cover"
          loading={priority ? 'eager' : 'lazy'}
          priority={priority}
        />
      </div>
      <div className="p-4">
        <h3 className="text-lg font-semibold text-gray-900">{name}</h3>
        {(species || breed) && (
          <p className="mt-1 text-sm text-gray-600">
            {[species, breed].filter(Boolean).join(' · ')}
          </p>
        )}
        {typeof age === 'number' && (
          <p className="mt-1 text-sm text-gray-500">
            {age} {age === 1 ? 'year' : 'years'} old
          </p>
        )}
      </div>
    </Link>
  );
}
