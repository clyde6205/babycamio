const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}";

/**
 * Finds the private viewer key in whatever a parent pastes: a full link, a link without
 * "https://", a whole WhatsApp/Messenger message containing the link, or a bare room UUID.
 * Only babycam.io viewer links are accepted; returns null when none is found.
 */
export function extractViewerKey(input: string): string | null {
  const text = (input || "").trim();
  if (!text) return null;
  const link = text.match(new RegExp(`(?:^|[\\s(<"'])(?:https?:\\/\\/)?(?:www\\.)?babycam\\.io\\/viewer\\/(${UUID})(?=$|[\\s/?#)>"'.,!])`, "i"));
  if (link) return link[1].toLowerCase();
  const bare = text.match(new RegExp(`^${UUID}$`, "i"));
  return bare ? bare[0].toLowerCase() : null;
}
