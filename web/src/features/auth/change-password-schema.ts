import { z } from "zod";

/** Same rule as the API (api/src/auth/password-policy.ts): 8-100 characters, a letter and a digit, no outer spaces. */
export const NEW_PASSWORD_PATTERN = /^(?=.*[A-Za-z])(?=.*\d)[^\s].{6,98}[^\s]$/;
export const NEW_PASSWORD_MESSAGE = "Use 8–100 characters with at least one letter and one number, and no spaces at the start or end.";

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, "Enter your current password."),
    newPassword: z.string().regex(NEW_PASSWORD_PATTERN, NEW_PASSWORD_MESSAGE),
    confirmPassword: z.string().min(1, "Type the new password again."),
  })
  .refine((v) => v.newPassword !== v.currentPassword, { path: ["newPassword"], message: "Choose a password different from the current one." })
  .refine((v) => v.confirmPassword === v.newPassword, { path: ["confirmPassword"], message: "The two passwords do not match." });

export type ChangePasswordValues = z.infer<typeof changePasswordSchema>;
