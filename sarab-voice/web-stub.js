/* سَراب فويس — شيم الويب
   الواجهة دي هي webui/ الحقيقية من المشروع (sarab_webui.py + webui/*).
   على ويندوز بتشتغل جوه pywebview وبتنادي بايثون. هنا مفيش بايثون،
   فالشيم ده بيقف مكان pywebview.api ويبعتر بيانات تجريبية بنفس الشكل
   اللي Api.init() و Api.status() بيرجّعوه. */
(function () {
  const peaks = (seed, n) => Array.from({ length: n || 120 }, (_, k) =>
    Math.min(1, Math.abs(Math.sin(k * seed)) * 0.85 + Math.abs(Math.sin(k * seed * 2.7)) * 0.15));

  const voices = [
    { name: "صوت حمدي — تسجيل الاستوديو", path: "C:/Users/Hamdi/Voices/hamdi-studio.wav", peaks: peaks(0.21) },
    { name: "عيّنة المكتب — ميكروفون الهاتف", path: "C:/Users/Hamdi/Voices/office.m4a", peaks: peaks(0.37) },
    { name: "قراءة هادئة ٤٥ ثانية", path: "C:/Users/Hamdi/Voices/quiet.wav", peaks: peaks(0.53) }
  ];

  const state = {
    stage: 0, pct: 0, msg: "", done: false, error: null, out: null,
    audio_s: 0, gen_s: 0, chunks: 0, refPeaks: voices[0].peaks, outPeaks: null
  };
  let timer = null;

  function runDemo() {
    const total = 3;
    let i = 0, pct = 0;
    state.done = false; state.error = null; state.pct = 0; state.stage = 1; state.msg = "بيجهّز المرجع…";
    clearInterval(timer);
    timer = setInterval(() => {
      pct += 9;
      if (pct >= 100) {
        clearInterval(timer); timer = null;
        state.pct = 100; state.stage = 4; state.done = true;
        state.audio_s = 3.6; state.gen_s = 9.8; state.chunks = total;
        state.msg = "مقطع " + total + " من " + total;
        state.out = "C:/Users/Hamdi/sarab_out.wav";
        state.outPeaks = peaks(0.29);
        return;
      }
      state.pct = pct;
      state.stage = pct < 30 ? 1 : pct < 60 ? 2 : pct < 90 ? 3 : 4;
      const chunk = Math.min(total, Math.floor(pct / 34) + 1);
      state.msg = "مقطع " + chunk + " من " + total;
      if (pct > 40) state.outPeaks = peaks(0.29);
    }, 240);
  }

  const api = {
    init: async () => ({
      voices: voices,
      current: voices[0].path,
      refPeaks: voices[0].peaks,
      model_ready: true,
      settings: { temp: 0.7, gap: 0.18, chunk: 155, tashkeel: true, fmt: "wav" },
      words: ["السراج", "روّنق", "سَراب"],
      text: "إنت اللي اخترعتني، وأنا اللي كتبت لك نهايتك بيدي.",
      title: "سَراب فويس"
    }),
    status: async () => Object.assign({}, state),
    start: async () => { runDemo(); return { ok: true }; },
    select_voice: async () => ({ peaks: [] }),
    add_voice: async () => ({ cancelled: true }),
    open_text_file: async () => ({ cancelled: true }),
    save_settings: async () => ({ ok: true }),
    check_text: async () => ({ issues: [], known: 12480, coverage: 0.94 }),
    add_word: async (w) => ({ words: [w] }),
    remove_word: async () => ({ words: [] }),
    get_dict: async () => ({ words: ["السراج", "روّنق", "سَراب"] }),
    apply_suggestion: async (text, word, sug) => ({ text: (text || "").replace(word, sug) }),
    copy_text: async () => ({ ok: true }),
    paste_text: async () => ({ text: "" }),
    play: async () => ({ ok: true }),
    save_as: async () => ({ saved: "sarab_out.wav" }),
    export: async () => ({ saved: "sarab_out.wav" })
  };

  window.pywebview = { api: api };
  function ready() { try { window.dispatchEvent(new Event("pywebviewready")); } catch (e) {} }
  if (document.readyState === "complete") setTimeout(ready, 30);
  else window.addEventListener("load", () => setTimeout(ready, 30));
})();
