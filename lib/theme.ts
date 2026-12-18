// Light / dark theme, chosen with the toggle in the header and kept on this device only
// (localStorage, not the account: it's a display preference, not study data).
// The dark set is the .theme-dark tokens in app/globals.css. Light is the default.
export const THEME_KEY = "tit-theme";
export const THEME_COLOR = { light: "#faf7f2", dark: "#121a1c" } as const; // --color-bg

/** Runs in <head> before the first paint, so a dark page never flashes light. */
export const THEME_SCRIPT = `try{if(localStorage.getItem("${THEME_KEY}")==="dark"){document.documentElement.classList.add("theme-dark");var m=document.querySelector('meta[name="theme-color"]');if(m)m.setAttribute("content","${THEME_COLOR.dark}")}}catch(e){}`;
