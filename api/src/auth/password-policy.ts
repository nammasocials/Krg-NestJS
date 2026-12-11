/** Rule for passwords people choose (new users, password change): 8 to 100 characters with a letter and a digit. */
export const PASSWORD_PATTERN = /^(?=.*[A-Za-z])(?=.*\d)[^\s].{6,98}[^\s]$/;
export const PASSWORD_MESSAGE = "password must be 8-100 characters with at least one letter and one number, and no leading or trailing spaces";
