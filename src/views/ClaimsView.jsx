import React, { useState } from 'react';
import { 
  Scale, 
  Search, 
  CheckCircle, 
  XCircle, 
  Clock, 
  AlertTriangle, 
  DollarSign, 
  Edit3 
} from 'lucide-react';

export default function ClaimsView({ orders, onEditOrder }) {
  const [filterClaimsOnly, setFilterClaimsOnly] = useState(true);
  const [approvalFilter, setApprovalFilter] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  const claimOrders = orders.filter(o => {
    if (filterClaimsOnly && o.claimed !== 'Yes') return false;
    if (approvalFilter !== 'ALL' && o.claimApproved !== approvalFilter) return false;
    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      const matchPo = o.poNumber?.toLowerCase().includes(q);
      const matchPortal = o.portal?.toLowerCase().includes(q);
      if (!matchPo && !matchPortal) return false;
    }
    return true;
  });

  const totalClaimed = claimOrders.reduce((acc, o) => acc + (Number(o.claimAmount) || 0), 0);
  const totalApproved = claimOrders.reduce((acc, o) => acc + (Number(o.claimApprovedAmount) || 0), 0);
  const totalRejected = claimOrders.reduce((acc, o) => acc + (Number(o.claimRejectedAmount) || 0), 0);
  const pendingAmount = totalClaimed - totalApproved - totalRejected;

  return (
    <div className="space-y-4">
      {/* Header & KPI Summary */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 rounded-2xl bg-white p-4 shadow-xs border border-slate-200">
        <div>
          <h2 className="text-base font-bold text-slate-800">Carrier & Portal Claims Registry</h2>
          <p className="text-xs text-slate-500">
            Dispute tracking for lost-in-transit, damaged returns, and carrier shortages
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="rounded-xl bg-purple-50 border border-purple-200 px-3 py-1.5 text-xs font-bold text-purple-800">
            Claimed: ${totalClaimed.toFixed(2)}
          </div>
          <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-1.5 text-xs font-bold text-emerald-800">
            Approved: ${totalApproved.toFixed(2)}
          </div>
          <div className="rounded-xl bg-red-50 border border-red-200 px-3 py-1.5 text-xs font-bold text-red-800">
            Rejected: ${totalRejected.toFixed(2)}
          </div>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 rounded-2xl bg-white p-4 shadow-xs border border-slate-200">
        <div>
          <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1">
            Claim Status Filter
          </label>
          <select
            value={approvalFilter}
            onChange={(e) => setApprovalFilter(e.target.value)}
            className="w-full rounded-lg border border-slate-200 bg-slate-50 p-2 text-xs font-semibold text-slate-800 focus:border-indigo-500 focus:bg-white focus:outline-none"
          >
            <option value="ALL">All Claim Statuses (Approved, Partial, Pending, Rejected)</option>
            <option value="Yes">Fully Approved</option>
            <option value="Partial">Partially Approved</option>
            <option value="No">Pending Review / Rejected</option>
          </select>
        </div>

        <div>
          <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1">
            Search PO# or Portal
          </label>
          <div className="relative">
            <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search PO number or marketplace..."
              className="w-full rounded-lg border border-slate-200 bg-slate-50 py-2 pl-8 pr-3 text-xs font-semibold text-slate-800 placeholder-slate-400 focus:border-indigo-500 focus:bg-white focus:outline-none"
            />
          </div>
        </div>
      </div>

      {/* Claims Table */}
      <div className="rounded-2xl border border-slate-200 bg-white shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs text-slate-600">
            <thead className="bg-slate-900 text-[11px] font-bold uppercase tracking-wider text-slate-300">
              <tr>
                <th className="py-3.5 px-3">PO Number</th>
                <th className="py-3.5 px-3">Marketplace</th>
                <th className="py-3.5 px-3">Carrier / AWB</th>
                <th className="py-3.5 px-3">Claim Amount</th>
                <th className="py-3.5 px-3">Claim Status</th>
                <th className="py-3.5 px-3">Approved Amt</th>
                <th className="py-3.5 px-3">Rejected Amt</th>
                <th className="py-3.5 px-3">Est. Resolution Date</th>
                <th className="py-3.5 px-3">Proposed Action / Next Step</th>
                <th className="py-3.5 px-3 text-right">Update</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {claimOrders.length === 0 ? (
                <tr>
                  <td colSpan="10" className="py-12 text-center text-slate-400">
                    No claim records found.
                  </td>
                </tr>
              ) : (
                claimOrders.map((order) => {
                  const status = order.claimApproved;
                  return (
                    <tr 
                      key={order.id} 
                      className="hover:bg-slate-50/80 transition-colors cursor-pointer"
                      onClick={() => onEditOrder(order)}
                    >
                      <td className="py-3 px-3 font-mono font-bold text-indigo-600">
                        {order.poNumber}
                        <span className="block text-[10px] text-slate-400 font-sans">{order.sku}</span>
                      </td>

                      <td className="py-3 px-3 font-semibold text-slate-800">
                        {order.portal}
                      </td>

                      <td className="py-3 px-3">
                        <span className="font-semibold text-slate-700 text-[11px] block">{order.carrier}</span>
                        <span className="font-mono text-[10px] text-slate-400 block">{order.forwardTrackingId || 'No AWB'}</span>
                      </td>

                      <td className="py-3 px-3 font-bold text-purple-700 whitespace-nowrap">
                        ${Number(order.claimAmount || 0).toFixed(2)}
                      </td>

                      <td className="py-3 px-3 whitespace-nowrap">
                        <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          status === 'Yes' 
                            ? 'bg-emerald-100 text-emerald-800' 
                            : status === 'Partial'
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-rose-100 text-rose-800'
                        }`}>
                          {status === 'Yes' ? <CheckCircle className="h-3 w-3" /> : <Clock className="h-3 w-3" />}
                          {status === 'Yes' ? 'Approved' : status === 'Partial' ? 'Partial' : 'Pending / Rejected'}
                        </span>
                      </td>

                      <td className="py-3 px-3 font-bold text-emerald-600 whitespace-nowrap">
                        ${Number(order.claimApprovedAmount || 0).toFixed(2)}
                      </td>

                      <td className="py-3 px-3 font-bold text-rose-600 whitespace-nowrap">
                        ${Number(order.claimRejectedAmount || 0).toFixed(2)}
                      </td>

                      <td className="py-3 px-3 text-slate-600 whitespace-nowrap">
                        {order.estClaimResolutionDate || '-'}
                      </td>

                      <td className="py-3 px-3 text-slate-700 text-[11px]">
                        <span className="truncate max-w-[200px] block" title={order.proposedAction}>
                          {order.proposedAction || 'Pending merchant support ticket'}
                        </span>
                      </td>

                      <td className="py-3 px-3 text-right" onClick={(e) => e.stopPropagation()}>
                        <button
                          onClick={() => onEditOrder(order)}
                          className="rounded-lg p-1 text-indigo-600 hover:bg-indigo-50 transition-colors"
                          title="Update Claim Details"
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
