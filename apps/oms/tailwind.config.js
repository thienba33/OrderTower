// SPDX-License-Identifier: Apache-2.0
/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
    "../web/app/workspace/**/*.{js,ts,jsx,tsx,mdx}",
    "../web/components/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: [
          '"Be Vietnam Pro"',
          "system-ui",
          "-apple-system",
          "Segoe UI",
          "Roboto",
          "sans-serif",
        ],
      },
      colors: {
        primary: "#0F172A",
        "primary-foreground": "#F8FAFC",
        page: "#F8FAFC",
        muted: "#F1F5F9",
        "muted-foreground": "#64748B",
        destructive: "#EF4444",
        "destructive-foreground": "#F8FAFC",
        "green-soft": "#F0FDF4",
        "amber-soft": "#FFFBEB",
      },
      borderRadius: {
        DEFAULT: "8px",
        sm: "6px",
      },
    },
  },
  plugins: [],
};
