import React from 'react';
import { Link } from 'react-router-dom';
import { Card } from '@/components/shadcn/card';
import { StatusBadge } from './StatusBadge';

export function AIRecommendations({ recommendations }) {
  if (!recommendations?.length) return null;

  return (
    <div className="grid gap-3">
      {recommendations.map(({ recordRef, rank, reason, supportingFacts }) => {
        const code = supportingFacts.find(({ label }) => label === 'Equipment code')?.value;
        const name = supportingFacts.find(({ label }) => label === 'Equipment')?.value;
        const equipmentLink = recordRef.type === 'EQUIPMENT' && typeof code === 'string';
        return (
          <Card className="gap-3 p-4 shadow-none" key={`${recordRef.type}:${recordRef.id}`}>
            <h3>
              {rank}. {equipmentLink
                ? <Link className="font-semibold text-primary underline" to={`/equipment?q=${encodeURIComponent(code)}`}>{code}</Link>
                : 'Recommendation'}
              {name && ` · ${name}`}
            </h3>
            <p>{reason}</p>
            {equipmentLink && <dl className="grid gap-2 text-sm sm:grid-cols-2 lg:grid-cols-3">
              {supportingFacts.filter(({ label }) => !['Equipment', 'Equipment code'].includes(label)).map(({ label, value }) => (
                <div key={label}>
                  <dt className="text-muted-foreground">{label}</dt>
                  <dd>{value == null ? 'Unavailable'
                    : ['Maintenance', 'Status'].includes(label) ? <StatusBadge status={value} />
                      : typeof value === 'boolean' ? (value ? 'Yes' : 'No') : String(value)}</dd>
                </div>
              ))}
            </dl>}
          </Card>
        );
      })}
    </div>
  );
}
