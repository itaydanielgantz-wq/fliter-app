"use client";

import { NEW_APARTMENT, type ContractApartment } from "@/lib/contracts/apartment";
import { ApartmentPicker } from "./ApartmentPicker";

/** "לאיזו דירה?": "דירה חדשה", then every apartment. One that already has a contract can't be picked. */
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
      apartments={apartments.map((a) => ({ ...a, disabled: a.hasContract, note: a.hasContract ? "כבר יש חוזה" : undefined }))}
      first={{ value: NEW_APARTMENT, label: "דירה חדשה שעוד לא ברשימה" }}
      required
      {...rest}
    />
  );
}
