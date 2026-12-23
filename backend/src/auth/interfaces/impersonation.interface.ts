/** Attached to `request.user` when a request carries an impersonation token (#1645). */
export interface ImpersonationContext {
  sessionId: string;
  /** The admin acting as the user. Audit records use this id. */
  adminId: string;
  expiresAt: Date;
}

/** JWT claim carried by impersonation access tokens. */
export interface ImpersonationClaim {
  sid: string;
  adminId: string;
}

/** Returns the id actions should be attributed to: the admin while impersonating. */
export function actingUserId(user: { id?: string; impersonation?: ImpersonationContext } | undefined): string | undefined {
  return user?.impersonation?.adminId ?? user?.id;
}
