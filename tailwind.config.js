/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/lib/**/*.{js,ts,jsx,tsx,mdx}"
  ],
  theme: {
    extend: {
      colors: {
        duhs: {
          primary: '#002D62',     // DUHS Deep Navy Blue
          secondary: '#E31C3B',   // DUHS Dow Red
          background: '#FFFFFF',  // White
        }
      }
    },
  },
  plugins: [],
};
