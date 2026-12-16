import React from 'react';
import { Skeleton } from '@/components/shadcn/skeleton';

export function RouteLoading() {
  return (
    <div role="status" aria-label="Loading page" className="grid gap-4 px-2 py-4">
      <Skeleton className="h-7 w-52" />
      <Skeleton className="h-4 w-3/5 max-w-md" />
      <Skeleton className="h-44 w-full" />
    </div>
  );
}
