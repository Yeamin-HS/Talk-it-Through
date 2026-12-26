// Every word on the front page (/login), in English and Bangla. The EN / বাংলা switch in
// the header picks one (cookie LANG_COOKIE, read on the server so there's no flash). It
// changes this page only; the screens after login keep their own wording.
// The Bangla here should be reviewed by a native speaker on the team before the study.

export type Lang = "en" | "bn";
export const LANG_COOKIE = "tit-lang";
export const toLang = (v: string | undefined): Lang => (v === "bn" ? "bn" : "en");

export type Step = { title: string; body: string };
export type Promise_ = { title: string; body: string };

export type LoginCopy = {
  tagline: string;
  nav: { how: string; privacy: string; help: string; main: string };
  privateStudy: string;
  language: string;
  banner: { title: string; subtitle: string };
  intro: { overline: string; heading: string; body: string; promises: [string, string, string] };
  login: {
    welcome: string;
    body: string;
    /** The same request in the other language (spec §6.2: English and Bangla). */
    other: string;
    otherLang: Lang;
    username: string;
    password: string;
    helper: string;
    show: string;
    hide: string;
    submit: string;
    busy: string;
    forgot: string;
    firstTime: string;
    noSignup: string;
  };
  how: { heading: string; hint: string; steps: [Step, Step, Step, Step] };
  footer: { note: string; trouble: string };
  privacy: { title: string; items: Promise_[] };
  help: { title: string; body: string };
  close: string;
};

