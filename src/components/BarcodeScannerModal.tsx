import React, { useEffect, useRef, useState } from 'react';
import { Html5Qrcode, Html5QrcodeSupportedFormats } from 'html5-qrcode';
import { Camera, CheckCircle2, ImageUp, Keyboard, VideoOff, X } from 'lucide-react';
import { translations } from '../i18n';
import type { Lang } from '../types';

interface BarcodeScannerModalProps {
  lang: Lang;
  lastFeedback: { ok: boolean; text: string } | null;
  onScan: (barcode: string) => void;
  onClose: () => void;
}

const SUPPORTED_FORMATS = [
  Html5QrcodeSupportedFormats.CODE_128,
  Html5QrcodeSupportedFormats.EAN_13,
  Html5QrcodeSupportedFormats.EAN_8,
  Html5QrcodeSupportedFormats.UPC_A,
  Html5QrcodeSupportedFormats.UPC_E,
  Html5QrcodeSupportedFormats.CODE_39,
  Html5QrcodeSupportedFormats.QR_CODE,
];

async function convertSvgFileToPngFile(svgFile: File): Promise<File> {
  const svgText = await svgFile.text();
  return new Promise((resolve, reject) => {
    const svgBlob = new Blob([svgText], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(svgBlob);
    const img = new Image();
    img.onload = () => {
      const pad = 24;
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(320, img.width + pad * 2);
      canvas.height = Math.max(140, img.height + pad * 2);
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        URL.revokeObjectURL(url);
        reject(new Error('Canvas unavailable'));
        return;
      }
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, pad, pad);
      URL.revokeObjectURL(url);
      canvas.toBlob((pngBlob) => {
        if (!pngBlob) {
          reject(new Error('Failed to rasterize SVG'));
          return;
        }
        resolve(new File([pngBlob], 'barcode.png', { type: 'image/png' }));
      }, 'image/png');
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Invalid SVG image'));
    };
    img.src = url;
  });
}

