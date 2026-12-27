# Shop

Public pages: `/shop` (catalog with category filter), `/shop/<slug>` (product) and `/shop/cart` (cart and order request). The homepage shows up to four in-stock products under the featured yachts, and the main menu links to the shop.

There is no online payment. A visitor sends an order request with contact details, a delivery address and, optionally, company invoice details. The team emails an invoice with payment details.

## Setup

1. Apply `supabase/migrations/20261218100000_shop.sql`. It adds `shop_products`, `shop_orders` and the `place_shop_order` function.
2. Orders are saved with the same server credentials as inquiries: `SUPABASE_SECRET_KEY` (or the legacy service-role key), or `SUPABASE_DB_URL`.
3. Emails use the existing `GMAIL_*` settings. The customer receives a branded confirmation (in the language they ordered in); every address in `NOTIFICATION_TO_EMAIL` receives the order notification.
4. Product photos upload through the existing Google Drive image setup into a `Shop` folder.

## Stock and orders

- Placing an order checks and reduces stock in one database transaction. Draft products, unknown products and quantities above stock are rejected, and the cart reloads current stock.
- The visitor's request ID is the order ID, so a retried submission returns the same order without reserving stock twice.
- Cancelling an order returns its items to stock. Reopening a cancelled order reserves them again and fails when the stock has since been sold.
- Saving a product only overwrites stock if no order changed it while the editor was open.
- The order is saved before email is attempted. A failed email shows **Email pending** in the account with a **Retry email** action.
- Orders cannot be deleted from the account; cancel them instead.

## Account

`/account?tab=shop-orders` lists orders (open orders first) with status New, Invoice sent, Shipped, Completed or Cancelled, and an internal note. Status changes are not emailed to the customer.

`/account?tab=shop-products` adds and edits products: name, category, SKU, price incl. VAT in euros, stock, a main photo plus up to 8 more, description and visibility. Product text is translated automatically when `OPENAI_API_KEY` is set, whenever it changes or has no translations yet. Product addresses are readable and unique, like boat listings: `name`, `name-2`.

### Import from a sheet

**Import from sheet** on the products page reads a `.csv` or `.xlsx` file in the template's columns: `sku, name, category, price, stock, description, image_urls, published`. Rows match existing products by SKU; a new SKU adds a product and needs a name and price. Empty cells keep the current value, so stock is only overwritten when the sheet sets it. `image_urls` holds up to 9 https links separated by `|`; the first is the main photo. The server downloads each one into the Drive `Shop` folder and the shop only ever shows those copies. Leaving `image_urls` empty keeps the current photos, so photos can be added later by importing again or in the editor. A product marked published without a photo is saved as a draft.
