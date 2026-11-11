/** Run after the browser has finished saving a boat or its public status. */
export async function refreshBoatPages(boatId: string): Promise<boolean> {
  try {
    const response = await fetch(`/api/admin/boats/${encodeURIComponent(boatId)}/refresh`, { method: "POST" });
    return response.ok;
  } catch {
    return false;
  }
}
