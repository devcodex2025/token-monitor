'use client';
import { useState } from 'react';
import { TMR } from '@/lib/plans';
export default function MintCopy() {
  const [label, setLabel] = useState('Copy mint');
  return (
    <button
      className="tm-action"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(TMR);
          setLabel('Copied');
        } catch {
          setLabel('Select the address to copy manually');
        }
      }}
    >
      {label}
    </button>
  );
}
