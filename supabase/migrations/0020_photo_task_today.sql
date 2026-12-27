-- The photo task of a vacated apartment is due the same day, so it opens Tal's list instead of waiting under "בהמשך"
-- (found in the simulation of 27.12.2026). Replaces the function of 0018 and changes no rows.
create or replace function public.on_property_status_change()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_due date := (now() at time zone 'Asia/Jerusalem')::date;
begin
  if new.status = 'occupied' and old.status <> 'occupied' then
    delete from public.listings where property_id = new.id;
    delete from public.reminders where property_id = new.id and listing_photos and done_at is null;
  elsif new.status = 'vacant' and old.status = 'occupied' then
    if extract(dow from v_due) = 6 then -- Saturday
      v_due := v_due + 1;
    end if;
    insert into public.reminders (text, due_date, property_id, assignee, listing_photos)
    values ('לצלם את הדירה לפרסום', v_due, new.id, 'tal', true);
  end if;
  return new;
end;
$$;
