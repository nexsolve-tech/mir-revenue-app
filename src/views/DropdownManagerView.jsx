import React, { useState, useMemo } from 'react';
import { ListChecks, Plus, Edit2, Trash2, Check, X, Search } from 'lucide-react';
import { getEffectivePermissions } from '../utils/permissions';
import SearchableSelect from '../components/SearchableSelect';
import TableScrollContainer from '../components/TableScrollContainer';
import { eqIgnoreCase } from '../utils/filterMatch';

export default function DropdownManagerView({
  dropdowns,
  onSaveDropdowns,
  portalSettings = {},
  onSavePortalSettings,
  currentUser,
  roles
}) {
  const perms = getEffectivePermissions(currentUser, roles, 'dropdown_manager');
  const dropdownKeys = Object.keys(dropdowns || {});
  const [selectedKey, setSelectedKey] = useState(dropdownKeys[0] || 'portalName');
  const [fieldSearch, setFieldSearch] = useState('');
  const [valueSearch, setValueSearch] = useState('');
  const [newOptionValue, setNewOptionValue] = useState('');
  const [newDropdownName, setNewDropdownName] = useState('');
  const [editingIdx, setEditingIdx] = useState(null);
  const [editingText, setEditingText] = useState('');

  const filteredFields = useMemo(() => {
    const entries = Object.entries(dropdowns || {});
    if (!fieldSearch.trim()) return entries;
    const q = fieldSearch.toLowerCase();
    return entries.filter(([, obj]) => (obj?.label || '').toLowerCase().includes(q));
  }, [dropdowns, fieldSearch]);

  const activeField = dropdowns?.[selectedKey] || {
    key: selectedKey,
    label: selectedKey,
    options: []
  };

  const filteredOptions = useMemo(() => {
    const list = activeField.options || [];
    if (!valueSearch.trim()) return list.map((opt, idx) => ({ opt, idx }));
    const q = valueSearch.trim().toLowerCase();
    return list
      .map((opt, idx) => ({ opt, idx }))
      .filter(item => String(item.opt || '').toLowerCase().includes(q));
  }, [activeField.options, valueSearch]);

  const getPortalRule = (portalName) => {
    if (portalSettings?.[portalName]) return portalSettings[portalName];
    const match = Object.entries(portalSettings || {}).find(([k]) => eqIgnoreCase(k, portalName));
    return match ? match[1] : {};
  };

  const handleAddOption = (e) => {
    e.preventDefault();
    if (!perms.create) return;
    const raw = newOptionValue.trim();
    if (!raw) return;

    const existing = activeField.options || [];
    if (existing.some(o => eqIgnoreCase(o, raw))) {
      alert(`"${raw}" already exists in ${activeField.label} (case-insensitive match).`);
      return;
    }

    onSaveDropdowns({
      ...dropdowns,
      [selectedKey]: {
        ...activeField,
        options: [...existing, raw]
      }
    });
    setNewOptionValue('');
  };

  const handleSaveEdit = () => {
    if (!perms.update || editingIdx === null) return;
    const trimmed = editingText.trim();
    if (!trimmed) return;

    const existing = activeField.options || [];
    if (existing.some((o, idx) => idx !== editingIdx && eqIgnoreCase(o, trimmed))) {
      alert(`"${trimmed}" already exists in ${activeField.label} (case-insensitive match).`);
      return;
    }

    const oldName = existing[editingIdx];
    const nextOpts = [...existing];
    nextOpts[editingIdx] = trimmed;

    onSaveDropdowns({
      ...dropdowns,
      [selectedKey]: {
        ...activeField,
        options: nextOpts
      }
    });

    if (selectedKey === 'portalName' && onSavePortalSettings && oldName && oldName !== trimmed) {
      const currRule = getPortalRule(oldName);
      if (currRule && Object.keys(currRule).length > 0) {
        const nextSettings = { ...portalSettings, [trimmed]: currRule };
        if (nextSettings[oldName]) delete nextSettings[oldName];
        onSavePortalSettings(nextSettings);
      }
    }

    setEditingIdx(null);
    setEditingText('');
  };

  const handleDeleteOption = (idx) => {
    if (!perms.delete) return;
    const nextOpts = (activeField.options || []).filter((_, i) => i !== idx);
    onSaveDropdowns({
      ...dropdowns,
      [selectedKey]: {
        ...activeField,
        options: nextOpts
      }
    });
  };

  const handleCreateDropdown = (e) => {
    e.preventDefault();
    if (!perms.create || !newDropdownName.trim()) return;
    const label = newDropdownName.trim();
    const key = label
      .replace(/[^a-zA-Z0-9 ]/g, ' ')
      .trim()
      .split(/\s+/)
      .map((w, i) => (i === 0 ? w.toLowerCase() : w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()))
      .join('');

    if (!key || dropdowns[key]) return;

    onSaveDropdowns({
      ...dropdowns,
      [key]: { key, label, options: [] }
    });
    setSelectedKey(key);
    setNewDropdownName('');
  };

  const isPortalMaster = selectedKey === 'portalName';

  return (
    <div className="grid grid-cols-1 lg:grid-cols-4 gap-5">
      {/* Left: Flat List of All Shared Dropdowns */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3 h-fit">
        <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
          <div className="flex items-center gap-2">
            <ListChecks className="h-4 w-4 text-indigo-600" />
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600">
              All Dropdowns
            </h3>
          </div>
          <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
            {dropdownKeys.length}
          </span>
        </div>

        {/* Search Dropdown List */}
        <div className="relative">
          <Search className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={fieldSearch}
            onChange={(e) => setFieldSearch(e.target.value)}
            placeholder="Search dropdowns..."
            className="w-full rounded-lg border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-3 text-xs focus:border-indigo-500 focus:bg-white focus:outline-none"
          />
        </div>

        <div className="space-y-1 max-h-[380px] overflow-y-auto">
          {filteredFields.map(([key, obj]) => {
            const isSelected = selectedKey === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => {
                  setSelectedKey(key);
                  setEditingIdx(null);
                  setValueSearch('');
                }}
                className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-xs font-medium transition-colors ${
                  isSelected
                    ? 'bg-indigo-50 text-indigo-700 font-semibold'
                    : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                <span className="truncate">{obj.label}</span>
                <span className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                  isSelected ? 'bg-indigo-100 text-indigo-700' : 'bg-slate-100 text-slate-500'
                }`}>
                  {(obj.options || []).length}
                </span>
              </button>
            );
          })}
        </div>

        {/* Add New Dropdown List */}
        {perms.create && (
          <form onSubmit={handleCreateDropdown} className="pt-2 border-t border-slate-100 space-y-2">
            <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Create New Dropdown List
            </label>
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                value={newDropdownName}
                onChange={(e) => setNewDropdownName(e.target.value)}
                placeholder="e.g. Claim Status"
                className="flex-1 min-w-0 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs focus:border-indigo-500 focus:bg-white focus:outline-none"
              />
              <button
                type="submit"
                className="rounded-lg bg-slate-900 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 shrink-0"
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
            </div>
          </form>
        )}
      </div>

      {/* Right: Values Table for Selected Dropdown */}
      <div className="lg:col-span-3 rounded-xl border border-slate-200 bg-white overflow-hidden h-fit">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-4 bg-slate-50/60">
          <div>
            <h2 className="text-sm font-bold text-slate-900">{activeField.label}</h2>
            <p className="text-xs text-slate-500">
              {isPortalMaster
                ? 'Configure Portal Name, Late Penalty (Yes/No), Penalty %, Effective Date & Platform Processing Fee ($) across all modules'
                : `Shared case-insensitive values for ${activeField.label}`} • {(activeField.options || []).length} values
            </p>
          </div>

          <div className="relative w-full sm:w-60">
            <Search className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={valueSearch}
              onChange={(e) => setValueSearch(e.target.value)}
              placeholder={`Search ${activeField.label}...`}
              className="w-full rounded-lg border border-slate-200 bg-white py-1.5 pl-8 pr-3 text-xs focus:border-indigo-500 focus:outline-none"
            />
          </div>
        </div>

        <div className="p-5 space-y-4">
          {/* Add Value Form */}
          {perms.create ? (
            <form onSubmit={handleAddOption} className="flex items-center gap-2">
              <input
                type="text"
                value={newOptionValue}
                onChange={(e) => setNewOptionValue(e.target.value)}
                placeholder={`Add new value to ${activeField.label}...`}
                className="flex-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs focus:border-indigo-500 focus:bg-white focus:outline-none"
              />
              <button
                type="submit"
                className="flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Add Value</span>
              </button>
            </form>
          ) : (
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-500">
              Read-only mode. Ask Admin for Create/Update permission in Dropdown Master to modify values.
            </div>
          )}

          {/* Structured Table with Explicit Column Headers */}
          <div className="rounded-xl border border-slate-200 overflow-hidden">
            <TableScrollContainer>
              <table className="w-full text-left text-xs whitespace-nowrap">
                <thead className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="py-2.5 px-3 w-12">Sr.</th>
                    <th className="py-2.5 px-3">
                      {isPortalMaster ? 'Portal Name' : `${activeField.label} Value`}
                    </th>
                    {isPortalMaster && (
                      <>
                        <th className="py-2.5 px-3 min-w-[125px]">Penalty</th>
                        <th className="py-2.5 px-3 min-w-[125px]">Penalty %</th>
                        <th className="py-2.5 px-3 min-w-[165px]">Penalty Effective Date</th>
                        <th className="py-2.5 px-3 min-w-[175px]">Platform Processing Fee ($)</th>
                      </>
                    )}
                    <th className="py-2.5 px-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredOptions.length === 0 ? (
                    <tr>
                      <td colSpan={isPortalMaster ? 7 : 3} className="py-10 text-center text-xs text-slate-400">
                        No values found for {activeField.label}.
                      </td>
                    </tr>
                  ) : (
                    filteredOptions.map(({ opt, idx }) => {
                      const isEditing = editingIdx === idx;
                      const rule = isPortalMaster ? getPortalRule(opt) : {};
                      const isPenaltyYes = Boolean(rule.penaltyApplicable);

                      return (
                        <tr key={`${opt}-${idx}`} className="hover:bg-slate-50/80 transition-colors">
                          <td className="py-2.5 px-3 font-mono text-slate-400">{idx + 1}</td>

                          <td className="py-2.5 px-3">
                            {isEditing ? (
                              <div className="flex items-center gap-1.5 min-w-[200px]">
                                <input
                                  type="text"
                                  autoFocus
                                  value={editingText}
                                  onChange={(e) => setEditingText(e.target.value)}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                      e.preventDefault();
                                      handleSaveEdit();
                                    }
                                    if (e.key === 'Escape') {
                                      setEditingIdx(null);
                                    }
                                  }}
                                  className="flex-1 rounded-md border border-indigo-400 px-2.5 py-1 text-xs focus:outline-none"
                                />
                                <button
                                  type="button"
                                  onClick={handleSaveEdit}
                                  className="rounded-md bg-emerald-50 p-1 text-emerald-700 hover:bg-emerald-100"
                                  title="Save"
                                >
                                  <Check className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingIdx(null)}
                                  className="rounded-md bg-slate-100 p-1 text-slate-500 hover:bg-slate-200"
                                  title="Cancel"
                                >
                                  <X className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            ) : (
                              <span className="font-semibold text-slate-800">{opt}</span>
                            )}
                          </td>

                          {isPortalMaster && (
                            <>
                              <td className="py-2 px-3 w-[125px]">
                                <SearchableSelect
                                  compact
                                  disabled={!perms.update || !onSavePortalSettings}
                                  multiple={false}
                                  allowAll={false}
                                  options={['Yes', 'No']}
                                  value={isPenaltyYes ? 'Yes' : 'No'}
                                  onChange={(val) => {
                                    if (!onSavePortalSettings) return;
                                    const nextFlag = val === 'Yes';
                                    onSavePortalSettings({
                                      ...portalSettings,
                                      [opt]: {
                                        ...rule,
                                        penaltyApplicable: nextFlag,
                                        penaltyPercent: nextFlag ? (Number(rule.penaltyPercent) || 10) : 0,
                                        penaltyEffectiveDate: nextFlag ? (rule.penaltyEffectiveDate || '') : ''
                                      }
                                    });
                                  }}
                                />
                              </td>

                              <td className="py-2 px-3">
                                {isPenaltyYes ? (
                                  <div className="inline-flex items-center rounded-lg border border-rose-200 bg-rose-50/40 px-2 py-1">
                                    <input
                                      type="number"
                                      min="0"
                                      max="100"
                                      step="0.5"
                                      disabled={!perms.update || !onSavePortalSettings}
                                      value={rule.penaltyPercent ?? 0}
                                      onChange={(e) => {
                                        const val = e.target.value === '' ? 0 : Number(e.target.value);
                                        onSavePortalSettings({
                                          ...portalSettings,
                                          [opt]: {
                                            ...rule,
                                            penaltyApplicable: true,
                                            penaltyPercent: val
                                          }
                                        });
                                      }}
                                      className="w-14 bg-transparent text-right text-xs font-semibold text-rose-700 focus:outline-none disabled:text-slate-500"
                                    />
                                    <span className="text-[11px] font-semibold text-rose-600 ml-1">%</span>
                                  </div>
                                ) : (
                                  <span className="text-slate-400">—</span>
                                )}
                              </td>

                              <td className="py-2 px-3">
                                {isPenaltyYes ? (
                                  <input
                                    type="date"
                                    disabled={!perms.update || !onSavePortalSettings}
                                    value={rule.penaltyEffectiveDate || ''}
                                    onChange={(e) => {
                                      onSavePortalSettings({
                                        ...portalSettings,
                                        [opt]: {
                                          ...rule,
                                          penaltyApplicable: true,
                                          penaltyEffectiveDate: e.target.value
                                        }
                                      });
                                    }}
                                    className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs text-slate-800 focus:border-indigo-500 focus:outline-none disabled:bg-slate-100"
                                    title="Effective from PO Date (leave blank for all dates)"
                                  />
                                ) : (
                                  <span className="text-slate-400">—</span>
                                )}
                              </td>

                              <td className="py-2 px-3">
                                <div className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 focus-within:border-indigo-500 focus-within:bg-white">
                                  <span className="text-[11px] font-semibold text-slate-500 mr-1">$</span>
                                  <input
                                    type="number"
                                    min="0"
                                    step="0.01"
                                    disabled={!perms.update || !onSavePortalSettings}
                                    value={rule.platformProcessingFee ?? 0}
                                    onChange={(e) => {
                                      const val = e.target.value === '' ? 0 : Number(e.target.value);
                                      onSavePortalSettings({
                                        ...portalSettings,
                                        [opt]: {
                                          ...rule,
                                          platformProcessingFee: Number.isFinite(val) ? val : 0
                                        }
                                      });
                                    }}
                                    className="w-20 bg-transparent text-right font-mono text-xs font-semibold text-slate-800 focus:outline-none disabled:text-slate-500"
                                    title="Subtracted from Order Value to compute Expected Payment"
                                  />
                                </div>
                              </td>
                            </>
                          )}

                          <td className="py-2.5 px-3 text-right">
                            {!isEditing && (
                              <div className="inline-flex items-center gap-1">
                                {perms.update && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingIdx(idx);
                                      setEditingText(opt);
                                    }}
                                    className="rounded-lg p-1.5 text-slate-400 hover:bg-indigo-50 hover:text-indigo-700"
                                    title="Edit value"
                                  >
                                    <Edit2 className="h-3.5 w-3.5" />
                                  </button>
                                )}
                                {perms.delete && (
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteOption(idx)}
                                    className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-700"
                                    title="Delete value"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                )}
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </TableScrollContainer>
          </div>
        </div>
      </div>
    </div>
  );
}
