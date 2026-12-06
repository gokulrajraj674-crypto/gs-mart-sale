import React, { useEffect, useState } from 'react';
import { Printer, QrCode, X } from 'lucide-react';
import QRCode from 'qrcode';
import { BUSINESS_INFO, formatDateDDMMYYYY, formatDateTimeIST, formatINR, getProductDisplayName, translations } from '../i18n';
import type { Lang, Sale, SaleItem } from '../types';

interface InvoiceModalProps {
  sale: Sale | null;
  items: SaleItem[];
  lang: Lang;
  onClose: () => void;
}

export const InvoiceModal: React.FC<InvoiceModalProps> = ({ sale, items, lang, onClose }) => {
  const [qrMode, setQrMode] = useState<'bill' | 'upi'>('bill');
  const [qrDataUrl, setQrDataUrl] = useState<string>('');

  useEffect(() => {
    if (!sale) return;
    setQrMode(sale.payment_method === 'UPI' ? 'upi' : 'bill');
  }, [sale]);

  useEffect(() => {
    if (!sale) return;
    let active = true;
    const itemLines = items
      .slice(0, 8)
      .map((it) => `${it.product_name} x${it.quantity}${it.unit}=${it.line_total.toFixed(2)}`)
      .join('; ');
    const moreSuffix = items.length > 8 ? ` (+${items.length - 8} more)` : '';
    const billPayload = [
      `${BUSINESS_INFO.name} (${BUSINESS_INFO.gstin})`,
      `Inv: ${sale.invoice_number} | ${formatDateDDMMYYYY(sale.sale_date)}`,
      `Customer: ${sale.customer_name}`,
      `Items(${items.length}): ${itemLines}${moreSuffix}`,
      `GST: INR ${sale.gst_amount.toFixed(2)} | Total: INR ${sale.total_amount.toFixed(2)}`,
      `Paid via ${sale.payment_method} (${sale.payment_status})`,
    ].join('\n');

    const upiPayload = `upi://pay?pa=${BUSINESS_INFO.phone}@upi&pn=${encodeURIComponent(BUSINESS_INFO.name)}&am=${sale.total_amount.toFixed(2)}&cu=INR&tn=${encodeURIComponent(`Bill ${sale.invoice_number}`)}`;
    const payload = qrMode === 'upi' ? upiPayload : billPayload;

    QRCode.toDataURL(payload, {
      width: 176,
      margin: 1,
      errorCorrectionLevel: 'M',
      color: { dark: '#0f172a', light: '#ffffff' },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl('');
      });

    return () => {
      active = false;
    };
  }, [sale, items, qrMode]);

  if (!sale) return null;
  const t = translations[lang];
  const cgst = Number((sale.gst_amount / 2).toFixed(2));
  const sgst = Number((sale.gst_amount - cgst).toFixed(2));

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 print-modal-root">
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-2xl max-h-[92vh] flex flex-col overflow-hidden print-modal-card">
        <div className="flex flex-wrap items-center justify-between gap-2 px-6 py-4 border-b border-slate-200 no-print">
          <h3 className="text-base font-bold text-slate-900">
            {t.sales.invoiceNo}: <span className="font-mono-num">{sale.invoice_number}</span>
          </h3>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => setQrMode('bill')}
                className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors ${
                  qrMode === 'bill' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {t.sales.billQrMode}
              </button>
              <button
                type="button"
                onClick={() => setQrMode('upi')}
                className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors ${
                  qrMode === 'upi' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {t.sales.upiQrMode}
              </button>
            </div>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold rounded-lg whitespace-nowrap"
            >
              <Printer className="w-4 h-4" />
              <span>{t.common.print}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100"
              aria-label="Close"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div id="printable-invoice" className="p-6 sm:p-8 overflow-y-auto text-slate-900 space-y-5">
          {/* Store Header */}
          <div className="flex items-start justify-between gap-4 border-b border-slate-300 pb-4">
            <div className="flex items-center gap-3">
              <img
                src="/src/assets/images/gs_mart_emblem_1796441610608.jpg"
                alt="GS Mart"
                referrerPolicy="no-referrer"
                className="w-12 h-12 object-contain border border-slate-200 rounded-lg p-1"
              />
              <div>
                <h1 className="text-xl font-bold tracking-tight text-slate-900">{BUSINESS_INFO.name}</h1>
                <p className="text-xs text-slate-600">{BUSINESS_INFO.locationEn}</p>
                <p className="text-xs text-slate-600 font-mono-num">
                  Ph: {BUSINESS_INFO.phone} · GSTIN: {BUSINESS_INFO.gstin}
                </p>
              </div>
            </div>
            <div className="text-right">
              <p className="text-xs font-bold tracking-wider text-emerald-800">{t.sales.invoiceTitle}</p>
              <p className="text-sm font-bold font-mono-num mt-0.5">{sale.invoice_number}</p>
              <p className="text-xs text-slate-600 font-mono-num">
                {formatDateDDMMYYYY(sale.sale_date)}
              </p>
            </div>
          </div>

          {/* Customer & Billing Meta */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs border-b border-slate-200 pb-4">
            <div className="space-y-1">
              <p className="text-slate-500 font-medium">{t.sales.customerName}</p>
              <p className="font-semibold text-slate-900">{sale.customer_name}</p>
              {sale.customer_phone && <p className="font-mono-num text-slate-600">Ph: {sale.customer_phone}</p>}
            </div>
            <div className="sm:text-right space-y-1">
              <p className="text-slate-500 font-medium">{t.sales.paymentMethod} / {t.common.status}</p>
              <p className="font-semibold text-slate-900">
                {sale.payment_method} · {sale.payment_status}
              </p>
              <p className="text-slate-600">
                {t.sales.cashier}: {sale.cashier_name || 'Staff'} · {formatDateTimeIST(sale.created_at)}
              </p>
            </div>
          </div>

          {/* Line Items Table */}
          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-300 text-slate-600">
                  <th className="py-2 text-left font-semibold">#</th>
                  <th className="py-2 text-left font-semibold">{lang === 'ta' ? 'பொருள்' : 'Item'}</th>
                  <th className="py-2 text-right font-semibold">{t.common.quantity}</th>
                  <th className="py-2 text-right font-semibold">{lang === 'ta' ? 'விலை' : 'Rate'}</th>
                  <th className="py-2 text-right font-semibold">GST</th>
                  <th className="py-2 text-right font-semibold">{t.common.amount}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {items.map((item, idx) => (
                  <tr key={item.id}>
                    <td className="py-2 text-slate-500 font-mono-num">{idx + 1}</td>
                    <td className="py-2 pr-2">
                      <div className="font-medium text-slate-900">{getProductDisplayName(item, lang)}</div>
                      {lang === 'ta' && item.product_name && (
                        <div className="text-[11px] text-slate-500">{item.product_name}</div>
                      )}
                    </td>
                    <td className="py-2 text-right font-mono-num whitespace-nowrap">
                      {item.quantity} {item.unit}
                    </td>
                    <td className="py-2 text-right font-mono-num whitespace-nowrap">
                      {formatINR(item.unit_price)}
                    </td>
                    <td className="py-2 text-right font-mono-num whitespace-nowrap">
                      {item.gst_rate}% ({formatINR(item.gst_amount)})
                    </td>
                    <td className="py-2 text-right font-semibold font-mono-num whitespace-nowrap">
                      {formatINR(item.line_total)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Bill QR Code + Summary Totals */}
          <div className="flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-5 pt-3 border-t border-slate-300">
            <div className="flex items-center gap-3.5 p-3 border border-slate-200 rounded-xl bg-slate-50">
              {qrDataUrl ? (
                <img
                  src={qrDataUrl}
                  alt={t.sales.billQrTitle}
                  className="w-24 h-24 shrink-0 border border-slate-200 rounded-lg bg-white p-1"
                />
              ) : (
                <div className="w-24 h-24 shrink-0 border border-slate-200 rounded-lg bg-white flex items-center justify-center text-slate-400">
                  <QrCode className="w-8 h-8" />
                </div>
              )}
              <div className="text-xs space-y-1">
                <p className="font-bold text-slate-900">
                  {t.sales.billQrTitle} · {qrMode === 'upi' ? t.sales.upiQrMode : t.sales.billQrMode}
                </p>
                <p className="text-[11px] text-slate-600">{t.sales.billQrDesc}</p>
                <p className="text-[11px] font-mono-num text-slate-700 font-semibold">
                  {sale.invoice_number} · {formatINR(sale.total_amount)}
                </p>
              </div>
            </div>

            <div className="w-full sm:w-72 space-y-1.5 text-xs">
              <div className="flex justify-between text-slate-600">
                <span>{t.sales.subtotal}</span>
                <span className="font-mono-num">{formatINR(sale.subtotal)}</span>
              </div>
              {sale.gst_amount > 0 && (
                <>
                  <div className="flex justify-between text-slate-600">
                    <span>CGST</span>
                    <span className="font-mono-num">{formatINR(cgst)}</span>
                  </div>
                  <div className="flex justify-between text-slate-600">
                    <span>SGST</span>
                    <span className="font-mono-num">{formatINR(sgst)}</span>
                  </div>
                </>
              )}
              {sale.discount_amount > 0 && (
                <div className="flex justify-between text-emerald-700">
                  <span>{t.sales.discount}</span>
                  <span className="font-mono-num">-{formatINR(sale.discount_amount)}</span>
                </div>
              )}
              <div className="flex justify-between text-base font-bold text-slate-900 pt-2 border-t border-slate-300">
                <span>{t.sales.grandTotal}</span>
                <span className="font-mono-num">{formatINR(sale.total_amount)}</span>
              </div>
            </div>
          </div>

          <p className="text-center text-xs text-slate-500 pt-4 border-t border-slate-200">
            {t.sales.thankYou}
          </p>
        </div>
      </div>
    </div>
  );
};
