export interface DeliveryZone {
  id: string;
  label: string;
  fee: number;
  note?: string;
  keywords: string[];
}

export const GREATER_ACCRA_ZONES: DeliveryZone[] = [
  { id: "amrahia", label: "Amrahia", fee: 25, keywords: ["amrahia", "oyibi", "dodowa"] },
  { id: "oyarifa-danfa", label: "Oyarifa / Danfa", fee: 30, keywords: ["oyarifa", "danfa"] },
  { id: "adenta", label: "Adenta", fee: 35, keywords: ["adenta"] },
  { id: "ashaley-botwe", label: "Ashaley Botwe", fee: 40, keywords: ["ashaley", "botwe"] },
  { id: "madina", label: "Madina", fee: 40, keywords: ["madina"] },
  { id: "legon-haatso-atomic", label: "Legon / Haatso / Atomic", fee: 40, keywords: ["legon", "haatso", "atomic"] },
  { id: "east-legon-shiashie", label: "East Legon / Shiashie", fee: 50, keywords: ["east legon", "shiashie"] },
  { id: "spintex-baatsona", label: "Spintex / Baatsona", fee: 50, keywords: ["spintex", "baatsona"] },
  { id: "teshie-nungua", label: "Teshie / Nungua", fee: 50, keywords: ["teshie", "nungua"] },
  { id: "airport-dzorwulu", label: "Airport / Dzorwulu", fee: 50, keywords: ["airport", "dzorwulu"] },
  { id: "osu-cantonments-labone", label: "Osu / Cantonments / Labone", fee: 50, keywords: ["osu", "cantonments", "labone"] },
  { id: "accra-central", label: "Accra Central", fee: 50, keywords: ["accra central", "makola", "circle", "kaneshie", "accra"] },
  { id: "pokuase", label: "Pokuase", fee: 60, keywords: ["pokuase"] },
  { id: "ashaiman", label: "Ashaiman", fee: 65, note: "60–70 GHS", keywords: ["ashaiman"] },
  { id: "amasaman", label: "Amasaman", fee: 65, note: "60–70 GHS", keywords: ["amasaman"] },
  { id: "tema", label: "Tema", fee: 75, note: "70–80 GHS", keywords: ["tema"] },
  { id: "kasoa", label: "Kasoa", fee: 90, note: "80–100 GHS", keywords: ["kasoa"] },
  { id: "accra-other", label: "Other Greater Accra Area", fee: 50, keywords: [] },
];

export const TAMALE_ZONES: DeliveryZone[] = [
  { id: "tamale-town", label: "Town (Tamale Central)", fee: 15, keywords: ["town", "tamale central", "central"] },
  { id: "sakasaka", label: "Sakasaka", fee: 20, keywords: ["sakasaka"] },
  { id: "choggu", label: "Choggu", fee: 20, keywords: ["choggu"] },
  { id: "uds", label: "UDS", fee: 20, keywords: ["uds", "nyankpala"] },
  { id: "sda-kfc", label: "SDA / KFC Side", fee: 20, keywords: ["sda", "kfc"] },
  { id: "gumani", label: "Gumani", fee: 25, keywords: ["gumani"] },
  { id: "agri", label: "Agri", fee: 25, keywords: ["agri"] },
  { id: "t-poly", label: "T-Poly", fee: 25, keywords: ["t-poly", "tpoly", "tamale technical"] },
  { id: "kukuo", label: "Kukuo", fee: 25, keywords: ["kukuo", "kukuoo"] },
  { id: "tth", label: "TTH", fee: 25, keywords: ["tth", "teaching hospital"] },
  { id: "ghanasco", label: "Ghanasco", fee: 25, keywords: ["ghanasco"] },
  { id: "vittin", label: "Vittin", fee: 25, keywords: ["vittin"] },
  { id: "kpalsi", label: "Kpalsi", fee: 30, note: "25–30 GHS", keywords: ["kpalsi"] },
  { id: "sagnarigu", label: "Sagnarigu", fee: 30, note: "25–30 GHS", keywords: ["sagnarigu", "saguarigu"] },
  { id: "kamina", label: "Kamina", fee: 30, keywords: ["kamina"] },
  { id: "target", label: "Target", fee: 30, keywords: ["target"] },
  {
    id: "tamale-suburbs",
    label: "Tamale Suburbs (Yendi, Savelugu, etc.)",
    fee: 35,
    keywords: ["yendi", "savelugu", "tolon", "kumbungu", "suburb"],
  },
  { id: "tamale-other", label: "Other Tamale Area", fee: 25, keywords: [] },
];