export const COPY: Record<Lang, LoginCopy> = {
  en: {
    tagline: "a calm space for two",
    nav: { how: "How it works", privacy: "Privacy", help: "Help", main: "Main" },
    privateStudy: "Private study",
    language: "Language",
    banner: {
      title: "Let’s Talk It Through Together",
      subtitle: "Needs assessment and design requirements for a joint-session AI for couples in Bangladesh",
    },
    intro: {
      overline: "A JOINT-SESSION AI FOR COUPLES",
      heading: "Talk it through, together.",
      body: "Each of you shares your side privately. You both check the summary. Only then does the AI help, and it never decides who is right.",
      promises: ["Your words stay private to you", "Nothing moves on until you both confirm", "Options, never verdicts"],
    },
    login: {
      welcome: "Welcome",
      body: "Log in with the username and password your research team gave you. Please use your own phone.",
      other: "রিসার্চ টিমের দেওয়া লগইন ব্যবহার করুন। নিজের ফোন ব্যবহার করুন।",
      otherLang: "bn",
      username: "Username or name",
      password: "Password",
      helper: "Passwords are case-sensitive.",
      show: "Show password",
      hide: "Hide password",
      submit: "Log in",
      busy: "Logging in…",
      forgot: "Forgot password?",
      firstTime: "First time here? You will choose your name and your own password, then see a short privacy promise. After that, log in with your username or your name.",
      noSignup: "There's no sign-up. Your research team made this account, and only you and your partner are linked to it.",
    },
    how: {
      heading: "How a session works",
      hint: "Tap a step to see more",
      steps: [
        { title: "Join together", body: "Each of you logs in on your own phone. The session starts only when you are both there." },
        { title: "Share privately", body: "Each of you writes or says your side, on your own. Your partner never sees your exact words." },
        { title: "Check both summaries", body: "The AI writes a summary of each side. You each check and fix your own, then you see both together." },
        { title: "Options, not verdicts", body: "If you both want, the AI suggests a few ideas. It never says who is right. You write the plan together." },
      ],
    },
    footer: {
      note: "A research prototype. Only you two can see your session.",
      trouble: "Trouble logging in? Contact your research team.",
    },
    // The same promises as the consent screen (app/consent).
    privacy: {
      title: "Our promise to you both",
      items: [
        { title: "It helps you understand each other", body: "It never decides who is right." },
        { title: "What you write stays private", body: "Your partner only sees summaries you both confirm." },
        { title: "Nothing is saved by default", body: "Saving needs both of you. Either of you can delete for yourself." },
        { title: "A third-party AI reads your messages", body: "Messages are processed by an external AI service (OpenRouter). Please don't type full names, workplaces or other identifying details." },
        { title: "Help if something feels unsafe", body: "If you write about harm, we pause and show help only to you." },
      ],
    },
    help: { title: "Help", body: "If you or someone else is in danger right now, call 999." },
    close: "Close",
  },

  bn: {
    tagline: "দুজনের জন্য একটি শান্ত জায়গা",
    nav: { how: "কীভাবে কাজ করে", privacy: "গোপনীয়তা", help: "সাহায্য", main: "প্রধান" },
    privateStudy: "গোপন গবেষণা",
    language: "ভাষা",
    banner: {
      title: "Let’s Talk It Through Together",
      subtitle: "বাংলাদেশের দম্পতিদের জন্য একটি যৌথ-সেশন AI: প্রয়োজন ও ডিজাইনের চাহিদা",
    },
    intro: {
      overline: "দম্পতিদের জন্য একটি যৌথ-সেশন AI",
      heading: "একসাথে কথা বলুন, একে অপরকে বুঝুন।",
      body: "আপনারা প্রত্যেকে নিজের কথা আলাদাভাবে, গোপনে বলবেন। দুজনেই সারাংশ যাচাই করবেন। তারপরই AI সাহায্য করে, আর কে ঠিক তা সে কখনো বিচার করে না।",
      promises: ["আপনার কথা শুধু আপনার কাছেই থাকে", "দুজনে নিশ্চিত না করা পর্যন্ত কিছুই এগোয় না", "শুধু উপায়, কোনো রায় নয়"],
    },
    login: {
      welcome: "স্বাগতম",
      body: "রিসার্চ টিমের দেওয়া ইউজারনেম ও পাসওয়ার্ড দিয়ে লগইন করুন। নিজের ফোন ব্যবহার করুন।",
      other: "Use the login your research team gave you. Please use your own phone.",
      otherLang: "en",
      username: "ইউজারনেম বা নাম",
      password: "পাসওয়ার্ড",
      helper: "পাসওয়ার্ডে বড় ও ছোট হাতের অক্ষর আলাদা ধরা হয়।",
      show: "পাসওয়ার্ড দেখান",
      hide: "পাসওয়ার্ড লুকান",
      submit: "লগইন করুন",
      busy: "লগইন হচ্ছে…",
      forgot: "পাসওয়ার্ড ভুলে গেছেন?",
      firstTime: "প্রথমবার? আগে আপনার নাম ও নিজের পাসওয়ার্ড দেবেন, তারপর গোপনীয়তা নিয়ে একটি ছোট প্রতিশ্রুতি দেখবেন। এরপর ইউজারনেম বা নিজের নাম দিয়ে লগইন করতে পারবেন।",
      noSignup: "এখানে নিজে অ্যাকাউন্ট খোলা যায় না। আপনার গবেষণা দল এই অ্যাকাউন্ট তৈরি করেছে, আর শুধু আপনি ও আপনার সঙ্গী এর সাথে যুক্ত।",
    },
    how: {
      heading: "একটি সেশন কীভাবে চলে",
      hint: "আরও জানতে একটি ধাপে ট্যাপ করুন",
      steps: [
        { title: "একসাথে যোগ দিন", body: "আপনারা দুজনেই নিজের ফোনে লগইন করবেন। দুজনেই উপস্থিত হলে তবেই সেশন শুরু হয়।" },
        { title: "গোপনে নিজের কথা বলুন", body: "প্রত্যেকে আলাদাভাবে নিজের কথা লিখবেন বা বলবেন। আপনার হুবহু কথা আপনার সঙ্গী কখনো দেখবেন না।" },
        { title: "দুজনের সারাংশ যাচাই করুন", body: "AI প্রত্যেকের কথার একটি সারাংশ লেখে। নিজেরটা যাচাই ও ঠিক করার পর দুজনেরটা একসাথে দেখবেন।" },
        { title: "উপায়, রায় নয়", body: "আপনারা দুজনে চাইলে AI কয়েকটি উপায় দেয়, কিন্তু কে ঠিক তা কখনো বলে না। পরিকল্পনা আপনারা একসাথে লেখেন।" },
      ],
    },
    footer: {
      note: "এটি একটি গবেষণার প্রোটোটাইপ। আপনার সেশন শুধু আপনারা দুজনই দেখতে পারেন।",
      trouble: "লগইনে সমস্যা? আপনার গবেষণা দলের সাথে যোগাযোগ করুন।",
    },
    privacy: {
      title: "আপনাদের দুজনের প্রতি আমাদের প্রতিশ্রুতি",
      items: [
        { title: "এটি আপনাদের একে অপরকে বুঝতে সাহায্য করে", body: "কে ঠিক, তা কখনো বিচার করে না।" },
        { title: "আপনি যা লেখেন তা গোপন থাকে", body: "আপনার সঙ্গী শুধু সেই সারাংশ দেখবেন যা আপনারা দুজনেই নিশ্চিত করেছেন।" },
        { title: "নিজে থেকে কিছুই সংরক্ষণ হয় না", body: "সংরক্ষণ করতে দুজনেরই সম্মতি লাগে। আপনি যেকোনো সময় নিজের লেখা মুছে ফেলতে পারেন।" },
        { title: "একটি বাইরের AI আপনার বার্তা পড়ে", body: "বার্তাগুলো একটি বাইরের AI সেবা (OpenRouter) প্রক্রিয়া করে। পুরো নাম, কর্মস্থল বা পরিচয় প্রকাশ করে এমন তথ্য লিখবেন না।" },
        { title: "অনিরাপদ মনে হলে সাহায্য", body: "ক্ষতি বা বিপদের কথা লিখলে সেশন থেমে যাবে এবং সাহায্যের তথ্য শুধু আপনাকে দেখানো হবে।" },
      ],
    },
    help: { title: "সাহায্য", body: "আপনি বা অন্য কেউ এখনই বিপদে থাকলে 999-এ কল করুন।" },
    close: "বন্ধ করুন",
  },
};
