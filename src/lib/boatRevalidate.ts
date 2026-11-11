import "server-only";
import { revalidatePath } from "next/cache";
import { PUBLIC_LOCALES, localizedPath } from "@/lib/publicLocale";

/** Refresh the sitemap and every public view affected by a boat change. */
export function revalidateBoatPages(slug?: string | null) {
  revalidatePath("/sitemap.xml");

  for (const locale of PUBLIC_LOCALES) {
    revalidatePath(localizedPath(locale, "/"));
    revalidatePath(localizedPath(locale, "/services/brokerage"));
    revalidatePath(localizedPath(locale, "/gallery"));
    if (slug) revalidatePath(localizedPath(locale, `/services/brokerage/${slug}`));
  }
}
