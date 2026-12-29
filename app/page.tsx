import Image from 'next/image';
import { redirect } from 'next/navigation';
import { getSession } from '@/lib/auth/session';
import { isSafeInternalPath } from '@/lib/security';
import { TopNav } from '@/components/chrome/TopNav';
import { Footer } from '@/components/chrome/Footer';
import { Icon, type IconName } from '@/components/ui/Icon';
import { WarningNotice } from '@/components/ui/WarningTriangle';

export const dynamic = 'force-dynamic';

interface LandingPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

const FEATURES: ReadonlyArray<{
  icon: IconName;
  code: string;
  title: string;
  spec: string;
  description: string;
}> = [
  {
    icon: 'stats',
    code: 'MOD / 01',
    title: 'listening stats',
    spec: '4 WK · 6 MO · 1 YR',
    description:
      'Ranked catalogue of your top tracks and artists across three windows, with opt-in daily rank delta tracking.',
  },
  {
    icon: 'disc',
    code: 'MOD / 02',
    title: 'playback console',
    spec: 'CONNECT · WEB SDK',
    description:
      'Persistent bottom transport bar, device transfer picker, live queue view, keyboard shortcuts, and in-browser Premium audio.',
  },
  {
    icon: 'library',
    code: 'MOD / 03',
    title: 'unified library',
    spec: '6 CONTENT TYPES',
    description:
      'Saved tracks, albums, followed artists, podcasts, episodes, and audiobooks with resume-point progress hairlines.',
  },
  {
    icon: 'playlists',
    code: 'MOD / 04',
    title: 'playlist studio',
    spec: 'EDIT · COVER 256KB',
    description:
      'Create, curate, reorder tracks by pointer or keyboard, and upload re-encoded 640×640 square cover artwork.',
  },
  {
    icon: 'search',
    code: 'MOD / 05',
    title: 'catalogue search',
    spec: 'INSTANT · / KEY',
    description:
      'Keyboard-first lookup across tracks, artists, albums, playlists, shows, and audiobooks with direct play and queue actions.',
  },
  {
    icon: 'share',
    code: 'MOD / 06',
    title: 'public showcase',
    spec: 'OPT-IN · ZERO PII',
    description:
      'Share an unlisted read-only listening display at /share/[token] with revocable links, Redis caching, and zero private data.',
  },
];

const SECURITY_SPECS: ReadonlyArray<{
  label: string;
  value: string;
  detail: string;
}> = [
  {
    label: 'ACCESS CONTROL',
    value: 'SINGLE-OWNER ALLOWLIST',
    detail: 'Verified against ALLOWED_SPOTIFY_USER_IDS at OAuth callback and on every authenticated request.',
  },
  {
    label: 'TOKEN VAULT',
    value: 'AES-256-GCM + RLS DENY-ALL',
    detail: 'Spotify tokens stay server-side, encrypted per user with AAD binding. Sessions are SHA-256 hashed.',
  },
  {
    label: 'TRANSPORT & HEADERS',
    value: 'NONCE CSP · CSRF · REDIS RL',
    detail: 'Per-request CSP nonces, same-origin enforcement on mutations, and Upstash sliding-window rate limits.',
  },
];

function getErrorNotice(errorCode: string | undefined): string | null {
  switch (errorCode) {
    case 'access_denied':
    case 'cancelled':
      return 'connection cancelled.';
    case 'denied':
      return 'this console is private. ask winston for access.';
    case 'state_invalid':
    case 'state_expired':
      return 'this sign-in link expired. start again.';
    case 'setup_incomplete':
      return 'server environment or database setup is incomplete — verify SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, UPSTASH_REDIS_REST_URL/TOKEN, TOKEN_ENC_KEY (32-byte base64), IP_HASH_SALT, and CRON_SECRET in Vercel / .env.local.';
    case 'token_failed':
    case 'upstream':
      return "spotify didn't answer. try again.";
    case 'rate_limited':
      return 'slow down a moment and try again.';
    default:
      return errorCode ? 'sign-in could not be completed. try again.' : null;
  }
}

