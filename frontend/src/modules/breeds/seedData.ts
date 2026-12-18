export interface BreedHealthCondition {
  name: string;
  description: string;
  screeningFrequency: string;
}

export interface BreedSeedData {
  breed: string;
  species: 'dog' | 'cat' | 'other';
  commonConditions: BreedHealthCondition[];
}

export const breedSeedData: BreedSeedData[] = [
  {
    breed: 'Labrador Retriever',
    species: 'dog',
    commonConditions: [
      {
        name: 'Hip Dysplasia',
        description: 'Abnormal development of the hip joint that can lead to arthritis and mobility issues.',
        screeningFrequency: 'Annually from age 2',
      },
      {
        name: 'Elbow Dysplasia',
        description: 'Developmental condition of the elbow joint causing lameness and pain.',
        screeningFrequency: 'Annually from age 1',
      },
      {
        name: 'Progressive Retinal Atrophy',
        description: 'Inherited eye disease that causes gradual vision loss.',
        screeningFrequency: 'Every 2 years',
      },
    ],
  },
  {
    breed: 'German Shepherd',
    species: 'dog',
    commonConditions: [
      {
        name: 'Hip Dysplasia',
        description: 'Abnormal development of the hip joint that can lead to arthritis and mobility issues.',
        screeningFrequency: 'Annually from age 2',
      },
      {
        name: 'Degenerative Myelopathy',
        description: 'Progressive neurological disease affecting the spinal cord and hind limbs.',
        screeningFrequency: 'Genetic test once; monitor annually',
      },
      {
        name: 'Bloat (GDV)',
        description: 'Life-threatening twisting of the stomach that requires emergency care.',
        screeningFrequency: 'Discuss prevention at annual exam',
      },
    ],
  },
  {
    breed: 'Golden Retriever',
    species: 'dog',
    commonConditions: [
      {
        name: 'Hip Dysplasia',
        description: 'Abnormal development of the hip joint that can lead to arthritis and mobility issues.',
        screeningFrequency: 'Annually from age 2',
      },
      {
        name: 'Cancer (Lymphoma)',
        description: 'Golden Retrievers have an elevated risk of lymphoma and other cancers.',
        screeningFrequency: 'Annual wellness exam with lump checks',
      },
      {
        name: 'Hypothyroidism',
        description: 'Underactive thyroid causing weight gain, lethargy, and skin issues.',
        screeningFrequency: 'Every 1–2 years from age 4',
      },
    ],
  },
  {
    breed: 'French Bulldog',
    species: 'dog',
    commonConditions: [
      {
        name: 'Brachycephalic Airway Syndrome',
        description: 'Breathing difficulties caused by shortened facial structure.',
        screeningFrequency: 'Annual exam; monitor for respiratory distress',
      },
      {
        name: 'Intervertebral Disc Disease',
        description: 'Spinal disc degeneration that can cause pain and paralysis.',
        screeningFrequency: 'Annual mobility assessment',
      },
      {
        name: 'Skin Fold Dermatitis',
        description: 'Inflammation and infection in skin folds.',
        screeningFrequency: 'Check at every exam',
      },
    ],
  },
  {
    breed: 'Persian',
    species: 'cat',
    commonConditions: [
      {
        name: 'Polycystic Kidney Disease',
        description: 'Inherited condition causing cysts in the kidneys and eventual kidney failure.',
        screeningFrequency: 'Ultrasound once; monitor annually',
      },
      {
        name: 'Brachycephalic Airway Syndrome',
        description: 'Breathing difficulties caused by shortened facial structure.',
        screeningFrequency: 'Annual exam',
      },
      {
        name: 'Tear Duct Issues',
        description: 'Blocked or malformed tear ducts causing chronic eye discharge.',
        screeningFrequency: 'Check at every exam',
      },
    ],
  },
  {
    breed: 'Maine Coon',
    species: 'cat',
    commonConditions: [
      {
        name: 'Hypertrophic Cardiomyopathy',
        description: 'Thickening of the heart muscle that can lead to heart failure.',
        screeningFrequency: 'Echocardiogram annually from age 2',
      },
      {
        name: 'Hip Dysplasia',
        description: 'Abnormal development of the hip joint that can lead to arthritis and mobility issues.',
        screeningFrequency: 'Annually from age 2',
      },
      {
        name: 'Spinal Muscular Atrophy',
        description: 'Inherited neuromuscular disease causing muscle weakness.',
        screeningFrequency: 'Genetic test once',
      },
    ],
  },
];

export function getBreedHealthConditions(breed: string): BreedHealthCondition[] {
  const normalized = breed.trim().toLowerCase();
  const match = breedSeedData.find((entry) => entry.breed.toLowerCase() === normalized);
  return match ? match.commonConditions : [];
}
