import {
    accounts, allRequests, availablePriorities, readSeed, saveReview, sendUpdate, statuses, submitRequest,
} from "./store.js";
import { options, renderList, renderTicket } from "./view.js";

const byId = id => document.getElementById(id);
const screen = {
    signin: byId("signin"), signinForm: byId("signin-form"), picker: byId("account-picker"),
    workspace: byId("workspace"), title: byId("page-title"), description: byId("page-description"),
    name: byId("account-name"), role: byId("account-role"), notice: byId("notice"),
    query: byId("query"), status: byId("status-filter"), priority: byId("priority-filter"),
    priorityField: byId("priority-field"), count: byId("request-count"),
    list: byId("request-list"), ticket: byId("ticket"), intake: byId("intake"),
    form: byId("intake-form"), intakeTitle: byId("intake-title"), intakeError: byId("intake-error"),
    reporter: byId("reporter-field"), submit: byId("submit-intake"),
    newButton: byId("new-request"), intakeNav: byId("intake-nav"),
};

const state = { actor: null, selected: null, seed: [], seedError: false };
const sessionKey = "campus-helpdesk-demo-account";
const isStaff = () => state.actor?.role === "Staff";

options(screen.picker, Object.fromEntries(accounts.map(account => [account.id, account.label])));
options(screen.status, statuses, "All statuses");
options(screen.priority, availablePriorities, "All priorities");

function announce(message) {
    screen.notice.textContent = message;
}

function select(id) {
    state.selected = id;
    render();
    screen.list.querySelector('[data-id="' + CSS.escape(id) + '"]')?.focus();
}

function resetFilters() {
    screen.query.value = "";
    screen.status.value = "";
    screen.priority.value = "";
}

function write(change, notice) {
    try {
        change();
    } catch {
        announce("The change could not be saved in this browser.");
        return false;
    }
    render();
    announce(notice);
    return true;
}

function render() {
    if (!state.actor) return;
    const staff = isStaff();
    const owned = allRequests(state.seed).filter(request => staff || request.studentId === state.actor.id);
    const query = screen.query.value.trim().toLowerCase();
    const visible = owned.filter(request => {
        const searchable = [request.id, request.subject, request.text, staff ? request.sender : ""].join(" ").toLowerCase();
        return searchable.includes(query) && (!screen.status.value || request.review.status === screen.status.value)
            && (!staff || !screen.priority.value || request.review.priority === screen.priority.value);
    });
    const selected = visible.find(request => request.id === state.selected) ?? visible[0];
    state.selected = selected?.id ?? null;
    screen.count.textContent = visible.length + " of " + owned.length + " requests";
    renderList(screen.list, visible, state.selected, staff, select);
    renderTicket(screen.ticket, selected, staff, changes => {
        changes.handoff = changes.handoff.trim();
        if (changes.status === "assigned" && (!changes.team || !changes.handoff)) {
            announce("Choose a team and write a handoff before assigning this request.");
            return;
        }
        write(() => saveReview(selected.id, changes, state.actor), "Triage saved.");
    }, text => {
        write(() => sendUpdate(selected.id, text, state.actor), "Update sent to the student.");
    });
}

function openWorkspace(account) {
    state.actor = account;
    state.selected = null;
    screen.signin.hidden = true;
    screen.workspace.hidden = false;
    screen.name.textContent = account.name;
    screen.role.textContent = account.role;
    screen.title.textContent = isStaff() ? "Service desk" : "My requests";
    screen.description.textContent = isStaff()
        ? "Read, assign, and respond to campus requests."
        : "Report a campus issue and follow updates from the helpdesk.";
    const action = isStaff() ? "Log a message" : "New request";
    screen.newButton.textContent = action;
    screen.intakeNav.textContent = action;
    screen.priorityField.hidden = !isStaff();
    resetFilters();
    render();
    announce(state.seedError ? "Sample requests could not be loaded." : "");
}

function openIntake() {
    const staff = isStaff();
    screen.form.reset();
    screen.intakeError.textContent = "";
    screen.reporter.hidden = !staff;
    screen.form.elements.reporter.required = staff;
    screen.intakeTitle.textContent = staff ? "Log a message" : "New request";
    screen.submit.textContent = staff ? "Add to service desk" : "Submit request";
    screen.intake.showModal();
}

screen.signinForm.addEventListener("submit", event => {
    event.preventDefault();
    const account = accounts.find(item => item.id === screen.picker.value);
    if (!account) return;
    sessionStorage.setItem(sessionKey, account.id);
    openWorkspace(account);
});
byId("signout").addEventListener("click", () => {
    sessionStorage.removeItem(sessionKey);
    state.actor = null;
    state.selected = null;
    screen.ticket.replaceChildren();
    screen.list.replaceChildren();
    screen.workspace.hidden = true;
    screen.signin.hidden = false;
    screen.picker.focus();
});
byId("requests-nav").addEventListener("click", () => { resetFilters(); render(); });
byId("close-intake").addEventListener("click", () => screen.intake.close());
screen.intakeNav.addEventListener("click", openIntake);
screen.newButton.addEventListener("click", openIntake);
screen.form.addEventListener("submit", event => {
    event.preventDefault();
    const fields = new FormData(screen.form);
    const value = key => String(fields.get(key) || "").trim();
    const values = { reporter: value("reporter"), subject: value("subject"), location: value("location"), text: value("message") };
    if (!values.subject || !values.text || (isStaff() && !values.reporter)) {
        screen.intakeError.textContent = "Enter the required details before submitting.";
        return;
    }
    try {
        state.selected = submitRequest(values, state.actor);
    } catch {
        screen.intakeError.textContent = "The request could not be saved in this browser.";
        return;
    }
    screen.intake.close();
    resetFilters();
    render();
    announce("Request saved as " + state.selected + ".");
});
screen.query.addEventListener("input", render);
screen.status.addEventListener("change", render);
screen.priority.addEventListener("change", render);
window.addEventListener("storage", event => {
    if (event.key === "campus-helpdesk-workspace-v2") render();
});

const signedIn = accounts.find(account => account.id === sessionStorage.getItem(sessionKey));
if (signedIn) openWorkspace(signedIn);
try {
    state.seed = await readSeed();
    render();
} catch {
    state.seedError = true;
    if (state.actor) announce("Sample requests could not be loaded.");
}
