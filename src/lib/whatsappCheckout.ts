import type { OrderNegotiation } from '@/lib/types';

export function whatsappDraftLink(negotiation: OrderNegotiation): string | null {
  const { whatsappNumber, message } = negotiation;
  if (negotiation.state === 'CANCELLED' || !whatsappNumber || !/^\+[1-9][0-9]{7,14}$/.test(whatsappNumber) || !message) return null;
  return `https://wa.me/${whatsappNumber.slice(1)}?text=${encodeURIComponent(message)}`;
}

export function newCheckoutKey(): string {
  return crypto.randomUUID();
}
