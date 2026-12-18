import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { adminOrders } from '@/api/admin';
import { Button, Card, Field, Input, Select } from '@/components/ui';
import { NegotiationAmounts, NegotiationBadge } from '@/components/NegotiationSummary';
import { formatDateTime, money, titleCase } from '@/lib/format';
import { newCheckoutKey } from '@/lib/whatsappCheckout';
import type { OrderResponse, OrderReceiptRequest, ReceiptMethod } from '@/lib/types';
import { useToast } from '@/context/ToastContext';

const METHODS: ReceiptMethod[] = ['UPI', 'CASH', 'BANK_TRANSFER', 'CARD', 'OTHER'];

type Action =
  | { type: 'agreement'; amount: number }
  | { type: 'confirm' }
  | { type: 'receipt'; receipt: OrderReceiptRequest }
  | { type: 'reverse'; receiptId: string; reason: string; idempotencyKey: string };

function localDateTime(): string {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

export default function NegotiatedOrderControls({ order }: { order: OrderResponse }) {
  const negotiation = order.negotiation!;
  const qc = useQueryClient();
  const toast = useToast();
  const [agreedTotal, setAgreedTotal] = useState(String(negotiation.agreedTotal ?? negotiation.estimatedTotal));
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<ReceiptMethod>('UPI');
  const [reference, setReference] = useState('');
  const [paidAt, setPaidAt] = useState(localDateTime);
  const [reverseId, setReverseId] = useState('');
  const [reason, setReason] = useState('');
  const [problem, setProblem] = useState('');
  const pendingReceipt = useRef<{ signature: string; key: string } | null>(null);
  const pendingReversal = useRef<{ signature: string; key: string } | null>(null);
  useEffect(() => setAgreedTotal(String(negotiation.agreedTotal ?? negotiation.estimatedTotal)), [negotiation.agreedTotal, negotiation.estimatedTotal]);

  const mutation = useMutation({
    mutationFn: (action: Action) => {
      switch (action.type) {
        case 'agreement': return adminOrders.setAgreement(order.id, action.amount);
        case 'confirm': return adminOrders.confirmNegotiation(order.id);
        case 'receipt': return adminOrders.recordReceipt(order.id, action.receipt);
        case 'reverse': return adminOrders.reverseReceipt(order.id, action.receiptId, { reason: action.reason, idempotencyKey: action.idempotencyKey });
      }
    },
    onSuccess: (updated, action) => {
      qc.setQueryData(['admin', 'order', order.id], updated);
      void qc.invalidateQueries({ queryKey: ['admin', 'orders'] });
      void qc.invalidateQueries({ queryKey: ['order', order.id] });
      if (action.type === 'receipt') {
        pendingReceipt.current = null;
        setAmount('');
        setReference('');
        setPaidAt(localDateTime());
      }
      if (action.type === 'reverse') {
        pendingReversal.current = null;
        setReverseId('');
        setReason('');
      }
      setProblem('');
      toast.success('Order updated');
    },
    onError: (e) => setProblem(e instanceof Error ? e.message : 'Could not update this request.'),
  });

  const cancelled = negotiation.state === 'CANCELLED';
  const canEditAgreement = !cancelled && order.status !== 'SHIPPED' && order.status !== 'DELIVERED';
  const reversed = new Set(negotiation.receipts.map((receipt) => receipt.reversesReceiptId).filter(Boolean));
  const activeReceipts = negotiation.receipts.filter((receipt) => !receipt.reversesReceiptId && !reversed.has(receipt.id));

  function saveAgreement(event: FormEvent) {
    event.preventDefault();
    const total = Number(agreedTotal);
    if (!agreedTotal.trim() || !Number.isFinite(total) || total < negotiation.receivedAmount || total < 0) {
      setProblem('The agreed total must cover verified receipts.');
      return;
    }
    setProblem('');
    mutation.mutate({ type: 'agreement', amount: total });
  }
  function recordReceipt(event: FormEvent) {
    event.preventDefault();
    const value = Number(amount);
    const date = new Date(paidAt);
    if (!Number.isFinite(value) || value <= 0 || negotiation.outstandingAmount == null || value > negotiation.outstandingAmount || !Number.isFinite(date.getTime()) || date > new Date()) {
      setProblem('Enter a valid receipt amount within the outstanding balance and a received date in the past.');
      return;
    }
    const receipt = { amount: value, method, reference: reference.trim() || null, paidAt: date.toISOString() };
    const signature = JSON.stringify(receipt);
    if (pendingReceipt.current?.signature !== signature) pendingReceipt.current = { signature, key: newCheckoutKey() };
    setProblem('');
    mutation.mutate({ type: 'receipt', receipt: { ...receipt, idempotencyKey: pendingReceipt.current.key } });
  }
  function reverseReceipt(event: FormEvent) {
    event.preventDefault();
    if (!reverseId || !reason.trim()) return;
    const signature = `${reverseId}:${reason.trim()}`;
    if (pendingReversal.current?.signature !== signature) pendingReversal.current = { signature, key: newCheckoutKey() };
    setProblem('');
    mutation.mutate({ type: 'reverse', receiptId: reverseId, reason: reason.trim(), idempotencyKey: pendingReversal.current.key });
  }

  return <Card className="space-y-5 p-5">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="text-sm font-semibold text-slate-200">WhatsApp agreement</h2>
      <NegotiationBadge state={negotiation.state} />
    </div>
    <NegotiationAmounts negotiation={negotiation} currency={order.currency} />
    {problem && <p role="alert" className="text-sm text-danger-300">{problem}</p>}
    {canEditAgreement && <form onSubmit={saveAgreement} className="space-y-2 border-t border-ink-700 pt-4">
      <Field label={`Agreed total (${order.currency})`}>
        <Input aria-label="Agreed total" type="number" min={negotiation.receivedAmount} step="0.01" required value={agreedTotal} onChange={(e) => setAgreedTotal(e.target.value)} />
      </Field>
      <Button type="submit" fullWidth loading={mutation.isPending && mutation.variables?.type === 'agreement'} disabled={mutation.isPending}>Set agreed total</Button>
    </form>}
    {negotiation.state === 'AWAITING_AGREEMENT' && <div className="space-y-2">
      <p className="text-xs text-slate-400">Confirm only after the customer agrees to the price. Confirmation commits inventory.</p>
      <Button fullWidth variant="secondary" disabled={mutation.isPending || negotiation.agreedTotal == null}
        loading={mutation.isPending && mutation.variables?.type === 'confirm'} onClick={() => mutation.mutate({ type: 'confirm' })}>Confirm order</Button>
    </div>}
    {!cancelled && (negotiation.outstandingAmount ?? 0) > 0 && <form onSubmit={recordReceipt} className="space-y-3 border-t border-ink-700 pt-4">
      <h3 className="text-sm font-semibold">Record verified payment</h3>
      <p className="text-xs text-slate-400">Record money only after independently checking that it was received.</p>
      <Field label="Amount received"><Input aria-label="Amount received" type="number" min="0.01" max={negotiation.outstandingAmount ?? undefined} step="0.01" required value={amount} onChange={(e) => setAmount(e.target.value)} /></Field>
      <Field label="Payment method"><Select aria-label="Receipt method" value={method} onChange={(e) => setMethod(e.target.value as ReceiptMethod)}>{METHODS.map((m) => <option key={m} value={m}>{titleCase(m)}</option>)}</Select></Field>
      <Field label="Reference (optional)"><Input aria-label="Receipt reference" maxLength={200} value={reference} onChange={(e) => setReference(e.target.value)} /></Field>
      <Field label="Received at"><Input aria-label="Received at" type="datetime-local" required value={paidAt} onChange={(e) => setPaidAt(e.target.value)} /></Field>
      <Button type="submit" fullWidth disabled={mutation.isPending} loading={mutation.isPending && mutation.variables?.type === 'receipt'}>Record payment</Button>
    </form>}
    <div className="space-y-2 border-t border-ink-700 pt-4">
      <h3 className="text-sm font-semibold">Receipt history</h3>
      {negotiation.receipts.length === 0 ? <p className="text-xs text-slate-400">No verified receipts recorded.</p> : negotiation.receipts.map((receipt) => <div key={receipt.id} className="rounded-lg border border-ink-700 p-3 text-xs">
        <div className="flex justify-between gap-2"><span>{receipt.reversesReceiptId ? 'Reversal' : titleCase(receipt.method)} {reversed.has(receipt.id) && '(reversed)'}</span><span className="font-semibold">{receipt.reversesReceiptId ? '−' : ''}{money(receipt.amount, order.currency)}</span></div>
        <p className="mt-1 text-slate-400">{formatDateTime(receipt.paidAt)}</p>
        {receipt.reference && <p className="break-all text-slate-400">{receipt.reference}</p>}
        {receipt.recordedBy && <p className="mt-1 break-all text-slate-500">Recorded {formatDateTime(receipt.recordedAt)} · Staff {receipt.recordedBy}</p>}
      </div>)}
    </div>
    {!cancelled && activeReceipts.length > 0 && <form onSubmit={reverseReceipt} className="space-y-2 border-t border-ink-700 pt-4">
      <Field label="Correct a receipt"><Select aria-label="Receipt to reverse" required value={reverseId} onChange={(e) => setReverseId(e.target.value)}><option value="">Select receipt</option>{activeReceipts.map((receipt) => <option key={receipt.id} value={receipt.id}>{money(receipt.amount, order.currency)} · {formatDateTime(receipt.paidAt)}</option>)}</Select></Field>
      <Field label="Correction reason"><Input aria-label="Correction reason" required maxLength={200} value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
      <p className="text-xs text-slate-400">Creates an audit entry. It does not transfer or refund money.</p>
      <Button type="submit" fullWidth variant="outline" disabled={mutation.isPending || !reverseId || !reason.trim()}>Reverse receipt</Button>
    </form>}
  </Card>;
}
