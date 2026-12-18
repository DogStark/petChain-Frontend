export interface BreedHealthCondition {
  id: string;
  name: string;
  description: string;
  screeningFrequency: string;
}

export interface Breed {
  id: string;
  name: string;
  species: string;
  healthConditions?: BreedHealthCondition[];
}

export interface PetBreedHealthRisk extends BreedHealthCondition {
  diagnosed: boolean;
}
