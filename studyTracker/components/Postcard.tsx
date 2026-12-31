"use client";
import { useEffect, useState } from "react";
import Dialog from "./Dialog";
import { BASE_PATH } from "@/config/base-path";
import { api } from "@/lib/client";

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

/** The postcard to invite a friend who has no account: a few words, the link and the invite code. */
export default function Postcard({ invite, onClose }: { invite: SiteInvite; onClose: () => void }) {
  const [words, setWords] = useState(`Come and study with me at my airport! My username there is ${invite.username}.`);
  const [told, setTold] = useState("");
  const link = `${window.location.origin}${BASE_PATH}${invite.code ? `/join/${encodeURIComponent(invite.code)}` : "/register"}`;
  // All in one text: some apps drop the link or the words when they come apart.
  const text = [words.trim(), link, invite.code && `Invite code: ${invite.code}`].filter(Boolean).join("\n\n");
  const copyAll = async () => setTold((await copy(text)) ? "Copied. Paste it in a message to your friend." : "Your browser does not allow copying. Select the link and the code yourself.");
  const share = async () => {
    setTold("");
    try {
      await navigator.share({ text });
    } catch (e) {
      // Closing the share menu is not a problem to tell.
      if ((e as Error).name !== "AbortError") await copyAll();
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
        <textarea className="in" aria-label="Your words" value={words} maxLength={400} onChange={(e) => setWords(e.target.value)} />
        <div>
          <span className="postcard-stamp" aria-hidden="true">
            AIR MAIL
          </span>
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
      <div className="row">
        {canShare() && (
          <button type="button" className="btn go" onClick={share}>
            Share…
          </button>
        )}
        <button type="button" className={`btn ${canShare() ? "ghost" : "go"}`} onClick={copyAll}>
          {canShare() ? "Copy" : "Copy the invitation"}
        </button>
      </div>
      {told && (
        <p className="postcard-told" role="status">
          {told}
        </p>
      )}
    </Dialog>
  );
}
