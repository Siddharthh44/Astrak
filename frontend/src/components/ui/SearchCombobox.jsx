import React, { useEffect, useId, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Check, ChevronsUpDown } from 'lucide-react';
import { apiClient } from '../../api/client';
import { Button } from '@/components/shadcn/button';
import { Command, CommandInput, CommandItem, CommandList } from '@/components/shadcn/command';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/shadcn/popover';

export const equipmentOptionLabel = (row) => `${row.equipmentCode} — ${row.name}`;
export const locationOptionLabel = (row) => `${row.code} — ${row.name}`;

export function useDebouncedSearch(text) {
  const [debounced, setDebounced] = useState(text.trim());
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(text.trim()), 250);
    return () => clearTimeout(timer);
  }, [text]);
  return debounced;
}

export function SearchCombobox({
  label, endpoint, params, selected, onSelect, format = locationOptionLabel,
  placeholder = 'Select an option', clearLabel, disabled = false, required = false,
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const q = useDebouncedSearch(search);
  const results = useQuery({
    queryKey: ['lookup', endpoint, params, q],
    queryFn: ({ signal }) => apiClient.get(endpoint, { params: { ...params, q: q || undefined }, signal }),
    enabled: open && !disabled && q === search.trim(),
    staleTime: 0,
    retry: false,
  });
  const loading = q !== search.trim() || results.isPending || results.isFetching;
  const rows = loading ? [] : results.data?.data?.data || [];
  const meta = results.data?.data?.meta;
  const choose = (next) => {
    onSelect(next);
    setOpen(false);
    setSearch('');
  };

  return (
    <div className="combobox-field">
      <label id={id} className="combobox-label">{label}</label>
      <Popover open={open && !disabled} onOpenChange={(value) => { setOpen(value); if (!value) setSearch(''); }}>
        <PopoverTrigger asChild>
          <Button variant="outline" className="combobox-trigger" type="button" role="combobox"
            aria-labelledby={id} aria-expanded={open && !disabled} aria-required={required} disabled={disabled}>
            <span>{selected ? format(selected) : placeholder}</span><ChevronsUpDown aria-hidden="true" />
          </Button>
        </PopoverTrigger>
        <PopoverContent className="lookup-popover" align="start" aria-label={label}>
          <Command shouldFilter={false} label={`Search ${label.toLowerCase()}`}>
            <CommandInput value={search} maxLength={200}
              onValueChange={setSearch} placeholder="Search by name or code…" />
            <CommandList>
              {clearLabel && !search && <CommandItem value="clear-selection" onSelect={() => choose(null)}>{clearLabel}</CommandItem>}
              {loading && <p className="lookup-message" role="status">Searching…</p>}
              {!loading && results.error && <p className="lookup-message" role="alert">Search unavailable. Close and reopen to retry.</p>}
              {!loading && !results.error && rows.length === 0 && <p className="lookup-message" role="status">No matching results.</p>}
              {rows.map(row => <CommandItem key={row.id} value={row.id} onSelect={() => choose(row)}>
                {format(row)}{selected?.id === row.id && <Check size={14} aria-hidden="true" />}
              </CommandItem>)}
            </CommandList>
            {!loading && (meta?.hasMore || meta?.totalPages > 1) && <p className="lookup-message">Refine your search to see more results.</p>}
          </Command>
        </PopoverContent>
      </Popover>
    </div>
  );
}
