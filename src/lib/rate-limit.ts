/**
 * Limiteur de taux simple en mémoire pour protéger le formulaire de connexion
 * contre les attaques par force brute / énumération de comptes.
 *
 * Une fenêtre glissante fixe est utilisée par clé (ex. par compte visé).
 * Lorsque le nombre de requêtes dans la fenêtre dépasse le plafond, la
 * requête est rejetée avec HTTP 429 jusqu'à réinitialisation de la fenêtre.
 */

interface RateLimitWindow {
  count: number
  resetAt: number
}

const windows = new Map<string, RateLimitWindow>()

const WINDOW_MS = 60 * 1000 // 1 minute
const MAX_ATTEMPTS = 10

export function rateLimit(key: string): {
  allowed: boolean
  remaining: number
  resetAt: number
} {
  const now = Date.now()
  let window = windows.get(key)

  if (!window || now >= window.resetAt) {
    window = { count: 1, resetAt: now + WINDOW_MS }
    windows.set(key, window)
    return { allowed: true, remaining: MAX_ATTEMPTS - 1, resetAt: window.resetAt }
  }

  if (window.count >= MAX_ATTEMPTS) {
    return { allowed: false, remaining: 0, resetAt: window.resetAt }
  }

  window.count++
  return { allowed: true, remaining: MAX_ATTEMPTS - window.count, resetAt: window.resetAt }
}

export function resetRateLimit(key: string): void {
  windows.delete(key)
}
