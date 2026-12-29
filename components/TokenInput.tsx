'use client';

import SampleMints from './SampleMints';

interface TokenInputProps {
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  onSample: (address: string) => void;
}

export default function TokenInput({ value, onChange, disabled, onSample }: TokenInputProps) {
  return (
    <div className="space-y-2">
      <label htmlFor="monitor-mint" className="block text-sm font-medium text-terminal-text/80 uppercase tracking-wider text-xs">
        Token mint address
      </label>
      <div className="relative">
        <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
          <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5 text-terminal-accent" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 7a2 2 0 012 2m4 0a6 6 0 01-7.743 5.743L11 17H9v2H7v2H4a1 1 0 01-1-1v-2.586a1 1 0 01.293-.707l5.964-5.964A6 6 0 1121 9z" />
          </svg>
        </div>
        <input
          id="monitor-mint"
          autoComplete="off"
          spellCheck={false}
          type="text"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          disabled={disabled}
          placeholder="Paste a Solana mint"
          className="terminal-input w-full pl-10 py-3 bg-terminal-bg/50 focus:bg-terminal-bg transition-all border-terminal-border focus:border-terminal-success/50 focus:ring-1 focus:ring-terminal-success/50"
        />
      </div>
      <SampleMints disabled={disabled} onSelect={({ mint }) => onSample(mint)} />
    </div>
  );
}
