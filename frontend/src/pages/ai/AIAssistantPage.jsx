import React from 'react';
import { Bot, Sparkles, MessageSquare } from 'lucide-react';

export function AIAssistantPage() {
  return (
    <div>
      <div style={{ marginBottom: '1.5rem' }}>
        <h1 style={{ fontSize: '1.5rem', fontWeight: 700 }}>AI Natural-Language Operations Assistant</h1>
        <p style={{ color: 'var(--color-text-secondary)', fontSize: '0.875rem' }}>
          Grounded decision support, multi-provider failover, and permission-scoped operational queries
        </p>
      </div>

      <div className="card" style={{ padding: '2rem', textAlign: 'center' }}>
        <Bot size={36} style={{ color: 'var(--color-primary)', margin: '0 auto 1rem' }} />
        <h3 style={{ fontSize: '1.125rem', fontWeight: 600 }}>Astrak AI Orchestrator</h3>
        <p style={{ color: 'var(--color-text-secondary)', maxWidth: '550px', margin: '0.5rem auto 1.5rem' }}>
          Answers operational questions with grounded database evidence, generates tables & charts, and respects user role scopes without bypassing approvals or safety rules.
        </p>
        <span className="status-badge ALLOCATED">Phase F1 Foundation Ready</span>
      </div>
    </div>
  );
}
