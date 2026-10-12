import React from 'react';

export function Badge({ children, variant = 'default', size = 'md' }) {
  const styles = {
    display: 'inline-flex',
    alignItems: 'center',
    gap: '0.25rem',
    borderRadius: 'var(--radius-full)',
    fontWeight: 600,
    fontSize: size === 'sm' ? '0.7rem' : '0.75rem',
    padding: size === 'sm' ? '0.125rem 0.375rem' : '0.2rem 0.5rem',
  };

  const variantStyles = {
    default: {
      backgroundColor: 'var(--color-surface-hover)',
      color: 'var(--color-text-secondary)',
      border: '1px solid var(--color-border)',
    },
    primary: {
      backgroundColor: 'var(--color-primary-light)',
      color: 'var(--color-primary)',
      border: '1px solid var(--color-primary-border)',
    },
    danger: {
      backgroundColor: 'var(--color-status-repair-bg)',
      color: 'var(--color-status-repair-text)',
      border: '1px solid var(--color-status-repair-border)',
    },
    success: {
      backgroundColor: 'var(--color-status-available-bg)',
      color: 'var(--color-status-available-text)',
      border: '1px solid var(--color-status-available-border)',
    },
    warning: {
      backgroundColor: 'var(--color-status-idle-bg)',
      color: 'var(--color-status-idle-text)',
      border: '1px solid var(--color-status-idle-border)',
    },
  };

  return <span style={{ ...styles, ...(variantStyles[variant] || variantStyles.default) }}>{children}</span>;
}
