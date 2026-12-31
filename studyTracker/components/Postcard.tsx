"use client";
import { useEffect, useRef, useState } from "react";
import Dialog from "./Dialog";
import { BASE_PATH } from "@/config/base-path";
import { api } from "@/lib/client";
import { cardPicture, photoOf, PHOTO_H, PHOTO_W } from "@/lib/postcard-art";
import type { IsoModel } from "@/lib/iso";
import type { GatePlane } from "@/lib/social";

/** `open`: people can create an account. `code`: "" when no code is needed. */
export type SiteInvite = { open: boolean; code: string; username: string };

/** What a friend from outside needs. Null: not known yet, or nobody can create an account. */
export function useSiteInvite() {
  const [invite, setInvite] = useState<SiteInvite | null>(null);
  useEffect(() => {
    api<SiteInvite>("/api/invite").then((r) => r.open && setInvite(r), () => {});
  }, []);
  return invite;
}

const canShare = () => typeof navigator.share === "function";

/** Put a text on the clipboard. The old way is for a page without https. */
async function copy(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const box = document.createElement("textarea");
    box.value = text;
    box.style.cssText = "position:fixed;opacity:0";
    (document.querySelector(".dialog") ?? document.body).append(box);
    box.select();
    const done = document.execCommand("copy");
    box.remove();
    return done;
  }
}

/** `id`: the place of this postcard in the link. */
export type PostcardStart = { id: string; name: string; model: IsoModel; plane: GatePlane };

const base64 = (b: Blob) =>
  new Promise<string>((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result).split(",")[1]);
    r.onerror = () => rej(r.error);
    r.readAsDataURL(b);
  });

/** After the last key, before the picture of the link is made again. */
const PAUSE_MS = 700;

/**
 * The postcard to invite a friend who has no account: a photo of my island, a
 * few words, the link and the invite code. The link shows the card as its
 * picture in other apps, so the picture is sent to the server while I write.
 */
export default function Postcard({ invite, onClose }: { invite: SiteInvite; onClose: () => void }) {
  const [words, setWords] = useState(`Come and study with me at my airport! My username there is ${invite.username}.`);
  const [told, setTold] = useState("");
  const [card, setCard] = useState<PostcardStart | null>(null);
  /** The server did not answer: share without the picture. */
  const [plain, setPlain] = useState(false);
  /** The words on the picture that the server has. */
  const [saved, setSaved] = useState<string | null>(null);
  /** The card as an image, with the words that are on it. */
  const [pic, setPic] = useState<{ words: string; file: File } | null>(null);
  const shown = useRef<HTMLCanvasElement>(null);
  const photo = useRef<HTMLCanvasElement | null>(null);
  const once = useRef(false);
  useEffect(() => {
    if (once.current) return;
    once.current = true;
    api<PostcardStart>("/api/postcard", "POST", {}).then(setCard, () => setPlain(true));
  }, []);

  const site = window.location.host + BASE_PATH;
  const link = `${window.location.origin}${BASE_PATH}${invite.code ? `/join/${encodeURIComponent(invite.code)}${card ? `/${card.id}` : ""}` : `/register${card ? `?card=${card.id}` : ""}`}`;

  useEffect(() => {
    if (!card || !shown.current) return;
    photo.current = photoOf(card.model, card.plane);
    shown.current.getContext("2d")!.drawImage(photo.current, 0, 0);
  }, [card]);
  useEffect(() => {
    if (!card) return;
    let old = false;
    const id = setTimeout(
      async () => {
        try {
          const blob = await cardPicture(photo.current!, words, invite.code, site);
          if (old) return;
          setPic({ words, file: new File([blob], "postcard.jpg", { type: "image/jpeg" }) });
          await api("/api/postcard", "PUT", { id: card.id, words, picture: await base64(blob) });
          if (!old) setSaved(words);
        } catch {
          // The invitation still works, with the picture of the site.
          if (!old) setPlain(true);
        }
      },
      photo.current && saved !== null ? PAUSE_MS : 0,
    );
    return () => {
      old = true;
      clearTimeout(id);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [card, words]);
  const ready = plain || saved === words;

  const message = [words.trim(), invite.code && `Invite code: ${invite.code}`].filter(Boolean).join("\n\n");
  const copyAll = async () => setTold((await copy(`${message}\n\n${link}`)) ? "Copied. Paste it in a message to your friend." : "Your browser does not allow copying. Select the link and the code yourself.");
  /** The picture with the words, the code and the link. Where a browser can't send a picture: the text alone. */
  const share = async () => {
    setTold("");
    const text = `${message}\n\n${link}`;
    const both = pic?.words === words ? { files: [pic.file], text } : null;
    try {
      await navigator.share(both && navigator.canShare?.(both) ? both : { text });
    } catch (e) {
      // Closing the share menu is not a problem to tell.
      if ((e as Error).name !== "AbortError") copyAll();
    }
  };
  return (
    <Dialog label="Invite a friend with a postcard" className="postcard" onClose={onClose}>
      <div className="between">
        <h2>Wish you were here</h2>
        <button type="button" className="x" onClick={onClose} aria-label="Close">
          ✕
        </button>
      </div>
      <div className="postcard-sides">
        <figure>
          <canvas ref={shown} width={PHOTO_W} height={PHOTO_H} role="img" aria-label="Your plane over your island" />
          <figcaption>my airport</figcaption>
        </figure>
        <div>
          <textarea aria-label="Your words" value={words} maxLength={240} onChange={(e) => setWords(e.target.value)} />
          {invite.code && (
            <span>
              <span className="pass-lbl">Invite code</span>
              <b>{invite.code}</b>
            </span>
          )}
          <span>
            <span className="pass-lbl">Link</span>
            <span className="postcard-link">{link.replace(/^https?:\/\//, "")}</span>
          </span>
        </div>
      </div>
      <div className="row wrap">
        {canShare() && (
          <button type="button" className="btn go" disabled={!ready} onClick={share}>
            {ready ? "Share…" : "One moment…"}
          </button>
        )}
        <button type="button" className={`btn ${canShare() ? "ghost" : "go"}`} disabled={!ready} onClick={copyAll}>
          {canShare() ? "Copy" : "Copy the invitation"}
        </button>
      </div>
      <p className="lbl postcard-hint" role={told ? "status" : undefined}>
        {told || `${canShare() ? "“Share…” sends this card as a picture, with the link and the code. If an app keeps only the picture, use “Copy”. " : ""}In Messenger and other apps, the link shows this card too.`}
      </p>
    </Dialog>
  );
}
