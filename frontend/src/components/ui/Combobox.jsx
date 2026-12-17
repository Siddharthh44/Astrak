import React from 'react';
import * as Popover from '@radix-ui/react-popover';
import { Command } from 'cmdk';
import { Check, ChevronsUpDown } from 'lucide-react';

export function Combobox({
  value,
  onChange,
  options = [],
  placeholder = 'Select…',
  searchPlaceholder = 'Search…',
  emptyText = 'No results found.',
  disabled = false,
  loading = false,
}) {
  const selected = options.find((option) => option.value === value);

  return (
    <Popover.Root>
      <Popover.Trigger asChild>
        <button type="button" className="combobox-trigger" disabled={disabled}>
          <span className={selected ? 'combobox-value' : 'combobox-placeholder'}>
            {selected ? selected.label : placeholder}
          </span>
          <ChevronsUpDown size={14} style={{ flexShrink: 0, color: 'var(--color-text-muted)' }} />
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content className="combobox-content" align="start" sideOffset={4} collisionPadding={8}>
          <Command>
            <Command.Input placeholder={searchPlaceholder} autoFocus />
            <Command.List>
              {!loading && <Command.Empty>{emptyText}</Command.Empty>}
              {loading && options.length === 0 && <div className="combobox-status">Loading…</div>}
              <Command.Group>
                {options.map((option, index) => (
                  <Command.Item
                    key={option.value === '' ? '__combobox-empty__' : option.value}
                    value={`${index}:${option.label}`}
                    keywords={[option.hint, option.value].filter(Boolean)}
                    onSelect={() => onChange(option.value)}
                  >
                    <span className="combobox-check">{option.value === value && <Check size={14} />}</span>
                    <span className="combobox-item-text">
                      <span className="combobox-item-label">{option.label}</span>
                      {option.hint && <span className="combobox-item-hint">{option.hint}</span>}
                    </span>
                  </Command.Item>
                ))}
              </Command.Group>
            </Command.List>
          </Command>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
