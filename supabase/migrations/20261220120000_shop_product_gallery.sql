-- Extra product photos shown after the main photo (image_url) on the product page.
alter table public.shop_products add column gallery text[] not null default '{}';
