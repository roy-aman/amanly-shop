import { describe, expect, it, vi } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithProviders } from '@/test/utils';
import { adminOrders } from '@/api/admin';
import type { OrderResponse } from '@/lib/types';
import NegotiatedOrderControls from './NegotiatedOrderControls';

vi.mock('@/api/admin', () => ({ adminOrders: { setAgreement: vi.fn(), confirmNegotiation: vi.fn(), recordReceipt: vi.fn(), reverseReceipt: vi.fn() } }));
vi.mock('@/context/ToastContext', () => ({ useToast: () => ({ success: vi.fn() }) }));

const order: OrderResponse = { id: 'order-1', userId: 'user', status: 'PENDING', paymentMethod: 'NEGOTIATED', paymentStatus: 'PENDING', totalAmount: 1500, discountAmount: 0, couponCode: null, currency: 'INR', shippingAddress: { name: 'Buyer', phone: null, addressLine1: null, addressLine2: null, city: null, state: null, postalCode: null, country: null }, notes: null, items: [], paymentAction: null, createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z', negotiation: {
  state: 'AWAITING_AGREEMENT', estimatedTotal: 1500, agreedTotal: 1500, receivedAmount: 0, outstandingAmount: 1500,
  confirmedAt: null, whatsappNumber: '+919876543210', message: 'Order', receipts: [], agreedBy: null, agreedAt: null,
} };

describe('Negotiated order management', () => {
  it('records a verified receipt and sets an agreed total through independent actions', async () => {
    vi.mocked(adminOrders.recordReceipt).mockResolvedValue(order);
    vi.mocked(adminOrders.setAgreement).mockResolvedValue(order);
    const user = userEvent.setup();
    renderWithProviders(<NegotiatedOrderControls order={order} />);
    const total = screen.getByRole('spinbutton', { name: 'Agreed total' });
    await user.clear(total);
    await user.type(total, '1500');
    await user.click(screen.getByRole('button', { name: 'Set agreed total' }));
    await waitFor(() => expect(adminOrders.setAgreement).toHaveBeenCalledWith('order-1', 1500));
    await user.type(screen.getByRole('spinbutton', { name: 'Amount received' }), '500');
    await user.type(screen.getByRole('textbox', { name: 'Receipt reference' }), 'bank-ref');
    await user.click(screen.getByRole('button', { name: 'Record payment' }));
    await waitFor(() => expect(adminOrders.recordReceipt).toHaveBeenCalledWith('order-1', expect.objectContaining({ amount: 500, method: 'UPI', reference: 'bank-ref', idempotencyKey: expect.any(String) })));
    expect(adminOrders.confirmNegotiation).not.toHaveBeenCalled();
  });
});
