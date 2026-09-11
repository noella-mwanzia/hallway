import type { PersonaOutcome, Severity } from '@hallway/shared';

export function StatusBadge({ status }: { status: string }) {
  return <span className={`badge s-${status}`}>{status}</span>;
}

export function OutcomeBadge({ outcome }: { outcome: PersonaOutcome | null | undefined }) {
  if (!outcome) return <span className="muted">—</span>;
  const label =
    outcome.status === 'blocked'
      ? `blocked: ${outcome.blockedBy}`
      : outcome.status.replace('_', ' ');
  return (
    <span className={`badge o-${outcome.status}`} title={outcome.reason}>
      {label}
    </span>
  );
}

export function SeverityBadge({ severity }: { severity: Severity | string }) {
  return <span className={`badge sev-${severity}`}>{severity}</span>;
}
