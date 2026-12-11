/* سَراب AI — شيم الويب
   الواجهة دي هي renderer/ الحقيقية من برنامج سَراب AI (Electron).
   على ويندوز فيه خدمة بايثون محلية على 127.0.0.1:8765 (السمع + النطق)،
   وهنا مفيش خدمة، فالشيم ده بيقف مكانها ويرجّع إعدادات جاهزة بنفس الشكل،
   وبيقف مكان جسر Electron (window.sarab) اللي بيوصّل أوامر النظام. */
(function () {
  /* ---- جسر Electron ---- */
  window.sarab = {
    minimize: function () {}, maximize: function () {}, close: function () {},
    chooseFolder: async function () { return ""; },
    openTargets: async function () { return { ok: true, note: "نسخة ويب — مش هتفتح برامج على جهازك" }; },
    openNamed: async function () { return { ok: true, note: "نسخة ويب — مش هتفتح برامج على جهازك" }; },
    notify: function (title, body) { console.log("[سَراب] " + title + ": " + body); }
  };

  /* ---- خدمة محلية وهمية ---- */
  const SETTINGS = {
    library_dir: "D:/رواياتي",
    wake_variants: ["سراب", "يا سراب"],
    wake_mode: "word",
    assistant_name: "سَراب",
    speed: 1.0,
    pitch: 0,
    continuous: true,
    tashkeel: true,
    gemini_key_set: true,
    version: "0.3.1",
    first_run_done: true,
    novels: 11,
    voice: "kareem",
    stt: { state: "ready", progress: 1 }
  };

  const realFetch = window.fetch ? window.fetch.bind(window) : null;
  window.fetch = function (input, init) {
    const url = typeof input === "string" ? input : (input && input.url) || "";
    if (url.indexOf("127.0.0.1:8765") === -1) return realFetch ? realFetch(input, init) : Promise.reject(new Error("no fetch"));
    const path = url.replace(/^https?:\/\/127\.0\.0\.1:8765/, "").split("?")[0];
    let body = {};
    if (path === "/api/settings") body = SETTINGS;
    else if (path === "/api/voices") body = { voices: ["kareem", "salma", "sharon"] };
    else body = { ok: true, note: "نسخة ويب" };
    return Promise.resolve(new Response(JSON.stringify(body), {
      status: 200, headers: { "content-type": "application/json" }
    }));
  };
})();
