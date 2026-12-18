import React from 'react';
import { Layers, Clock } from 'lucide-react';

export default function UpcomingModuleView({ moduleInfo, onBackToOrders }) {
  return (
    <div className="mx-auto max-w-2xl rounded-2xl border border-slate-200 bg-white p-8 text-center space-y-4 mt-8">
      <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
        <Clock className="h-6 w-6" />
      </div>
      <div className="space-y-1.5">
        <span className="inline-block rounded-full bg-slate-100 px-3 py-0.5 text-[11px] font-semibold text-slate-600">
          {moduleInfo?.group || 'Upcoming Step'}
        </span>
        <h2 className="text-lg font-bold text-slate-900">{moduleInfo?.label || 'Module'}</h2>
        <p className="text-xs text-slate-500 max-w-md mx-auto leading-relaxed">
          This module is scheduled in the step-by-step rollout. No calculation formulas or assumed columns have been added yet—share the exact fields and rules when you are ready to build this step.
        </p>
      </div>
      <div className="pt-2">
        <button
          type="button"
          onClick={onBackToOrders}
          className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
        >
          <Layers className="h-3.5 w-3.5" />
          <span>Go to Order Booking</span>
        </button>
      </div>
    </div>
  );
}
