'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Decimal } from 'decimal.js';
import { v4 as uuidv4 } from 'uuid';
import {
  AlertTriangle,
  Banknote,
  Barcode,
  CheckCircle2,
  CreditCard,
  KeyRound,
  Printer,
  Scale,
  Search,
  ShoppingCart,
  Trash2,
  UserCheck,
} from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { BlindCloseModal } from '@/components/BlindCloseModal';
import { SupervisorPinModal } from '@/components/SupervisorPinModal';
import { useAuth } from '@/context/AuthContext';
import { apiRequest, ApiError } from '@/lib/api-client';
import {
  printThermalReceipt,
  readWeightFromSerialScale,
} from '@/lib/hardware-bridge';
import {
  enqueueOfflineInvoice,
  offlineDb,
  searchLocalCatalog,
} from '@/lib/offline-db';
import {
  CreatePosInvoicePayload,
  CustomerSummary,
  FastSearchProduct,
  InvoiceDeliveryMode,
  OverrideActionCode,
  PaymentMethod,
  PosTerminalSummary,
} from '@/types/erp';

interface CartLine {
  productId: string;
  sku: string;
  name: string;
  uomCode: string;
  quantity: number;
  unitPrice: number;
  taxRatePercent: number;
  discountPercent: number;
  isWeighable: boolean;
  availableQty: string;
}

interface PaymentEntry {
  id: string;
  method: PaymentMethod;
  amount: string;
  bankName: string;
  referenceNumber: string;
}

interface ActiveShiftInfo {
  id: string;
  terminalId: string;
  terminalCode?: string;
  openingFloat: string;
  cashDropAlertRequired?: boolean;
}

