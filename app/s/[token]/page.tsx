import { Fragment } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { LogoMark } from "@/components/logo";
import { PrintButton } from "@/components/print-button";
import { ProofPoints } from "@/components/proof-points";
import { ChapterLinks, MobileMenu, ModeToggle, ReadingProvider, Reveal, ScrollProgress, SectionDetail } from "@/components/strategy-motion";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Evidence } from "@/lib/brand/evidence";
import type { SectionContent } from "@/lib/brand/generate";
import { SECTIONS } from "@/lib/brand/sections";
import { themeCss } from "@/lib/brand/theme";
import { loadTheme } from "@/lib/brand/theme-server";
import { findLogo } from "@/lib/brand/logo";
import { PHASES } from "@/lib/phases";
import type { ViewData } from "@/components/decisions/decisions-view";
import { loadComments } from "@/lib/brand/comments";
import { SharedDecisions } from "./shared-decisions";
import { DECISIONS, OVERVIEW_ID, PHASE_NAME, PHASE_ORDER, blurb, shortBrand, type DecisionContent, type OverviewContent } from "@/lib/brand/decisions";

// The client-facing strategy: a private link, no login. Reads only what a
// client should see (the finalised wording), never drafts, notes to the team
// or the discovery answers behind it.
export const dynamic = "force-dynamic";

const TOKEN = /^[A-Za-z0-9_-]{20,80}$/;

async function load(token: string) {
  if (!TOKEN.test(token)) return null;
  const supabase = createAdminClient();
  const { data: strategy } = await supabase
    .from("brand_strategies")
    .select("id, project_id, evidence, brand_projects(name)")
    .eq("evidence->>shareToken", token)
    .maybeSingle();
  if (!strategy) return null;
  const evidence = strategy.evidence as Evidence;
  if (evidence.shareToken !== token) return null;
  const name = (strategy as unknown as { brand_projects: { name: string } | null }).brand_projects?.name ?? "Brand strategy";
  // Reopened for edits: the link stays valid but shows a holding message.
  if (!evidence.finalisedAt) return { updating: true as const, name };

  const { data: rows } = await supabase.from("brand_strategy_sections").select("section_id, content").eq("strategy_id", strategy.id);
  const content = new Map<string, SectionContent>();
  for (const r of rows ?? []) if (r.content) content.set(r.section_id as string, r.content as SectionContent);
  const theme = await loadTheme(supabase, strategy.project_id as string);
  const hasLogo = Boolean(await findLogo(supabase, strategy.project_id as string));
  return { updating: false as const, name, finalisedAt: evidence.finalisedAt, content, theme, format: evidence.format, look: evidence.look, hasLogo, comments: evidence.format === "decisions" ? await loadComments(supabase, strategy.id as string) : null };
}

export async function generateMetadata({ params }: { params: Promise<{ token: string }> }): Promise<Metadata> {
  const data = await load((await params).token);
  const title = data ? `${shortBrand(data.name)} brand strategy` : "Brand strategy";
  return {
    title,
    description: "A brand strategy prepared by Studio Ruffle.",
    robots: { index: false, follow: false },
    openGraph: { title, description: "A brand strategy prepared by Studio Ruffle.", siteName: "Studio Ruffle" },
  };
}

const PHASE_LABEL: Record<string, string> = Object.fromEntries(PHASES.map((p) => [p.id, p.label]));

function phaseLines(points: string[]) {
  const out: Record<string, string> = {};
  for (const point of points) {
    const phase = PHASES.find((p) => new RegExp(`^${p.label}\\s*:`, "i").test(point));
    if (phase) out[phase.id] = point.replace(/^[^:]*:\s*/, "");
  }
  return out;
}

