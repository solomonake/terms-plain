import { supabase } from "./supabaseClient";
import type { ExitListing } from "./types";

// What a signed-out visitor may read. Keep in step with the column grant in
// supabase_setup.sql: asking for any other column fails the whole query.
const PUBLIC_COLUMNS =
  "id, created_at, city, state, neighborhood, rent, deposit, lease_end_date, earliest_move_in_date, beds_baths, housing_type, description, reason, status";

export async function fetchActiveListings(): Promise<ExitListing[]> {
  if (!supabase) {
    return [];
  }
  const { data, error } = await supabase
    .from("exit_listings")
    .select(PUBLIC_COLUMNS)
    .eq("status", "active")
    .order("created_at", { ascending: false });

  if (error) {
    console.error("Error fetching listings:", error);
    return [];
  }

  return data || [];
}

export async function fetchListingById(id: string): Promise<ExitListing | null> {
  if (!supabase) {
    return null;
  }
  const {
    data: { session },
  } = await supabase.auth.getSession();
  const { data, error } = await supabase
    .from("exit_listings")
    .select(session ? `${PUBLIC_COLUMNS}, contact` : PUBLIC_COLUMNS)
    .eq("id", id)
    .eq("status", "active")
    .single<ExitListing>();

  if (error) {
    console.error("Error fetching listing:", error);
    return null;
  }

  return data;
}

export async function createListing(
  listing: Omit<ExitListing, "id" | "created_at" | "status"> & { contact: string }
): Promise<{ data: ExitListing | null; error: any }> {
  if (!supabase) {
    return { data: null, error: { message: "Supabase is not configured." } };
  }
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { data: null, error: { message: "Not authenticated" } };
  }

  const { data, error } = await supabase
    .from("exit_listings")
    .insert([
      {
        ...listing,
        user_id: user.id,
        status: "active",
      },
    ])
    .select()
    .single();

  return { data, error };
}

export async function softDeleteListing(id: string): Promise<{ error: any }> {
  if (!supabase) {
    return { error: { message: "Supabase is not configured." } };
  }
  const { error } = await supabase
    .from("exit_listings")
    .update({ status: "deleted" })
    .eq("id", id);

  return { error };
}

export async function checkIsOwner(listingId: string): Promise<boolean> {
  if (!supabase) {
    return false;
  }
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return false;
  }

  const { data } = await supabase
    .from("exit_listings")
    .select("user_id")
    .eq("id", listingId)
    .single();

  return data?.user_id === user.id;
}
