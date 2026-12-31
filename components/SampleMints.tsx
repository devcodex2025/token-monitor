import { TMR } from '@/lib/plans';
import HeroIcon from './HeroIcon';
import AssetLogo from './AssetLogo';

export const sampleMints = [
  { symbol: 'BONK', logo: '/logos/tokens/bonk.jpg', mint: 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263' },
  { symbol: 'WIF', logo: '/logos/tokens/wif.jpg', mint: 'EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm' },
  { symbol: 'TMR', logo: '/logos/tokens/tmr.png', mint: TMR },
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
            <strong><AssetLogo src={sample.logo} symbol={sample.symbol} size={22}/>{sample.symbol} <span className="sample-arrow" aria-hidden="true">↗</span></strong>
            <small>{sample.mint.slice(0, 4)}…{sample.mint.slice(-4)}</small>
          </button>
        ))}
      </div>
    </div>
  );
}
