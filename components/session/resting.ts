// §9.3.5 "The assistant is resting" wording, shared by Home (server) and the
// new-session form (client). The time is shown in Bangladesh time.
export function restingText(until: Date | string): { en: string; bn: string } {
  const time = new Intl.DateTimeFormat("en-GB", {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
    timeZone: "Asia/Dhaka",
  }).format(new Date(until));
  return {
    en: `The assistant is resting. Please try again after ${time} (Bangladesh time).`,
    bn: "সহকারী এখন বিশ্রামে আছে। একটু পরে আবার চেষ্টা করুন।",
  };
}
