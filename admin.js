const SERVER_URL = "https://local-event-map-project-production.up.railway.app";

// The server decides who is an admin (ADMIN_USERNAMES in Railway). This page just asks.
const stored = localStorage.getItem("tg_user");
if (!stored) window.location.href = "login.html?reason=auth";
const user = stored ? JSON.parse(stored) : null;

async function api(path, options = {}) {
  const res = await fetch(`${SERVER_URL}${path}`, {
    ...options,
    headers: { "Content-Type": "application/json", "Authorization": `Bearer ${user.token}` },
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401) {
    localStorage.removeItem("tg_user");
    window.location.href = "login.html?reason=auth";
  }
  if (!res.ok) {
    const err = new Error(data.error || "Request failed");
    err.status = res.status;
    throw err;
  }
  return data;
}

// Small helper: builds an element with text (never HTML), so reported content can't inject anything
function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

function showMessage(text, type) {
  const msg = document.getElementById("admin-message");
  msg.textContent = text;
  msg.className = `auth-message ${type}`;
}

function when(iso) {
  return iso ? new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "";
}

// ===== REPORTED EVENTS =====
async function loadReports() {
  const box = document.getElementById("reports");
  const intro = document.getElementById("reports-intro");
  let data;
  try {
    data = await api("/api/admin/reports");
  } catch (err) {
    intro.textContent = err.status === 403
      ? "This account isn't an admin. Add its username to ADMIN_USERNAMES in Railway → Variables."
      : "Couldn't load reports.";
    document.getElementById("banned-list").replaceChildren();
    return false;
  }

  intro.textContent = `Events hide from the map automatically at ${data.threshold} reports. The terms promise a review within 24 hours.`;
  box.replaceChildren();
  if (data.events.length === 0) {
    box.append(el("p", "blocked-empty", "No reported events. 🎉"));
    return true;
  }

  for (const e of data.events) {
    const card = el("div", "admin-report");
    const title = el("div", "admin-report-title", e.name);
    if (e.hidden) title.append(" ", el("span", "admin-tag", "Hidden"));
    card.append(title);
    card.append(el("div", "admin-report-meta", `${e.category} · ${e.date} · ${e.time} · ${e.venue}, ${e.city}`));
    card.append(el("div", "admin-report-meta",
      `${e.report_count} report${e.report_count === 1 ? "" : "s"}` +
      (e.last_reported_at ? ` · last ${when(e.last_reported_at)}` : "")));
    const poster = el("div", "admin-report-meta", `Posted by ${e.poster} (${e.poster_email})`);
    if (e.poster_banned) poster.append(" ", el("span", "admin-tag", "Banned"));
    card.append(poster);
    const link = safeUrl(e.url);
    if (link) {
      const a = el("a", "admin-report-link", "Event link ↗");
      a.href = link;
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      card.append(a);
    }

    const actions = el("div", "admin-actions");
    const action = (label, cls, confirmText, path, done) => {
      const btn = el("button", `auth-btn ${cls}`, label);
      btn.type = "button";
      btn.addEventListener("click", async () => {
        if (!confirm(confirmText)) return;
        actions.querySelectorAll("button").forEach(b => (b.disabled = true));
        try {
          await api(path, { method: "POST" });
          showMessage(done, "success");
          await loadAll();
        } catch (err) {
          showMessage(friendlyError(err), "error");
          actions.querySelectorAll("button").forEach(b => (b.disabled = false));
        }
      });
      actions.append(btn);
    };
    action("Remove event", "auth-btn-danger", `Delete "${e.name}" for good?`, `/api/admin/events/${e.id}/remove`, "Event removed.");
    action("Dismiss reports", "auth-btn-secondary", `Clear the reports on "${e.name}" and put it back on the map?`, `/api/admin/events/${e.id}/dismiss`, "Reports dismissed. The event is back on the map.");
    if (!e.poster_banned) {
      action("Ban poster", "auth-btn-danger", `Ban ${e.poster}? They'll be signed out, can't log in, and all their events will be hidden.`, `/api/admin/events/${e.id}/ban-poster`, `${e.poster} is banned.`);
    }
    card.append(actions);
    box.append(card);
  }
  return true;
}

// ===== BANNED ACCOUNTS =====
async function loadBanned() {
  const list = document.getElementById("banned-list");
  try {
    const users = await api("/api/admin/banned");
    list.replaceChildren();
    if (users.length === 0) {
      list.append(el("li", "blocked-empty", "Nobody is banned."));
      return;
    }
    for (const u of users) {
      const item = el("li");
      item.append(el("span", null, `${u.username} (${u.email})`));
      const btn = el("button", "auth-btn auth-btn-secondary blocked-unblock", "Unban");
      btn.type = "button";
      btn.addEventListener("click", async () => {
        if (!confirm(`Unban ${u.username}? They can log in again and their events come back.`)) return;
        btn.disabled = true;
        try {
          await api(`/api/admin/users/${u.id}/unban`, { method: "POST" });
          showMessage(`${u.username} is unbanned.`, "success");
          await loadAll();
        } catch (err) {
          showMessage(friendlyError(err), "error");
          btn.disabled = false;
        }
      });
      item.append(btn);
      list.append(item);
    }
  } catch {
    list.replaceChildren(el("li", "blocked-empty", "Couldn't load banned accounts."));
  }
}

async function loadAll() {
  if (await loadReports()) await loadBanned();
}

if (user) loadAll();
