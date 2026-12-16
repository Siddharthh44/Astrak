import React, { useMemo } from 'react';
import { flexRender, getCoreRowModel, useReactTable } from '@tanstack/react-table';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/shadcn/table';
import { Skeleton } from '@/components/shadcn/skeleton';
import { ChevronUp, ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react';
import { EmptyState, ErrorState } from './StateBoxes';

export function DataTable({
  columns,
  rows = [],
  rowKey = (r) => r.id,
  loading = false,
  error = null,
  onRetry,
  emptyTitle = 'No records found',
  emptyDescription,
  emptyAction,
  onRowClick,
  sortBy,
  sortOrder,
  onSort,
  page,
  totalPages,
  total,
  onPageChange,
  paginationLabel,
}) {
  const tableColumns = useMemo(() => columns.map((column) => ({
    id: column.key,
    header: column.label,
    meta: { align: column.align, sortable: column.sortable },
    cell: ({ row }) => column.render ? column.render(row.original) : row.original[column.key] ?? '—',
  })), [columns]);
  const table = useReactTable({
    data: rows, columns: tableColumns, getRowId: rowKey, getCoreRowModel: getCoreRowModel(),
    manualSorting: true, manualPagination: true,
  });

  if (loading) {
    return (
      <div className="table-container">
        <Table className="data-table">
          <TableHeader>
            <TableRow>
              {columns.map((c) => (
                <TableHead key={c.key}>{c.label}</TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {Array.from({ length: 5 }).map((_, i) => (
              <TableRow key={i}>
                {columns.map((c) => (
                  <TableCell key={c.key}>
                    <Skeleton className="h-3.5 w-3/4" />
                  </TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    );
  }

  if (error) {
    return <ErrorState message={error} onRetry={onRetry} />;
  }

  if (!rows.length) {
    return <EmptyState title={emptyTitle} description={emptyDescription} action={emptyAction} />;
  }

  return (
    <div className="table-wrapper">
      <div className="table-container">
        <Table className="data-table">
          <TableHeader>
            <TableRow>
              {table.getFlatHeaders().map(({ id, column }) => {
                const { align, sortable } = column.columnDef.meta;
                const isSorted = sortBy === id;
                const label = column.columnDef.header;
                return (
                  <TableHead key={id} scope="col" style={{ textAlign: align || 'left' }}
                    aria-sort={sortable && isSorted ? (sortOrder === 'asc' ? 'ascending' : 'descending') : undefined}>
                    {sortable && onSort ? (
                      <button type="button" className="table-sort-button" onClick={() => onSort(id)}>
                        {label}
                        {isSorted && (sortOrder === 'asc' ? <ChevronUp size={13} /> : <ChevronDown size={13} />)}
                      </button>
                    ) : label}
                  </TableHead>
                );
              })}
            </TableRow>
          </TableHeader>
          <TableBody>
            {table.getRowModel().rows.map((row) => (
              <TableRow
                key={row.id}
                className={onRowClick ? 'data-table-row--clickable' : ''}
                onClick={() => onRowClick?.(row.original)}
                tabIndex={onRowClick ? 0 : undefined}
                onKeyDown={onRowClick ? (event) => {
                  if (event.target === event.currentTarget && ['Enter', ' '].includes(event.key)) {
                    event.preventDefault();
                    onRowClick(row.original);
                  }
                } : undefined}
              >
                {row.getVisibleCells().map((cell) => (
                  <TableCell key={cell.id} style={{ textAlign: cell.column.columnDef.meta.align || 'left' }}>
                    {flexRender(cell.column.columnDef.cell, cell.getContext())}
                  </TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      {page !== undefined && totalPages !== undefined && totalPages > 0 && (
        <nav className="table-pagination" aria-label={paginationLabel || 'Table pages'}>
          <span className="table-pagination-info">
            Page <strong>{page}</strong> of <strong>{Math.max(totalPages, 1)}</strong>
            {total !== undefined && <> · {total} total</>}
          </span>
          <div className="table-pagination-controls">
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              disabled={page <= 1}
              onClick={() => onPageChange?.(page - 1)}
            >
              <ChevronLeft size={14} /> Previous
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              disabled={page >= totalPages}
              onClick={() => onPageChange?.(page + 1)}
            >
              Next <ChevronRight size={14} />
            </button>
          </div>
        </nav>
      )}
    </div>
  );
}
