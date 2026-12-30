type Curve = { name: string; completed: boolean | null; graduation: number | null };

export function Graduation({ name, completed, graduation }: Curve) {
  const value = completed ? 100 : graduation;
  if (value === null && completed === null) return <span className="text-terminal-muted">N/A</span>;
  const status = completed ? 'Graduated' : value === null ? 'In progress' : value.toFixed(2) + '%';
  return (
    <div className="lp-graduation" data-complete={completed || undefined}>
      <span aria-hidden="true">
        {completed && <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6">
          <circle cx="8" cy="8" r="7" /><path d="m4.5 8 2.2 2.2 4.8-4.8" />
        </svg>}
        {status}
      </span>
      <div role="progressbar" aria-label={'Token graduation for ' + name}
        aria-valuenow={value ?? undefined} aria-valuetext={status}>
        {value !== null && <div style={{ width: value + '%' }} />}
      </div>
    </div>
  );
}
