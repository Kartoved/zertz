import { getCountryFlagImageUrl, normalizeCountryValue } from '../../utils/country';
import { Globe2, Sprout } from 'lucide-react';

interface CountryBadgeProps {
  country: string | null | undefined;
  size?: number;
  className?: string;
}

export default function CountryBadge({ country, size = 18, className = '' }: CountryBadgeProps) {
  const normalized = normalizeCountryValue(country);
  const imageUrl = getCountryFlagImageUrl(normalized);

  if (imageUrl) {
    return (
      <img
        src={imageUrl}
        alt={normalized}
        width={size}
        height={Math.round(size * 0.75)}
        className={`inline-block rounded-sm align-middle ${className}`.trim()}
        loading="lazy"
      />
    );
  }

  const Icon = normalized === '🟢' ? Sprout : Globe2;
  return (
    <Icon
      size={size}
      className={`inline-block align-middle ${className}`.trim()}
      aria-label={normalized === '🟢' ? 'Esperantujo' : 'Earth'}
    />
  );
}
