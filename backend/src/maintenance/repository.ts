import type { Actor } from '../http/types.js';

export type WorkOrderListFilters = {
  equipmentId?: string;
  projectId?: string;
  siteId?: string;
  status?: string;
  type?: string;
  from?: Date;
  to?: Date;
};

export type WorkOrderPage = { rows: any[]; total: number; maintenanceInProgress?: boolean };

export interface WorkOrderRepository {
  list(actor: Actor, page: number, pageSize: number, filters: WorkOrderListFilters, sort: string, order: 'asc' | 'desc'): Promise<WorkOrderPage>;
  listForEquipment(actor: Actor, equipmentId: string, page: number, pageSize: number, sort: string, order: 'asc' | 'desc'): Promise<WorkOrderPage>;
  findDetail(actor: Actor, workOrderId: string): Promise<any | null>;
  create(actor: Actor, input: Record<string, any>, requestId: string): Promise<any>;
  update(actor: Actor, workOrderId: string, input: Record<string, any>, requestId: string): Promise<any>;
  start(actor: Actor, workOrderId: string, startedAt: Date, requestId: string): Promise<any>;
  addTask(actor: Actor, workOrderId: string, input: Record<string, any>, requestId: string): Promise<any>;
  updateTask(actor: Actor, workOrderId: string, taskId: string, input: Record<string, any>, requestId: string): Promise<any>;
  complete(actor: Actor, workOrderId: string, input: Record<string, any>, requestId: string): Promise<any>;
  verify(actor: Actor, workOrderId: string, decision: 'VERIFY' | 'REJECT', reason: string | null, requestId: string): Promise<any>;
  listBreakdowns?(actor: Actor, page: number, pageSize: number, filters: { status?: string; severity?: string }, sort: string, order: 'asc' | 'desc'): Promise<{ rows: any[]; total: number }>;
  findBreakdown?(actor: Actor, breakdownId: string): Promise<any | null>;
  reportBreakdown?(actor: Actor, input: Record<string, any>, requestId: string): Promise<any>;
  updateBreakdownStatus?(actor: Actor, breakdownId: string, input: { status: string; reason: string; expectedVersion: number }, requestId: string): Promise<any>;
  returnBreakdownToService?(actor: Actor, breakdownId: string, input: { returnedAt: Date; condition: string; reason: string }, requestId: string): Promise<any>;
}
