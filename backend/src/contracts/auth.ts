export const APP_ROLES = ['Admin', 'Manager', 'Staff', 'Staff Gudang'] as const

export type KnownRole = (typeof APP_ROLES)[number]

declare const legacyRoleBrand: unique symbol
export type LegacyRole = string & { readonly [legacyRoleBrand]: true }
export type AppRole = KnownRole | LegacyRole

export interface AuthenticatedIdentity {
  readonly id: number
  readonly name: string
  readonly role: AppRole
}

export function isKnownRole(role: string): role is KnownRole {
  return (APP_ROLES as readonly string[]).includes(role)
}

/**
 * Keep legacy database role values readable without treating them as one of the
 * application's authorized roles.
 */
export function toAppRole(role: string): AppRole {
  return isKnownRole(role) ? role : (role as LegacyRole)
}
