import type { createServiceRoleClient } from "@/lib/supabase/server";

// Region ZIP lists (HANDOFF.md §50). The database enforces the rules
// (migration 0075); this module only previews what a change would do so the
// admin can confirm moves before saving, and turns the rules' errors into
// plain messages.

type Service = ReturnType<typeof createServiceRoleClient>;

/** Splits free text ("60201, 60202\n60203") into ZIPs; reports any that aren't 5 digits. */
export function parseZips(input: string[] | string): { zips: string[]; invalid: string[] } {
  const raw = (Array.isArray(input) ? input : input.split(/[\s,;]+/)).map((z) => z.trim()).filter(Boolean);
  const unique = Array.from(new Set(raw));
  return {
    zips: unique.filter((z) => /^\d{5}$/.test(z)).sort(),
    invalid: unique.filter((z) => !/^\d{5}$/.test(z)),
  };
}

export type ZipChangePreview = {
  added: Array<{
    zip: string;
    /** Region the ZIP is taken from (a move), or null if it was in no region. */
    fromRegion: { id: string; name: string } | null;
    /** Vendors that move with the ZIP. */
    vendorsMoving: number;
    /** Waitlisted vendors that go to pending review (only if this region is active). */
    waitlistedReleased: number;
  }>;
  removed: Array<{
    zip: string;
    /** Non-draft vendors in this region with that ZIP. Any blocks the removal. */
    vendors: number;
  }>;
  /** True when a removal would strand vendors: saving is refused. */
  blocked: boolean;
  /** True when any added ZIP comes from another region: the admin must confirm. */
  hasMoves: boolean;
};

/**
 * What setting `regionId`'s ZIPs to `zips` would do. `regionId` null = a
 * region being created (no current ZIPs, assumed active).
 */
export async function previewZipChange(service: Service, regionId: string | null, zips: string[]): Promise<ZipChangePreview> {
  const { data: regions, error: regionsError } = await service.from("regions").select("id, name, zip_codes, is_active");
  if (regionsError) throw regionsError;
  const self = regionId ? regions?.find((r) => r.id === regionId) : null;
  if (regionId && !self) throw new Error("Region not found");
  const current = self?.zip_codes ?? [];
  const isActive = self ? self.is_active : true;

  const added = zips.filter((z) => !current.includes(z));
  const removed = current.filter((z) => !zips.includes(z));
  const touched = [...added, ...removed];

  const { data: vendors, error: vendorsError } = touched.length
    ? await service.from("vendors").select("zip, region_id, status").in("zip", touched).is("deleted_at", null)
    : { data: [], error: null };
  if (vendorsError) throw vendorsError;

  const ownerOf = (zip: string) => regions?.find((r) => r.id !== regionId && r.zip_codes.includes(zip)) ?? null;

  const addedRows = added.map((zip) => {
    const owner = ownerOf(zip);
    return {
      zip,
      fromRegion: owner ? { id: owner.id, name: owner.name } : null,
      vendorsMoving: owner ? (vendors ?? []).filter((v) => v.zip === zip && v.region_id === owner.id).length : 0,
      waitlistedReleased: isActive ? (vendors ?? []).filter((v) => v.zip === zip && v.status === "waitlisted").length : 0,
    };
  });
  const removedRows = removed.map((zip) => ({
    zip,
    vendors: (vendors ?? []).filter((v) => v.zip === zip && v.region_id === regionId && v.status !== "draft").length,
  }));

  return {
    added: addedRows,
    removed: removedRows,
    blocked: removedRows.some((r) => r.vendors > 0),
    hasMoves: addedRows.some((r) => r.fromRegion),
  };
}

/** Saves a region's ZIPs through the 0075 RPC (moves included); returns a plain error message or null. */
export async function saveRegionZips(service: Service, regionId: string, zips: string[]): Promise<string | null> {
  const { error } = await service.rpc("admin_set_region_zip_codes", { p_region_id: regionId, p_zip_codes: zips });
  return error ? error.message : null;
}