export const OTHER_REGIONS_DELIVERY_FEE = 55;
export const DEFAULT_ACCRA_FEE = 50;
export const DEFAULT_TAMALE_FEE = 25;

export const DELIVERY_RULES: string[] = [
  "Customers must confirm their orders before dispatch.",
  "Excessive waiting time at the delivery point may attract an additional charge.",
  "Any change of delivery address after dispatch may attract an additional delivery fee.",
  "No cancellation is allowed once an order has been dispatched.",
  "If a customer is unavailable or unreachable upon arrival, an additional delivery charge may apply for rescheduling or a return trip.",
  "Delivery times are subject to traffic and weather conditions.",
];

export function getZonesForRegion(region: string): DeliveryZone[] {
  if (region === "Greater Accra") return GREATER_ACCRA_ZONES;
  if (region === "Northern") return TAMALE_ZONES;
  return [];
}

export function matchZoneFromText(region: string, text: string): string {
  const zones = getZonesForRegion(region);
  if (!zones.length || !text) return "";
  const normalized = text.toLowerCase();

  // Check multi-word / specific keywords first by sorting longest keyword first
  for (const zone of zones) {
    if (zone.keywords.some((kw) => normalized.includes(kw))) {
      return zone.id;
    }
  }
  return "";
}

export function calculateDeliveryFee({
  region,
  deliveryZone,
  city,
  address,
  hasItems = true,
}: {
  region?: string;
  deliveryZone?: string;
  city?: string;
  address?: string;
  hasItems?: boolean;
}): { fee: number; zoneLabel: string } {
  if (!hasItems) {
    return { fee: 0, zoneLabel: "" };
  }

  const normalizedRegion = (region || "").trim();
  const combinedLocation = `${city || ""} ${address || ""}`.toLowerCase();

  // Kasoa is on the Accra dispatch list (80–100 GHS) even though geographically in Central Region
  if (deliveryZone === "kasoa" || combinedLocation.includes("kasoa")) {
    const kasoa = GREATER_ACCRA_ZONES.find((z) => z.id === "kasoa")!;
    return { fee: kasoa.fee, zoneLabel: kasoa.label };
  }

  const zones = getZonesForRegion(normalizedRegion);
  if (zones.length > 0) {
    if (deliveryZone) {
      const exactZone = zones.find((z) => z.id === deliveryZone || z.label === deliveryZone);
      if (exactZone) {
        return { fee: exactZone.fee, zoneLabel: exactZone.label };
      }
    }

    const matchedId = matchZoneFromText(normalizedRegion, combinedLocation);
    if (matchedId) {
      const matched = zones.find((z) => z.id === matchedId)!;
      return { fee: matched.fee, zoneLabel: matched.label };
    }

    if (normalizedRegion === "Greater Accra") {
      return { fee: DEFAULT_ACCRA_FEE, zoneLabel: "Greater Accra (Standard)" };
    }
    return { fee: DEFAULT_TAMALE_FEE, zoneLabel: "Tamale (Standard)" };
  }

  return {
    fee: OTHER_REGIONS_DELIVERY_FEE,
    zoneLabel: normalizedRegion ? `${normalizedRegion} (Regional)` : "Other Regions",
  };
}
