import { MessageCircle } from 'lucide-react';
import type { NegotiationState, OrderNegotiation } from '@/lib/types';
import { money } from '@/lib/format';
import { whatsappDraftLink } from '@/lib/whatsappCheckout';
import { Badge } from '@/components/ui';

export function NegotiationBadge({ state }: { state: NegotiationState }) {
  return <Badge tone={state === 'AWAITING_AGREEMENT' ? 'amber' : state === 'CONFIRMED' ? 'green' : 'gray'}>
    {state === 'AWAITING_AGREEMENT' ? 'Awaiting agreement' : state === 'CONFIRMED' ? 'Agreement confirmed' : 'Cancelled request'}
  </Badge>;
}

export function NegotiationAmounts({ negotiation, currency }: { negotiation: OrderNegotiation; currency: string }) {
  return <dl className="space-y-2 text-sm">
    <div className="flex justify-between gap-3"><dt className="text-slate-400">Original estimate</dt><dd>{money(negotiation.estimatedTotal, currency)}</dd></div>
    <div className="flex justify-between gap-3"><dt className="text-slate-400">Agreed total</dt><dd>{negotiation.agreedTotal == null ? 'Awaiting agreement' : money(negotiation.agreedTotal, currency)}</dd></div>
    <div className="flex justify-between gap-3"><dt className="text-slate-400">Verified receipts</dt><dd>{money(negotiation.receivedAmount, currency)}</dd></div>
    <div className="flex justify-between gap-3 border-t border-ink-700 pt-2 font-semibold"><dt>Outstanding balance</dt><dd>{negotiation.outstandingAmount == null ? '—' : money(negotiation.outstandingAmount, currency)}</dd></div>
  </dl>;
}

export function WhatsAppHandoff({ negotiation, currency }: { negotiation: OrderNegotiation; currency: string }) {
  const href = whatsappDraftLink(negotiation);
  return <section className="space-y-4 rounded-xl border border-ink-600 bg-ink-900 p-5">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="font-semibold text-slate-100">WhatsApp order request</h2>
      <NegotiationBadge state={negotiation.state} />
    </div>
    {negotiation.state === 'AWAITING_AGREEMENT' && <p className="text-sm text-slate-400">Your request is saved. Discuss the final price, delivery and payment with the store.</p>}
    {href && <a href={href} target="_blank" rel="noopener noreferrer" className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-700 px-4 py-3 text-sm font-semibold text-white hover:bg-emerald-600">
      <MessageCircle className="h-5 w-5" aria-hidden /> Send order on WhatsApp
    </a>}
    {href && <p className="text-xs text-slate-400">The message opens as a draft. Tap Send in WhatsApp to start the conversation.</p>}
    <NegotiationAmounts negotiation={negotiation} currency={currency} />
  </section>;
}
