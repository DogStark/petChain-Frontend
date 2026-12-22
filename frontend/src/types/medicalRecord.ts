export interface RecordProvenance {
  vetName: string;
  clinic: string;
  licenseNumber: string;
  transactionHash: string;
  timestamp: string;
}

export interface MedicalRecord {
  id: string;
  petId: string;
  title: string;
  description?: string;
  date: string;
  verified: boolean;
  provenance?: RecordProvenance;
}
