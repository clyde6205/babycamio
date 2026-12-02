import { supabase } from "@/integrations/supabase/client";

/** Upload a snapshot JPEG to the user's recordings folder and register it. */
export async function saveSnapshot(blob: Blob, userId: string, roomName: string) {
  const fileName = `babycam-snapshot-${new Date().toISOString().replace(/[:.]/g, "-")}.jpg`;
  const filePath = `${userId}/${fileName}`;
  const { error: uploadError } = await supabase.storage
    .from("recordings")
    .upload(filePath, blob, { contentType: "image/jpeg", upsert: false });
  if (uploadError) throw uploadError;
  const { error: rowError } = await supabase.from("recordings").insert({
    user_id: userId,
    room_name: roomName,
    file_path: filePath,
    file_size_bytes: blob.size,
    duration_seconds: 0,
    mime_type: "image/jpeg",
    trigger_type: "snapshot",
  });
  if (rowError) throw rowError;
  return filePath;
}

/** Offer the snapshot as a local download as well (works offline / signed-out). */
export function downloadBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
