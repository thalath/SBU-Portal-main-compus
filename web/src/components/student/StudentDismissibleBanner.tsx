"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Download, FileText, X } from "lucide-react";

interface StudentDismissibleBannerProps {
  transcriptUrl: string;
}

export function StudentDismissibleBanner({
  transcriptUrl,
}: StudentDismissibleBannerProps) {
  const t = useTranslations("studentPortal.banner");
  const [dismissed, setDismissed] = useState(false);

  if (dismissed) {
    return null;
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-blue-200/80 bg-blue-50/70 px-4 py-3 text-sm text-slate-800 shadow-2xs dark:border-blue-500/20 dark:bg-[#0b1528] dark:text-slate-200">
      <div className="flex min-w-0 items-center gap-2.5">
        <FileText className="size-4 shrink-0 text-blue-600 dark:text-blue-400" />
        <p className="text-xs sm:text-sm">{t("transcriptHint")}</p>
      </div>

      <div className="flex shrink-0 items-center gap-2">
        <a
          href={transcriptUrl}
          download
          className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-1.5 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-blue-700 dark:bg-blue-500 dark:hover:bg-blue-400"
        >
          <Download className="size-3.5" />
          <span>{t("downloadPdf")}</span>
        </a>
        <button
          type="button"
          onClick={() => setDismissed(true)}
          aria-label={t("dismiss")}
          className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium text-slate-500 transition-colors hover:bg-slate-200/70 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-white/10 dark:hover:text-white"
        >
          <span className="hidden sm:inline">{t("dismiss")}</span>
          <X className="size-3.5" />
        </button>
      </div>
    </div>
  );
}
