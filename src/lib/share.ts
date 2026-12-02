import { Capacitor } from "@capacitor/core";

/** Public base for every link people share — always the live domain, never the app's internal address. */
export const PUBLIC_BASE = "https://babycam.io";
/** roomKey must be a revocable invitation token, never a room primary key. */
export const viewerLink = (roomKey: string) => `${PUBLIC_BASE}/viewer/${encodeURIComponent(roomKey)}`;

export const isNative = () => Capacitor.isNativePlatform();

/** Opens an external link/app (WhatsApp, SMS, mail, Messenger) reliably in browser and Android app. */
export function openExternal(url: string) {
  if (isNative()) {
    window.location.href = url;
    return;
  }
  const anchor = document.createElement("a");
  anchor.href = url;
  if (/^https?:/.test(url)) { anchor.target = "_blank"; anchor.rel = "noopener noreferrer"; }
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
}

export const whatsappUrl = (text: string, phone?: string) =>
  `https://wa.me/${(phone || "").replace(/[^\d]/g, "")}?text=${encodeURIComponent(text)}`;
export const smsUrl = (text: string, phone?: string) => `sms:${(phone || "").replace(/[^\d+]/g, "")}?body=${encodeURIComponent(text)}`;
export const mailUrl = (to: string, subject: string, body: string) =>
  `mailto:${encodeURIComponent(to)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
export const telegramUrl = (url: string, text: string) =>
  `https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(text)}`;
export const facebookUrl = (url: string) => `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`;
export const messengerUrl = (url: string) =>
  /Android|iPhone|iPad/i.test(navigator.userAgent) ? `fb-messenger://share/?link=${encodeURIComponent(url)}` : facebookUrl(url);

/** Builds a branded PNG (title + QR + link) from a rendered QR canvas. */
export async function brandedQrBlob(qrCanvas: HTMLCanvasElement, title: string, url: string): Promise<Blob> {
  const width = 720;
  const height = 900;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d")!;
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, width, height);
  context.fillStyle = "#0a1628";
  context.fillRect(0, 0, width, 130);
  context.fillStyle = "#ffffff";
  context.font = "bold 44px sans-serif";
  context.textAlign = "center";
  context.fillText("BabyCam.io", width / 2, 82);
  context.fillStyle = "#0a1628";
  context.font = "bold 34px sans-serif";
  context.fillText(title.slice(0, 32), width / 2, 200);
  context.drawImage(qrCanvas, (width - 520) / 2, 230, 520, 520);
  context.fillStyle = "#475569";
  context.font = "24px sans-serif";
  context.fillText("Scan with your phone camera to watch live", width / 2, 800);
  context.font = "16px monospace";
  const printableUrl = url.replace(/^https:\/\//, "");
  const maxCharsPerLine = 68;
  const urlLines = printableUrl.match(new RegExp(`.{1,${maxCharsPerLine}}`, "g")) || [printableUrl];
  urlLines.slice(0, 2).forEach((line, index) => {
    context.fillText(line, width / 2, 840 + index * 22);
  });
  return new Promise((resolve) => canvas.toBlob((blob) => resolve(blob!), "image/png"));
}

const blobToBase64 = (blob: Blob) => new Promise<string>((resolve, reject) => {
  const reader = new FileReader();
  reader.onloadend = () => resolve(String(reader.result).split(",")[1]);
  reader.onerror = () => reject(reader.error);
  reader.readAsDataURL(blob);
});

const safeName = (name: string) => name.replace(/[^\w.-]+/g, "_").slice(-120) || `babycam-${Date.now()}`;

/** Browser download of a blob (real file, not a link). */
export function downloadBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = name;
  anchor.rel = "noopener";
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** Writes a blob into the Android app cache and returns its file URI (for sharing). */
async function writeCache(blob: Blob, fileName: string) {
  const { Filesystem, Directory } = await import("@capacitor/filesystem");
  const result = await Filesystem.writeFile({ path: safeName(fileName), data: await blobToBase64(blob), directory: Directory.Cache });
  return result.uri;
}

export interface SaveResult { ok: boolean; where: string }