export const BarcodeScannerModal: React.FC<BarcodeScannerModalProps> = ({
  lang,
  lastFeedback,
  onScan,
  onClose,
}) => {
  const t = translations[lang];
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const onScanRef = useRef(onScan);
  onScanRef.current = onScan;

  const lastCodeRef = useRef<{ code: string; at: number }>({ code: '', at: 0 });
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [manualCode, setManualCode] = useState('');

  const handleDecoded = (decodedText: string) => {
    const cleaned = decodedText.trim();
    if (!cleaned) return;
    const now = Date.now();
    if (lastCodeRef.current.code === cleaned && now - lastCodeRef.current.at < 1500) {
      return;
    }
    lastCodeRef.current = { code: cleaned, at: now };
    onScanRef.current(cleaned);
  };

  useEffect(() => {
    let mounted = true;
    const readerId = 'gsm-barcode-reader';
    const scanner = new Html5Qrcode(readerId, {
      formatsToSupport: SUPPORTED_FORMATS,
      verbose: false,
    });
    scannerRef.current = scanner;

    const startCamera = async () => {
      try {
        await scanner.start(
          { facingMode: 'environment' },
          { fps: 10, qrbox: { width: 260, height: 140 } },
          (decodedText) => {
            if (mounted) handleDecoded(decodedText);
          },
          () => {
            // Ignore frame decode misses
          }
        );
        if (mounted) {
          setCameraActive(true);
          setCameraError('');
        }
      } catch {
        try {
          const cameras = await Html5Qrcode.getCameras();
          if (!cameras || cameras.length === 0) {
            if (mounted) {
              setCameraError(
                lang === 'ta'
                  ? 'கேமரா கண்டறியப்படவில்லை. பார்கோடு படம் பதிவேற்றவும் அல்லது பார்கோடு எண்ணை உள்ளிடவும்.'
                  : 'No camera detected or permission denied. You can upload a barcode image or enter the barcode below.'
              );
            }
            return;
          }
          await scanner.start(
            cameras[0].id,
            { fps: 10, qrbox: { width: 260, height: 140 } },
            (decodedText) => {
              if (mounted) handleDecoded(decodedText);
            },
            () => {}
          );
          if (mounted) {
            setCameraActive(true);
            setCameraError('');
          }
        } catch (err: unknown) {
          if (mounted) {
            setCameraError(
              err instanceof Error
                ? err.message
                : lang === 'ta'
                  ? 'கேமரா அணுகல் அனுமதிக்கப்படவில்லை.'
                  : 'Camera permission denied or unavailable.'
            );
          }
        }
      }
    };

    startCamera();

    return () => {
      mounted = false;
      const current = scannerRef.current;
      if (current) {
        const stopPromise = current.isScanning ? current.stop() : Promise.resolve();
        stopPromise
          .catch(() => {})
          .finally(() => {
            try {
              current.clear();
            } catch {
              // Ignore clear error
            }
          });
      }
    };
  }, [lang]);

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const rawFile = e.target.files?.[0];
    e.target.value = '';
    if (!rawFile || !scannerRef.current) return;
    setCameraError('');
    try {
      const targetFile =
        rawFile.type === 'image/svg+xml' || rawFile.name.toLowerCase().endsWith('.svg')
          ? await convertSvgFileToPngFile(rawFile)
          : rawFile;

      // Html5Qrcode requires camera stopped before scanFile
      if (scannerRef.current.isScanning) {
        await scannerRef.current.stop();
        setCameraActive(false);
      }
      const decoded = await scannerRef.current.scanFile(targetFile, false);
      onScanRef.current(decoded.trim());
    } catch {
      setCameraError(
        lang === 'ta'
          ? 'படத்தில் பார்கோடு தெளிவாக இல்லை. மீண்டும் முயற்சிக்கவும்.'
          : 'Could not detect a valid barcode in that image.'
      );
    }
  };

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualCode.trim()) return;
    onScanRef.current(manualCode.trim());
    setManualCode('');
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-lg overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-lg bg-emerald-50 text-emerald-700">
              <Camera className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-900">{t.sales.scannerTitle}</h2>
              <p className="text-[11px] text-slate-500">{t.sales.scannerSubtitle}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.common.close}
            className="p-2 rounded-lg text-slate-500 hover:bg-slate-100"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {lastFeedback && (
            <div
              className={`p-3 rounded-lg border text-xs font-medium flex items-center gap-2 ${
                lastFeedback.ok
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-red-50 border-red-200 text-red-700'
              }`}
            >
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{lastFeedback.text}</span>
            </div>
          )}

          {/* Camera Viewport */}
          <div className="rounded-xl overflow-hidden border border-slate-200 bg-slate-950 min-h-[240px] flex flex-col items-center justify-center relative">
            <div id="gsm-barcode-reader" className="w-full" />
            {!cameraActive && !cameraError && (
              <p className="text-xs text-slate-300 py-10">
                {lang === 'ta' ? 'கேமரா தொடங்கப்படுகிறது...' : 'Starting camera scanner...'}
              </p>
            )}
            {cameraError && (
              <div className="p-6 text-center space-y-2">
                <VideoOff className="w-7 h-7 text-slate-400 mx-auto" />
                <p className="text-xs text-slate-200">{cameraError}</p>
              </div>
            )}
          </div>

          {/* Upload Barcode Image + Manual Code Entry */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            <label className="inline-flex items-center justify-center gap-2 px-3.5 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold rounded-lg cursor-pointer">
              <ImageUp className="w-4 h-4 text-emerald-700" />
              <span>{t.sales.scanImageBtn}</span>
              <input
                type="file"
                accept="image/*,.svg"
                onChange={handleImageUpload}
                className="hidden"
              />
            </label>

            <form onSubmit={handleManualSubmit} className="flex gap-1.5">
              <div className="relative flex-1">
                <Keyboard className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={manualCode}
                  onChange={(e) => setManualCode(e.target.value)}
                  placeholder="890100..."
                  className="w-full pl-8 pr-2.5 py-2 text-xs border border-slate-300 rounded-lg font-mono-num"
                />
              </div>
              <button
                type="submit"
                className="px-3 py-2 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold rounded-lg"
              >
                {t.common.add}
              </button>
            </form>
          </div>

          <div className="flex justify-end pt-2 border-t border-slate-200">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg"
            >
              {lang === 'ta' ? 'பில்லுக்குத் திரும்பு' : 'Done · View Bill'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
