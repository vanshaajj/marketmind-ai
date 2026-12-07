import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        navy: {
          950: "#050A14",
          900: "#070D1A",
          800: "#0D1628",
          700: "#131F36",
          600: "#1B2A47",
        },
        accent: {
          blue: "#38BDF8",
          teal: "#14B8A6",
        },
      },
    },
  },
  plugins: [],
};

export default config;
