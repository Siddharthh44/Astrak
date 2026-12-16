import React, { useRef } from 'react';
import { X } from 'lucide-react';
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogTitle } from '@/components/shadcn/alert-dialog';

export function ConfirmDialog({
  open, onClose, onConfirm, title, description, confirmLabel = 'Confirm',
  cancelLabel = 'Cancel', tone = 'primary', loading = false, children,
}) {
  const returnFocus = useRef(null);

  return (
    <AlertDialog open={Boolean(open)} onOpenChange={(next) => { if (!next && !loading) onClose?.(); }}>
      <AlertDialogContent className="modal-card overflow-hidden gap-0 p-0"
        {...(!description && { 'aria-describedby': undefined })}
        onOpenAutoFocus={() => { returnFocus.current = document.activeElement; }}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          if (returnFocus.current?.isConnected) returnFocus.current.focus();
        }}>
        <div className="modal-header">
          <AlertDialogTitle className="modal-title">{title}</AlertDialogTitle>
          <button type="button" className="btn-icon" onClick={onClose} disabled={loading} aria-label="Close dialog">
            <X size={16} />
          </button>
        </div>
        <div className="modal-body">
          {description && <AlertDialogDescription className="modal-desc">{description}</AlertDialogDescription>}
          {children}
        </div>
        <div className="modal-footer">
          <AlertDialogCancel className="btn btn-secondary" disabled={loading}>{cancelLabel}</AlertDialogCancel>
          <button type="button" className={`btn ${tone === 'danger' ? 'btn-danger' : 'btn-primary'}`} onClick={onConfirm} disabled={loading}>
            {loading ? 'Processing…' : confirmLabel}
          </button>
        </div>
      </AlertDialogContent>
    </AlertDialog>
  );
}