export default async function LandingPage({ searchParams }: LandingPageProps) {
  const sp = await searchParams;
  const rawNext = typeof sp.next === 'string' ? sp.next : undefined;
  const rawError = typeof sp.error === 'string' ? sp.error : undefined;

  let session = null;
  try {
    session = await getSession();
  } catch {
    // Retry once on transient cold-start hiccup before falling back to landing page
    await new Promise((resolve) => setTimeout(resolve, 200));
    try {
      session = await getSession();
    } catch {
      session = null;
    }
  }

  if (session) {
    redirect(rawNext && isSafeInternalPath(rawNext) ? rawNext : '/dashboard');
  }

  const loginHref =
    rawNext && isSafeInternalPath(rawNext)
      ? `/api/auth/login?next=${encodeURIComponent(rawNext)}`
      : '/api/auth/login';

  const errorNotice = getErrorNotice(rawError);

  return (
    <div className="min-h-screen flex flex-col bg-canvas-mist text-ink-black">
      <TopNav
        variant="public"
        wordmarkHref="/"
        rightSlot={
          <div className="flex items-center gap-[22px]">
            <span className="hidden sm:inline mono-label text-graphite-ink">
              PERSONAL CONSOLE · REV 01
            </span>
            <a
              href={loginHref}
              className="inline-flex items-center justify-center px-[16px] py-[7px] bg-ink-black text-canvas-mist text-[13px] font-medium hover:bg-carbon transition-opacity duration-[120ms] ease-linear"
            >
              sign in
            </a>
          </div>
        }
      />

      <main className="flex-1 flex flex-col">
        {errorNotice ? (
          <div className="w-full max-w-[1200px] mx-auto px-[15px] md:px-[33px] lg:px-[66px] pt-[22px]">
            <WarningNotice message={errorNotice} />
          </div>
        ) : null}

        {/* Full-bleed Carbon vitrine hero */}
        <section
          data-surface="carbon"
          className="w-full bg-carbon text-canvas-mist py-[44px] md:py-[66px] border-b border-ink-black"
        >
          <div className="max-w-[1200px] mx-auto px-[15px] md:px-[33px] lg:px-[66px] flex flex-col gap-[44px]">
            <div className="grid grid-cols-1 lg:grid-cols-[1.15fr_0.85fr] gap-[33px] lg:gap-[44px] items-center">
              {/* Left editorial column */}
              <div className="flex flex-col items-start">
                <div className="inline-flex items-center gap-2.5 px-2.5 py-1 rounded-[5px] border border-canvas-mist/20 mb-[22px]">
                  <Image
                    src="/brand/winskify-logo.png"
                    alt=""
                    width={15}
                    height={15}
                    unoptimized
                    aria-hidden="true"
                    className="w-[15px] h-[15px] shrink-0"
                  />
                  <span className="mono-label text-canvas-mist">
                    WINSKIFY · SPOTIFY PERSONAL TIER
                  </span>
                </div>

                <h1 className="text-[40px] sm:text-[52px] leading-[1.06] font-light tracking-[-0.03em] text-canvas-mist">
                  your listening,
                  <br />
                  catalogued.
                </h1>

                <p className="mt-[18px] max-w-[460px] text-[14px] leading-[1.6] text-graphite">
                  An industrial-grade private listening console for one Spotify Premium account —
                  live Connect transport, library &amp; playlist studio, listening stats, and an
                  opt-in public showcase link for friends.
                </p>

                <div className="mt-[28px] flex flex-wrap items-center gap-[15px]">
                  <a
                    href={loginHref}
                    className="inline-flex items-center justify-center gap-3 px-[22px] py-[11px] bg-canvas-mist text-carbon text-[13px] font-medium border border-canvas-mist hover:bg-surface-white transition-colors duration-[120ms] ease-linear"
                  >
                    <span>connect spotify</span>
                    <Icon name="chevron-right" size={16} />
                  </a>

                  <a
                    href="#modules"
                    className="inline-flex items-center justify-center px-[18px] py-[11px] bg-transparent text-canvas-mist text-[13px] font-normal border border-canvas-mist/25 hover:border-canvas-mist transition-colors duration-[120ms] ease-linear"
                  >
                    inspect modules
                  </a>
                </div>

                {/* Spec strip */}
                <div className="mt-[33px] w-full max-w-[500px] grid grid-cols-3 border border-canvas-mist/15">
                  <div className="px-3 py-2.5 border-r border-canvas-mist/15">
                    <p className="mono-label text-graphite text-[10px]">AUTH</p>
                    <p className="text-[12px] text-canvas-mist mt-0.5">PKCE S256</p>
                  </div>
                  <div className="px-3 py-2.5 border-r border-canvas-mist/15">
                    <p className="mono-label text-graphite text-[10px]">VAULT</p>
                    <p className="text-[12px] text-canvas-mist mt-0.5">AES-256-GCM</p>
                  </div>
                  <div className="px-3 py-2.5">
                    <p className="mono-label text-graphite text-[10px]">SHARE</p>
                    <p className="text-[12px] text-canvas-mist mt-0.5">OPT-IN LINK</p>
                  </div>
                </div>
              </div>

              {/* Right hardware console vitrine schematic */}
              <div
                aria-hidden="true"
                className="w-full border border-canvas-mist/20 bg-[#15141a] p-[22px] flex flex-col gap-[18px]"
              >
                {/* Top hardware header bar */}
                <div className="flex items-center justify-between border-b border-canvas-mist/15 pb-3">
                  <div className="flex items-center gap-2">
                    <Image
                      src="/brand/winskify-logo.png"
                      alt=""
                      width={18}
                      height={18}
                      unoptimized
                      aria-hidden="true"
                      className="w-[18px] h-[18px] shrink-0"
                    />
                    <span className="mono-label text-canvas-mist">DECK 01 · READY</span>
                  </div>
                  <Image
                    src="/brand/spotify-logo-white.svg"
                    alt=""
                    width={80}
                    height={22}
                    unoptimized
                    className="h-[22px] w-[80px] shrink-0"
                  />
                </div>

                {/* Precision geometric turntable / vinyl dial + telemetry */}
                <div className="grid grid-cols-[136px_1fr] gap-[18px] items-center py-2">
                  <div className="w-[136px] h-[136px] border border-canvas-mist/20 bg-carbon flex items-center justify-center relative">
                    <svg
                      viewBox="0 0 120 120"
                      className="w-[104px] h-[104px]"
                      fill="none"
                      xmlns="http://www.w3.org/2000/svg"
                    >
                      <circle cx="60" cy="60" r="50" stroke="#f6f8f7" strokeOpacity="0.28" strokeWidth="1" />
                      <circle cx="60" cy="60" r="39" stroke="#f6f8f7" strokeOpacity="0.16" strokeWidth="1" />
                      <circle cx="60" cy="60" r="28" stroke="#f6f8f7" strokeOpacity="0.16" strokeWidth="1" />
                      <circle cx="60" cy="60" r="15" stroke="#f6f8f7" strokeOpacity="0.45" strokeWidth="1" />
                      <circle cx="60" cy="60" r="4" fill="#f0a800" />
                      <line x1="60" y1="6" x2="60" y2="14" stroke="#f6f8f7" strokeOpacity="0.45" strokeWidth="1" />
                      <line x1="60" y1="106" x2="60" y2="114" stroke="#f6f8f7" strokeOpacity="0.45" strokeWidth="1" />
                      <line x1="6" y1="60" x2="14" y2="60" stroke="#f6f8f7" strokeOpacity="0.45" strokeWidth="1" />
                      <line x1="106" y1="60" x2="114" y2="60" stroke="#f6f8f7" strokeOpacity="0.45" strokeWidth="1" />
                      <line x1="60" y1="60" x2="95" y2="25" stroke="#f0a800" strokeWidth="1.5" />
                    </svg>
                  </div>

                  <div className="flex flex-col gap-3 min-w-0">
                    <div>
                      <p className="mono-label text-graphite text-[10px]">SIGNAL CHAIN</p>
                      <p className="text-[18px] leading-[1.2] font-normal text-canvas-mist mt-1">
                        Spotify Web API + SDK
                      </p>
                      <p className="text-[12px] text-graphite mt-1">
                        20 scopes · zero client secrets
                      </p>
                    </div>

                    {/* Discrete bar meter */}
                    <div className="flex items-end gap-[4px] h-[22px] pt-1">
                      {[35, 65, 90, 55, 80, 100, 70, 45, 85, 60, 40, 75, 50, 30].map((pct, i) => (
                        <span
                          key={i}
                          className={`flex-1 ${i === 5 ? 'bg-amber' : 'bg-canvas-mist/40'}`}
                          style={{ height: `${pct}%` }}
                        />
                      ))}
                    </div>
                  </div>
                </div>

                {/* Hairline progress readout */}
                <div className="flex flex-col gap-1.5 pt-2 border-t border-canvas-mist/15">
                  <div className="flex items-center justify-between mono-label text-[11px] text-graphite">
                    <span>01:42</span>
                    <span>CONNECT · ACTIVE</span>
                    <span>03:51</span>
                  </div>
                  <div className="w-full h-[2px] bg-canvas-mist/20 relative">
                    <div className="w-[44%] h-full bg-canvas-mist" />
                    <div className="absolute top-[-3px] left-[44%] w-[8px] h-[8px] bg-amber" />
                  </div>
                </div>

                {/* Tactile transport row */}
                <div className="grid grid-cols-5 border border-canvas-mist/15 text-canvas-mist/80">
                  <div className="py-2 flex items-center justify-center border-r border-canvas-mist/15">
                    <Icon name="shuffle" size={14} />
                  </div>
                  <div className="py-2 flex items-center justify-center border-r border-canvas-mist/15">
                    <Icon name="previous" size={14} />
                  </div>
                  <div className="py-2 flex items-center justify-center border-r border-canvas-mist/15 bg-canvas-mist text-carbon">
                    <Icon name="play" size={14} filled />
                  </div>
                  <div className="py-2 flex items-center justify-center border-r border-canvas-mist/15">
                    <Icon name="next" size={14} />
                  </div>
                  <div className="py-2 flex items-center justify-center">
                    <Icon name="repeat" size={14} />
                  </div>
                </div>
              </div>
            </div>

            <div className="pt-[22px] border-t border-canvas-mist/15 flex flex-wrap items-center justify-between gap-[15px]">
              <p className="mono-label text-graphite">WINSKIFY · INDUSTRIAL LISTENING CATALOGUE</p>
              <p className="mono-label text-graphite">ALLOWLISTED OWNER LOGIN · PUBLIC SHARE READY</p>
            </div>
          </div>
        </section>

        {/* 3-col feature catalogue */}
        <section
          id="modules"
          aria-label="features"
          className="w-full max-w-[1200px] mx-auto px-[15px] md:px-[33px] lg:px-[66px] py-[56px]"
        >
          <div className="border-b-2 border-ink-black pb-3 mb-[33px] flex items-baseline justify-between">
            <h2 className="mono-label text-ink-black font-medium">01 / CATALOGUE MODULES</h2>
            <span className="mono-label text-graphite-ink">06 UNITS</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 border-t border-l border-steel-gray">
            {FEATURES.map((feature) => (
              <div
                key={feature.title}
                className="flex flex-col justify-between gap-[18px] p-[22px] bg-surface-white border-r border-b border-steel-gray hover:bg-canvas-mist transition-colors duration-[120ms] ease-linear"
              >
                <div className="flex flex-col gap-[14px]">
                  <div className="flex items-center justify-between">
                    <div className="w-[34px] h-[34px] border border-ink-black flex items-center justify-center text-ink-black">
                      <Icon name={feature.icon} size={18} />
                    </div>
                    <span className="mono-label text-graphite-ink">{feature.code}</span>
                  </div>

                  <h3 className="text-[19px] leading-[1.2] font-normal text-ink-black tracking-[-0.01em]">
                    {feature.title}
                  </h3>

                  <p className="text-[13px] leading-[1.6] text-graphite-ink">
                    {feature.description}
                  </p>
                </div>

                <div className="pt-3 border-t border-steel-gray flex items-center justify-between">
                  <span className="mono-label text-[11px] text-graphite-ink">{feature.spec}</span>
                  <span className="inline-block w-[6px] h-[6px] bg-ink-black" aria-hidden="true" />
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Security & Architecture spec sheet */}
        <section
          aria-label="security specification"
          className="w-full max-w-[1200px] mx-auto px-[15px] md:px-[33px] lg:px-[66px] pb-[66px]"
        >
          <div className="border-b-2 border-ink-black pb-3 mb-[22px] flex items-baseline justify-between">
            <h2 className="mono-label text-ink-black font-medium">02 / SECURITY SPECIFICATION</h2>
            <span className="mono-label text-graphite-ink">HARDENED BFF</span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-[22px]">
            {SECURITY_SPECS.map((item) => (
              <div key={item.label} className="flex flex-col gap-2 border-t border-ink-black pt-[15px]">
                <span className="mono-label text-graphite-ink">{item.label}</span>
                <p className="text-[15px] font-medium text-ink-black">{item.value}</p>
                <p className="text-[13px] leading-[1.55] text-graphite-ink">{item.detail}</p>
              </div>
            ))}
          </div>
        </section>
      </main>

      <Footer withTransportBar={false} />
    </div>
  );
}
