"use client";
import { useEffect, useState, type FormEvent } from "react";

export default function StaffMfaPage() {
  const [factors, setFactors] = useState<Array<{ id: string; name: string }>>([]);
  const [factorId, setFactorId] = useState("");
  const [code, setCode] = useState("");
  const [message, setMessage] = useState("Checking your authenticator…");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    fetch("/api/auth/mfa", { cache: "no-store" }).then(async response => {
      if (!response.ok) throw new Error();
      const { data } = await response.json();
      setFactors(data);
      setFactorId(data[0]?.id || "");
      setMessage(data.length ? "" : "No verified authenticator. Contact your account administrator for secure enrollment.");
    }).catch(() => setMessage("Staff session unavailable. Sign in again or contact your administrator."));
  }, []);
  async function verify(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/auth/mfa", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ factorId, code }),
      });
      if (!response.ok) throw new Error();
      window.location.assign("/admin");
    } catch { setMessage("Verification failed. Check your code and try again."); }
    finally { setBusy(false); setCode(""); }
  }
  return (
    <main className="mx-auto max-w-md p-8 space-y-5">
      <h1 className="text-2xl font-serif">Staff verification</h1>
      <p>Enter the six-digit code from your enrolled authenticator.</p>
      {factors.length > 0 && <form onSubmit={verify} className="space-y-4">
        <label className="block">Authenticator
          <select className="block w-full border rounded p-2" value={factorId} onChange={e => setFactorId(e.target.value)}>
            {factors.map(f => <option key={f.id} value={f.id}>{f.name}</option>)}
          </select>
        </label>
        <label className="block">Verification code
          <input className="block w-full border rounded p-2" autoComplete="one-time-code" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} required value={code} onChange={e => setCode(e.target.value)} />
        </label>
        <button disabled={busy} className="w-full rounded bg-stone-900 p-3 text-white disabled:opacity-50" type="submit">{busy ? "Verifying…" : "Verify"}</button>
      </form>}
      <p role="status">{message}</p>
      <a href="/login" className="underline">Return to sign in</a>
    </main>
  );
}
