import { z } from "zod";
import { USERNAME_MESSAGE, USERNAME_PATTERN } from "../auth/login-schema";
import { NEW_PASSWORD_MESSAGE, NEW_PASSWORD_PATTERN } from "../auth/change-password-schema";

const fullName = z.string().trim().min(2, "Full name must be at least 2 characters.").max(100, "Full name can be at most 100 characters.");
const userType = z.union([z.literal(1), z.literal(2), z.literal(3)]);

export const newUserSchema = z.object({
  username: z.string().trim().regex(USERNAME_PATTERN, USERNAME_MESSAGE),
  fullName,
  userType,
  password: z.string().regex(NEW_PASSWORD_PATTERN, NEW_PASSWORD_MESSAGE),
});
export type NewUserValues = z.infer<typeof newUserSchema>;

export const editUserSchema = z.object({ username: z.string().trim().regex(USERNAME_PATTERN, USERNAME_MESSAGE), fullName, userType, isActive: z.boolean() });

export const ownUsernameSchema = z.object({ username: z.string().trim().regex(USERNAME_PATTERN, USERNAME_MESSAGE) });
export type OwnUsernameValues = z.infer<typeof ownUsernameSchema>;
export type EditUserValues = z.infer<typeof editUserSchema>;

export const resetPasswordSchema = z.object({ password: z.string().regex(NEW_PASSWORD_PATTERN, NEW_PASSWORD_MESSAGE) });
export type ResetPasswordValues = z.infer<typeof resetPasswordSchema>;
