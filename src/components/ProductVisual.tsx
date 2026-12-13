import { useEffect, useState } from 'react';
import { IllustrationStyle, Product } from '../types/store';
import { getMainProductImage } from '../utils/productHelpers';

interface ProductVisualProps {
  product: Pick<
    Product,
    'name' | 'brand' | 'images' | 'imageUrl' | 'illustrationStyle' | 'accentTone' | 'category'
  >;
  imageUrlOverride?: string;
  altTextOverride?: string;
  className?: string;
}

function CosmeticIllustration({
  style = 'essence',
  brand,
  tone = '#F7ECEE',
}: {
  style?: IllustrationStyle;
  brand: string;
  tone?: string;
}) {
  return (
    <div
      className="relative flex h-full w-full items-center justify-center overflow-hidden select-none"
      style={{
        background: `radial-gradient(circle at 30% 25%, #FFFFFF 0%, ${tone} 65%, #EFE3DF 100%)`,
      }}
    >
      {/* Subtle architectural plinth */}
      <div
        className="absolute bottom-[14%] h-3 w-3/5 rounded-full bg-[#3A242B]/8 blur-[2px]"
        aria-hidden="true"
      />
      <div
        className="absolute bottom-[11%] h-7 w-[64%] rounded-[14px] border border-[#DFD0CA]/70 bg-gradient-to-b from-[#FAF5F2] to-[#ECE1DC]"
        aria-hidden="true"
      />

      {style === 'essence' && (
        <svg viewBox="0 0 180 180" className="relative z-10 h-[76%] w-[76%]" aria-hidden="true">
          <defs>
            <linearGradient id="essenceGlass" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.92" />
              <stop offset="50%" stopColor="#F5DDE3" stopOpacity="0.82" />
              <stop offset="100%" stopColor="#E6BEC8" stopOpacity="0.9" />
            </linearGradient>
          </defs>
          <rect x="78" y="24" width="24" height="16" rx="4" fill="#D5B293" />
          <rect x="74" y="38" width="32" height="14" rx="3" fill="#2B1C21" />
          <rect x="58" y="52" width="64" height="94" rx="16" fill="url(#essenceGlass)" stroke="#D9C2C6" strokeWidth="1.5" />
          <rect x="66" y="72" width="48" height="52" rx="6" fill="#FFFFFF" fillOpacity="0.88" />
          <text x="90" y="94" textAnchor="middle" fontSize="8.5" fontWeight="600" fill="#57243F" letterSpacing="1.2">
            {brand.slice(0, 9).toUpperCase()}
          </text>
          <text x="90" y="108" textAnchor="middle" fontSize="6.5" fill="#7D5E67">
            ESSENCE 96
          </text>
        </svg>
      )}

      {style === 'lipmask' && (
        <svg viewBox="0 0 180 180" className="relative z-10 h-[76%] w-[76%]" aria-hidden="true">
          <defs>
            <linearGradient id="berryJar" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#FBDCE4" />
              <stop offset="100%" stopColor="#E89CB0" />
            </linearGradient>
          </defs>
          <rect x="46" y="78" width="88" height="62" rx="18" fill="url(#berryJar)" stroke="#D994A7" strokeWidth="1.5" />
          <rect x="44" y="60" width="92" height="24" rx="10" fill="#FFF9FA" stroke="#E6CFD5" strokeWidth="1.5" />
          <rect x="64" y="96" width="52" height="26" rx="4" fill="#FFFFFF" fillOpacity="0.9" />
          <text x="90" y="110" textAnchor="middle" fontSize="8" fontWeight="600" fill="#57243F" letterSpacing="1">
            {brand.slice(0, 9).toUpperCase()}
          </text>
          <text x="90" y="120" textAnchor="middle" fontSize="5.8" fill="#CC0079">
            BERRY MASK
          </text>
        </svg>
      )}

      {style === 'toner' && (
        <svg viewBox="0 0 180 180" className="relative z-10 h-[76%] w-[76%]" aria-hidden="true">
          <rect x="83" y="20" width="14" height="18" rx="3" fill="#FFFFFF" stroke="#D7DFE0" strokeWidth="1.5" />
          <rect x="74" y="36" width="32" height="14" rx="4" fill="#DCE8E7" />
          <rect x="56" y="50" width="68" height="96" rx="14" fill="#FFFFFF" stroke="#D3DFDF" strokeWidth="1.5" />
          <rect x="63" y="68" width="54" height="58" rx="5" fill="#F2F7F7" />
          <text x="90" y="93" textAnchor="middle" fontSize="8.5" fontWeight="600" fill="#57243F" letterSpacing="1">
            {brand.slice(0, 9).toUpperCase()}
          </text>
          <text x="90" y="107" textAnchor="middle" fontSize="6" fill="#5D7475">
            CERAMIDE WASH
          </text>
        </svg>
      )}

      {style === 'balm' && (
        <svg viewBox="0 0 180 180" className="relative z-10 h-[76%] w-[76%]" aria-hidden="true">
          <path d="M78 24 L102 24 L98 44 L82 44 Z" fill="#2B1C21" />
          <rect x="62" y="44" width="56" height="102" rx="10" fill="#FBF8F6" stroke="#DED2CC" strokeWidth="1.5" />
          <rect x="68" y="64" width="44" height="62" rx="4" fill="#FFFFFF" stroke="#ECE2DD" strokeWidth="1" />
          <text x="90" y="90" textAnchor="middle" fontSize="7.2" fontWeight="600" fill="#57243F" letterSpacing="0.8">
            {brand.slice(0, 10).toUpperCase()}
          </text>
          <text x="90" y="103" textAnchor="middle" fontSize="5.8" fill="#846B72">
            GLYCOLIC 7%
          </text>
        </svg>
      )}

      {style === 'hairoil' && (
        <svg viewBox="0 0 180 180" className="relative z-10 h-[76%] w-[76%]" aria-hidden="true">
          <defs>
            <linearGradient id="honeyOil" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#FCE7BD" />
              <stop offset="100%" stopColor="#E6B265" />
            </linearGradient>
          </defs>
          <rect x="82" y="20" width="16" height="20" rx="8" fill="#FFFDF9" stroke="#DFCBB2" strokeWidth="1.2" />
          <rect x="74" y="38" width="32" height="12" rx="3" fill="#C9A26D" />
          <rect x="57" y="50" width="66" height="94" rx="20" fill="url(#honeyOil)" stroke="#D9BA8A" strokeWidth="1.5" />
          <rect x="67" y="78" width="46" height="36" rx="5" fill="#FFFDFB" fillOpacity="0.92" />
          <text x="90" y="95" textAnchor="middle" fontSize="8.5" fontWeight="600" fill="#57243F" letterSpacing="1.2">
            {brand.slice(0, 8).toUpperCase()}
          </text>
          <text x="90" y="106" textAnchor="middle" fontSize="5.8" fill="#9A6E37">
            SILK ELIXIR
          </text>
        </svg>
      )}
    </div>
  );
}

export function ProductVisual({
  product,
  imageUrlOverride,
  altTextOverride,
  className = '',
}: ProductVisualProps) {
  const mainImage = getMainProductImage(product);
  const resolvedUrl = imageUrlOverride ?? mainImage?.url ?? product.imageUrl;
  const resolvedAlt =
    altTextOverride ?? mainImage?.altText ?? `${product.brand} ${product.name}`;

  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setImgError(false);
  }, [resolvedUrl]);

  if (resolvedUrl && !imgError) {
    return (
      <img
        src={resolvedUrl}
        alt={resolvedAlt}
        loading="lazy"
        decoding="async"
        referrerPolicy="no-referrer"
        onError={() => setImgError(true)}
        className={`h-full w-full object-cover ${className}`}
      />
    );
  }

  return (
    <div className={`h-full w-full ${className}`}>
      <CosmeticIllustration
        style={product.illustrationStyle ?? 'essence'}
        brand={product.brand}
        tone={product.accentTone ?? '#F7ECEE'}
      />
    </div>
  );
}
