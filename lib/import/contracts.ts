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

const KEYWORD = /(?:^|\s)(?:חוזה|תוספת|טיוטת|טיוטה|חני?יה)(?=\s|$)/;

export function parseContractFileName(file: string): ParsedName {
  const dot = file.lastIndexOf(".");
  const ext = dot > 0 ? file.slice(dot + 1).toLowerCase() : "";
  const stem = clean(dot > 0 ? file.slice(0, dot) : file);
  // The address ends at the first dash with spaces around it (- – —), or else where the first keyword starts.
  const dash = stem.match(/\s[-–—]\s/);
  const keyword = stem.match(KEYWORD);
  const cut = dash?.index ?? keyword?.index ?? -1;
  let addressPart = clean(cut >= 0 ? stem.slice(0, cut) : stem);
  const rest = clean(cut >= 0 ? stem.slice(cut + (dash ? dash[0].length : 0)) : "");

  let unit: string | null = null;
  const unitMatch = addressPart.match(/\s+(?:דירה|יחידת|יחידה)\s+(\S+)/);
  if (unitMatch) {
    unit = unitMatch[1];
    addressPart = clean(addressPart.replace(unitMatch[0], " "));
  }

  const kind: FileKind = /תוספת/.test(rest)
    ? "addendum"
    : /טיוט/.test(rest)
      ? "draft"
      : /חני?יה/.test(rest)
        ? "parking"
        : "contract";
  const tenant = clean(rest.replace(/(?:^|\s)(?:טיוטת|טיוטה|תוספת|חוזה|חנייה|חניה)(?=\s|$)/g, " "));
  return { addressPart, unit, kind, tenant, ext };
}

/** The file's address must be the apartment's street and number, followed by nothing or by the apartment's city. */
function streetMatches(addressPart: string, a: Apartment): boolean {
  const file = streetKey(addressPart);
  const street = streetKey(a.address);
  if (!street || !file.startsWith(street)) return false;
  const after = file.slice(street.length);
  return after === "" || after === streetKey(a.city); // "הרצל 15א", "הרצל 150" and "הרצל 15 רמת גן" are not "הרצל 15"
}

function unitMatches(parsed: ParsedName, a: Apartment): boolean {
  return parsed.unit === null || a.unit === parsed.unit;
}

/** A unit of letters only (כרם, סאלוף…), with no digit in it. */
const isNamedUnit = (unit: string) => !/\d/.test(unit);

function addressMatches(parsed: ParsedName, a: Apartment, apartments: Apartment[]): boolean {
  if (streetMatches(parsed.addressPart, a) && unitMatches(parsed, a)) return true;
  // A named unit identifies the apartment even when the file names another street, but only when no other
  // apartment in the list has a unit by that name. Units with a digit (12, 3א) always need the street.
  if (parsed.unit && isNamedUnit(parsed.unit) && a.unit === parsed.unit) {
    return apartments.filter((x) => x.unit === parsed.unit).length === 1;
  }
  return false;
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

  const atAddress = apartments.filter((a) => addressMatches(parsed, a, apartments));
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
