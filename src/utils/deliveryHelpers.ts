import type { DeliveryZoneConfig, StoreSettings } from '../types/store.ts';

export const DEFAULT_DELIVERY_ZONES: DeliveryZoneConfig[] = [
  {
    id: 'inside-dhaka',
    name: 'Inside Dhaka',
    nameBn: 'ঢাকার ভেতরে',
    feeBdt: 70,
    estimatedDelivery: '24–48 hours',
    instructions:
      'Same-day dispatch for Dhaka Metro orders confirmed before 2:00 PM BST. Cushioned temperature-safe courier.',
    active: true,
    sortOrder: 1,
  },
  {
    id: 'outside-dhaka',
    name: 'Outside Dhaka',
    nameBn: 'ঢাকার বাইরে',
    feeBdt: 130,
    estimatedDelivery: '2–4 business days',
    instructions:
      'Nationwide sealed parcel delivery across all 64 districts of Bangladesh via partner courier.',
    active: true,
    sortOrder: 2,
  },
];

export function getNormalizedDeliveryZones(
  settings: Pick<
    StoreSettings,
    'deliveryZones' | 'insideDhakaFeeBdt' | 'outsideDhakaFeeBdt' | 'freeDeliveryThresholdBdt'
  >
): DeliveryZoneConfig[] {
  if (Array.isArray(settings.deliveryZones) && settings.deliveryZones.length > 0) {
    return [...settings.deliveryZones].sort(
      (a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name)
    );
  }
  return [
    {
      ...DEFAULT_DELIVERY_ZONES[0],
      feeBdt: settings.insideDhakaFeeBdt ?? DEFAULT_DELIVERY_ZONES[0].feeBdt,
    },
    {
      ...DEFAULT_DELIVERY_ZONES[1],
      feeBdt: settings.outsideDhakaFeeBdt ?? DEFAULT_DELIVERY_ZONES[1].feeBdt,
    },
  ];
}

export function getActiveDeliveryZones(
  settings: Pick<
    StoreSettings,
    'deliveryZones' | 'insideDhakaFeeBdt' | 'outsideDhakaFeeBdt' | 'freeDeliveryThresholdBdt'
  >
): DeliveryZoneConfig[] {
  return getNormalizedDeliveryZones(settings).filter((z) => z.active);
}

export function findDeliveryZone(
  settings: Pick<
    StoreSettings,
    'deliveryZones' | 'insideDhakaFeeBdt' | 'outsideDhakaFeeBdt' | 'freeDeliveryThresholdBdt'
  >,
  zoneNameOrId?: string
): DeliveryZoneConfig | undefined {
  const zones = getNormalizedDeliveryZones(settings);
  const needle = (zoneNameOrId ?? '').trim().toLowerCase();
  if (!needle) return zones.find((z) => z.active) ?? zones[0];
  return zones.find(
    (z) => z.id.toLowerCase() === needle || z.name.trim().toLowerCase() === needle
  );
}

export function computeZoneDeliveryQuote(
  settings: Pick<
    StoreSettings,
    'deliveryZones' | 'insideDhakaFeeBdt' | 'outsideDhakaFeeBdt' | 'freeDeliveryThresholdBdt'
  >,
  netSubtotalBdt: number,
  zoneNameOrId?: string
): {
  zone?: DeliveryZoneConfig;
  zoneName: string;
  active: boolean;
  feeBdt: number;
  freeDeliveryThresholdBdt: number;
  qualifiesFreeDelivery: boolean;
  amountForFreeDeliveryBdt: number;
  estimatedDelivery?: string;
  instructions?: string;
} {
  const activeZones = getActiveDeliveryZones(settings);
  const matched =
    findDeliveryZone(settings, zoneNameOrId) ??
    (!zoneNameOrId ? activeZones[0] : undefined);

  const threshold =
    typeof matched?.freeDeliveryThresholdBdt === 'number'
      ? Math.max(0, matched.freeDeliveryThresholdBdt)
      : Math.max(0, settings.freeDeliveryThresholdBdt ?? 0);

  if (!matched) {
    return {
      zone: undefined,
      zoneName: zoneNameOrId?.trim() || 'Unavailable Zone',
      active: false,
      feeBdt: 0,
      freeDeliveryThresholdBdt: threshold,
      qualifiesFreeDelivery: false,
      amountForFreeDeliveryBdt: Math.max(0, threshold - netSubtotalBdt),
    };
  }

  const qualifies =
    netSubtotalBdt > 0 && threshold > 0 ? netSubtotalBdt >= threshold : threshold === 0 && netSubtotalBdt > 0;
  const fee = netSubtotalBdt <= 0 ? 0 : qualifies ? 0 : Math.max(0, matched.feeBdt);

  return {
    zone: matched,
    zoneName: matched.name,
    active: matched.active,
    feeBdt: fee,
    freeDeliveryThresholdBdt: threshold,
    qualifiesFreeDelivery: qualifies,
    amountForFreeDeliveryBdt:
      threshold > 0 ? Math.max(0, threshold - netSubtotalBdt) : 0,
    estimatedDelivery: matched.estimatedDelivery,
    instructions: matched.instructions,
  };
}

export function syncLegacyDeliveryFields(
  zones: DeliveryZoneConfig[],
  fallbackInside: number,
  fallbackOutside: number
): { insideDhakaFeeBdt: number; outsideDhakaFeeBdt: number } {
  const inside = zones.find(
    (z) => z.id === 'inside-dhaka' || z.name.trim().toLowerCase() === 'inside dhaka'
  );
  const outside = zones.find(
    (z) => z.id === 'outside-dhaka' || z.name.trim().toLowerCase() === 'outside dhaka'
  );
  return {
    insideDhakaFeeBdt: inside ? inside.feeBdt : fallbackInside,
    outsideDhakaFeeBdt: outside ? outside.feeBdt : fallbackOutside,
  };
}

export const BANGLADESH_DISTRICTS: string[] = [
  'Dhaka',
  'Chattogram',
  'Sylhet',
  'Rajshahi',
  'Khulna',
  'Barishal',
  'Rangpur',
  'Mymensingh',
  'Gazipur',
  'Narayanganj',
  'Cumilla',
  "Cox's Bazar",
  'Bogura',
  'Jashore',
  'Tangail',
  'Narsingdi',
  'Savar',
  'Brahmanbaria',
  'Feni',
  'Noakhali',
  'Dinajpur',
  'Kushtia',
  'Pabna',
  'Faridpur',
  'Chandpur',
  'Moulvibazar',
  'Habiganj',
  'Sunamganj',
  'Sirajganj',
  'Satkhira',
  'Kishoreganj',
  'Manikganj',
  'Munshiganj',
];
