"use client";

import { NEW_APARTMENT, type ContractApartment } from "@/lib/contracts/apartment";
import { ApartmentPicker } from "./ApartmentPicker";

/** "לאיזו דירה?": "דירה חדשה", then every apartment. For one that already has a contract, the file is its addendum. */
export function ApartmentSelect({
  apartments,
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
    <ApartmentPicker
      apartments={apartments.map((a) => ({ ...a, note: a.hasContract ? "יש חוזה, הקובץ יצורף כנספח" : undefined }))}
      first={{ value: NEW_APARTMENT, label: "דירה חדשה שעוד לא ברשימה" }}
      required
      {...rest}
    />
  );
}
