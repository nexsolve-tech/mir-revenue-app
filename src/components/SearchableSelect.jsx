import React, { useState, useRef, useEffect } from 'react';
import { ChevronDown, Search, X, Check, Plus } from 'lucide-react';

export default function SearchableSelect({
  options = [],
  value,
  onChange,
  multiple = false,
  allowAll = true,
  allowCustom = false,
  disabled = false,
  compact = false,
  allLabel = 'All Options',
  label
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [popoverStyle, setPopoverStyle] = useState(null);
  const wrapperRef = useRef(null);
  const popoverRef = useRef(null);

  useEffect(() => {
    function handleClickOutside(event) {
      const inWrapper = wrapperRef.current && wrapperRef.current.contains(event.target);
      const inPopover = popoverRef.current && popoverRef.current.contains(event.target);
      if (!inWrapper && !inPopover) {
        setIsOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    if (!isOpen || !wrapperRef.current) return;
    const updatePosition = () => {
      const triggerEl = wrapperRef.current.querySelector('button');
      if (!triggerEl) return;
      const rect = triggerEl.getBoundingClientRect();
      const spaceBelow = window.innerHeight - rect.bottom;
      const openUpward = spaceBelow < 240 && rect.top > 240;
      setPopoverStyle({
        position: 'fixed',
        left: Math.min(rect.left, window.innerWidth - Math.max(rect.width, 230) - 8),
        width: Math.max(rect.width, 220),
        top: openUpward ? undefined : rect.bottom + 4,
        bottom: openUpward ? window.innerHeight - rect.top + 4 : undefined,
        zIndex: 100
      });
    };
    updatePosition();
    window.addEventListener('scroll', updatePosition, true);
    window.addEventListener('resize', updatePosition);
    return () => {
      window.removeEventListener('scroll', updatePosition, true);
      window.removeEventListener('resize', updatePosition);
    };
  }, [isOpen]);

  const norm = (v) => String(v ?? '').trim().toLowerCase();

  const normalizedOptions = [];
  const seenOptionKeys = new Set();
  options.forEach(opt => {
    const obj =
      typeof opt === 'string'
        ? { value: opt, label: opt }
        : { value: opt.value ?? opt.name ?? opt.id, label: opt.label ?? opt.name ?? String(opt.id) };
    const key = norm(obj.value);
    if (!key && obj.value !== 0) return;
    if (seenOptionKeys.has(key)) return;
    seenOptionKeys.add(key);
    normalizedOptions.push(obj);
  });

  const filteredOptions = normalizedOptions.filter(opt =>
    opt.label.toLowerCase().includes(search.toLowerCase())
  );

  const selectedArray = multiple
    ? Array.isArray(value)
      ? value
      : value && value !== 'ALL'
      ? [value]
      : []
    : [];

  const isAllSelected = multiple
    ? selectedArray.length === 0
    : value === 'ALL' || value === '' || value === null || value === undefined;

  const getDisplayText = () => {
    if (isAllSelected) return allLabel;
    if (multiple) {
      if (selectedArray.length === 1) {
        const targetKey = norm(selectedArray[0]);
        const match = normalizedOptions.find(o => norm(o.value) === targetKey);
        return match ? match.label : selectedArray[0];
      }
      return `${selectedArray.length} selected`;
    }
    const targetKey = norm(value);
    const match = normalizedOptions.find(o => norm(o.value) === targetKey);
    return match ? match.label : value;
  };

  const handleToggleOption = (optVal) => {
    if (!multiple) {
      onChange(optVal);
      setIsOpen(false);
      setSearch('');
      return;
    }

    const optKey = norm(optVal);
    const exists = selectedArray.some(v => norm(v) === optKey);
    const next = exists
      ? selectedArray.filter(v => norm(v) !== optKey)
      : [...selectedArray, optVal];
    onChange(next);
  };

  const handleSelectAllFiltered = () => {
    if (!multiple) return;
    const seen = new Set(selectedArray.map(norm));
    const merged = [...selectedArray];
    filteredOptions.forEach(o => {
      const k = norm(o.value);
      if (!seen.has(k)) {
        seen.add(k);
        merged.push(o.value);
      }
    });
    onChange(merged);
  };

  const handleClear = (e) => {
    if (e) e.stopPropagation();
    onChange(multiple ? [] : allowAll ? 'ALL' : '');
    setSearch('');
    if (!multiple) setIsOpen(false);
  };

  const showCustomAdd =
    allowCustom &&
    !multiple &&
    search.trim() !== '' &&
    !normalizedOptions.some(o => o.value.toLowerCase() === search.trim().toLowerCase());

  return (
    <div className="relative w-full" ref={wrapperRef}>
      {label && (
        <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1">
          {label}
        </label>
      )}

      {/* Trigger */}
      <button
        type="button"
        disabled={disabled}
        onClick={() => !disabled && setIsOpen(!isOpen)}
        className={`flex w-full items-center justify-between rounded-lg border text-left text-xs transition-all focus:outline-none ${
          compact ? 'px-2.5 py-1.5 font-medium' : 'px-3 py-2 font-semibold'
        } ${
          disabled
            ? 'border-slate-200 bg-slate-100 text-slate-500 cursor-not-allowed'
            : !isAllSelected && (multiple || allowAll)
            ? 'border-indigo-300 bg-indigo-50/50 text-indigo-800'
            : isAllSelected && !allowAll && !multiple
            ? 'border-slate-200 bg-white text-slate-400 hover:border-slate-300'
            : 'border-slate-200 bg-white text-slate-800 hover:border-slate-300'
        }`}
      >
        <span className="truncate">{getDisplayText()}</span>
        <div className="flex items-center gap-1 shrink-0 ml-1">
          {!disabled && !isAllSelected && (multiple || allowAll) && (
            <span
              role="button"
              tabIndex={0}
              onClick={handleClear}
              onKeyDown={(e) => e.key === 'Enter' && handleClear(e)}
              className="rounded p-0.5 text-indigo-500 hover:bg-indigo-100 hover:text-indigo-700"
              title="Clear selection"
            >
              <X className="h-3 w-3" />
            </span>
          )}
          <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
        </div>
      </button>

      {/* Dropdown Popover (Fixed positioning so it never clips inside drawers/tables) */}
      {isOpen && !disabled && (
        <div
          ref={popoverRef}
          style={popoverStyle || { position: 'fixed', zIndex: 100 }}
          className="rounded-xl border border-slate-200 bg-white p-2 shadow-2xl"
        >
          {/* Search Input */}
          <div className="relative mb-1.5">
            <Search className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              autoFocus
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && showCustomAdd) {
                  e.preventDefault();
                  handleToggleOption(search.trim());
                }
              }}
              placeholder={allowCustom ? 'Search or type new...' : 'Search...'}
              className="w-full rounded-lg border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-7 text-xs font-medium text-slate-800 placeholder-slate-400 focus:border-indigo-500 focus:bg-white focus:outline-none"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
              >
                <X className="h-3 w-3" />
              </button>
            )}
          </div>

          {/* Multi-select Quick Actions */}
          {multiple && (
            <div className="flex items-center justify-between px-1.5 pb-1.5 mb-1 border-b border-slate-100 text-[11px]">
              <button
                type="button"
                onClick={() => onChange([])}
                className={`font-semibold ${isAllSelected ? 'text-indigo-700' : 'text-slate-500 hover:text-slate-800'}`}
              >
                {allLabel}
              </button>
              {filteredOptions.length > 0 && (
                <button
                  type="button"
                  onClick={handleSelectAllFiltered}
                  className="font-semibold text-indigo-600 hover:text-indigo-800"
                >
                  Select All ({filteredOptions.length})
                </button>
              )}
            </div>
          )}

          {/* Options List */}
          <div className="max-h-52 overflow-y-auto space-y-0.5">
            {!multiple && allowAll && (
              <button
                type="button"
                onClick={() => handleClear()}
                className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-xs text-left font-medium transition-colors ${
                  isAllSelected ? 'bg-indigo-50 text-indigo-700 font-bold' : 'text-slate-700 hover:bg-slate-100'
                }`}
              >
                <span>{allLabel}</span>
                {isAllSelected && <Check className="h-3.5 w-3.5 text-indigo-600" />}
              </button>
            )}

            {showCustomAdd && (
              <button
                type="button"
                onClick={() => handleToggleOption(search.trim())}
                className="flex w-full items-center gap-1.5 rounded-lg bg-indigo-50 px-2.5 py-1.5 text-xs text-left font-semibold text-indigo-700 hover:bg-indigo-100"
              >
                <Plus className="h-3.5 w-3.5 shrink-0" />
                <span>Use "{search.trim()}"</span>
              </button>
            )}

            {filteredOptions.length === 0 && !showCustomAdd ? (
              <div className="py-3 text-center text-[11px] text-slate-400">
                No matching values.
              </div>
            ) : (
              filteredOptions.map((opt, i) => {
                const optKey = norm(opt.value);
                const isSelected = multiple
                  ? selectedArray.some(v => norm(v) === optKey)
                  : norm(value) === optKey;

                return (
                  <button
                    key={`${opt.value}-${i}`}
                    type="button"
                    onClick={() => handleToggleOption(opt.value)}
                    className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs text-left transition-colors ${
                      isSelected
                        ? 'bg-indigo-50 text-indigo-700 font-semibold'
                        : 'text-slate-700 hover:bg-slate-100 font-medium'
                    }`}
                  >
                    {multiple && (
                      <span
                        className={`flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded border ${
                          isSelected
                            ? 'border-indigo-600 bg-indigo-600 text-white'
                            : 'border-slate-300 bg-white'
                        }`}
                      >
                        {isSelected && <Check className="h-2.5 w-2.5" />}
                      </span>
                    )}
                    <span className="truncate flex-1" title={opt.label}>
                      {opt.label}
                    </span>
                    {!multiple && isSelected && <Check className="h-3.5 w-3.5 text-indigo-600 shrink-0" />}
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
