import React, { Suspense, useRef, useState } from 'react';
import { Outlet } from 'react-router-dom';
import { RouteLoading } from './RouteLoading';
import { Sidebar } from './Sidebar';
import { Topbar } from './Topbar';
import { Sheet, SheetContent, SheetTitle } from '@/components/shadcn/sheet';

export function AppShell() {
  const [collapsed, setCollapsed] = useState(false);
  const [isMobileOpen, setIsMobileOpen] = useState(false);
  const menuButton = useRef(null);

  return (
    <div className="app-layout">
      <Sidebar
        collapsed={collapsed}
        onToggleCollapse={() => setCollapsed((prev) => !prev)}
      />

      <Sheet open={isMobileOpen} onOpenChange={setIsMobileOpen}>
        <SheetContent side="left" className="mobile-nav-sheet w-72 gap-0" aria-describedby={undefined}
          onCloseAutoFocus={(event) => { event.preventDefault(); menuButton.current?.focus(); }}>
          <SheetTitle className="sr-only">Main navigation</SheetTitle>
          <Sidebar isMobileOpen onCloseMobile={() => setIsMobileOpen(false)} />
        </SheetContent>
      </Sheet>

      <div className="app-main">
        <Topbar
          onToggleMobile={() => setIsMobileOpen(true)}
          menuButton={menuButton}
          isMobileOpen={isMobileOpen}
        />
        <main className="app-content">
          <Suspense fallback={<RouteLoading />}><Outlet /></Suspense>
        </main>
      </div>
    </div>
  );
}
