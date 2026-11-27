"use client";

import { ConfigProvider } from "antd";
import thTH from "antd/locale/th_TH";
import type { ReactNode } from "react";
import { CircleAlert, CircleCheck, LoaderCircle } from "lucide-react";
import { Toaster } from "react-hot-toast";
import { antdTheme, palette } from "./theme";

export default function UIProvider({ children }: { children: ReactNode }) {
  return (
    <ConfigProvider locale={thTH} theme={antdTheme}>
      {children}
      <Toaster
        position="top-right"
        containerClassName="qa-toaster"
        containerStyle={{ zIndex: 2000 }}
        toastOptions={{
          className: "qa-toast",
          duration: 4000,
          style: {
            maxWidth: "min(420px, calc(100vw - 32px))",
            padding: "12px 16px",
            border: `1px solid ${palette.border}`,
            borderRadius: 12,
            background: "#ffffff",
            color: palette.text,
            fontFamily: "var(--font-thai), system-ui, sans-serif",
            fontSize: 14,
            lineHeight: 1.6,
            overflowWrap: "anywhere",
            boxShadow: "0 8px 30px rgba(36, 62, 52, 0.12)",
          },
          success: {
            icon: (
              <CircleCheck
                size={20}
                className="shrink-0 text-success-text"
                aria-hidden="true"
              />
            ),
          },
          error: {
            duration: 5000,
            icon: (
              <CircleAlert
                size={20}
                className="shrink-0 text-danger"
                aria-hidden="true"
              />
            ),
          },
          loading: {
            icon: (
              <LoaderCircle
                size={20}
                className="shrink-0 animate-spin text-accent"
                aria-hidden="true"
              />
            ),
          },
        }}
      />
    </ConfigProvider>
  );
}
