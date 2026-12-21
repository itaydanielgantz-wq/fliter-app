"use client";

import { NEW_APARTMENT, apartmentLabel, type ContractApartment } from "@/lib/contracts/apartment";

/** "לאיזו דירה?": every apartment, then "דירה חדשה". One that already has a contract can't be picked. */
export function ApartmentSelect({
  apartments,
  value,
  onChange,
  ...rest
}: {
  apartments: ContractApartment[];
  value: string;
  onChange: (value: string) => void;
  id: string;
  disabled?: boolean;
  "aria-label"?: string;
  "aria-invalid"?: true;
  "aria-describedby"?: string;
}) {
  return (
    <select className="select" value={value} onChange={(e) => onChange(e.target.value)} required {...rest}>
      <option value="" disabled>
        בחרו דירה
      </option>
      <option value={NEW_APARTMENT}>דירה חדשה שעוד לא ברשימה</option>
      {apartments.map((a) => (
        <option key={a.id} value={a.id} disabled={a.hasContract}>
          {apartmentLabel(a)}
          {a.hasContract ? " (כבר יש חוזה)" : ""}
        </option>
      ))}
    </select>
  );
}
