interface SerialPortLike {
  open(options: { baudRate: number }): Promise<void>;
  close(): Promise<void>;
  readable: ReadableStream<Uint8Array> | null;
}

interface NavigatorWithSerial extends Navigator {
  serial?: {
    requestPort(): Promise<SerialPortLike>;
  };
}

export interface ThermalReceiptData {
  fullNumber: string;
  issuedAt: string;
  isContingency: boolean;
  customerName: string;
  customerTaxId: string;
  cashierName: string;
  deliveryMode: string;
  gatePassToken?: string | null;
  items: Array<{
    sku: string;
    name: string;
    uomCode: string;
    quantity: string;
    unitPrice: string;
    lineTotal: string;
  }>;
  subtotal: string;
  taxTotal: string;
  grandTotal: string;
  totalPaid: string;
  changeDue: string;
}

/**
 * Conecta una báscula electrónica por puerto serial/USB (WebSerial API - RF-04).
 * Extrae el último valor numérico de peso (ej. "ST,GS,+  0.450kg" -> 0.450).
 */
export async function readWeightFromSerialScale(
  baudRate = 9600,
): Promise<number> {
  if (typeof navigator === 'undefined') {
    throw new Error('Entorno de navegador requerido para leer la báscula.');
  }

  const nav = navigator as NavigatorWithSerial;
  if (!nav.serial) {
    throw new Error(
      'WebSerial API no soportada en este navegador. Use Chrome o Edge en la estación POS.',
    );
  }

  const port = await nav.serial.requestPort();
  await port.open({ baudRate });

  const reader = port.readable?.getReader();
  if (!reader) {
    await port.close();
    throw new Error('No se pudo abrir flujo de lectura de la báscula.');
  }

  const decoder = new TextDecoder();
  let buffer = '';

  try {
    const startTime = Date.now();
    while (Date.now() - startTime < 3000) {
      const { value, done } = await reader.read();
      if (done) break;
      if (value) {
        buffer += decoder.decode(value, { stream: true });
        const match = buffer.match(/(\d+(?:[.,]\d+)?)/);
        if (match) {
          return Number(match[1].replace(',', '.'));
        }
      }
    }
    throw new Error('Tiempo agotado esperando lectura estable de la báscula.');
  } finally {
    reader.releaseLock();
    await port.close();
  }
}

/**
 * Imprime una tirilla térmica de 80mm optimizada para operación ferretera (RNF-01 / RNF-05).
 */
export function printThermalReceipt(receipt: ThermalReceiptData): void {
  if (typeof window === 'undefined') return;

  const win = window.open('', '_blank', 'width=340,height=640');
  if (!win) return;

  const itemsHtml = receipt.items
    .map(
      (item) => `
      <tr>
        <td colspan="3" style="font-weight:700;padding-top:4px;">${item.name}</td>
      </tr>
      <tr>
        <td>${item.quantity} ${item.uomCode}</td>
        <td style="text-align:right;">$${Number(item.unitPrice).toLocaleString('es-CO')}</td>
        <td style="text-align:right;font-weight:700;">$${Number(item.lineTotal).toLocaleString('es-CO')}</td>
      </tr>`,
    )
    .join('');

  const html = `<!DOCTYPE html>
  <html lang="es">
    <head>
      <meta charset="utf-8" />
      <title>Tirilla ${receipt.fullNumber}</title>
      <style>
        body { font-family: monospace; width: 72mm; margin: 0 auto; font-size: 12px; color: #000; }
        h2, p { margin: 2px 0; text-align: center; }
        hr { border: 0; border-top: 1px dashed #000; margin: 6px 0; }
        table { width: 100%; border-collapse: collapse; }
        .badge { border: 2px solid #000; padding: 4px; text-align: center; font-weight: 900; margin: 6px 0; }
      </style>
    </head>
    <body>
      <h2>FERRETERÍA NOHEMI ERP</h2>
      <p>${receipt.isContingency ? '*** FACTURA DE CONTINGENCIA ***' : 'FACTURA ELECTRÓNICA / POS'}</p>
      <p><strong>No: ${receipt.fullNumber}</strong></p>
      <p>${new Date(receipt.issuedAt).toLocaleString('es-CO')}</p>
      <hr />
      <p style="text-align:left;">Cliente: ${receipt.customerName} (${receipt.customerTaxId})</p>
      <p style="text-align:left;">Cajero: ${receipt.cashierName}</p>
      <p style="text-align:left;">Entrega: ${receipt.deliveryMode}</p>
      <hr />
      <table>${itemsHtml}</table>
      <hr />
      <table>
        <tr><td>Subtotal:</td><td style="text-align:right;">$${Number(receipt.subtotal).toLocaleString('es-CO')}</td></tr>
        <tr><td>IVA:</td><td style="text-align:right;">$${Number(receipt.taxTotal).toLocaleString('es-CO')}</td></tr>
        <tr style="font-size:14px;font-weight:900;"><td>TOTAL:</td><td style="text-align:right;">$${Number(receipt.grandTotal).toLocaleString('es-CO')}</td></tr>
        <tr><td>Recibido:</td><td style="text-align:right;">$${Number(receipt.totalPaid).toLocaleString('es-CO')}</td></tr>
        <tr><td>Cambio:</td><td style="text-align:right;">$${Number(receipt.changeDue).toLocaleString('es-CO')}</td></tr>
      </table>
      ${
        receipt.gatePassToken
          ? `<div class="badge">PASE ÚNICO PORTERÍA (CB-07)<br/>${receipt.gatePassToken}</div>`
          : ''
      }
      <p style="margin-top:10px;">Gracias por su compra</p>
    </body>
  </html>`;

  win.document.open();
  win.document.write(html);
  win.document.close();
  win.focus();
  win.print();
}