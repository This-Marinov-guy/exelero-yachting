-- Shop: products with stock, and order requests paid offline (the team emails
-- payment details). Orders are only created through place_shop_order, which
-- the server calls with the secret key so stock checks and decrements are atomic.
begin;

create table public.shop_products (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name text not null check (length(trim(name)) between 1 and 160),
  description text not null default '',
  category text not null default '',
  sku text,
  price numeric(10, 2) not null check (price >= 0),
  stock integer not null default 0 check (stock >= 0),
  image_url text not null default '',
  status text not null default 'draft' check (status in ('draft', 'published')),
  sort_order integer not null default 0,
  translations jsonb not null default '{}'::jsonb check (jsonb_typeof(translations) = 'object'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index shop_products_public_order_idx on public.shop_products (sort_order, name)
  where status = 'published';

create table public.shop_orders (
  -- The visitor's request ID, so a retried submission returns the same order.
  id uuid primary key,
  order_number bigint generated always as identity (start with 1001) unique,
  status text not null default 'new'
    check (status in ('new', 'confirmed', 'shipped', 'completed', 'cancelled')),
  name text not null,
  email text not null,
  phone text not null,
  company_name text,
  company_vat text,
  company_address text,
  address text not null,
  city text not null,
  postal_code text not null,
  country text not null,
  note text,
  items jsonb not null check (jsonb_typeof(items) = 'array'),
  total numeric(10, 2) not null,
  locale text not null default 'en',
  internal_note text,
  customer_notified_at timestamptz,
  team_notified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index shop_orders_created_idx on public.shop_orders (created_at desc);

create function public.touch_shop_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger shop_products_updated_at before update on public.shop_products
for each row execute function public.touch_shop_updated_at();
create trigger shop_orders_updated_at before update on public.shop_orders
for each row execute function public.touch_shop_updated_at();

create function public.place_shop_order(p_id uuid, p_customer jsonb, p_lines jsonb)
returns public.shop_orders
language plpgsql security definer set search_path = '' as $$
declare
  saved public.shop_orders;
  line jsonb;
  product public.shop_products;
  qty integer;
  order_items jsonb := '[]'::jsonb;
  order_total numeric(10, 2) := 0;
begin
  select * into saved from public.shop_orders where id = p_id;
  if found then return saved; end if;

  if jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) = 0 then
    raise exception 'EMPTY_CART';
  end if;

  -- Lock products in a fixed order so concurrent orders cannot deadlock.
  for line in select value from jsonb_array_elements(p_lines) order by value ->> 'product_id' loop
    qty := (line ->> 'quantity')::integer;
    select * into product from public.shop_products
      where id = (line ->> 'product_id')::uuid and status = 'published'
      for update;
    if not found then
      raise exception 'UNAVAILABLE' using detail = line ->> 'product_id';
    end if;
    if qty < 1 or qty > product.stock then
      raise exception 'OUT_OF_STOCK' using detail = product.id::text;
    end if;
    update public.shop_products set stock = stock - qty where id = product.id;
    order_items := order_items || jsonb_build_object(
      'product_id', product.id, 'name', product.name, 'sku', product.sku,
      'price', product.price, 'quantity', qty
    );
    order_total := order_total + product.price * qty;
  end loop;

  insert into public.shop_orders (
    id, name, email, phone, company_name, company_vat, company_address,
    address, city, postal_code, country, note, items, total, locale
  ) values (
    p_id, p_customer ->> 'name', p_customer ->> 'email', p_customer ->> 'phone',
    nullif(p_customer ->> 'company_name', ''), nullif(p_customer ->> 'company_vat', ''),
    nullif(p_customer ->> 'company_address', ''), p_customer ->> 'address',
    p_customer ->> 'city', p_customer ->> 'postal_code', p_customer ->> 'country',
    nullif(p_customer ->> 'note', ''), order_items, order_total,
    coalesce(p_customer ->> 'locale', 'en')
  ) returning * into saved;
  return saved;
end;
$$;

revoke all on function public.place_shop_order(uuid, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.place_shop_order(uuid, jsonb, jsonb) to service_role;

-- Cancelling an order returns its items to stock; reopening takes them again
-- and fails (stock >= 0) when the items have been sold in the meantime.
create function public.shop_order_stock_on_status() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  item jsonb;
begin
  if (old.status = 'cancelled') = (new.status = 'cancelled') then return new; end if;
  for item in select value from jsonb_array_elements(new.items) order by value ->> 'product_id' loop
    update public.shop_products
      set stock = stock + (case when new.status = 'cancelled' then 1 else -1 end) * (item ->> 'quantity')::integer
      where id = (item ->> 'product_id')::uuid;
  end loop;
  return new;
end;
$$;

create trigger shop_orders_stock before update of status on public.shop_orders
for each row execute function public.shop_order_stock_on_status();

alter table public.shop_products enable row level security;
alter table public.shop_orders enable row level security;

grant select on public.shop_products to anon, authenticated;
grant insert, update, delete on public.shop_products to authenticated;
grant select on public.shop_orders to authenticated;
grant update (status, internal_note) on public.shop_orders to authenticated;

create policy "Public views published products" on public.shop_products
  for select to anon, authenticated using (status = 'published');
create policy "Account users view all products" on public.shop_products
  for select to authenticated using (true);
create policy "Account users create products" on public.shop_products
  for insert to authenticated with check (true);
create policy "Account users update products" on public.shop_products
  for update to authenticated using (true) with check (true);
create policy "Account users delete products" on public.shop_products
  for delete to authenticated using (true);

create policy "Account users view orders" on public.shop_orders
  for select to authenticated using (true);
create policy "Account users update orders" on public.shop_orders
  for update to authenticated using (true) with check (true);

commit;
