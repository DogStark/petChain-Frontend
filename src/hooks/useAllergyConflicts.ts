import { useMemo } from 'react';

export interface AllergyConflict {
  petId: string;
  allergen: string;
  treatment: string;
}

export interface TreatmentLike {
  name: string;
  description?: string;
}

/**
 * Returns every (pet, allergen, treatment) triple where the treatment's name or
 * description mentions one of the selected pet's known allergens.
 * Matching is a case-insensitive substring check.
 */
export function findAllergyConflicts(
  petAllergies: Record<string, string[]>,
  selectedPetIds: string[],
  treatments: TreatmentLike[],
): AllergyConflict[] {
  const conflicts: AllergyConflict[] = [];

  for (const petId of selectedPetIds) {
    const allergens = (petAllergies[petId] ?? [])
      .map((allergen) => allergen.trim().toLowerCase())
      .filter((allergen) => allergen.length > 0);

    if (allergens.length === 0) continue;

    for (const treatment of treatments) {
      const haystack = `${treatment.name} ${treatment.description ?? ''}`.toLowerCase();
      for (const allergen of allergens) {
        if (haystack.includes(allergen)) {
          conflicts.push({ petId, allergen, treatment: treatment.name });
        }
      }
    }
  }

  return conflicts;
}

export function useAllergyConflicts(
  petAllergies: Record<string, string[]>,
  selectedPetIds: string[],
  treatments: TreatmentLike[],
): AllergyConflict[] {
  return useMemo(
    () => findAllergyConflicts(petAllergies, selectedPetIds, treatments),
    [petAllergies, selectedPetIds, treatments],
  );
}
