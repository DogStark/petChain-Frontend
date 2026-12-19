import Image from 'next/image';

interface PetPhoto {
  id: string;
  url: string;
  alt?: string;
}

interface PetProfileProps {
  name: string;
  photos: PetPhoto[];
}

export default function PetProfile({ name, photos }: PetProfileProps) {
  if (!photos || photos.length === 0) {
    return (
      <div className="pet-profile">
        <h2>{name}</h2>
        <p>No photos available.</p>
      </div>
    );
  }

  const [primaryPhoto, ...otherPhotos] = photos;

  return (
    <div className="pet-profile">
      <h2>{name}</h2>

      <div className="pet-profile__primary">
        <Image
          src={primaryPhoto.url}
          alt={primaryPhoto.alt || `${name} profile photo`}
          width={800}
          height={800}
          sizes="(max-width: 768px) 100vw, 50vw"
          priority
          style={{ width: '100%', height: 'auto' }}
        />
      </div>

      {otherPhotos.length > 0 && (
        <div className="pet-profile__gallery">
          {otherPhotos.map((photo) => (
            <Image
              key={photo.id}
              src={photo.url}
              alt={photo.alt || `${name} photo`}
              width={400}
              height={400}
              sizes="(max-width: 768px) 50vw, 25vw"
              loading="lazy"
              style={{ width: '100%', height: 'auto' }}
            />
          ))}
        </div>
      )}
    </div>
  );
}
