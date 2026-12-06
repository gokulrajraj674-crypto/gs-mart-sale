import React, { useEffect, useRef, useState } from 'react';
import JsBarcode from 'jsbarcode';
import { Download, FileDown, Printer, X } from 'lucide-react';
import { BUSINESS_INFO, formatDateDDMMYYYY, formatINR, getProductDisplayName, getTodayISTInput, translations } from '../i18n';
import type { Lang, Product } from '../types';

interface ProductBarcodeProps {
  value: string;
  height?: number;
  width?: number;
  fontSize?: number;
  displayValue?: boolean;
  className?: string;
}

export const ProductBarcode: React.FC<ProductBarcodeProps> = ({
  value,
  height = 42,
  width = 1.6,
  fontSize = 12,
  displayValue = true,
  className = '',
}) => {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const cleaned = value.trim();

  useEffect(() => {
    if (!svgRef.current || !cleaned) return;
    try {
      JsBarcode(svgRef.current, cleaned, {
        format: 'CODE128',
        lineColor: '#0f172a',
        background: '#ffffff',
        width,
        height,
        displayValue,
        fontSize,
        font: 'JetBrains Mono, monospace',
        margin: 4,
      });
    } catch {
      // Ignore transient invalid input while editing
    }
  }, [cleaned, width, height, displayValue, fontSize]);

  if (!cleaned) {
    return <span className="text-[11px] text-slate-400 font-mono-num">—</span>;
  }

  return <svg ref={svgRef} className={`max-w-full h-auto ${className}`} aria-label={`Barcode ${cleaned}`} />;
};

