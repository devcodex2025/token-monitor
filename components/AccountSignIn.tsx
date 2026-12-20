'use client';

import { useState } from 'react';
import SignInModal from '@/components/SignInModal';

export default function AccountSignIn() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="inline-flex rounded-lg bg-terminal-button px-4 py-2 text-sm font-semibold text-white">
        Sign in to your workspace
      </button>
      <SignInModal open={open} onClose={() => setOpen(false)} />
    </>
  );
}
