"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/client";
import { MIN_PASSWORD } from "@/config/accounts";

/** After logging in with a temporary password from the admin. */
export default function NewPassword() {
  const router = useRouter();
  const [current, setCurrent] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  return (
    <div className="overlay">
      <form
        className="dialog small"
        role="dialog"
        aria-modal="true"
        aria-labelledby="newpass"
        onSubmit={async (e) => {
          e.preventDefault();
          setError("");
          try {
            await api("/api/auth/password", "POST", { current, password });
            router.refresh();
          } catch (err) {
            setError((err as Error).message);
          }
        }}
      >
        <h2 id="newpass">Choose your own password</h2>
        <p style={{ margin: 0 }}>You logged in with a temporary password from the admin.</p>
        <label className="field">
          Temporary password
          <input className="in" type="password" autoComplete="current-password" required value={current} onChange={(e) => setCurrent(e.target.value)} />
        </label>
        <label className="field">
          New password
          <input className="in" type="password" autoComplete="new-password" minLength={MIN_PASSWORD} required value={password} onChange={(e) => setPassword(e.target.value)} />
        </label>
        {error && <div className="error">{error}</div>}
        <button className="btn">Save</button>
      </form>
    </div>
  );
}