function escapeHtmlText(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function buildBarcodeSvgMarkup(barcodeValue: string): string {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  try {
    JsBarcode(svg, barcodeValue.trim(), {
      format: 'CODE128',
      lineColor: '#0f172a',
      background: '#ffffff',
      width: 1.5,
      height: 40,
      displayValue: true,
      fontSize: 11,
      font: 'monospace',
      margin: 4,
    });
    return new XMLSerializer().serializeToString(svg);
  } catch {
    return '';
  }
}

interface BarcodeSheetModalProps {
  products: Product[];
  lang: Lang;
  onClose: () => void;
}

export const BarcodeSheetModal: React.FC<BarcodeSheetModalProps> = ({ products, lang, onClose }) => {
  const t = translations[lang];
  const isSingle = products.length === 1;
  const [copies, setCopies] = useState<number>(isSingle ? 6 : 1);
  const [layoutMode, setLayoutMode] = useState<'a4' | 'thermal'>('a4');
  const singleSvgContainerRef = useRef<HTMLDivElement | null>(null);

  if (products.length === 0) return null;

  const stickerItems: Product[] = [];
  const count = Math.max(1, Math.min(60, copies));
  for (const p of products) {
    for (let i = 0; i < count; i++) {
      stickerItems.push(p);
    }
  }

  const handleDownloadSvg = () => {
    const svg = singleSvgContainerRef.current?.querySelector('svg');
    if (!svg || !products[0]) return;
    const serializer = new XMLSerializer();
    const source = serializer.serializeToString(svg);
    const blob = new Blob([source], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `barcode-${products[0].sku}-${products[0].barcode}.svg`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleDownloadPrintableHtml = () => {
    const cardsHtml = stickerItems
      .map((p) => {
        const svgMarkup = buildBarcodeSvgMarkup(p.barcode);
        const safeName = escapeHtmlText(getProductDisplayName(p, lang));
        const safeSku = escapeHtmlText(p.sku);
        const safeMrp = escapeHtmlText(`${formatINR(p.selling_price)} / ${p.unit}`);
        return `<div class="sticker">
          <div class="meta"><span>${escapeHtmlText(BUSINESS_INFO.name)}</span><span>ID #${p.id} · ${safeSku}</span></div>
          <div class="title">${safeName}</div>
          <div class="barcode">${svgMarkup}</div>
          <div class="price">MRP ${safeMrp}</div>
        </div>`;
      })
      .join('');

    const cols = layoutMode === 'thermal' ? '1fr' : 'repeat(3, minmax(0, 1fr))';
    const maxW = layoutMode === 'thermal' ? '260px' : '960px';
    const doc = `<!doctype html>
<html lang="${lang}">
<head>
<meta charset="utf-8" />
<title>${escapeHtmlText(BUSINESS_INFO.name)} - Barcode Printout</title>
<style>
  body { font-family: system-ui, -apple-system, sans-serif; margin: 16px; color: #0f172a; background: #fff; }
  .toolbar { margin-bottom: 14px; display: flex; justify-content: space-between; align-items: center; }
  .btn { padding: 8px 14px; background: #047857; color: #fff; border: none; border-radius: 6px; font-weight: 600; cursor: pointer; }
  .grid { display: grid; grid-template-columns: ${cols}; gap: 10px; max-width: ${maxW}; margin: 0 auto; }
  .sticker { border: 1px solid #cbd5e1; border-radius: 6px; padding: 8px; text-align: center; break-inside: avoid; page-break-inside: avoid; }
  .meta { display: flex; justify-content: space-between; font-size: 10px; color: #475569; border-bottom: 1px solid #f1f5f9; padding-bottom: 4px; margin-bottom: 4px; }
  .title { font-size: 12px; font-weight: 700; margin-bottom: 4px; }
  .barcode svg { max-width: 100%; height: auto; }
  .price { font-size: 12px; font-weight: 700; color: #065f46; margin-top: 2px; }
  @media print { .toolbar { display: none; } body { margin: 8px; } }
</style>
</head>
<body>
  <div class="toolbar">
    <strong>${escapeHtmlText(BUSINESS_INFO.name)} · Barcode Labels (${stickerItems.length})</strong>
    <button class="btn" onclick="window.print()">Print Barcodes</button>
  </div>
  <div class="grid">${cardsHtml}</div>
</body>
</html>`;

    const blob = new Blob([doc], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `gs-mart-barcodes-${formatDateDDMMYYYY(getTodayISTInput())}.html`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 print-modal-root">
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden print-modal-card">
        <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4 border-b border-slate-200 no-print">
          <div>
            <h3 className="text-base font-bold text-slate-900">
              {isSingle
                ? `${t.products.barcodeLabel} · ${getProductDisplayName(products[0], lang)}`
                : `${t.products.printBarcodes} (${products.length})`}
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              {BUSINESS_INFO.name} · CODE128 Scannable Shelf &amp; Packet Labels ({stickerItems.length})
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => setLayoutMode('a4')}
                className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors ${
                  layoutMode === 'a4' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {lang === 'ta' ? 'A4 தாள் (3 வரிசை)' : 'A4 Sheet (3-Col)'}
              </button>
              <button
                type="button"
                onClick={() => setLayoutMode('thermal')}
                className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors ${
                  layoutMode === 'thermal' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {lang === 'ta' ? 'தெர்மல் ஸ்டிக்கர்' : 'Thermal (1-up)'}
              </button>
            </div>

            <label className="inline-flex items-center gap-1.5 text-xs text-slate-700 font-medium">
              <span>{t.products.copiesCount}:</span>
              <input
                type="number"
                min={1}
                max={60}
                value={copies}
                onChange={(e) => setCopies(Math.max(1, Math.min(60, Number(e.target.value) || 1)))}
                className="w-16 px-2 py-1.5 border border-slate-300 rounded-lg font-mono-num text-center"
              />
            </label>

            {isSingle && (
              <button
                type="button"
                onClick={handleDownloadSvg}
                className="inline-flex items-center gap-1.5 px-3 py-2 border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold rounded-lg"
              >
                <Download className="w-3.5 h-3.5" />
                <span>{t.products.downloadSvg}</span>
              </button>
            )}

            <button
              type="button"
              onClick={handleDownloadPrintableHtml}
              className="inline-flex items-center gap-1.5 px-3 py-2 border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold rounded-lg"
            >
              <FileDown className="w-3.5 h-3.5" />
              <span>{lang === 'ta' ? 'பிரிண்ட் கோப்பு (.html)' : 'Printable HTML'}</span>
            </button>

            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold rounded-lg"
            >
              <Printer className="w-4 h-4" />
              <span>{lang === 'ta' ? 'பிரிண்ட் எடு' : 'Take Printout'}</span>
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

        <div id="printable-barcode-sheet" className="p-6 overflow-y-auto bg-slate-50">
          {isSingle && (
            <div ref={singleSvgContainerRef} className="hidden">
              <ProductBarcode value={products[0].barcode} height={54} width={2} fontSize={13} />
            </div>
          )}

          <div
            className={
              layoutMode === 'thermal'
                ? 'grid grid-cols-1 gap-3 max-w-[260px] mx-auto'
                : 'grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 print:grid-cols-3 gap-3'
            }
          >
            {stickerItems.map((p, idx) => (
              <div
                key={`${p.id}-${idx}`}
                className="bg-white border border-slate-300 rounded-lg p-3 flex flex-col items-center text-center gap-1.5 break-inside-avoid"
              >
                <div className="w-full flex items-center justify-between text-[10px] font-semibold text-slate-600 border-b border-slate-100 pb-1">
                  <span>{BUSINESS_INFO.name}</span>
                  <span className="font-mono-num">ID #{p.id} · {p.sku}</span>
                </div>
                <div className="text-xs font-bold text-slate-900 line-clamp-1">
                  {getProductDisplayName(p, lang)}
                </div>
                <ProductBarcode value={p.barcode} height={38} width={1.45} fontSize={11} />
                <div className="text-xs font-bold font-mono-num text-emerald-800">
                  MRP {formatINR(p.selling_price)} / {p.unit}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
