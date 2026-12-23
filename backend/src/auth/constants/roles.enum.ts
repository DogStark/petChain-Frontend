export enum RoleName {
  PetOwner = 'PetOwner',
  Veterinarian = 'Veterinarian',
  VetStaff = 'VetStaff',
  Admin = 'Admin',
  /** Admin who may also impersonate other admins for support debugging (#1645). */
  SuperAdmin = 'SuperAdmin',
  EmergencyResponder = 'EmergencyResponder',
}
