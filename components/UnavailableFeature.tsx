import DashboardShell from '@/components/DashboardShell';

export default function UnavailableFeature({ title, dependency }: { title: string; dependency: string }) {
  return <DashboardShell title={title}><main className="min-h-screen p-4 md:p-6"><div className="mx-auto max-w-[1500px] space-y-5">
    <header><p className="text-xs uppercase tracking-[0.16em] text-terminal-accent">Token Monitor</p><h1 className="mt-1 text-2xl font-bold text-white">{title}</h1></header>
    <section className="rounded-lg border border-[#503f20] bg-[#18150e] p-6"><h2 className="font-semibold text-[#e1bf67]">Data unavailable</h2><p className="mt-2 max-w-3xl text-sm leading-6 text-[#b2a98f]">{dependency}</p><p className="mt-2 text-xs text-terminal-secondary">No provider data has been obtained for this feature.</p></section>
  </div></main></DashboardShell>;
}
