import React from 'react';
import { AlertCircle, Inbox, RefreshCw } from 'lucide-react';

export function EmptyState({ icon: Icon = Inbox, title = 'No records found', description, action }) {
  return (
    <div className="state-box">
      <div className="state-box-icon">
        <Icon size={24} />
      </div>
      <h3 className="state-box-title">{title}</h3>
      {description && <p className="state-box-desc">{description}</p>}
      {action && <div style={{ marginTop: '0.75rem' }}>{action}</div>}
    </div>
  );
}

export function ErrorState({ title = 'Unable to load data', message, onRetry }) {
  return (
    <div className="state-box state-box--error" role="alert">
      <div className="state-box-icon state-box-icon--error">
        <AlertCircle size={24} />
      </div>
      <h3 className="state-box-title">{title}</h3>
      {message && <p className="state-box-desc">{message}</p>}
      {onRetry && (
        <button type="button" className="btn btn-secondary" onClick={onRetry} style={{ marginTop: '0.75rem' }}>
          <RefreshCw size={14} /> Retry
        </button>
      )}
    </div>
  );
}
