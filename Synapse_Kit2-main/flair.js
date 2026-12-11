// Extra polish: greeting + live numbers strip, dark-mode button, "N" shortcut.
// It only reads data. It never changes requests or the app's own code.
const $ = selector => document.querySelector(selector);
const sessionKey = "campus-helpdesk-demo-account";
const modeKey = "campus-theme-mode";

/* ---- dark mode ---- */
const toggle = document.createElement("button");
toggle.type = "button";
toggle.className = "theme-toggle";
toggle.setAttribute("aria-label", "Switch between light and dark mode");
function setMode(mode) {
    document.documentElement.dataset.theme = mode;
    toggle.textContent = mode === "dark" ? "\u2600\uFE0F" : "\uD83C\uDF19";
    try { localStorage.setItem(modeKey, mode); } catch { /* private mode: skip saving */ }
}
toggle.addEventListener("click", () => setMode(document.documentElement.dataset.theme === "dark" ? "light" : "dark"));
document.body.append(toggle);
let saved = null;
try { saved = localStorage.getItem(modeKey); } catch { /* ignore */ }
setMode(saved === "dark" ? "dark" : "light");

/* ---- "Today at a glance" strip ---- */
const strip = document.createElement("section");
strip.className = "glance";
strip.hidden = true;
strip.setAttribute("aria-label", "Today at a glance");
const hello = document.createElement("h2");
strip.append(hello);
const chips = [0, 1, 2].map(() => {
    const box = document.createElement("div");
    box.className = "chip";
    const number = document.createElement("b");
    const label = document.createElement("span");
    box.append(number, label);
    strip.append(box);
    return { number, label };
});
$("#main .page-head")?.after(strip);

async function refresh() {
    const id = sessionStorage.getItem(sessionKey);
    strip.hidden = !id;
    if (!id) return;
    try {
        const state = await (await fetch("/api/state", { cache: "no-store" })).json();
        const staff = id === "staff";
        const first = ($("#account-name")?.textContent || "").split(" ")[0];
        const hour = new Date().getHours();
        const greeting = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
        hello.textContent = greeting + (first ? ", " + first : "") +
            (staff ? " \u2014 here is your desk right now" : " \u2014 here is how your requests are going");
        const mine = state.submissions.filter(item => staff || item.studentId === id);
        const review = item => state.reviews[item.id] ?? {};
        const open = mine.filter(item => review(item).status !== "resolved");
        const values = staff
            ? [[open.length, "Open requests"],
               [open.filter(item => review(item).priority === "high").length, "High priority"],
               [open.filter(item => !(review(item).updates?.length)).length, "Awaiting first reply"]]
            : [[open.length, "Open requests"],
               [mine.reduce((total, item) => total + (review(item).updates?.length ?? 0), 0), "Replies received"],
               [mine.length - open.length, "Resolved"]];
        values.forEach(([count, text], index) => {
            const chip = chips[index];
            if (chip.number.textContent !== String(count)) {
                chip.number.textContent = String(count);
                chip.number.classList.remove("pop");
                void chip.number.offsetWidth; // restart the little pop animation
                chip.number.classList.add("pop");
            }
            chip.label.textContent = text;
        });
    } catch {
        strip.hidden = true; // backend not running: simply hide the strip
    }
}
refresh();
setInterval(refresh, 5000);
let pending;
document.addEventListener("click", () => {
    clearTimeout(pending);
    pending = setTimeout(refresh, 500);
});

/* ---- press N for a new request ---- */
document.addEventListener("keydown", event => {
    const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName ?? "");
    if (event.key.toLowerCase() !== "n" || event.ctrlKey || event.metaKey || event.altKey || typing) return;
    if (!sessionStorage.getItem(sessionKey) || document.querySelector("dialog[open]")) return;
    $("#new-request")?.click();
});