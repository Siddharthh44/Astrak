import React, { useRef } from 'react';
import { X } from 'lucide-react';
import { Sheet, SheetClose, SheetContent, SheetDescription, SheetTitle } from '@/components/shadcn/sheet';

export function Drawer({ open, onClose, title, subtitle, children, footer, width = '560px' }) {
  const returnFocus = useRef(null);
  const closeButton = useRef(null);

  return (
    <Sheet open={Boolean(open)} onOpenChange={(next) => { if (!next) onClose(); }}>
      <SheetContent
        className="drawer-panel gap-0"
        overlayClassName="drawer-backdrop"
        style={{ maxWidth: width }}
        showCloseButton={false}
        {...(!subtitle && { 'aria-describedby': undefined })}
        onOpenAutoFocus={(event) => {
          returnFocus.current = document.activeElement;
          event.preventDefault();
          closeButton.current?.focus();
        }}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          if (returnFocus.current?.isConnected) returnFocus.current.focus();
        }}
      >
        <div className="drawer-header">
          <div>
            <SheetTitle className="drawer-title">{title}</SheetTitle>
            {subtitle && <SheetDescription className="drawer-subtitle">{subtitle}</SheetDescription>}
          </div>
          <SheetClose ref={closeButton} className="btn-icon" aria-label="Close panel">
            <X size={18} />
          </SheetClose>
        </div>
        <div className="drawer-body">{children}</div>
        {footer && <div className="drawer-footer">{footer}</div>}
      </SheetContent>
    </Sheet>
  );
}
