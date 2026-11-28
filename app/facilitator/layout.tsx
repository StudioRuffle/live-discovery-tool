// Facilitator screens sit on flat deep maroon (no glow image; that's for the
// attendee flow). Pages render transparent <main>s on top of it.
export default function FacilitatorLayout({ children }: { children: React.ReactNode }) {
  return <div className="relative min-h-screen bg-ink">{children}</div>;
}
