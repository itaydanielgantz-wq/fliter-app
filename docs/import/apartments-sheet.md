# Importing the apartments sheet

Source: the client's Google Sheet "דירות פליטר" (header on row 5, one row per apartment), plus a Drive folder of
contract files. The sheet holds real names and phones: keep exports in `data/private/` (gitignored), never in git.

```
npm run import:apartments -- data/private/apartments.csv --dry-run   # report only
npm run import:apartments -- data/private/apartments.csv             # write to local Supabase
```

Writes go to local Supabase unless `SUPABASE_URL`/`SUPABASE_SERVICE_ROLE_KEY` point elsewhere, and a non-local URL
needs `--allow-remote` (only after Itay's yes). It refuses to write when properties exist, unless `--append`.

## Mapping

| Sheet column | Saved to |
|---|---|
| בעל דירה, טלפון בעל דירה | `owners.name`, `owners.phone` (one owner per name; most common phone wins) |
| רחוב ומס', עיר | `properties.address`, `properties.city` |
| ", דירה N" in the address, or "דירה N" in הערות; "יחידת X (רחוב N)" | `properties.unit` (and the street in brackets as the address) |
| שוכר, טלפון דייר | `lease_tenants.name`, `lease_tenants.phone` ("A וB" split only when there is a phone for each) |
| תאריך כניסה, תאריך יציאה | `leases.start_date`, `leases.end_date` |
| מחיר | `leases.rent` (above 100,000 = a sale price, not saved) |
| אופציה "שנה נוספת…" | `leases.option_months = 12` |
| קומה, מר, מעלית, מרפסת, חדרים, חניה, ממ״ד | `properties.floor`, `size_sqm`, `has_elevator`, `balcony`, `rooms`, `parking`, `has_safe_room` (migration 0006) |
| סוג, חוזה, הערות, חנייה להשכרה, תמונות | `properties.listing_type`, `contract_note`, `notes`, `parking_rental`, `has_photos` |
| מחיר of a vacant apartment | `properties.asking_price` (asked rent, or sale price for "מכירה + השכרה") |
| a second owner phone, or a contact name beside it | `owners.notes`, as written |
| אופציה as written | `leases.option_terms` |
| a date with no tenant and no start date | appended to `properties.notes` |
| — | `properties.status`: occupied when a lease was made (a tenant or a start date), else vacant |

Rows whose סוג is sale only ("מכירה") are skipped. `lease_tenants.id_number` is never set, only the columns above are
read, and a bare 9-digit number is never taken as a phone.

Bare 8-9 digit numbers (possible ID numbers) are removed from every cell before it is used.
Contract files are not imported: each goes through the upload flow and Li's "אשר ושמור".
