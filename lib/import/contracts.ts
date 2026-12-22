// Matches the client's contract files ("<address> [דירה N] - חוזה <tenant>.doc") to apartments already in the
// database, by address and tenant. Pure: no I/O. Only file NAMES are read here; the files are attached as they
// are, unread (no AI extraction, so no ID number from inside a contract reaches a database field).

export type Apartment = {
  propertyId: string;
  address: string;
  city: string;
  unit: string | null;
  leaseId: string | null; // the active lease, null when the apartment is vacant
  tenants: string[];
};

export type FileKind = "contract" | "addendum" | "draft" | "parking";
export type ParsedName = { addressPart: string; unit: string | null; kind: FileKind; tenant: string; ext: string };

export type ContractMatch = {
  file: string;
  parsed: ParsedName;
  match: { propertyId: string; leaseId: string; kind: "contract" | "addendum"; by: "address_and_tenant" | "address_only" } | null;
  reason?: string;
};

const clean = (s: string) => s.replace(/\s+/g, " ").trim();
/** For comparing street names: no spaces, no ו/י (spelling varies), no geresh or punctuation. */
const streetKey = (s: string) => s.replace(/[\s,.'"׳״’`\-()וי]/g, "");
const wordKey = (s: string) => s.replace(/[.'"׳״’`\-()]/g, "");

export function parseContractFileName(file: string): ParsedName {
  const dot = file.lastIndexOf(".");
  const ext = dot > 0 ? file.slice(dot + 1).toLowerCase() : "";
  const stem = clean(dot > 0 ? file.slice(0, dot) : file);
  const sep = stem.indexOf(" - ");
  let addressPart = sep >= 0 ? stem.slice(0, sep) : stem;
  const rest = sep >= 0 ? stem.slice(sep + 3) : "";

  let unit: string | null = null;
  const unitMatch = addressPart.match(/\s+(?:דירה|יחידת|יחידה)\s+(\S+)/);
  if (unitMatch) {
    unit = unitMatch[1];
    addressPart = clean(addressPart.replace(unitMatch[0], " "));
  }

  const kind: FileKind = /תוספת/.test(rest)
    ? "addendum"
    : /טיוטת/.test(rest)
      ? "draft"
      : /חני?יה/.test(rest)
        ? "parking"
        : "contract";
  const tenant = clean(rest.replace(/(?:^|\s)(?:טיוטת|תוספת|חוזה|חנייה|חניה)(?=\s|$)/g, " "));
  return { addressPart, unit, kind, tenant, ext };
}

function streetMatches(addressPart: string, address: string): boolean {
  const file = streetKey(addressPart);
  const street = streetKey(address);
  if (!street || !file.startsWith(street)) return false;
  return !/\d/.test(file.charAt(street.length)); // "הרצל 150" is not "הרצל 15"
}

function unitMatches(parsed: ParsedName, a: Apartment): boolean {
  return parsed.unit === null || a.unit === parsed.unit;
}

/** Named units (כרם, סאלוף…) identify the apartment on their own, even when the file names another street. */
function addressMatches(parsed: ParsedName, a: Apartment): boolean {
  if (parsed.unit && !/^\d+$/.test(parsed.unit)) return a.unit === parsed.unit;
  return streetMatches(parsed.addressPart, a.address) && unitMatches(parsed, a);
}

function tenantMatches(tenant: string, a: Apartment): boolean {
  const words = new Set(a.tenants.flatMap((t) => t.split(/\s+/)).map(wordKey));
  const tokens = tenant.split(/\s+/).map(wordKey).filter(Boolean);
  if (!tokens.length) return false;
  return tokens.every((t) => words.has(t) || (t.startsWith("ו") && t.length > 2 && words.has(t.slice(1))));
}

const describe = (a: Apartment) => `${a.address}${a.unit ? `, דירה ${a.unit}` : ""}`;

export function matchContractFile(file: string, apartments: Apartment[]): ContractMatch {
  const parsed = parseContractFileName(file);
  const none = (reason: string): ContractMatch => ({ file, parsed, match: null, reason });

  const atAddress = apartments.filter((a) => addressMatches(parsed, a));
  if (parsed.kind === "draft") return none("טיוטה, לא חוזה חתום: לא מצורפת");
  if (parsed.kind === "parking") return none("חוזה חנייה: אין לו חוזה דירה מתאים");

  if (parsed.tenant) {
    const both = atAddress.filter((a) => tenantMatches(parsed.tenant, a));
    if (both.length === 1) {
      const a = both[0];
      if (!a.leaseId) return none(`הדירה ${describe(a)} פנויה ואין לה חוזה פעיל`);
      return { file, parsed, match: { propertyId: a.propertyId, leaseId: a.leaseId, kind: parsed.kind, by: "address_and_tenant" } };
    }
    if (both.length > 1) return none(`כמה דירות מתאימות: ${both.map(describe).join(" / ")}`);
    const tenantElsewhere = apartments.filter((a) => tenantMatches(parsed.tenant, a));
    if (atAddress.length && !tenantElsewhere.length) return none(`השוכר "${parsed.tenant}" לא רשום בכתובת הזו`);
    if (tenantElsewhere.length)
      return none(`הכתובת לא תואמת: שוכר בשם הזה רשום ב${tenantElsewhere.map(describe).join(" / ")}`);
    if (atAddress.length) return none(`השוכר "${parsed.tenant}" לא רשום בכתובת הזו`);
    return none("לא נמצאה דירה בכתובת הזו");
  }

  if (atAddress.length === 1) {
    const a = atAddress[0];
    if (!a.leaseId) return none(`הדירה ${describe(a)} פנויה ואין לה חוזה פעיל`);
    return { file, parsed, match: { propertyId: a.propertyId, leaseId: a.leaseId, kind: parsed.kind, by: "address_only" } };
  }
  if (atAddress.length > 1) return none(`אין שם שוכר בקובץ, ויש ${atAddress.length} דירות בכתובת הזו`);
  return none("לא נמצאה דירה בכתובת הזו");
}
