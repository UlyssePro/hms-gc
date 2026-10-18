/**
 * Politique de complexité des mots de passe.
 * À appliquer sur toute saisie/ création de mot de passe provenant de l'utilisateur
 * avant le hachage bcrypt.
 */

export const PASSWORD_POLICY = {
  minLength: 8,
  requireUppercase: true,
  requireLowercase: true,
  requireDigit: true,
  requireSpecial: true,
} as const;

export function validatePassword(password: string): string[] {
  const errors: string[] = [];
  const p = PASSWORD_POLICY;

  if (password.length < p.minLength)
    errors.push(`Au moins ${p.minLength} caractères`);
  if (p.requireUppercase && !/[A-Z]/.test(password))
    errors.push("Une majuscule (A-Z)");
  if (p.requireLowercase && !/[a-z]/.test(password))
    errors.push("Une minuscule (a-z)");
  if (p.requireDigit && !/[0-9]/.test(password)) errors.push("Un chiffre (0-9)");
  if (p.requireSpecial && !/[^A-Za-z0-9]/.test(password))
    errors.push("Un caractère spécial (!@#$%^&*…)");

  return errors;
}

export function isPasswordValid(password: string): boolean {
  return validatePassword(password).length === 0;
}
