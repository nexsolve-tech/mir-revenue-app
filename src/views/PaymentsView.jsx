import React, { useState } from 'react';
import { 
  CircleDollarSign, 
  Search, 
  CheckCircle2, 
  AlertCircle, 
  FileSpreadsheet, 
  DollarSign, 
  Edit3,
  TrendingUp,
  FileCheck
} from 'lucide-react';

export default function PaymentsView({ orders, onEditOrder, onUpdateOrder }) {
  const [reconciledFilter, setReconciledFilter] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  const filtered = orders.filter(o => {
    if (reconciledFilter === 'RECONCILED' && o.checkedInFbAndRevenue !== 'Yes') return false;
    if (reconciledFilter === 'UNRECONCILED' && o.checkedInFbAndRevenue === 'Yes') return false;
    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      const matchPo = o.poNumber?.toLowerCase().includes(q);
      const matchSo = o.soNumber?.toLowerCase().includes(q);
      const matchCm = o.soCreditMemo?.toLowerCase().includes(q);
      if (!matchPo && !matchSo && !matchCm) return false;
    }
    return true;
  });

  const totalExpected = orders.reduce((acc, o) => acc + (Number(o.expectedPayment) || 0), 0);
  const totalFbDisbursed = orders.reduce((acc, o) => acc + (Number(o.fbAmount) || 0), 0);
  const totalMissing = orders.reduce((acc, o) => acc + (Number(o.missingAmount) || 0), 0);

  const toggleReconciliation = (order) => {
    const nextStatus = order.checkedInFbAndRevenue === 'Yes' ? 'No' : 'Yes';
    onUpdateOrder(order.id, { checkedInFbAndRevenue: nextStatus });
  };

  return (
    <div className="space-y-4">
      {/* Header & KPI Summary */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 rounded-2xl bg-white p-4 shadow-xs border border-slate-200">
        <div>
          <h2 className="text-base font-bold text-slate-800">Marketplace Payment Reconciliation</h2>
          <p className="text-xs text-slate-500">
            Reconcile expected portal payout against Fulfilled/Disbursed (FB) amount and Credit Memos
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="rounded-xl bg-slate-100 border border-slate-200 px-3 py-1.5 text-xs font-bold text-slate-700">
            Expected: ${totalExpected.toLocaleString(undefined, { minimumFractionDigits: 2 })}
          </div>
          <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-1.5 text-xs font-bold text-emerald-800">
            FB Disbursed: ${totalFbDisbursed.toLocaleString(undefined, { minimumFractionDigits: 2 })}
          </div>
          <div className="rounded-xl bg-red-50 border border-red-200 px-3 py-1.5 text-xs font-bold text-red-800">
            Total Missing: ${totalMissing.toLocaleString(undefined, { minimumFractionDigits: 2 })}
          </div>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 rounded-2xl bg-white p-4 shadow-xs border border-slate-200">
        <div>
          <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1">
            Reconciliation Status
          </label>
          <select
            value={reconciledFilter}
            onChange={(e) => setReconciledFilter(e.target.value)}
            className="w-full rounded-lg border border-slate-200 bg-slate-50 p-2 text-xs font-semibold text-slate-800 focus:border-indigo-500 focus:bg-white focus:outline-none"
          >
            <option value="ALL">All Orders (Reconciled & Pending)</option>
            <option value="UNRECONCILED">Pending / Missing Reconciliation</option>
            <option value="RECONCILED">Checked in FB & Revenue Sheet (Matched)</option>
          </select>
        </div>

        <div>
          <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1">
            Search PO#, SO#, or Credit Memo
          </label>
          <div className="relative">
            <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search PO#, SO#, or CM#..."
              className="w-full rounded-lg border border-slate-200 bg-slate-50 py-2 pl-8 pr-3 text-xs font-semibold text-slate-800 placeholder-slate-400 focus:border-indigo-500 focus:bg-white focus:outline-none"
            />
          </div>
        </div>
      </div>

      {/* Reconciliation Table */}
      <div className="rounded-2xl border border-slate-200 bg-white shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs text-slate-600">
            <thead className="bg-slate-900 text-[11px] font-bold uppercase tracking-wider text-slate-300">
              <tr>
                <th className="py-3.5 px-3">PO Number</th>
                <th className="py-3.5 px-3">SO Number</th>
                <th className="py-3.5 px-3">Marketplace</th>
                <th className="py-3.5 px-3">Order Value</th>
                <th className="py-3.5 px-3">Expected Pmt</th>
                <th className="py-3.5 px-3">FB Amount</th>
                <th className="py-3.5 px-3">SO# Credit Memo</th>
                <th className="py-3.5 px-3">Missing Amount</th>
                <th className="py-3.5 px-3 text-center">Checked in FB & Rev</th>
                <th className="py-3.5 px-3 text-right">Edit</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan="10" className="py-12 text-center text-slate-400">
                    No payment records match the filter.
                  </td>
                </tr>
              ) : (
                filtered.map((order) => {
                  const isChecked = order.checkedInFbAndRevenue === 'Yes';
                  const hasMissing = Number(order.missingAmount || 0) > 0;

                  return (
                    <tr 
                      key={order.id} 
                      className="hover:bg-slate-50/80 transition-colors cursor-pointer"
                      onClick={() => onEditOrder(order)}
                    >
                      <td className="py-3 px-3 font-mono font-bold text-indigo-600">
                        {order.poNumber}
                      </td>

                      <td className="py-3 px-3 font-mono text-slate-600">
                        {order.soNumber || '-'}
                      </td>

                      <td className="py-3 px-3 font-semibold text-slate-800">
                        {order.portal}
                      </td>

                      <td className="py-3 px-3 font-medium text-slate-800 whitespace-nowrap">
                        ${Number(order.orderValue || 0).toFixed(2)}
                      </td>

                      <td className="py-3 px-3 font-semibold text-slate-800 whitespace-nowrap">
                        ${Number(order.expectedPayment || 0).toFixed(2)}
                      </td>

                      <td className="py-3 px-3 font-bold text-emerald-700 whitespace-nowrap">
                        ${Number(order.fbAmount || 0).toFixed(2)}
                      </td>

                      <td className="py-3 px-3 font-mono text-slate-600">
                        {order.soCreditMemo ? (
                          <span className="bg-slate-100 px-1.5 py-0.5 rounded text-[11px] font-bold text-slate-700">
                            {order.soCreditMemo}
                          </span>
                        ) : '-'}
                      </td>

                      <td className="py-3 px-3 whitespace-nowrap">
                        <span className={`font-bold ${hasMissing ? 'text-red-600' : 'text-slate-400'}`}>
                          ${Number(order.missingAmount || 0).toFixed(2)}
                        </span>
                      </td>

                      <td className="py-3 px-3 text-center" onClick={(e) => e.stopPropagation()}>
                        <button
                          onClick={() => toggleReconciliation(order)}
                          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold transition-all ${
                            isChecked
                              ? 'bg-emerald-100 text-emerald-800 hover:bg-emerald-200'
                              : 'bg-slate-100 text-slate-500 hover:bg-slate-200'
                          }`}
                          title="Click to toggle reconciled status"
                        >
                          <CheckCircle2 className={`h-3 w-3 ${isChecked ? 'text-emerald-600' : 'text-slate-400'}`} />
                          <span>{isChecked ? 'Reconciled' : 'Pending'}</span>
                        </button>
                      </td>

                      <td className="py-3 px-3 text-right" onClick={(e) => e.stopPropagation()}>
                        <button
                          onClick={() => onEditOrder(order)}
                          className="rounded-lg p-1 text-indigo-600 hover:bg-indigo-50 transition-colors"
                          title="Edit Payment Details"
                        >
                          <Edit3 className="h-4 w-4" />
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
