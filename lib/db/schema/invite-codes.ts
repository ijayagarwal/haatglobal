/**
 * invite_codes — closed-beta buyer invitations. Plan P6.C077.
 *
 * Each row is a short code an admin mints + shares (typed in
 * at /signup → matches → counts the use). Codes can be one-shot
 * or many-uses; expiry is optional. Scope distinguishes buyer
 * codes (gate /signup) from seller codes (BACKLOG — we currently
 * invite sellers by email).
 *
 * Code shape: 8 uppercase alphanumerics by default. Generated
 * server-side; not user-supplied except by admin.
 */

import {
  boolean,
  index,
  integer,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { primaryId, timestamps } from "./_shared";
import { users } from "./users";

export const inviteCodeScopeEnum = pgEnum("invite_code_scope", ["buyer", "seller"]);

export const inviteCodes = pgTable(
  "invite_codes",
  {
    id: primaryId(),
    /** The code the user types in. Uppercase, 6-12 chars, alnum. */
    code: text("code").notNull().unique(),
    scope: inviteCodeScopeEnum("scope").notNull().default("buyer"),
    /** Max number of times the code may be redeemed. */
    maxUses: integer("max_uses").notNull().default(1),
    usesCount: integer("uses_count").notNull().default(0),
    /** Optional expiry. Null = never expires. */
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    /** Admin who minted the code. Set null if the admin is later removed. */
    createdByUserId: uuid("created_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    /** Free-form notes ("Diwali launch invite list", "VIP wave 2"). */
    notes: text("notes"),
    /** Hard-disable without deleting (so audit trail keeps the record). */
    disabled: boolean("disabled").notNull().default(false),

    ...timestamps,
  },
  (t) => [
    index("invite_codes_scope_idx").on(t.scope),
    index("invite_codes_expires_idx").on(t.expiresAt),
  ],
);

export type InviteCode = typeof inviteCodes.$inferSelect;
export type NewInviteCode = typeof inviteCodes.$inferInsert;