/** Saves a real file onto the device. */
export async function saveFile(blob: Blob, fileName: string): Promise<SaveResult> {
  const name = safeName(fileName);
  if (isNative()) {
    try {
      const { Filesystem, Directory } = await import("@capacitor/filesystem");
      try { await Filesystem.requestPermissions(); } catch { /* not needed on newer Android */ }
      await Filesystem.writeFile({ path: `BabyCam/${name}`, data: await blobToBase64(blob), directory: Directory.Documents, recursive: true });
      return { ok: true, where: `Documents › BabyCam › ${name}` };
    } catch {
      try {
        const { Share } = await import("@capacitor/share");
        await Share.share({ title: name, files: [await writeCache(blob, name)], dialogTitle: "Save or send file" });
        return { ok: true, where: "the app you picked" };
      } catch (error: any) {
        if (/cancel/i.test(String(error?.message))) return { ok: false, where: "" };
        throw error;
      }
    }
  }
  downloadBlob(blob, name);
  return { ok: true, where: "your Downloads folder" };
}

/** Fetches a remote file and saves it as a real file on the device. */
export async function downloadFromUrl(url: string, fileName: string): Promise<SaveResult> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Download failed (${response.status})`);
  return saveFile(await response.blob(), fileName);
}

/** Sends the actual file through the phone's share menu. Returns false if it fell back to download. */
export async function shareFile(blob: Blob, fileName: string, text = ""): Promise<boolean> {
  if (isNative()) {
    try {
      const { Share } = await import("@capacitor/share");
      await Share.share({ title: "BabyCam.io", text: text || undefined, files: [await writeCache(blob, fileName)], dialogTitle: "Send with" });
      return true;
    } catch (error: any) {
      if (/cancel/i.test(String(error?.message))) return true;
      await saveFile(blob, fileName);
      return false;
    }
  }
  const file = new File([blob], safeName(fileName), { type: blob.type || "application/octet-stream" });
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], text: text || undefined }); return true; }
    catch (error: any) { if (error?.name === "AbortError") return true; }
  }
  downloadBlob(blob, safeName(fileName));
  return false;
}

/** Shares the QR picture through the phone's share sheet. */
export const shareImage = (blob: Blob, fileName: string, text: string, url: string) => shareFile(blob, fileName, `${text}\n${url}`);

/** Phone's own share sheet for the link. */
export async function shareLink(title: string, text: string, url: string): Promise<boolean> {
  if (isNative()) {
    try {
      const { Share } = await import("@capacitor/share");
      await Share.share({ title, text, url, dialogTitle: "Share with" });
      return true;
    } catch (error: any) {
      if (/cancel/i.test(String(error?.message))) return true;
      openExternal(whatsappUrl(`${text}\n${url}`));
      return true;
    }
  }
  if (typeof navigator.share === "function") {
    try { await navigator.share({ title, text, url }); } catch { /* cancelled */ }
    return true;
  }
  return false;
}

export async function copyText(text: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(text); return true; }
  catch {
    const textarea = document.createElement("textarea");
    textarea.value = text;
    document.body.appendChild(textarea);
    textarea.select();
    const copied = document.execCommand("copy");
    textarea.remove();
    return copied;
  }
}

// ─── Share grants ──────────────────────────────────────────────────────────

/** Marker email for "anyone with this link" grants (QR / WhatsApp / copy link). */
export const LINK_ACCESS_EMAIL = "link-access@babycam.io";

/**
 * Returns the room's active "anyone with the link" token, creating one if needed.
 * Reusing one grant per room keeps the link stable, so a QR code that was printed
 * or sent yesterday still works today until the owner revokes it.
 */
export async function getOrCreateRoomLink(roomId: string, ownerId: string): Promise<string> {
  const { supabase } = await import("@/integrations/supabase/client");
  const { data: existing, error: readError } = await supabase
    .from("shared_access")
    .select("access_code")
    .eq("room_id", roomId)
    .eq("granted_by", ownerId)
    .eq("shared_with_email", LINK_ACCESS_EMAIL)
    .eq("is_active", true)
    .order("created_at", { ascending: false })
    .limit(1);
  if (readError) throw readError;
  if (existing?.[0]?.access_code) return existing[0].access_code;

  const token = crypto.randomUUID();
  const { error } = await supabase.from("shared_access").insert({
    room_id: roomId,
    granted_by: ownerId,
    shared_with_email: LINK_ACCESS_EMAIL,
    access_code: token,
    is_active: true,
  });
  if (error) throw error;
  return token;
}

/**
 * Revokes a share or email invitation and disconnects anyone watching through it.
 * Falls back to a direct database revoke if the revoke service is unreachable,
 * so the link is always blocked for new viewers.
 */
export async function revokeAccess(kind: "share" | "invitation", id: string): Promise<{ disconnected: number }> {
  const { supabase } = await import("@/integrations/supabase/client");
  const { data, error } = await supabase.functions.invoke("revoke-share", { body: { kind, id } });
  if (!error && data?.revoked) return { disconnected: Number(data.disconnected) || 0 };

  const fallback = kind === "share"
    ? await supabase.from("shared_access").update({ is_active: false }).eq("id", id)
    : await supabase.from("camera_invitations").update({ expires_at: new Date().toISOString() }).eq("id", id);
  if (fallback.error) throw fallback.error;
  return { disconnected: 0 };
}

/** Human-readable label for a grant row. */
export const grantLabel = (email: string) => (email === LINK_ACCESS_EMAIL ? "Anyone with the link / QR" : email);

// ─── Messaging channels ────────────────────────────────────────────────────

export const viberUrl = (text: string) => `viber://forward?text=${encodeURIComponent(text)}`;
export const lineUrl = (text: string) => `https://line.me/R/share?text=${encodeURIComponent(text)}`;
export const xUrl = (url: string, text: string) =>
  `https://x.com/intent/post?text=${encodeURIComponent(text)}&url=${encodeURIComponent(url)}`;
