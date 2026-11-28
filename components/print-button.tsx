"use client";

// Opens the browser's print dialog; choosing "Save as PDF" there produces the
// document. The shared page has its own print layout (light, paged).
export function PrintButton({ className }: { className?: string }) {
  return (
    <button type="button" onClick={() => window.print()} className={className}>
      Download PDF
    </button>
  );
}
