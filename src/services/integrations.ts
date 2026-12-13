/**
 * Future Integration Interfaces for Payment Gateways (SSLCommerz, bKash Tokenized, Nagad)
 * and Bangladesh Courier APIs (Steadfast, Pathao, RedX).
 *
 * Intentionally defines clean TypeScript contracts for initial launch without coupling UI
 * to live external third-party APIs until business volume warrants activation.
 */

import { DeliveryZone, Order, PaymentMethod } from '../types/store';

export interface PaymentGatewayInitRequest {
  orderId: string;
  amountBdt: number;
  currency: 'BDT';
  method: PaymentMethod;
  customerName: string;
  customerPhone: string;
}

export interface PaymentGatewayInitResponse {
  mode: 'offline-verified' | 'redirect';
  gatewayReference: string;
  redirectUrl?: string;
}

export interface IPaymentGatewayAdapter {
  readonly providerName: string;
  initiatePayment(req: PaymentGatewayInitRequest): Promise<PaymentGatewayInitResponse>;
}

export class LocalPaymentGatewayAdapter implements IPaymentGatewayAdapter {
  readonly providerName = 'Juniha Manual / COD Gateway';

  async initiatePayment(req: PaymentGatewayInitRequest): Promise<PaymentGatewayInitResponse> {
    return {
      mode: 'offline-verified',
      gatewayReference: `${req.method.toUpperCase().replace(/\s+/g, '')}-${req.orderId}`,
    };
  }
}

export interface CourierShipmentRequest {
  order: Order;
  deliveryZone: DeliveryZone;
}

export interface CourierShipmentResponse {
  consignmentId: string;
  courierName: string;
  estimatedDeliveryHours: number;
}

export interface ICourierAdapter {
  createConsignment(req: CourierShipmentRequest): Promise<CourierShipmentResponse>;
}

export const paymentGatewayAdapter: IPaymentGatewayAdapter = new LocalPaymentGatewayAdapter();
