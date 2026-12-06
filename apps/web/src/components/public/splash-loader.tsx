"use client";

import { useEffect } from "react";

const scriptUrl = "/public-menu-splash-v1.js";
// Execute during HTML parsing. Restaurant input is read from the attribute
// and is never interpolated into executable JavaScript.
const earlyLoad = `(function(s){try{if(sessionStorage.getItem(s.dataset.key))return}catch{}if(document.getElementById("public-splash-runtime"))return;var j=document.createElement("script");j.id="public-splash-runtime";j.src=${JSON.stringify(scriptUrl)};document.head.appendChild(j)})(document.currentScript)`;

export function SplashLoader({ sessionKey }: { sessionKey: string }) {
  useEffect(() => {
    // Scripts in client-rendered route fragments do not execute during parsing.
    try { if (sessionStorage.getItem(sessionKey)) return; } catch {}
    if (document.getElementById("public-splash-runtime")) return;
    const script = document.createElement("script");
    script.id = "public-splash-runtime";
    script.src = scriptUrl;
    document.head.appendChild(script);
  }, [sessionKey]);
  return <script data-key={sessionKey} dangerouslySetInnerHTML={{ __html: earlyLoad }} />;
}
