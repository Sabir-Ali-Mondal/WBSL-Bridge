"use client";

import React, { useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import {
  ChevronDown,
  ChevronUp,
  Info,
  Languages,
  Shield,
  Video,
  type LucideIcon,
} from "lucide-react";

import { NAVIGATION_LINKS, APP_CONFIG } from "@/lib/constants";

const navigationIcons: Record<string, LucideIcon> = {
  "/text-to-sign": Languages,
  "/sign-to-text": Video,
  "/about": Info,
};

export function AppSidebar() {
  const pathname = usePathname();
  const [mobileBarHidden, setMobileBarHidden] = useState(false);

  const isAdminRoute = pathname.startsWith("/admin");

  if (isAdminRoute) return null;

  return (
    <>
      {/* =========================================
          DESKTOP SIDEBAR (>= 1024px)
          Compact rail (w-14), icons only, no text,
          no system status, no collapse control.
      ========================================== */}

      <div className="hidden lg:block">
        <aside
          className="
            sticky top-0 z-40 flex h-screen w-14 shrink-0 flex-col
            border-r border-white/[0.07]
            bg-[#050a12]
            py-3
            backdrop-blur-2xl
          "
        >
          {/* =====================================
              BRAND / LOGO (Icon only)
          ====================================== */}

          <div className="relative mb-8 flex shrink-0 items-center justify-center">
            <Link
              href="/"
              aria-label={APP_CONFIG.name}
              title={APP_CONFIG.name}
              className="group flex min-w-0 items-center justify-center"
            >
              <span
                className="
                  relative flex h-10 w-10 shrink-0
                  items-center justify-center
                  overflow-hidden rounded-xl
                  border border-white/[0.08]
                  bg-gradient-to-br
                  from-white/[0.055]
                  to-white/[0.015]
                  transition-all duration-300
                  group-hover:border-white/[0.16]
                  group-hover:bg-white/[0.04]
                  group-hover:shadow-[0_0_14px_rgba(255,255,255,0.04)]
                "
              >
                <span
                  className="
                    pointer-events-none absolute inset-1
                    rounded-full bg-cyan-400/[0.06]
                    blur-md opacity-50
                    transition-opacity duration-300
                    group-hover:opacity-80
                  "
                />

                <Image
                  src="/WBSL%20Bridge%20logo.png"
                  alt=""
                  width={38}
                  height={38}
                  priority
                  className="
                    relative z-10 h-[34px] w-[34px]
                    object-contain
                    transition-transform duration-300
                    group-hover:scale-105
                  "
                />
              </span>
            </Link>
          </div>

          {/* =====================================
              MAIN NAVIGATION (Icons only)
          ====================================== */}

          <nav
            aria-label="Main navigation"
            className="min-h-0 flex-1 space-y-1.5 overflow-y-auto px-2"
          >
            {NAVIGATION_LINKS.map((link) => {
              const Icon = navigationIcons[link.href];

              if (!Icon) return null;

              const isActive =
                pathname === link.href ||
                pathname.startsWith(`${link.href}/`);

              return (
                <Link
                  key={link.href}
                  href={link.href}
                  title={link.label}
                  aria-label={link.label}
                  aria-current={isActive ? "page" : undefined}
                  className={`
                    group relative flex h-10
                    items-center justify-center rounded-lg
                    border transition-all duration-200

                    ${
                      isActive
                        ? `
                          border-emerald-400/[0.12]
                          bg-gradient-to-r
                          from-emerald-400/[0.12]
                          to-cyan-400/[0.04]
                          text-emerald-300
                        `
                        : `
                          border-transparent
                          text-slate-400
                          hover:border-white/[0.05]
                          hover:bg-white/[0.04]
                          hover:text-slate-100
                        `
                    }
                  `}
                >
                  {/* Active indicator */}

                  {isActive && (
                    <span
                      className="
                        absolute -left-[9px]
                        h-5 w-[3px]
                        rounded-r-full
                        bg-emerald-400
                        shadow-[0_0_10px_rgba(52,211,153,0.5)]
                      "
                    />
                  )}

                  <Icon
                    size={18}
                    strokeWidth={1.8}
                    className={`
                      shrink-0 transition-colors duration-200
                      ${
                        isActive
                          ? "text-emerald-300"
                          : "text-slate-400 group-hover:text-slate-200"
                      }
                    `}
                    aria-hidden="true"
                  />
                </Link>
              );
            })}
          </nav>

          {/* =====================================
              BOTTOM SECTION (Admin icon only)
          ====================================== */}

          <div className="shrink-0 space-y-1.5 px-2">
            <div className="border-t border-white/[0.07] pt-2">
              <Link
                href="/admin"
                title="Admin Workspace"
                aria-label="Admin Workspace"
                className="
                  group flex h-10 items-center justify-center
                  rounded-lg border border-transparent
                  text-slate-400 transition-all duration-200
                  hover:border-white/[0.05] hover:bg-white/[0.04] hover:text-slate-200
                "
              >
                <Shield
                  size={18}
                  strokeWidth={1.8}
                  aria-hidden="true"
                />
              </Link>
            </div>
          </div>
        </aside>
      </div>

      {/* =========================================
          MOBILE BOTTOM TAB BAR (< 1024px)
          Icons only, plus a small bottom-up toggle
          handle to hide/show and save space.
      ========================================== */}

      {/* Mobile-only slider handle — hides the bottom bar to save space.
          Sits just above the bar; when the bar slides away, the handle
          drops to the bottom edge so you can pull it back up. */}

      <button
        type="button"
        onClick={() => setMobileBarHidden((v) => !v)}
        aria-label={mobileBarHidden ? "Show navigation" : "Hide navigation"}
        aria-expanded={!mobileBarHidden}
        className="
          fixed bottom-0 left-1/2 z-50
          flex h-6 w-14
          items-center justify-center
          rounded-t-lg
          border border-b-0 border-white/[0.07]
          bg-[#050a12]/95
          backdrop-blur-2xl
          text-slate-400
          transition-[transform,bottom] duration-300
          lg:hidden
        "
        style={{
          bottom: mobileBarHidden
            ? "env(safe-area-inset-bottom)"
            : "calc(56px + env(safe-area-inset-bottom))",
          transform: "translateX(-50%)",
        }}
      >
        {mobileBarHidden ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
      </button>

      <nav
        aria-label="Main navigation"
        className="
          fixed inset-x-0 bottom-0 z-40
          border-t border-white/[0.07]
          bg-[#050a12]/95
          backdrop-blur-2xl
          transition-transform duration-300
          lg:hidden
        "
        style={{
          transform: mobileBarHidden ? "translateY(100%)" : "translateY(0)",
          paddingBottom: "env(safe-area-inset-bottom)",
        }}
      >
        <div className="flex items-stretch justify-around px-1">
          {NAVIGATION_LINKS.map((link) => {
            const Icon = navigationIcons[link.href];

            if (!Icon) return null;

            const isActive =
              pathname === link.href ||
              pathname.startsWith(`${link.href}/`);

            return (
              <Link
                key={link.href}
                href={link.href}
                aria-label={link.label}
                aria-current={isActive ? "page" : undefined}
                title={link.label}
                className={`
                  relative flex h-14 min-w-0 flex-1
                  items-center justify-center
                  ${isActive
                    ? "text-emerald-300"
                    : "text-slate-400"
                  }
                `}
              >
                {/* Active indicator */}

                {isActive && (
                  <span
                    className="
                      absolute inset-x-4 top-0
                      h-[2px] rounded-b-full
                      bg-emerald-400
                    "
                  />
                )}

                <Icon
                  size={22}
                  strokeWidth={1.8}
                  className={isActive ? "text-emerald-300" : "text-slate-400"}
                  aria-hidden="true"
                />
              </Link>
            );
          })}

          {/* Admin Workspace */}

          <Link
            href="/admin"
            aria-label="Admin Workspace"
            title="Admin Workspace"
            className="
              relative flex h-14 min-w-0 flex-1
              items-center justify-center
              text-slate-400
            "
          >
            <Shield
              size={22}
              strokeWidth={1.8}
              aria-hidden="true"
            />
          </Link>
        </div>
      </nav>
    </>
  );
}