export const vkUrl = (url: string, title: string) =>
  `https://vk.com/share.php?url=${encodeURIComponent(url)}&title=${encodeURIComponent(title)}`;
export const redditUrl = (url: string, title: string) =>
  `https://www.reddit.com/submit?url=${encodeURIComponent(url)}&title=${encodeURIComponent(title)}`;
export const linkedinUrl = (url: string) =>
  `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(url)}`;

export type ShareChannel =
  | "whatsapp" | "messenger" | "viber" | "telegram" | "line" | "sms" | "facebook" | "x" | "vk" | "email";

/**
 * Most-used messaging apps first for the viewer's language/region, so grandparents in
 * Manila, Tokyo, Moscow or Lagos see the app they actually use at the top.
 */
export function channelOrder(language: string): ShareChannel[] {
  const lang = (language || "en").toLowerCase();
  const base = lang.split("-")[0];
  const byRegion: Record<string, ShareChannel[]> = {
    ph: ["messenger", "viber", "whatsapp", "sms", "telegram", "facebook", "line", "x", "email", "vk"],
    line: ["line", "whatsapp", "messenger", "sms", "facebook", "x", "telegram", "viber", "email", "vk"],
    cis: ["telegram", "whatsapp", "viber", "vk", "sms", "messenger", "x", "facebook", "email", "line"],
    viber: ["viber", "whatsapp", "messenger", "telegram", "sms", "facebook", "x", "email", "line", "vk"],
    persian: ["telegram", "whatsapp", "sms", "messenger", "viber", "x", "facebook", "email", "line", "vk"],
    us: ["sms", "messenger", "whatsapp", "facebook", "email", "x", "telegram", "viber", "line", "vk"],
  };
  const region =
    ["tl", "ceb", "ilo", "hil"].includes(base) ? "ph" :
    ["ja", "th", "zh-hant"].includes(lang) || base === "th" || base === "ja" ? "line" :
    ["ru", "uk", "be", "kk", "ky", "uz", "tg", "az", "hy", "ka"].includes(base) ? "cis" :
    ["bg", "sr", "mk", "el"].includes(base) ? "viber" :
    ["fa", "ps"].includes(base) ? "persian" :
    lang === "en-us" ? "us" : "";
  return byRegion[region] ?? ["whatsapp", "messenger", "telegram", "sms", "viber", "facebook", "line", "x", "email", "vk"];
}