export default function PosTerminalPage() {
  const { user, isOnline, refreshOfflineCount } = useAuth();

  // Estación y turno de caja (RF-04, RF-18)
  const [terminals, setTerminals] = useState<PosTerminalSummary[]>([]);
  const [selectedTerminalId, setSelectedTerminalId] = useState('');
  const [activeShift, setActiveShift] = useState<ActiveShiftInfo | null>(null);
  const [openingFloatInput, setOpeningFloatInput] = useState('300000');

  // Búsqueda y catálogo (<300ms online / IndexedDB offline)
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<FastSearchProduct[]>([]);
  const [searching, setSearching] = useState(false);

  // Preventa / Cotización (RF-13 / RF-14a)
  const [quoteLookupCode, setQuoteLookupCode] = useState('');
  const [loadedQuoteId, setLoadedQuoteId] = useState<string | undefined>(undefined);

  // Clientes
  const [customers, setCustomers] = useState<CustomerSummary[]>([]);
  const [selectedCustomerId, setSelectedCustomerId] = useState('');

  // Carrito y cobro
  const [cart, setCart] = useState<CartLine[]>([]);
  const [selectedCartIndex, setSelectedCartIndex] = useState<number>(0);
  const [deliveryMode, setDeliveryMode] =
    useState<InvoiceDeliveryMode>('RETIRO_INMEDIATO');
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [deliveryZone, setDeliveryZone] = useState('NORTE');
  const [freightFee, setFreightFee] = useState('0');

  const [payments, setPayments] = useState<PaymentEntry[]>([
    {
      id: 'pay-1',
      method: 'EFECTIVO',
      amount: '',
      bankName: '',
      referenceNumber: '',
    },
  ]);

  // Estados operativos, mensajes y modales
  const [statusMessage, setStatusMessage] = useState<{
    type: 'ok' | 'error' | 'warn';
    text: string;
  } | null>(null);
  const [processingSale, setProcessingSale] = useState(false);

  const [shiftModalMode, setShiftModalMode] = useState<
    'CLOSE_BLIND' | 'CASH_DROP' | null
  >(null);

  const [pinModal, setPinModal] = useState<{
    isOpen: boolean;
    actionCode: OverrideActionCode;
    title: string;
    referenceType: string;
    referenceId: string;
    onTokenReady: (token: string) => void;
  } | null>(null);

const [pendingIdempotencyKey, setPendingIdempotencyKey] = useState<string>('');

  useEffect(() => {
    setPendingIdempotencyKey(uuidv4());
  }, []);

  // Referencias para navegación 100% por teclado (RNF-05)
  const searchInputRef = useRef<HTMLInputElement>(null);
  const quoteInputRef = useRef<HTMLInputElement>(null);
  const customerSelectRef = useRef<HTMLSelectElement>(null);

  // 1. Cargar terminales, turno abierto y clientes iniciales
  useEffect(() => {
    if (!user) return;

    const savedTerminal = localStorage.getItem('nohemi_pos_terminal_id') ?? '';
    if (savedTerminal) setSelectedTerminalId(savedTerminal);

    const bootstrapPos = async () => {
      try {
        const [shiftsRes, custRes] = await Promise.all([
          apiRequest<
            Array<{
              id: string;
              terminalId: string;
              openingFloat: string;
              terminal?: { code: string };
            }>
          >('/treasury/cash-shifts?status=ABIERTO'),
          apiRequest<CustomerSummary[]>('/sales-pos/customers?q='),
        ]);

        setCustomers(custRes);
        if (custRes.length > 0 && !selectedCustomerId) {
          setSelectedCustomerId(custRes[0].id);
        }

        if (shiftsRes.length > 0) {
          const s = shiftsRes[0];
          setActiveShift({
            id: s.id,
            terminalId: s.terminalId,
            terminalCode: s.terminal?.code,
            openingFloat: s.openingFloat,
          });
          setSelectedTerminalId(s.terminalId);
          localStorage.setItem('nohemi_pos_terminal_id', s.terminalId);
        }
      } catch {
        // Fallback offline desde IndexedDB
        const cachedCustomers = await offlineDb.customers.toArray();
        setCustomers(cachedCustomers);
        if (cachedCustomers.length > 0 && !selectedCustomerId) {
          setSelectedCustomerId(cachedCustomers[0].id);
        }
      }

      // Intentar cargar lista de terminales (solo roles con security.params:L)
      try {
        const terms = await apiRequest<PosTerminalSummary[]>('/admin/pos-terminals');
        setTerminals(terms);
        if (!savedTerminal && terms.length > 0) {
          setSelectedTerminalId(terms[0].id);
          localStorage.setItem('nohemi_pos_terminal_id', terms[0].id);
        }
      } catch {
        // Cajero usa el terminalId guardado en la estación
      }
    };

    void bootstrapPos();
  }, [user, selectedCustomerId]);

  // 2. Verificar alerta obligatoria de sangría por tope de seguridad (RF-19)
  const checkShiftSafety = useCallback(async (shiftId: string) => {
    try {
      const safety = await apiRequest<{ cashDropAlertRequired: boolean }>(
        `/treasury/cash-shifts/${shiftId}/safety-status`,
      );
      setActiveShift((prev) =>
        prev
          ? { ...prev, cashDropAlertRequired: safety.cashDropAlertRequired }
          : null,
      );
    } catch {
      // Silencioso en modo offline
    }
  }, []);

  // 3. Cálculos exactos con Decimal.js
  const totals = useMemo(() => {
    let subtotal = new Decimal(0);
    let taxTotal = new Decimal(0);

    for (const line of cart) {
      const gross = new Decimal(line.quantity).times(line.unitPrice);
      const disc = gross.times(line.discountPercent).dividedBy(100);
      const net = gross.minus(disc);
      const tax = net.times(line.taxRatePercent).dividedBy(100);
      subtotal = subtotal.plus(net);
      taxTotal = taxTotal.plus(tax);
    }

    const freight = new Decimal(Number(freightFee) || 0);
    const grandTotal = subtotal.plus(taxTotal).plus(freight);

    const totalPaid = payments.reduce(
      (acc, p) => acc.plus(new Decimal(Number(p.amount) || 0)),
      new Decimal(0),
    );
    const changeDue = Decimal.max(0, totalPaid.minus(grandTotal));
    const missingAmount = Decimal.max(0, grandTotal.minus(totalPaid));

    return {
      subtotal,
      taxTotal,
      freight,
      grandTotal,
      totalPaid,
      changeDue,
      missingAmount,
    };
  }, [cart, freightFee, payments]);

  // Autocompletar monto del primer pago si solo hay uno y no ha sido editado manualmente
  useEffect(() => {
    if (payments.length === 1 && cart.length > 0) {
      setPayments((prev) => [
        { ...prev[0], amount: totals.grandTotal.toFixed(2) },
      ]);
    }
  }, [totals.grandTotal, payments.length, cart.length]);

  const addProductToCart = useCallback((prod: FastSearchProduct) => {
    if (prod.salesBlocked) {
      setStatusMessage({
        type: 'error',
        text: `SKU ${prod.sku} bloqueado temporalmente por reporte de Stock Fantasma (CB-02).`,
      });
      return;
    }

    setCart((prev) => {
      const idx = prev.findIndex((c) => c.productId === prod.id);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = { ...next[idx], quantity: next[idx].quantity + 1 };
        setSelectedCartIndex(idx);
        return next;
      }
      const next: CartLine[] = [
        ...prev,
        {
          productId: prod.id,
          sku: prod.sku,
          name: prod.name,
          uomCode: prod.baseUomCode,
          quantity: 1,
          unitPrice: Number(prod.baseSalePrice),
          taxRatePercent: Number(prod.taxRatePercent),
          discountPercent: 0,
          isWeighable: prod.isWeighable,
          availableQty: prod.availableQty,
        },
      ];
      setSelectedCartIndex(next.length - 1);
      return next;
    });
    setSearchQuery('');
    setSearchResults([]);
    searchInputRef.current?.focus();
  }, []);

  // Búsqueda rápida online (<300ms) con fallback automático a IndexedDB offline
  const executeSearch = useCallback(
    async (queryText: string) => {
      const q = queryText.trim();
      if (!q) {
        setSearchResults([]);
        return;
      }

      setSearching(true);
      try {
        const results = isOnline
          ? await apiRequest<FastSearchProduct[]>(
              `/inventory/products/search?q=${encodeURIComponent(q)}&limit=15`,
            )
          : await searchLocalCatalog(q, 15);

        // Si el escáner leyó un código de barras exacto, agrega directo al carrito (RNF-05)
        if (
          results.length === 1 &&
          (results[0].matchedBarcode === q ||
            results[0].sku.toUpperCase() === q.toUpperCase())
        ) {
          addProductToCart(results[0]);
          return;
        }
        setSearchResults(results);
      } catch {
        const local = await searchLocalCatalog(q, 15);
        setSearchResults(local);
      } finally {
        setSearching(false);
      }
    },
    [isOnline, addProductToCart],
  );

  // Barrera Antifraude 5 (CB-07): auditar cada eliminación de ítem escaneado del carrito
  const removeCartItem = useCallback(
    async (index: number) => {
      const item = cart[index];
      if (!item) return;

      setCart((prev) => prev.filter((_, i) => i !== index));

      if (activeShift && selectedTerminalId && isOnline) {
        try {
          const res = await apiRequest<{
            shiftRemovalCount: number;
            alertTriggered: boolean;
          }>('/sales-pos/cart-removals', {
            method: 'POST',
            body: {
              terminalId: selectedTerminalId,
              cashShiftId: activeShift.id,
              productId: item.productId,
              sku: item.sku,
              quantity: item.quantity,
              unitPrice: item.unitPrice,
              reason: 'Eliminado en pantalla POS',
            },
          });

          if (res.alertTriggered) {
            setStatusMessage({
              type: 'warn',
              text: `Aviso de auditoría (CB-07): se registraron ${res.shiftRemovalCount} eliminaciones de ítems en este turno.`,
            });
          }
        } catch {
          // No interrumpe operación
        }
      }
    },
    [cart, activeShift, selectedTerminalId, isOnline],
  );

  // Cargar preventa / cotización por código de barras (RF-13 / RF-14a)
  const handleLoadQuote = async (e: React.FormEvent) => {
    e.preventDefault();
    const code = quoteLookupCode.trim();
    if (!code) return;

    setStatusMessage(null);
    try {
      const data = await apiRequest<{
        quoteId: string;
        quoteNumber: string;
        recalculatedDueToExpiry: boolean;
        customer: { id: string };
        items: Array<{
          productId: string;
          sku: string;
          productName: string;
          uomCode: string;
          quantity: string;
          unitPrice: string;
          discountPercent: string;
          taxRate: string;
        }>;
      }>(`/sales-pos/quotes/lookup/${encodeURIComponent(code)}`);

      setSelectedCustomerId(data.customer.id);
      setLoadedQuoteId(data.quoteId);
      setCart(
        data.items.map((i) => ({
          productId: i.productId,
          sku: i.sku,
          name: i.productName,
          uomCode: i.uomCode,
          quantity: Number(i.quantity),
          unitPrice: Number(i.unitPrice),
          taxRatePercent: Number(i.taxRate),
          discountPercent: Number(i.discountPercent),
          isWeighable: false,
          availableQty: 'N/A',
        })),
      );
      setQuoteLookupCode('');
      setStatusMessage({
        type: data.recalculatedDueToExpiry ? 'warn' : 'ok',
        text: data.recalculatedDueToExpiry
          ? `Cotización ${data.quoteNumber} expirada: precios recalculados automáticamente (RF-13).`
          : `Ticket ${data.quoteNumber} cargado en caja.`,
      });
    } catch (err: unknown) {
      setStatusMessage({
        type: 'error',
        text: err instanceof ApiError ? err.message : 'No se pudo cargar el ticket.',
      });
    }
  };

  // Leer peso desde báscula WebSerial (RF-04)
  const handleReadScale = useCallback(async () => {
    if (cart.length === 0) return;
    try {
      const weightKg = await readWeightFromSerialScale();
      setCart((prev) =>
        prev.map((item, idx) =>
          idx === selectedCartIndex ? { ...item, quantity: weightKg } : item,
        ),
      );
      setStatusMessage({
        type: 'ok',
        text: `Peso leído desde báscula: ${weightKg} kg aplicado a ${cart[selectedCartIndex]?.sku}.`,
      });
    } catch (err: unknown) {
      setStatusMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Error leyendo báscula.',
      });
    }
  }, [cart, selectedCartIndex]);

  // Abrir turno de caja (RF-18)
  const handleOpenShift = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTerminalId.trim()) {
      setStatusMessage({
        type: 'error',
        text: 'Ingrese o seleccione el UUID de la Terminal POS.',
      });
      return;
    }

    try {
      const opened = await apiRequest<{
        id: string;
        terminalId: string;
        terminalCode: string;
        openingFloat: string;
      }>('/treasury/cash-shifts/open', {
        method: 'POST',
        body: {
          terminalId: selectedTerminalId.trim(),
          openingFloat: Number(openingFloatInput) || 0,
        },
      });
      localStorage.setItem('nohemi_pos_terminal_id', opened.terminalId);
      setActiveShift(opened);
      setStatusMessage({
        type: 'ok',
        text: `Turno de caja abierto en ${opened.terminalCode} con base $${Number(opened.openingFloat).toLocaleString('es-CO')}.`,
      });
    } catch (err: unknown) {
      setStatusMessage({
        type: 'error',
        text: err instanceof ApiError ? err.message : 'No se pudo abrir turno.',
      });
    }
  };

  // Apertura manual auditada de cajón monedero (RF-04)
  const handleManualDrawerOpen = useCallback(() => {
    if (!selectedTerminalId) return;
    setPinModal({
      isOpen: true,
      actionCode: 'MANUAL_CASH_DRAWER_OPEN',
      title: 'Apertura Manual de Cajón Monedero (RF-04)',
      referenceType: 'PosTerminal',
      referenceId: selectedTerminalId,
      onTokenReady: async (overrideToken) => {
        setPinModal(null);
        try {
          await apiRequest(`/admin/pos-terminals/${selectedTerminalId}/drawer-open`, {
            method: 'POST',
            body: {
              shiftId: activeShift?.id,
              reason: 'Apertura manual autorizada desde POS (F8)',
              overrideToken,
            },
          });
          setStatusMessage({
            type: 'ok',
            text: 'Apertura manual de cajón monedero autorizada y registrada en auditoría.',
          });
        } catch (err: unknown) {
          setStatusMessage({
            type: 'error',
            text:
              err instanceof ApiError ? err.message : 'Error registrando apertura.',
          });
        }
      },
    });
  }, [selectedTerminalId, activeShift]);

  // Emisión de factura POS / Electrónica o Contingencia Offline (RF-14 / CB-01 / CB-04)
  const submitInvoice = useCallback(
    async (overrides?: {
      discountOverrideToken?: string;
      creditOverrideToken?: string;
    }) => {
      if (!activeShift || !selectedTerminalId) {
        setStatusMessage({
          type: 'error',
          text: 'Debe abrir un turno de caja antes de facturar (RF-18).',
        });
        return;
      }
      if (!selectedCustomerId) {
        setStatusMessage({
          type: 'error',
          text: 'Seleccione un cliente para facturar.',
        });
        return;
      }
      if (cart.length === 0) {
        setStatusMessage({
          type: 'error',
          text: 'El carrito está vacío. Escanee al menos un artículo (F1).',
        });
        return;
      }
      if (totals.missingAmount.gt(new Decimal('0.01'))) {
        setStatusMessage({
          type: 'error',
          text: `Faltan $${totals.missingAmount.toFixed(2)} para cubrir el total de la factura.`,
        });
        return;
      }

      const currentCustomer = customers.find((c) => c.id === selectedCustomerId);
      const idempotencyKey = pendingIdempotencyKey || uuidv4();
      if (!pendingIdempotencyKey) {
        setPendingIdempotencyKey(idempotencyKey);
      }

      const payload: CreatePosInvoicePayload = {
        idempotencyKey,
        terminalId: selectedTerminalId,
        customerId: selectedCustomerId,
        quoteId: loadedQuoteId,
        deliveryMode,
        isContingency: !isOnline,
        deliveryAddress:
          deliveryMode === 'DESPACHO_DOMICILIO' ? deliveryAddress : undefined,
        deliveryZone:
          deliveryMode === 'DESPACHO_DOMICILIO' ? deliveryZone : undefined,
        freightFee: Number(freightFee) || 0,
        discountOverrideToken: overrides?.discountOverrideToken,
        creditOverrideToken: overrides?.creditOverrideToken,
        overrideReferenceId: overrides?.creditOverrideToken
          ? selectedCustomerId
          : idempotencyKey,
        items: cart.map((c) => ({
          productId: c.productId,
          uomCode: c.uomCode,
          quantity: c.quantity,
          discountPercent: c.discountPercent,
        })),
        payments: payments.map((p) => ({
          method: p.method,
          amount: Number(p.amount) || 0,
          bankName: p.method === 'TRANSFERENCIA' ? p.bankName : undefined,
          referenceNumber:
            p.method === 'TRANSFERENCIA' ? p.referenceNumber : undefined,
        })),
      };

      setProcessingSale(true);
      setStatusMessage(null);

      try {
        const res = await apiRequest<{
          id: string;
          fullNumber: string;
          isContingency: boolean;
          subtotal: string;
          taxTotal: string;
          grandTotal: string;
          totalPaid: string;
          changeDue: string;
          dispatchOrder?: { gatePassToken: string } | null;
        }>('/sales-pos/invoices', {
          method: 'POST',
          body: payload,
        });

        printThermalReceipt({
          fullNumber: res.fullNumber,
          issuedAt: new Date().toISOString(),
          isContingency: res.isContingency,
          customerName: currentCustomer?.fullName ?? 'Cliente',
          customerTaxId: currentCustomer?.taxId ?? 'N/A',
          cashierName: user?.fullName ?? 'Cajero',
          deliveryMode,
          gatePassToken: res.dispatchOrder?.gatePassToken,
          items: cart.map((c) => ({
            sku: c.sku,
            name: c.name,
            uomCode: c.uomCode,
            quantity: String(c.quantity),
            unitPrice: String(c.unitPrice),
            lineTotal: (c.quantity * c.unitPrice).toFixed(2),
          })),
          subtotal: res.subtotal,
          taxTotal: res.taxTotal,
          grandTotal: res.grandTotal,
          totalPaid: res.totalPaid,
          changeDue: res.changeDue,
        });

        setCart([]);
        setLoadedQuoteId(undefined);
        setPendingIdempotencyKey(uuidv4());
        setPayments([
          {
            id: 'pay-1',
            method: 'EFECTIVO',
            amount: '',
            bankName: '',
            referenceNumber: '',
          },
        ]);
        setStatusMessage({
          type: 'ok',
          text: `Factura ${res.fullNumber} emitida con éxito. Cambio: $${Number(res.changeDue).toLocaleString('es-CO')}.`,
        });

        void checkShiftSafety(activeShift.id);
        searchInputRef.current?.focus();
      } catch (err: unknown) {
        if (err instanceof ApiError) {
          // CB-01: Caída de internet en hora pico -> guardar en cola FIFO de contingencia
          if (err.isNetworkError) {
            const hasCredit = payload.payments.some(
              (p) => p.method === 'CREDITO_INTERNO',
            );
            if (hasCredit && currentCustomer?.isBlockedForOverdue) {
              setStatusMessage({
                type: 'error',
                text: 'CB-01: Cliente bloqueado por mora no puede comprar a crédito en modo contingencia.',
              });
              return;
            }

            const localNumber = `CONT-OFF-${Date.now().toString().slice(-6)}`;
            await enqueueOfflineInvoice({
              idempotencyKey,
              localContingencyNumber: localNumber,
              grandTotal: totals.grandTotal.toFixed(2),
              customerName: currentCustomer?.fullName ?? 'Mostrador',
              payload: { ...payload, isContingency: true },
            });
            await refreshOfflineCount();

            printThermalReceipt({
              fullNumber: localNumber,
              issuedAt: new Date().toISOString(),
              isContingency: true,
              customerName: currentCustomer?.fullName ?? 'Mostrador',
              customerTaxId: currentCustomer?.taxId ?? 'N/A',
              cashierName: user?.fullName ?? 'Cajero',
              deliveryMode,
              items: cart.map((c) => ({
                sku: c.sku,
                name: c.name,
                uomCode: c.uomCode,
                quantity: String(c.quantity),
                unitPrice: String(c.unitPrice),
                lineTotal: (c.quantity * c.unitPrice).toFixed(2),
              })),
              subtotal: totals.subtotal.toFixed(2),
              taxTotal: totals.taxTotal.toFixed(2),
              grandTotal: totals.grandTotal.toFixed(2),
              totalPaid: totals.totalPaid.toFixed(2),
              changeDue: totals.changeDue.toFixed(2),
            });

            setCart([]);
            setPendingIdempotencyKey(uuidv4());
            setStatusMessage({
              type: 'warn',
              text: `MODO CONTINGENCIA (CB-01): Tirilla ${localNumber} guardada en cola local. Se transmitirá automáticamente al volver la red.`,
            });
            return;
          }

          // Solicitar PIN de supervisor en caliente sin cerrar sesión (RF-01)
          if (err.code === 'BELOW_MINIMUM_MARGIN') {
            setPinModal({
              isOpen: true,
              actionCode: 'EXTRAORDINARY_DISCOUNT',
              title: 'Descuento fuera de margen mínimo (RF-12)',
              referenceType: 'Invoice',
              referenceId: idempotencyKey,
              onTokenReady: (token) => {
                setPinModal(null);
                void submitInvoice({ ...overrides, discountOverrideToken: token });
              },
            });
            return;
          }

          if (
            err.code === 'CUSTOMER_OVERDUE_BLOCKED' ||
            err.code === 'CREDIT_LIMIT_EXCEEDED'
          ) {
            setPinModal({
              isOpen: true,
              actionCode: 'UNLOCK_OVERDUE_CREDIT',
              title: 'Liberación temporal de cupo / cartera morosa (RF-12)',
              referenceType: 'Customer',
              referenceId: selectedCustomerId,
              onTokenReady: (token) => {
                setPinModal(null);
                void submitInvoice({ ...overrides, creditOverrideToken: token });
              },
            });
            return;
          }

          setStatusMessage({ type: 'error', text: err.message });
        } else {
          setStatusMessage({
            type: 'error',
            text: 'Error inesperado al procesar la factura.',
          });
        }
      } finally {
        setProcessingSale(false);
      }
    },
    [
      activeShift,
      selectedTerminalId,
      selectedCustomerId,
      cart,
      totals,
      customers,
      pendingIdempotencyKey,
      loadedQuoteId,
      deliveryMode,
      isOnline,
      deliveryAddress,
      deliveryZone,
      freightFee,
      payments,
      user,
      checkShiftSafety,
      refreshOfflineCount,
    ],
  );

  // 4. Listener global de atajos de teclado ferreteros (F1-F12 — RNF-05)
  useEffect(() => {
    const handleHotkeys = (e: KeyboardEvent) => {
      if (pinModal?.isOpen || shiftModalMode !== null) return;

      if (e.key === 'F1') {
        e.preventDefault();
        searchInputRef.current?.focus();
      } else if (e.key === 'F2') {
        e.preventDefault();
        quoteInputRef.current?.focus();
      } else if (e.key === 'F3') {
        e.preventDefault();
        customerSelectRef.current?.focus();
      } else if (e.key === 'F4') {
        e.preventDefault();
        void handleReadScale();
      } else if (e.key === 'F8') {
        e.preventDefault();
        handleManualDrawerOpen();
      } else if (e.key === 'F9') {
        e.preventDefault();
        if (activeShift) setShiftModalMode('CLOSE_BLIND');
      } else if (e.key === 'F10') {
        e.preventDefault();
        void submitInvoice();
      } else if (e.key === 'F12') {
        e.preventDefault();
        setCart([]);
        setLoadedQuoteId(undefined);
        setPendingIdempotencyKey(uuidv4());
        searchInputRef.current?.focus();
      }
    };

    window.addEventListener('keydown', handleHotkeys);
    return () => window.removeEventListener('keydown', handleHotkeys);
  }, [
    pinModal,
    shiftModalMode,
    activeShift,
    handleReadScale,
    handleManualDrawerOpen,
    submitInvoice,
  ]);

  return (
    <AppShell>
      {/* Barra de Atajos F1-F12 (RNF-05) */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-xs">
        <div className="flex flex-wrap gap-1.5 font-bold">
          <span className="rounded bg-slate-800 px-2 py-1 text-amber-400">F1 Buscar/Escanear</span>
          <span className="rounded bg-slate-800 px-2 py-1 text-amber-400">F2 Preventa</span>
          <span className="rounded bg-slate-800 px-2 py-1 text-amber-400">F3 Cliente</span>
          <span className="rounded bg-slate-800 px-2 py-1 text-amber-400">F4 Báscula</span>
          <span className="rounded bg-slate-800 px-2 py-1 text-amber-400">F8 Cajón</span>
          <span className="rounded bg-slate-800 px-2 py-1 text-amber-400">F9 Arqueo Ciego</span>
          <span className="rounded bg-emerald-600 px-2 py-1 text-slate-950">F10 COBRAR</span>
          <span className="rounded bg-slate-800 px-2 py-1 text-slate-300">F12 Limpiar</span>
        </div>

        {activeShift && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShiftModalMode('CASH_DROP')}
              className="flex items-center gap-1 rounded-lg bg-emerald-600/20 border border-emerald-500 px-2.5 py-1 font-bold text-emerald-300 hover:bg-emerald-600/30"
            >
              <Banknote className="h-3.5 w-3.5" />
              <span>Sangría</span>
            </button>
            <button
              type="button"
              onClick={() => setShiftModalMode('CLOSE_BLIND')}
              className="flex items-center gap-1 rounded-lg bg-amber-500/20 border border-amber-500 px-2.5 py-1 font-bold text-amber-300 hover:bg-amber-500/30"
            >
              <KeyRound className="h-3.5 w-3.5" />
              <span>Arqueo Ciego (F9)</span>
            </button>
          </div>
        )}
      </div>

      {/* Alerta obligatoria de sangría por tope de seguridad (RF-19) */}
      {activeShift?.cashDropAlertRequired && (
        <div className="mb-3 flex items-center justify-between rounded-xl border-2 border-red-500 bg-red-950/70 px-4 py-2.5 text-sm font-bold text-red-100">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-5 w-5 text-red-400" />
            <span>
              ALERTA DE SEGURIDAD (RF-19): El efectivo en cajón superó el tope máximo permitido. Ejecute una sangría inmediata.
            </span>
          </div>
          <button
            type="button"
            onClick={() => setShiftModalMode('CASH_DROP')}
            className="rounded-lg bg-red-500 px-3 py-1 text-xs font-black text-white hover:bg-red-400"
          >
            Ejecutar Sangría
          </button>
        </div>
      )}

      {/* Bloqueo de facturación sin turno abierto (RF-18) */}
      {!activeShift ? (
        <section className="mx-auto my-8 max-w-lg rounded-2xl border-2 border-amber-500 bg-slate-900 p-6 shadow-xl">
          <h1 className="text-xl font-black text-white">
            Apertura de Turno de Caja (RF-18)
          </h1>
          <p className="mt-1 text-xs text-slate-400">
            El sistema bloquea toda facturación hasta abrir un turno activo en la terminal POS.
          </p>

          <form onSubmit={handleOpenShift} className="mt-4 space-y-4">
            <div>
              <label className="mb-1 block text-xs font-bold uppercase text-slate-300">
                Terminal POS
              </label>
              {terminals.length > 0 ? (
                <select
                  value={selectedTerminalId}
                  onChange={(e) => setSelectedTerminalId(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm font-bold text-white"
                >
                  {terminals.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.code} — {t.name}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  type="text"
                  required
                  value={selectedTerminalId}
                  onChange={(e) => setSelectedTerminalId(e.target.value)}
                  placeholder="UUID de la Terminal POS (ej. obtenido de /admin/pos-terminals)"
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm font-bold text-white"
                />
              )}
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold uppercase text-slate-300">
                Base Inicial de Efectivo (COP)
              </label>
              <input
                type="number"
                required
                min={0}
                value={openingFloatInput}
                onChange={(e) => setOpeningFloatInput(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5 text-lg font-black text-emerald-300"
              />
            </div>

            {statusMessage && (
              <div className="rounded-lg border border-red-500 bg-red-950/60 px-3 py-2 text-xs font-bold text-red-200">
                {statusMessage.text}
              </div>
            )}

            <button
              type="submit"
              className="w-full rounded-lg bg-amber-500 py-3 text-sm font-black uppercase text-slate-950 hover:bg-amber-400"
            >
              Abrir Turno de Caja
            </button>
          </form>
        </section>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          {/* COLUMNA IZQUIERDA (8 cols): Buscador, Preventa y Carrito */}
          <div className="space-y-3 lg:col-span-8">
            <section className="rounded-xl border border-slate-800 bg-slate-900 p-4">
              <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                {/* Escáner / Búsqueda <300ms (F1) */}
                <div className="md:col-span-2">
                  <label className="mb-1 flex items-center gap-1.5 text-xs font-bold uppercase text-amber-400">
                    <Barcode className="h-4 w-4" />
                    <span>[F1] Escanear Código de Barras o Buscar SKU / Nombre</span>
                  </label>
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
                    <input
                      ref={searchInputRef}
                      type="text"
                      autoFocus
                      value={searchQuery}
                      onChange={(e) => {
                        setSearchQuery(e.target.value);
                        void executeSearch(e.target.value);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && searchResults.length > 0) {
                          e.preventDefault();
                          addProductToCart(searchResults[0]);
                        }
                      }}
                      placeholder="Escanee EAN-13 o escriba 'Cable THHN', 'Cemento'..."
                      className="w-full rounded-lg border-2 border-slate-700 bg-slate-950 py-2.5 pl-10 pr-3 text-sm font-bold text-white focus:border-amber-400 focus:outline-none"
                    />
                  </div>
                </div>

                {/* Ticket de Preventa (F2) */}
                <form onSubmit={handleLoadQuote}>
                  <label className="mb-1 block text-xs font-bold uppercase text-slate-300">
                    [F2] Cargar Preventa / Cotización
                  </label>
                  <div className="flex gap-1.5">
                    <input
                      ref={quoteInputRef}
                      type="text"
                      value={quoteLookupCode}
                      onChange={(e) => setQuoteLookupCode(e.target.value)}
                      placeholder="PRV-... o COT-..."
                      className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm font-bold text-white focus:border-amber-400 focus:outline-none"
                    />
                    <button
                      type="submit"
                      className="rounded-lg bg-slate-800 px-3 text-xs font-black text-amber-400 hover:bg-slate-700"
                    >
                      OK
                    </button>
                  </div>
                </form>
              </div>

              {/* Resultados instantáneos de búsqueda */}
              {searchResults.length > 0 && (
                <div className="mt-3 max-h-56 overflow-y-auto rounded-lg border border-amber-500/50 bg-slate-950">
                  {searchResults.map((prod) => (
                    <button
                      key={prod.id}
                      type="button"
                      onClick={() => addProductToCart(prod)}
                      className="flex w-full items-center justify-between border-b border-slate-800 px-3 py-2 text-left text-xs hover:bg-slate-800"
                    >
                      <div>
                        <span className="font-black text-amber-400">{prod.sku}</span>{' '}
                        <span className="font-semibold text-white">{prod.name}</span>
                        {prod.salesBlocked && (
                          <span className="ml-2 rounded bg-red-600 px-1.5 py-0.5 text-[10px] font-black text-white">
                            BLOQUEADO CB-02
                          </span>
                        )}
                      </div>
                      <div className="text-right">
                        <p className="font-black text-emerald-300">
                          ${Number(prod.baseSalePrice).toLocaleString('es-CO')} / {prod.baseUomCode}
                        </p>
                        <p className="text-[11px] text-slate-400">
                          Disp: {prod.availableQty}
                        </p>
                      </div>
                    </button>
                  ))}
                </div>
              )}
              {searching && (
                <p className="mt-2 text-xs text-slate-400">Buscando en catálogo...</p>
              )}
            </section>

            {/* Tabla del Carrito */}
            <section className="rounded-xl border border-slate-800 bg-slate-900 p-4">
              <div className="mb-2 flex items-center justify-between">
                <h2 className="flex items-center gap-2 text-sm font-black uppercase text-white">
                  <ShoppingCart className="h-4 w-4 text-amber-400" />
                  <span>Artículos en Venta ({cart.length})</span>
                </h2>
                <button
                  type="button"
                  onClick={() => void handleReadScale()}
                  disabled={cart.length === 0}
                  className="flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1 text-xs font-bold text-slate-200 hover:bg-slate-700 disabled:opacity-40"
                >
                  <Scale className="h-3.5 w-3.5 text-amber-400" />
                  <span>Leer Báscula (F4)</span>
                </button>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-700 text-slate-400">
                    <tr>
                      <th className="py-2">SKU / Producto</th>
                      <th className="py-2 text-center">UM</th>
                      <th className="py-2 text-right">Cant.</th>
                      <th className="py-2 text-right">Precio Unit.</th>
                      <th className="py-2 text-right">Desc %</th>
                      <th className="py-2 text-right">Subtotal</th>
                      <th className="py-2 text-center">Acción</th>
                    </tr>
                  </thead>
                  <tbody>
                    {cart.length === 0 ? (
                      <tr>
                        <td
                          colSpan={7}
                          className="py-10 text-center text-sm font-semibold text-slate-500"
                        >
                          Presione F1 y escanee un producto para iniciar la factura.
                        </td>
                      </tr>
                    ) : (
                      cart.map((line, idx) => {
                        const lineSub =
                          line.quantity *
                          line.unitPrice *
                          (1 - line.discountPercent / 100);
                        return (
                          <tr
                            key={line.productId}
                            onClick={() => setSelectedCartIndex(idx)}
                            className={`border-b border-slate-800 ${
                              idx === selectedCartIndex ? 'bg-slate-800/70' : ''
                            }`}
                          >
                            <td className="py-2 pr-2">
                              <p className="font-black text-amber-400">{line.sku}</p>
                              <p className="text-slate-200">{line.name}</p>
                            </td>
                            <td className="py-2 text-center font-bold">{line.uomCode}</td>
                            <td className="py-2 text-right">
                              <input
                                type="number"
                                step="any"
                                min={0.0001}
                                value={line.quantity}
                                onChange={(e) => {
                                  const val = Number(e.target.value) || 0;
                                  setCart((prev) =>
                                    prev.map((item, i) =>
                                      i === idx ? { ...item, quantity: val } : item,
                                    ),
                                  );
                                }}
                                className="w-20 rounded border border-slate-700 bg-slate-950 px-2 py-1 text-right font-bold text-white"
                              />
                            </td>
                            <td className="py-2 text-right font-semibold">
                              ${line.unitPrice.toLocaleString('es-CO')}
                            </td>
                            <td className="py-2 text-right">
                              <input
                                type="number"
                                min={0}
                                max={80}
                                value={line.discountPercent}
                                onChange={(e) => {
                                  const val = Number(e.target.value) || 0;
                                  setCart((prev) =>
                                    prev.map((item, i) =>
                                      i === idx
                                        ? { ...item, discountPercent: val }
                                        : item,
                                    ),
                                  );
                                }}
                                className="w-16 rounded border border-slate-700 bg-slate-950 px-2 py-1 text-right font-bold text-amber-300"
                              />
                            </td>
                            <td className="py-2 text-right font-black text-emerald-300">
                              ${lineSub.toLocaleString('es-CO', { maximumFractionDigits: 2 })}
                            </td>
                            <td className="py-2 text-center">
                              <button
                                type="button"
                                onClick={() => void removeCartItem(idx)}
                                title="Eliminar ítem (Auditado CB-07)"
                                className="rounded p-1.5 text-red-400 hover:bg-red-950"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          </div>

          {/* COLUMNA DERECHA (4 cols): Cliente, Modalidad Entrega y Pagos Mixtos */}
          <div className="space-y-3 lg:col-span-4">
            <section className="rounded-xl border border-slate-800 bg-slate-900 p-4 space-y-3">
              <div>
                <label className="mb-1 flex items-center gap-1.5 text-xs font-bold uppercase text-slate-300">
                  <UserCheck className="h-4 w-4 text-amber-400" />
                  <span>[F3] Cliente</span>
                </label>
                <select
                  ref={customerSelectRef}
                  value={selectedCustomerId}
                  onChange={(e) => setSelectedCustomerId(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm font-bold text-white"
                >
                  {customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.taxId} — {c.fullName} ({c.segment})
                      {c.isBlockedForOverdue ? ' [MORA]' : ''}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-bold uppercase text-slate-300">
                  Modalidad de Entrega (RF-14 / RF-15 / RF-16)
                </label>
                <select
                  value={deliveryMode}
                  onChange={(e) =>
                    setDeliveryMode(e.target.value as InvoiceDeliveryMode)
                  }
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm font-bold text-white"
                >
                  <option value="RETIRO_INMEDIATO">Retiro Inmediato Mostrador / Patio</option>
                  <option value="DESPACHO_DOMICILIO">Despacho a Obra / Domicilio</option>
                  <option value="ENTREGA_PARCIAL_CUSTODIA">
                    Entrega Parcial (Material en Custodia)
                  </option>
                </select>
              </div>

              {deliveryMode === 'DESPACHO_DOMICILIO' && (
                <div className="space-y-2 rounded-lg border border-slate-700 bg-slate-950 p-3">
                  <input
                    type="text"
                    value={deliveryAddress}
                    onChange={(e) => setDeliveryAddress(e.target.value)}
                    placeholder="Dirección de obra / entrega"
                    className="w-full rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={deliveryZone}
                      onChange={(e) => setDeliveryZone(e.target.value)}
                      placeholder="Zona (NORTE)"
                      className="rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
                    />
                    <input
                      type="number"
                      min={0}
                      value={freightFee}
                      onChange={(e) => setFreightFee(e.target.value)}
                      placeholder="Flete $"
                      className="rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
                    />
                  </div>
                </div>
              )}
            </section>

            {/* Pagos Mixtos (RF-18) */}
            <section className="rounded-xl border border-slate-800 bg-slate-900 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="flex items-center gap-1.5 text-xs font-black uppercase text-white">
                  <CreditCard className="h-4 w-4 text-amber-400" />
                  <span>Medios de Pago (Pagos Mixtos)</span>
                </h2>
                <button
                  type="button"
                  onClick={() =>
                    setPayments((prev) => [
                      ...prev,
                      {
                        id: uuidv4(),
                        method: 'TRANSFERENCIA',
                        amount: totals.missingAmount.toFixed(2),
                        bankName: '',
                        referenceNumber: '',
                      },
                    ])
                  }
                  className="rounded bg-slate-800 px-2 py-1 text-[11px] font-bold text-amber-400 hover:bg-slate-700"
                >
                  + Dividir Pago
                </button>
              </div>

              <div className="space-y-2">
                {payments.map((pay, idx) => (
                  <div
                    key={pay.id}
                    className="rounded-lg border border-slate-700 bg-slate-950 p-2.5 space-y-2"
                  >
                    <div className="flex gap-2">
                      <select
                        value={pay.method}
                        onChange={(e) =>
                          setPayments((prev) =>
                            prev.map((p, i) =>
                              i === idx
                                ? { ...p, method: e.target.value as PaymentMethod }
                                : p,
                            ),
                          )
                        }
                        className="flex-1 rounded border border-slate-700 bg-slate-900 px-2 py-1.5 text-xs font-bold text-white"
                      >
                        <option value="EFECTIVO">Efectivo</option>
                        <option value="TARJETA_DEBITO">Tarjeta Débito</option>
                        <option value="TARJETA_CREDITO">Tarjeta Crédito</option>
                        <option value="TRANSFERENCIA">Transferencia</option>
                        <option value="CREDITO_INTERNO">Crédito Interno</option>
                        <option value="SALDO_A_FAVOR">Saldo a Favor</option>
                        <option value="CHEQUE">Cheque</option>
                      </select>

                      <input
                        type="number"
                        min={0}
                        step="any"
                        value={pay.amount}
                        onChange={(e) =>
                          setPayments((prev) =>
                            prev.map((p, i) =>
                              i === idx ? { ...p, amount: e.target.value } : p,
                            ),
                          )
                        }
                        className="w-32 rounded border border-slate-700 bg-slate-900 px-2 py-1.5 text-right text-xs font-black text-emerald-300"
                      />

                      {payments.length > 1 && (
                        <button
                          type="button"
                          onClick={() =>
                            setPayments((prev) => prev.filter((_, i) => i !== idx))
                          }
                          className="text-red-400 hover:text-red-300"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </div>

                    {pay.method === 'TRANSFERENCIA' && (
                      <div className="grid grid-cols-2 gap-1.5">
                        <input
                          type="text"
                          value={pay.bankName}
                          onChange={(e) =>
                            setPayments((prev) =>
                              prev.map((p, i) =>
                                i === idx ? { ...p, bankName: e.target.value } : p,
                              ),
                            )
                          }
                          placeholder="Banco (ej. Bancolombia)"
                          className="rounded border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] text-white"
                        />
                        <input
                          type="text"
                          value={pay.referenceNumber}
                          onChange={(e) =>
                            setPayments((prev) =>
                              prev.map((p, i) =>
                                i === idx
                                  ? { ...p, referenceNumber: e.target.value }
                                  : p,
                              ),
                            )
                          }
                          placeholder="Referencia única"
                          className="rounded border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] text-white"
                        />
                      </div>
                    )}
                  </div>
                ))}
              </div>

              {/* Resumen de Totales */}
              <div className="rounded-lg border-2 border-slate-700 bg-slate-950 p-3 text-xs space-y-1">
                <div className="flex justify-between text-slate-400">
                  <span>Subtotal:</span>
                  <span>${totals.subtotal.toFixed(2)}</span>
                </div>
                <div className="flex justify-between text-slate-400">
                  <span>IVA / Impuestos:</span>
                  <span>${totals.taxTotal.toFixed(2)}</span>
                </div>
                <div className="flex justify-between border-t border-slate-800 pt-2 text-lg font-black text-white">
                  <span>TOTAL:</span>
                  <span className="text-amber-400">
                    ${Number(totals.grandTotal.toFixed(2)).toLocaleString('es-CO')}
                  </span>
                </div>
                <div className="flex justify-between text-emerald-400 font-bold">
                  <span>Cambio / Vuelto:</span>
                  <span>
                    ${Number(totals.changeDue.toFixed(2)).toLocaleString('es-CO')}
                  </span>
                </div>
              </div>

              {statusMessage && (
                <div
                  className={`flex items-start gap-2 rounded-lg border px-3 py-2 text-xs font-bold ${
                    statusMessage.type === 'ok'
                      ? 'border-emerald-500 bg-emerald-950/60 text-emerald-200'
                      : statusMessage.type === 'warn'
                        ? 'border-amber-500 bg-amber-950/60 text-amber-200'
                        : 'border-red-500 bg-red-950/60 text-red-200'
                  }`}
                >
                  {statusMessage.type === 'ok' ? (
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                  ) : (
                    <AlertTriangle className="h-4 w-4 shrink-0" />
                  )}
                  <span>{statusMessage.text}</span>
                </div>
              )}

              <button
                type="button"
                disabled={processingSale || cart.length === 0}
                onClick={() => void submitInvoice()}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 py-3.5 text-sm font-black uppercase tracking-wider text-slate-950 hover:bg-emerald-400 disabled:opacity-40"
              >
                <Printer className="h-5 w-5" />
                <span>
                  {processingSale
                    ? 'Procesando...'
                    : isOnline
                      ? 'Facturar e Imprimir (F10)'
                      : 'Emitir Tirilla Contingencia (F10)'}
                </span>
              </button>
            </section>
          </div>
        </div>
      )}

      {/* Modal PIN Supervisor en caliente (RF-01) */}
      {pinModal && (
        <SupervisorPinModal
          isOpen={pinModal.isOpen}
          actionCode={pinModal.actionCode}
          actionTitle={pinModal.title}
          referenceType={pinModal.referenceType}
          referenceId={pinModal.referenceId}
          onClose={() => setPinModal(null)}
          onApproved={(res) => pinModal.onTokenReady(res.overrideToken)}
        />
      )}

      {/* Modal Arqueo Ciego / Sangría (RF-19, RF-20) */}
      {activeShift && shiftModalMode && (
        <BlindCloseModal
          isOpen={true}
          mode={shiftModalMode}
          cashShiftId={activeShift.id}
          onClose={() => setShiftModalMode(null)}
          onShiftClosed={() => {
            setShiftModalMode(null);
            setActiveShift(null);
            setStatusMessage({
              type: 'ok',
              text: 'Turno cerrado exitosamente bajo Arqueo Ciego.',
            });
          }}
          onDropCompleted={(msg) => {
            setStatusMessage({ type: 'ok', text: msg });
            void checkShiftSafety(activeShift.id);
          }}
        />
      )}
    </AppShell>
  );
}