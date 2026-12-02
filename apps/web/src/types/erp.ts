export type RoleCode =
  | 'ADMIN_GERENCIA'
  | 'CONTADOR_TESORERIA'
  | 'CAJERO'
  | 'VENDEDOR_MOSTRADOR'
  | 'BODEGUERO'
  | 'DESPACHADOR_LOGISTICA';

export type PermissionAction = 'L' | 'C' | 'E' | 'A' | 'N';

export type OverrideActionCode =
  | 'EXTRAORDINARY_DISCOUNT'
  | 'VOID_PRE_TRANSMISSION_INVOICE'
  | 'UNLOCK_OVERDUE_CREDIT'
  | 'MANUAL_CASH_DRAWER_OPEN'
  | 'APPROVE_RETURN_REFUND';

export type PaymentMethod =
  | 'EFECTIVO'
  | 'TARJETA_DEBITO'
  | 'TARJETA_CREDITO'
  | 'TRANSFERENCIA'
  | 'CHEQUE'
  | 'CREDITO_INTERNO'
  | 'SALDO_A_FAVOR';

export type InvoiceDeliveryMode =
  | 'RETIRO_INMEDIATO'
  | 'DESPACHO_DOMICILIO'
  | 'ENTREGA_PARCIAL_CUSTODIA';

export interface GrantedPermission {
  resource: string;
  action: PermissionAction;
  ownRecordsOnly: boolean;
  maskedSensitive: boolean;
}

export interface UserSessionProfile {
  sessionId?: string;
  userId: string;
  username: string;
  fullName: string;
  branchId: string;
  terminalId?: string;
  roleCode: RoleCode;
  canViewCosts: boolean;
  canViewCashExpected: boolean;
  canApproveOverride: boolean;
  permissions: GrantedPermission[];
}

export interface LoginApiResponse {
  accessToken: string;
  idleTimeoutSeconds: number;
  user: {
    id: string;
    username: string;
    fullName: string;
    branchId: string;
    roleCode: RoleCode;
    canViewCosts: boolean;
    canViewCashExpected: boolean;
    canApproveOverride: boolean;
  };
}

export interface SupervisorOverrideResponse {
  overrideToken: string;
  overrideLogId: string;
  approverName: string;
  expiresInSeconds: number;
}

export interface FastSearchProduct {
  id: string;
  sku: string;
  manufacturerRef: string | null;
  name: string;
  baseSalePrice: string;
  isKit: boolean;
  requiresSerial: boolean;
  isCuttable: boolean;
  isWeighable: boolean;
  baseUomCode: string;
  taxRatePercent: string;
  matchedBarcode: string | null;
  availableQty: string;
  custodyQty: string;
  averageCost?: string;
  salesBlocked: boolean;
}

export interface CustomerSummary {
  id: string;
  taxId: string;
  fullName: string;
  segment: 'MOSTRADOR' | 'MAYORISTA' | 'CONTRATISTA' | 'CONVENIO';
  creditLimit: string;
  creditUsed: string;
  advanceBalance: string;
  isBlockedForOverdue: boolean;
  priceList?: { id: string; code: string; name: string } | null;
}

export interface PosTerminalSummary {
  id: string;
  code: string;
  name: string;
  branchId: string;
  defaultWarehouseId: string;
  maxCashAllowed: string;
}

export interface CreatePosInvoicePayload {
  idempotencyKey: string;
  terminalId: string;
  customerId: string;
  sellerId?: string;
  quoteId?: string;
  deliveryMode: InvoiceDeliveryMode;
  isContingency?: boolean;
  deliveryAddress?: string;
  deliveryZone?: string;
  freightFee?: number;
  discountOverrideToken?: string;
  creditOverrideToken?: string;
  overrideReferenceId?: string;
  items: Array<{
    productId: string;
    warehouseId?: string;
    uomCode: string;
    quantity: number;
    discountPercent?: number;
    serialNumbers?: string[];
  }>;
  payments: Array<{
    method: PaymentMethod;
    amount: number;
    bankName?: string;
    referenceNumber?: string;
  }>;
}