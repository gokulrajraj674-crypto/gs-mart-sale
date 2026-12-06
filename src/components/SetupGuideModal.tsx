import React from 'react';
import { BookOpen, Database, Server, Shield, X } from 'lucide-react';
import type { Lang } from '../types';

interface SetupGuideModalProps {
  open: boolean;
  lang: Lang;
  onClose: () => void;
}

export const SetupGuideModal: React.FC<SetupGuideModalProps> = ({ open, lang, onClose }) => {
  if (!open) return null;

  const isTa = lang === 'ta';

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-2xl max-h-[88vh] flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <div className="flex items-center gap-2.5">
            <BookOpen className="w-5 h-5 text-emerald-700" />
            <h2 className="text-lg font-bold text-slate-900">
              {isTa ? 'நிறுவல் & வெளியீட்டு வழிகாட்டி (Setup & Deployment)' : 'Setup & Deployment Guide'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-500 hover:text-slate-800 hover:bg-slate-100"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto space-y-6 text-sm text-slate-700">
          <section className="space-y-2">
            <div className="flex items-center gap-2 font-semibold text-slate-900">
              <Server className="w-4 h-4 text-emerald-700" />
              <h3>{isTa ? '1. உள்ளூர் கணினியில் இயக்குவது எப்படி (Local Development)' : '1. Local Development Setup'}</h3>
            </div>
            <p className="text-slate-600">
              {isTa
                ? 'Node.js 22+ நிறுவப்பட்டிருக்க வேண்டும். முனையத்தில் (Terminal) கீழ்க்கண்ட கட்டளைகளை இயக்கவும்:'
                : 'Requires Node.js 22+. Run the following commands in your project root:'}
            </p>
            <pre className="p-3.5 rounded-lg bg-slate-900 text-slate-100 text-xs font-mono overflow-x-auto leading-relaxed">
{`npm install
npm run dev
# Opens Express + Vite full-stack server on http://localhost:3000`}
            </pre>
          </section>

          <section className="space-y-2">
            <div className="flex items-center gap-2 font-semibold text-slate-900">
              <Database className="w-4 h-4 text-emerald-700" />
              <h3>{isTa ? '2. தரவுத்தளம் & காப்பு நகல் (SQLite Persistence)' : '2. Database & Backup'}</h3>
            </div>
            <p className="text-slate-600 leading-relaxed">
              {isTa
                ? 'அனைத்து பொருட்கள், விற்பனை பில்கள், கொள்முதல் மற்றும் பயனர் கணக்குகள் ./data/gsm_mart.db என்ற SQLite கோப்பில் WAL முறையில் சேமிக்கப்படுகின்றன. DB_PATH சூழல் மாறி மூலம் வேறு இடத்திலும் சேமிக்கலாம்.'
                : 'All products, GST sales invoices, purchases, stock movements, and user accounts are stored relationally in SQLite (./data/gsm_mart.db) with WAL mode and strict foreign keys. Set DB_PATH in environment variables to point to a persistent volume.'}
            </p>
          </section>

          <section className="space-y-2">
            <div className="flex items-center gap-2 font-semibold text-slate-900">
              <Shield className="w-4 h-4 text-emerald-700" />
              <h3>{isTa ? '3. தயாரிப்பு வெளியீடு (Production Build & Deploy)' : '3. Production Build & Deployment'}</h3>
            </div>
            <pre className="p-3.5 rounded-lg bg-slate-900 text-slate-100 text-xs font-mono overflow-x-auto leading-relaxed">
{`# Build frontend assets into dist/
npm run build

# Start production Express server on port 3000
NODE_ENV=production npm start`}
            </pre>
            <p className="text-xs text-slate-500">
              {isTa
                ? 'குறிப்பு: Cloud Run அல்லது VPS-ல் வெளியிடுவதற்கு முன்பு, ADMIN_PASSCODE சூழல் மாறியை அமைக்கவும் அல்லது முதல் முறை உள்நுழைவில் நிர்வாகி கடவுச்சொல்லை உருவாக்கவும்.'
                : 'Note: Before deploying to Cloud Run or a VPS, either claim the initial administrator password on first run or configure ADMIN_PASSCODE in your environment Secrets.'}
            </p>
          </section>
        </div>

        <div className="px-6 py-3.5 border-t border-slate-200 bg-slate-50 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-semibold rounded-lg"
          >
            {isTa ? 'புரிந்தது' : 'Got It'}
          </button>
        </div>
      </div>
    </div>
  );
};
