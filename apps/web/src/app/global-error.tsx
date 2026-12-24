"use client";

/** Last resort when even the page frame fails. Plain, in all three languages, with no dependencies. */
export default function GlobalError({ reset }: { error: Error; reset: () => void }) {
  return (
    <html lang="ar" dir="rtl">
      <body style={{ fontFamily: "system-ui, sans-serif", margin: 0, padding: "48px 24px", background: "#E4E6E3", color: "#24282C" }}>
        <main style={{ maxWidth: 560, margin: "0 auto", display: "grid", gap: 16 }}>
          <h1 style={{ margin: 0 }}>حدث خطأ. حاول مجدداً بعد قليل.</h1>
          <p lang="he" dir="rtl" style={{ margin: 0 }}>
            משהו השתבש. נסו שוב בעוד רגע.
          </p>
          <p lang="en" dir="ltr" style={{ margin: 0 }}>
            Something went wrong. Try again in a moment.
          </p>
          <button type="button" onClick={reset} style={{ justifySelf: "start", padding: "12px 20px", borderRadius: 999, border: 0, background: "#E9B714", color: "#24282C", fontWeight: 700, cursor: "pointer" }}>
            حاول مجدداً / לנסות שוב / Try again
          </button>
        </main>
      </body>
    </html>
  );
}
