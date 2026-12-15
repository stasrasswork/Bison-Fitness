import { domainToASCII } from 'node:url';
import { z } from 'zod';

const LOCAL_ATOM = "[a-z0-9!#$%&'*+\\/=?^_`{|}~-]+";
const LOCAL_RE = new RegExp(`^${LOCAL_ATOM}(?:\\.${LOCAL_ATOM})*$`);
const LABEL_RE = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const CONTROL_OR_SPACE_RE = /[\s\u0000-\u001f\u007f-\u009f\u2028\u2029]/u;

/**
 * Normalises an e-mail address for storage and sending: trims, lowercases, converts an
 * internationalised domain (e.g. «почта.рф») to punycode and rejects anything that could
 * be used to inject headers. Returns null when the address is not usable.
 *
 * Any domain is accepted; the local part must be ASCII (SMTPUTF8 is not supported by most
 * providers).
 */
export function normalizeEmail(input: string): string | null {
  const s = input.normalize('NFC').trim();
  if (s.length === 0 || s.length > 254 || CONTROL_OR_SPACE_RE.test(s)) return null;
  const at = s.lastIndexOf('@');
  if (at <= 0 || at === s.length - 1) return null;

  const local = s.slice(0, at).toLowerCase();
  if (local.length > 64 || !LOCAL_RE.test(local)) return null;

  const domain = domainToASCII(s.slice(at + 1).toLowerCase());
  if (!domain) return null;
  const labels = domain.split('.');
  if (labels.length < 2 || !labels.every((label) => LABEL_RE.test(label))) return null;

  return `${local}@${domain}`;
}

/** zod field: trimmed, validated and normalised e-mail address. */
export const emailSchema = z
  .string()
  .trim()
  .max(254)
  .transform((value, ctx) => {
    const normalized = normalizeEmail(value);
    if (normalized === null) {
      ctx.addIssue({ code: 'custom', message: 'Некорректный e-mail' });
      return z.NEVER;
    }
    return normalized;
  });
