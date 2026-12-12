// TEMPORARY SAMPLE DATA (Phase 1). These are NOT official hostel policies.
import type { Rule, RuleCategoryId, RulePriority, RuleStatus } from "@/lib/rules";

type Seed = [RuleCategoryId, string, string, RulePriority, RuleStatus, string | null];

const SEEDS: Seed[] = [
  ["timings", "Follow hostel entry and exit timings", "Students must enter the hostel before the closing time every evening and may leave only after the morning opening time. Late entry must be reported to the warden.", "important", "published", "2026-06-01"],
  ["timings", "Silence hours during study time", "Keep noise to a minimum during the evening study hours so that everyone can study without disturbance.", "normal", "published", null],
  ["attendance", "Follow the attendance procedure", "Every student must mark attendance in the OASYS app during the scheduled attendance window. Missed attendance must be explained to the warden on the same day.", "important", "published", "2026-06-01"],
  ["attendance", "Report absence in advance", "Inform the warden before staying away from the hostel overnight, so that attendance records stay accurate.", "normal", "published", null],
  ["discipline", "Respect wardens, staff and fellow students", "Students must behave courteously with wardens, mess staff, security staff and other residents. Ragging in any form is strictly forbidden.", "important", "published", null],
  ["discipline", "Follow instructions given by the warden", "Reasonable instructions from the warden on hostel matters must be followed promptly.", "normal", "draft", null],
  ["cleanliness", "Keep your room and surroundings clean", "Students must keep their rooms tidy, dispose of waste in the dustbins provided and keep corridors and common areas clean.", "normal", "published", null],
  ["cleanliness", "Switch off lights and fans when leaving", "Switch off lights, fans and chargers when you leave the room, to save electricity.", "normal", "published", null],
  ["visitors", "Visitors must follow approved visiting hours", "Visitors may meet students only in the visitors' area and only during the approved visiting hours. They must register at the entrance.", "normal", "published", "2026-06-01"],
  ["visitors", "No overnight guests in rooms", "Guests, including relatives and friends, may not stay overnight in student rooms.", "normal", "draft", null],
  ["leave", "Prior permission is required before going outside", "Students must take prior permission from the warden before leaving the hostel premises for outings or leave, and must return by the permitted time.", "important", "published", null],
  ["leave", "Record every outing", "Write your name, destination and expected return time in the outing register at the gate.", "normal", "published", null],
  ["safety", "Do not tamper with safety equipment", "Fire extinguishers, alarms, CCTV cameras and emergency exits must not be blocked, damaged or switched off.", "important", "published", null],
  ["safety", "Lock your room and protect valuables", "Lock your room when you go out. The hostel is not responsible for valuables left unattended.", "normal", "published", null],
  ["property", "Handle hostel property responsibly", "Furniture, fittings and appliances must be used with care. Students are responsible for damage caused by misuse.", "normal", "published", null],
  ["property", "Report damage and faults immediately", "Report broken furniture, electrical faults and water leaks through a Maintenance Request.", "normal", "published", null],
  ["prohibited", "Smoking and alcohol are prohibited", "Smoking, alcohol and any other intoxicating substances are prohibited within hostel premises. Violations may lead to disciplinary action.", "important", "published", "2026-06-01"],
  ["prohibited", "Cooking appliances are not allowed in rooms", "Heaters, induction stoves and other cooking appliances are not permitted in student rooms.", "normal", "draft", null],
];

export function sampleRules(): Rule[] {
  return SEEDS.map(([category, title, description, priority, status, effectiveDate], i) => ({
    id: `sample-${i + 1}`,
    category,
    title,
    description,
    priority,
    status,
    effectiveDate,
    updatedAt: "2026-06-01T09:00:00.000Z",
  }));
}
