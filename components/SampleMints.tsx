import { TMR } from '@/lib/plans';
import HeroIcon from './HeroIcon';

export const sampleMints = [
  { symbol: 'BONK', mint: 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263' },
  { symbol: 'WIF', mint: 'EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm' },
  { symbol: 'TMR', mint: TMR },
] as const;

export default function SampleMints({ onSelect, disabled }: {
  onSelect: (sample: typeof sampleMints[number]) => void;
  disabled?: boolean;
}) {
  return (
    <div className="sample-mints" role="group" aria-label="Sample mints">
      <p><HeroIcon name="activity" /> Try a sample mint <span>Recent trades</span></p>
      <div>
        {sampleMints.map(sample => (
          <button className="sample-option" type="button" key={sample.mint} title={sample.mint} disabled={disabled}
            aria-label={'View recent ' + sample.symbol + ' trades'} onClick={() => onSelect(sample)}>
            <strong>{sample.symbol} <span aria-hidden="true">↗</span></strong>
            <small>{sample.mint.slice(0, 4)}…{sample.mint.slice(-4)}</small>
          </button>
        ))}
      </div>
    </div>
  );
}
