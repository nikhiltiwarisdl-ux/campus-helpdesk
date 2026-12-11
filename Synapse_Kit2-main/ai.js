import { categoryFor } from "./rules.js";

const teamForCategory = {
    network: "network",
    residence: "facilities",
    accounts: "accounts",
    student: "student",
    lab: "labs",
    exams: "exams",
};

const teamName = {
    network: "Network Services", facilities: "Facilities & Hostel", accounts: "Accounts Office",
    student: "Student Services", labs: "Lab Support", exams: "Exam Cell", safety: "Safety Cell",
};

/* ---------- 1. "not urgent" jaise phrases hatao ---------- */
function stripNegations(text) {
    return text
        .replace(/\b(?:not|no|isn'?t|nothing|non)[\s-]+(?:very\s+|so\s+)?(?:urgent|emergency|serious|critical|asap)\b/g, " ")
        .replace(/\b(?:urgent|emergency|serious|critical|jaldi)\s+(?:nahi|nahin|nhi|nai)\b/g, " ")
        .replace(/\b(?:koi|kuch)\s+(?:jaldi|urgent|emergency)\s+(?:nahi|nahin|nhi)\b/g, " ")
        .replace(/\b(?:no|not\s+in\s+a)\s+rush\b/g, " ");
}

/* ---------- 2. Priority words (English + Hinglish + Hindi) ---------- */
const HIGH = [
    [/\b(fire|smoke|burning|aag|dhuan|dhuaan)\b/, "fire or smoke"],
    [/\b(short[\s-]?circuit|sparking|sparks?|electric(?:al)?\s+shock|current\s+lag\w*)/, "electrical danger"],
    [/\b(gas\s+leak|flood(?:ed|ing)?)\b/, "gas leak or flooding"],
    [/\b(sick|ill(?!-)|vomit\w*|nausea|fever|food\s+poison\w*|diarrh\w*|faint\w*|unconscious|bleeding|injur\w*|ambulance|hospital)\b/, "health problem"],
    [/\b(bimar|beemar|bimaar|bimari|ulti|pet\s+dard|pet\s+kharab|tabiyat)\b/, "health problem (Hinglish)"],
    [/बीमार|आग|उल्टी|बुखार|धुआं/, "health or fire (Hindi)"],
    [/\b(stuck\s+in\s+(?:the\s+)?lift|lift\s+(?:me\s+)?(?:phans|fas)\w*|trapped)\b/, "person trapped"],
    [/\b(ragging|harass\w*|threat\w*|stalk\w*|assault\w*|molest\w*|unsafe)\b/, "safety or harassment"],
    [/\b(urgent|urgently|emergency|asap|immediately|turant|right\s+now)\b/, "marked urgent"],
    [/\b(exam|paper|viva)\b.{0,40}\b(today|tomorrow|tonight|aaj|kal)\b|\b(today|tomorrow|tonight|aaj|kal)\b.{0,40}\b(exam|paper|viva)\b/, "exam is very soon"],
];

const MEDIUM = [
    [/\b(not\s+working|doesn'?t\s+work|isn'?t\s+working|stopped\s+working|broken|down|outage|no\s+(?:water|power|electricity|internet|wifi|wi-fi|signal)|leak\w*|dripping|overflow\w*|clog\w*|error|failed|failure|cannot|can'?t|unable|not\s+able|not\s+connect\w*|disconnect\w*|crash\w*|slow)\b/, "something is not working"],
    [/\b(pani|paani|bijli|light|net|wifi)\s+(?:nahi|nahin|nhi|band)\b|\b(kharab|toot\w*|band\s+hai|nahi\s+chal\w*|nhi\s+chal\w*)\b/, "something is not working (Hinglish)"],
    [/\b(deduct\w*|debited|double\s+charg\w*|charged\s+twice|refund|receipt|hall\s*ticket|admit\s+card|result|marks?|wrong|missing|incorrect)\b/, "money or exam record issue"],
];

const GROUP = /\b(everyone|everybody|whole\s+(?:floor|block|hostel)|entire\s+(?:floor|block|hostel)|all\s+(?:the\s+)?(?:rooms|students|floors)|many\s+students|several\s+students|sabhi|sabko|sab\s+log|poori\s+(?:floor|hostel)|saare|saari|kai\s+(?:bachche|bacche|students))\b/;

function findPriority(raw) {
    const lower = raw.toLowerCase();
    const text = stripNegations(lower);
    const ignoredNegation = text !== lower;
    const high = HIGH.filter(([re]) => re.test(text)).map(([, label]) => label);
    if (high.length) return { priority: "high", why: high, ignoredNegation };
    const medium = MEDIUM.filter(([re]) => re.test(text)).map(([, label]) => label);
    if (medium.length) {
        if (GROUP.test(text)) return { priority: "high", why: [...medium, "affects many people"], ignoredNegation };
        return { priority: "medium", why: medium, ignoredNegation };
    }
    return { priority: "low", why: [], ignoredNegation };
}

/* ---------- 3. Category (rules.js ka categoryFor + Hinglish backup) ---------- */
const EXTRA = [
    ["residence", /\b(pani|paani|bijli|kamra|khana|mess|warden|hostel|laundry|bathroom|washroom|geyser|lift)\b/],
    ["network", /\b(wifi|wi-fi|internet|net|router|lan|ethernet|broadband)\b/],
    ["accounts", /\b(fee|fees|payment|paid|refund|receipt|scholarship|paisa|paise)\b/],
    ["exams", /\b(exam|paper|hall\s*ticket|admit\s*card|result|marks?|revaluation|backlog)\b/],
    ["lab", /\b(lab|computer|system|printer|projector|software)\b/],
];

function pickCategory(text) {
    const lower = text.toLowerCase();
    const base = categoryFor(text);
    if (Object.hasOwn(teamForCategory, base) && base !== "student") return base;
    for (const [key, re] of EXTRA) if (re.test(lower)) return key;
    return base;
}

/* ---------- 4. Location nikalna (room kahin bhi likha ho) ---------- */
const title = s => s.replace(/\b\w/g, c => c.toUpperCase());

function findLocations(text, given) {
    const found = [];
    const add = value => {
        const v = value.replace(/\s+/g, " ").trim();
        if (v && !found.some(f => f.toLowerCase().includes(v.toLowerCase()))) found.push(v);
    };
    if (given) add(given);
    let m;
    const room = /\b(?:room|rm|r)\s*(?:no\.?|number|#)?\s*[-:.]?\s*([a-z]?-?\d{1,4}[a-z]?)\b/gi;
    while ((m = room.exec(text))) add("Room " + m[1].toUpperCase());
    const hostelNum = /\b(hostel|block|wing)\s*-?\s*(\d{1,2})\b/gi;
    while ((m = hostelNum.exec(text))) add(title(m[1]) + " " + m[2]);
    const hostelLetter = /\b([Hh]ostel|[Bb]lock|[Ww]ing)\s*-?\s*([A-H]|[b-h])\b/g;
    while ((m = hostelLetter.exec(text))) add(title(m[1]) + " " + m[2].toUpperCase());
    const floor = /\b(\d{1,2}(?:st|nd|rd|th)\s+floor|ground\s+floor)\b/gi;
    while ((m = floor.exec(text))) add(title(m[1]));
    const places = /\b((?:computer|physics|chemistry|electronics|electrical|mechanical|cse|it|network|language)\s+lab|lab\s*-?\s*\d{1,2}|library|mess|canteen|cafeteria|auditorium|seminar\s+hall|admin\s+block|main\s+gate|reading\s+room)\b/gi;
    while ((m = places.exec(text))) add(title(m[1]));
    return found.join(", ");
}

/* ---------- 5. Handoff ka action ---------- */
const ACTIONS = [
    [/fire|smoke|burning|aag|short[\s-]?circuit|spark|shock|current\s+lag/, "Send an electrician or safety staff now and keep students away from the spot"],
    [/sick|vomit|fever|food\s+poison|bimar|beemar|ulti|pet\s+dard|pet\s+kharab|faint|injur|ambulance|hospital/, "Inform the warden and nearest medical help, and check the food or water source"],
    [/stuck\s+in|trapped|phans/, "Call the lift technician and confirm nobody is stuck"],
    [/leak|dripping|overflow|clog|pani|paani|water/, "Send a plumber to check the leak or water supply"],
    [/wifi|wi-fi|internet|router|ethernet|\bnet\b|disconnect/, "Check the router or access point and test the connection"],
    [/power|electricity|bijli|light/, "Send an electrician to check the power supply"],
    [/fee|payment|deduct|debited|refund|receipt/, "Verify the payment record and update the student"],
    [/exam|hall\s*ticket|admit\s*card|result|marks/, "Check the student's exam record and confirm the details"],
    [/lab|computer|system|printer|projector/, "Check the lab system or equipment and fix or replace it"],
];

const fallbackAction = {
    network: "Check the network issue and confirm the fix",
    residence: "Inspect the hostel or mess issue",
    accounts: "Review the account query and reply",
    student: "Review the request and respond to the student",
    lab: "Check the lab issue",
    exams: "Review the exam query and confirm details",
};

function pickAction(text, category) {
    const lower = text.toLowerCase();
    for (const [re, action] of ACTIONS) if (re.test(lower)) return action;
    return fallbackAction[category] ?? "Review the request and respond to the student";
}

/* ---------- Personal safety reports (Safety Cell) ---------- */
const SAFETY = /\b(harass\w*|stalk\w*|follow(?:ed|ing)\s+me|molest\w*|assault\w*|eve[\s-]?teas\w*|ragging|blackmail\w*|inappropriate(?:ly)?\s+(?:touch\w*|messag\w*|comment\w*)|feel(?:ing)?\s+unsafe|threat\w*|abus\w*|peecha|pichha|chhed\s*chhad|dhamki|gande\s+messag\w*|ghoor\w*)\b|छेड़|परेशान/;

/* ---------- 6. Same jagah ki doosri open reports (incident detection) ---------- */
async function findRelated(id, category, where) {
    if (!where) return 0;
    try {
        const response = await fetch("/api/state", { cache: "no-store" });
        if (!response.ok) return 0;
        const state = await response.json();
        const mine = where.toLowerCase().split(", ");
        const since = Date.now() - 3 * 3600e3;
        return state.submissions.filter(item => {
            if (item.id === id || Date.parse(item.receivedAt) < since) return false;
            if (state.reviews[item.id]?.status === "resolved") return false;
            if (pickCategory(item.text) !== category) return false;
            const theirs = findLocations(item.text, item.location).toLowerCase().split(", ");
            return mine.some(place => place && theirs.includes(place));
        }).length;
    } catch {
        return 0;
    }
}

/* ---------- 7. Main function jo view.js bulata hai ---------- */
export async function suggestTriage({ id = "", subject = "", text = "", location = "" }) {
    const safety = SAFETY.test(text.toLowerCase());
    const category = safety ? "student" : pickCategory(text);
    const team = safety ? "safety" : (teamForCategory[category] ?? "");
    const found = findPriority(text);
    const { why, ignoredNegation } = found;
    let priority = safety ? "high" : found.priority;
    if (safety) why.unshift("personal safety concern");
    const where = findLocations(text, location);
    const action = safety ? "Safety Cell to contact the reporter privately and make sure they are safe" : pickAction(text, category);
    const related = await findRelated(id, category, where);
    if (related >= 2 && priority !== "high") {
        priority = "high";
        why.push(related + " similar open reports from the same place");
    }

    const handoff = [
        action + (where ? " at " + where : "") + ".",
        priority === "high" ? "High priority: act now." : "",
        related ? "Likely a wider problem: " + related + " other open report" + (related > 1 ? "s" : "") + " from the same place in the last 3 hours." : "",
        subject ? "Issue: " + subject.slice(0, 90) : "",
    ].filter(Boolean).join(" ").slice(0, 590);

    const reason = (why.length
        ? title(priority) + " because of: " + why.join(", ") + "."
        : "No urgent or safety words found, so this looks like a routine request.")
        + (related === 1 ? " 1 other open report from the same place in the last 3 hours." : "")
        + (ignoredNegation ? " A phrase like \"not urgent\" was ignored on purpose." : "");

    const normalReply = "Thanks for reporting this. "
        + (team ? teamName[team] : "The helpdesk") + " has been informed"
        + (where ? " about " + where : "") + " and will "
        + (priority === "high" ? "act on it as soon as possible." : "look into it soon.")
        + " We will post an update here.";

    const reply = safety
        ? "Thank you for telling us. Your report has reached the Safety Cell and someone will contact you privately. If you are in danger right now, call 112 or the women helpline 1091."
        : normalReply;

    return { category, priority, team, handoff, reason, reply };
}