export default async function SharedStrategy({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ look?: string }> }) {
  const token = (await params).token;
  // Which look the client sees is set on the draft (Branded or Brandless). ?look=discovery or
  // ?look=plain overrides it, so either version can be previewed from the same link.
  const asked = (await searchParams).look;
  const data = await load(token);
  if (!data) notFound();
  if (data.updating) {
    return (
      <main className="flex min-h-screen flex-col items-center justify-center gap-6 bg-ink px-6 text-center text-white">
        <LogoMark className="h-8 w-auto text-brand" />
        <h1 className="font-display text-4xl sm:text-5xl">Being updated</h1>
        <p className="max-w-md text-lg text-white/75">The {data.name} brand strategy is being refreshed. Please check back soon.</p>
      </main>
    );
  }

  if (data.format === "decisions") {
    const look = asked === "discovery" || asked === "branded" ? "discovery" : asked === "plain" || asked === "brandless" ? "plain" : data.look === "branded" ? "discovery" : "plain";
    const overview = data.content.get(OVERVIEW_ID) as unknown as OverviewContent | undefined;
    const view: ViewData = {
      brand: shortBrand(data.name),
      headline: overview?.headline ?? "",
      phases: PHASE_ORDER.map((phase, i) => ({
        id: phase,
        order: i + 1,
        name: PHASE_NAME[phase],
        blurb: blurb(phase, shortBrand(data.name)),
        summary: overview?.phases?.[phase] ?? "",
        decisions: DECISIONS.filter((d) => d.phase === phase).map((d) => ({
          id: d.id,
          title: d.title,
          content: (data.content.get(d.id) as unknown as DecisionContent | undefined) ?? null,
        })),
      })),
      never: overview?.never ?? [],
    };
    return <SharedDecisions token={token} initialComments={data.comments} data={view} look={look} logoUrl={data.hasLogo ? `/s/${token}/logo` : undefined} />;
  }

  const { css: themeStyles, links: fontLinks } = themeCss(data.theme, (slot) => `/s/${token}/font/${slot}`);
  const one = data.content.get("one_page");
  // The opening plays as one short sequence: label, headline words, then the paragraph and cards.
  const headlineWords = one ? one.headline.split(/\s+/) : [];
  const headlineEnd = 60 + headlineWords.length * 20;
  const lines = one ? phaseLines(one.points) : {};
  const date = new Date(data.finalisedAt).toLocaleDateString("en-AU", { day: "numeric", month: "long", year: "numeric" });

  const chapters = PHASES.map((phase) => ({
    phase,
    dense: false,
    sections: SECTIONS.filter((s) => s.part === phase.id)
      .map((s) => ({ s, c: data.content.get(s.id) }))
      .filter((x): x is { s: (typeof SECTIONS)[number]; c: SectionContent } => Boolean(x.c && x.c.headline && !x.c.excluded)),
  }));

  const navChapters = chapters.filter((c) => c.sections.length > 0).map(({ phase }) => ({ id: phase.id, order: phase.order, label: phase.label }));

  // A phase page that's carrying a lot of text gets a tighter type size in the PDF so it stays on one page.
  for (const ch of chapters) {
    const est = ch.sections.reduce((h, { c }) => h + 44 + Math.ceil(c.headline.length / 58) * 24 + Math.ceil((c.summary?.length ?? 0) / 92) * 20, 0);
    ch.dense = est > 790;
  }

  return (
    <ReadingProvider>
    <main className="share relative min-h-screen overflow-x-clip bg-(--bg) text-(color:--fg)">
      {fontLinks.map((href) => (
        <link key={href} rel="stylesheet" href={href} precedence="default" />
      ))}
      <ScrollProgress />
      <style>{`
${themeStyles}
html{scroll-behavior:smooth}
.det{display:grid;grid-template-rows:0fr;opacity:0;transition:grid-template-rows .55s cubic-bezier(.2,.7,.2,1),opacity .45s ease}
.det[data-open="true"]{grid-template-rows:1fr;opacity:1}
.det>div{overflow:hidden;min-height:0;display:flex;flex-direction:column;gap:1.5rem}
.reveal{opacity:0;transform:translateY(28px);transition:opacity .85s cubic-bezier(.2,.7,.2,1),transform .85s cubic-bezier(.2,.7,.2,1)}
.reveal.in{opacity:1;transform:none}
.word-mask{display:inline-block;overflow:hidden;vertical-align:top;padding:.1em .05em .18em;margin:-.1em -.05em -.18em}
.word{display:inline-block;animation:rise .6s cubic-bezier(.16,1,.3,1) backwards}
@keyframes rise{from{transform:translateY(112%)}to{transform:none}}
.menu-in{animation:fadeUp .35s cubic-bezier(.16,1,.3,1) backwards}
.hero-in{animation:fadeUp .7s cubic-bezier(.16,1,.3,1) backwards}
@keyframes fadeUp{from{opacity:0;transform:translateY(18px)}to{opacity:1;transform:none}}
.glow{animation:drift 20s ease-in-out infinite alternate}
@keyframes drift{from{transform:translate3d(0,0,0) scale(1)}to{transform:translate3d(-3%,4%,0) scale(1.15)}}
.grain{background-image:url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='160' height='160'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='.9' numOctaves='2' stitchTiles='stitch'/></filter><rect width='100%' height='100%' filter='url(%23n)' opacity='.5'/></svg>");opacity:.08;mix-blend-mode:overlay}
.cue{animation:cue 2.2s ease-in-out infinite}
@keyframes cue{0%,100%{transform:translateY(0);opacity:.5}50%{transform:translateY(6px);opacity:1}}
.card-lift{transition:transform .35s cubic-bezier(.2,.7,.2,1),border-color .3s,background-color .3s}
.card-lift:hover{transform:translateY(-4px)}
@media (prefers-reduced-motion:reduce){.word,.hero-in,.menu-in,.glow,.cue{animation:none!important}.reveal{opacity:1!important;transform:none!important;transition:none}.det{transition:none}.card-lift:hover{transform:none}html{scroll-behavior:auto}}
@page{size:A4;margin:0}
.print-only{display:none}
@media print{
main.share{--bg:#fff;--fg:var(--print-ink);--fg80:color-mix(in srgb,var(--print-ink) 88%,transparent);--fg55:color-mix(in srgb,var(--print-ink) 62%,transparent);--hair:color-mix(in srgb,var(--print-ink) 20%,transparent);--hover:color-mix(in srgb,var(--print-ink) 6%,transparent);--navbg:#fff;--cardline:color-mix(in srgb,var(--print-ink) 20%,transparent);--card:color-mix(in srgb,var(--print-ink) 4%,transparent);--cardhover:color-mix(in srgb,var(--print-ink) 4%,transparent);--wash:transparent}
*{-webkit-print-color-adjust:exact;print-color-adjust:exact}
nav,.no-print{display:none!important}
.print-only{display:block}
.sticky{position:static!important}
main{overflow:visible!important;background:#fff!important}
article,blockquote,li{break-inside:avoid}
.word,.hero-in{animation:none!important;opacity:1!important;transform:none!important}
.reveal{opacity:1!important;transform:none!important}
.det{grid-template-rows:1fr!important;opacity:1!important}
.det>div{overflow:visible!important;gap:0!important}
.card-lift:hover{transform:none}
/* A compact PDF: a dark cover, then one full page per phase. No quotes or proof points. */
header#top,.pc-band{--fg:var(--theme-fg);--fg80:color-mix(in srgb,var(--theme-fg) 88%,transparent);--fg55:color-mix(in srgb,var(--theme-fg) 60%,transparent);--hair:color-mix(in srgb,var(--theme-fg) 20%,transparent);--card:color-mix(in srgb,var(--theme-fg) 8%,transparent);--cardline:color-mix(in srgb,var(--theme-fg) 20%,transparent);background:var(--theme-bg)!important;color:var(--theme-fg)}
header#top{min-height:0!important;justify-content:flex-start!important;height:296mm;max-width:none!important;margin:0!important;padding:18mm 18mm 16mm!important;display:flex!important;flex-direction:column;justify-content:flex-start;break-after:page;position:relative}
header#top .pc-logo{display:block;height:34px;width:auto;color:var(--logo);margin-bottom:auto;align-self:flex-start}
.pc-eyebrow{font-size:12px!important;margin-top:0!important}
.pc-h1{font-size:46px!important;line-height:1.06!important;margin-top:22px!important;max-width:none!important}
.pc-sum{font-size:20px!important;line-height:1.45!important;margin-top:26px!important;max-width:none!important}
.pc-cards{margin-top:44px!important;grid-template-columns:repeat(2,minmax(0,1fr))!important;gap:14px!important}
.pc-card{padding:20px!important;gap:8px!important;border-radius:16px!important}
.pc-card span:first-child{font-size:34px!important}
.pc-card span:nth-child(2){font-size:12px!important}
.pc-card span:nth-child(3){font-size:15.5px!important;line-height:1.35!important}
.pc-by{margin-top:36px;font-size:12px;color:var(--fg55)}
section[id]{break-before:page;border-top:0!important;background:none!important}
section[id]>div{max-width:none!important;margin:0!important;padding:0!important;min-height:296mm;display:flex;flex-direction:column}
.pc-band{padding:11mm 18mm 8mm}
.pc-band>div{gap:8px!important}
.pc-num{font-size:62px!important}
.pc-label{font-size:30px!important;padding-bottom:4px!important}
.pc-lede{font-size:16px!important;margin-top:0!important;line-height:1.35!important;max-width:none!important}
.pc-list{flex:1;margin:0!important;padding:5mm 18mm 9mm;gap:0!important;justify-content:space-between}
.pc-art{display:flex!important;flex-direction:column;justify-content:center;flex:1;gap:0!important;border-top:1px solid var(--hair)}
.pc-art:first-child{border-top:0}
.pc-art .pc-meta{display:flex;gap:10px;align-items:baseline;margin-bottom:6px}
.pc-art .pc-meta p,.pc-art .pc-meta h3{margin:0!important;font-size:11px!important}
.pc-head{font-size:21px!important;line-height:1.14!important}
.dense .pc-head{font-size:18.5px!important}
.dense .pc-text{font-size:12.5px!important;line-height:1.4!important}
.dense .pc-art{padding-top:6px}
.pc-body{gap:7px!important}
.pc-text{font-size:13.5px!important;line-height:1.45!important}
footer{display:none!important}
}
`}</style>
      <div aria-hidden className="grain no-print pointer-events-none absolute inset-x-0 top-0 h-screen" />
      <div aria-hidden className="glow no-print pointer-events-none absolute inset-x-0 top-0 h-[900px] bg-[radial-gradient(60%_60%_at_80%_0%,color-mix(in_srgb,var(--color-brand)_28%,transparent),transparent_70%),radial-gradient(50%_50%_at_0%_30%,color-mix(in_srgb,var(--color-brand)_12%,transparent),transparent_70%)]" />

      <nav className="sticky top-0 z-40 border-b border-(--hair) bg-(--navbg) backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-5 py-3 sm:px-8">
          <a href="#top" aria-label="Back to the top" className="text-(color:--logo)">
            <LogoMark className="h-6 w-auto" />
          </a>
          <ChapterLinks chapters={navChapters} />
          <div className="hidden shrink-0 items-center gap-2 md:flex">
            <ModeToggle />
            <PrintButton className="shrink-0 rounded-xl border border-(--cardline) px-4 py-1.5 text-sm font-medium text-(color:--fg) transition hover:bg-(--hover)" />
          </div>
          <MobileMenu chapters={navChapters} />
        </div>
      </nav>

      <header id="top" className="relative mx-auto flex min-h-[calc(100svh-3.25rem)] max-w-6xl flex-col justify-center px-5 pb-24 pt-16 sm:px-8 sm:pb-28">
        <LogoMark className="print-only pc-logo" />
        <p className="pc-eyebrow hero-in text-xs font-semibold uppercase tracking-[0.22em] text-brand">{data.name} · Brand strategy</p>
        {one && (
          <>
            <h1 className="pc-h1 mt-8 max-w-5xl font-display text-[2.6rem] leading-[1.05] sm:text-6xl lg:text-7xl">
              {headlineWords.map((word, i) => (
                <Fragment key={i}>
                  {i > 0 && " "}
                  <span className="word-mask">
                    <span className="word" style={{ animationDelay: `${60 + i * 20}ms` }}>
                      {word}
                    </span>
                  </span>
                </Fragment>
              ))}
            </h1>
            <p className="pc-sum hero-in mt-10 max-w-2xl text-xl leading-relaxed text-(color:--fg80) sm:text-2xl" style={{ animationDelay: `${headlineEnd - 100}ms` }}>{one.summary}</p>
          </>
        )}
        <ol className="pc-cards mt-16 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {PHASES.map((phase, idx) =>
            lines[phase.id] ? (
              <Reveal as="li" key={phase.id} delay={idx * 90}>
                <a href={`#${phase.id}`} style={{ animationDelay: `${headlineEnd + 40 + idx * 55}ms` }} className="hero-in card-lift pc-card group flex h-full flex-col gap-3 rounded-2xl border border-(--cardline) bg-(--card) p-6 transition hover:border-brand/70 hover:bg-(--cardhover)">
                  <span className="font-display text-4xl text-brand">{phase.order}</span>
                  <span className="text-sm font-semibold uppercase tracking-[0.14em] text-(color:--fg80)">{phase.label}</span>
                  <span className="leading-snug text-(color:--fg80)">{lines[phase.id]}</span>
                  <span className="mt-auto hidden pt-3 text-sm text-brand opacity-0 transition group-hover:opacity-100 lg:block">Read more &darr;</span>
                </a>
              </Reveal>
            ) : null
          )}
        </ol>
        <a href="#north_star" aria-label="Scroll to the strategy" className="no-print absolute bottom-6 left-5 flex items-center gap-3 text-xs font-semibold uppercase tracking-[0.22em] text-(color:--fg55) transition hover:text-(color:--fg) sm:left-8">
          <span className="cue">&darr;</span> Scroll
        </a>
        <p className="print-only pc-by">Prepared by Studio Ruffle for {data.name} · {date}</p>
      </header>

      {chapters.map(({ phase, sections, dense }) =>
        sections.length === 0 ? null : (
          <section key={phase.id} id={phase.id} className={`${dense ? "dense " : ""}relative scroll-mt-14 border-t border-(--hair) bg-gradient-to-b from-(--wash) to-transparent`}>
            <div className="mx-auto max-w-6xl px-5 py-20 sm:px-8 sm:py-28 lg:grid lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-20">
              <div className="pc-band lg:sticky lg:top-28 lg:self-start">
                <Reveal className="flex flex-col gap-5">
                  <div className="flex items-end gap-5 lg:flex-col lg:items-start lg:gap-1">
                    <span className="pc-num font-display text-7xl leading-none text-brand lg:text-[10rem]">{phase.order}</span>
                    <h2 className="pc-label pb-2 font-display text-3xl sm:pb-4 sm:text-5xl lg:pb-0">{PHASE_LABEL[phase.id]}</h2>
                  </div>
                  {lines[phase.id] && <p className="pc-lede max-w-3xl text-xl leading-snug text-(color:--fg80) sm:text-2xl">{lines[phase.id]}</p>}
                </Reveal>
              </div>

              <div className="pc-list mt-14 flex flex-col gap-16 lg:mt-0 lg:gap-24">
                {sections.map(({ s, c }) => (
                  <Reveal as="article" key={s.id} className="pc-art flex flex-col gap-4">
                    <div className="pc-meta">
                      <p className="text-xs font-semibold uppercase tracking-[0.18em] text-brand">{s.number}</p>
                      <h3 className="mt-2 text-sm font-semibold uppercase tracking-[0.14em] text-(color:--fg55)">{s.title}</h3>
                    </div>
                    <div className="pc-body flex flex-col gap-5">
                      <p className="pc-head font-display text-3xl leading-tight sm:text-4xl">{c.headline}</p>
                      <SectionDetail>
                        {c.summary && <p className="pc-text text-lg leading-relaxed text-(color:--fg80)">{c.summary}</p>}
                        {c.quotes?.length > 0 && (
                          <div className="no-print flex flex-col gap-4">
                            {c.quotes.slice(0, 1).map((q, i) => (
                              <blockquote key={i} className="border-l-2 border-brand pl-5 text-xl font-light italic leading-snug text-(color:--fg)">
                                &ldquo;{q.text}&rdquo;
                              </blockquote>
                            ))}
                          </div>
                        )}
                        <ProofPoints points={c.points} />
                      </SectionDetail>
                    </div>
                  </Reveal>
                ))}
              </div>
            </div>
          </section>
        )
      )}

      <footer className="border-t border-(--hair)">
        <div className="pc-foot mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-5 py-10 sm:px-8">
          <LogoMark className="h-7 w-auto text-(color:--logo)" />
          <p className="text-sm text-(color:--fg55)">
            Prepared by Studio Ruffle for {data.name} · {date}
          </p>
        </div>
      </footer>
    </main>
    </ReadingProvider>
  );
}
