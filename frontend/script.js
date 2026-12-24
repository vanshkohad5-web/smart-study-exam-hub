const loginView = document.getElementById("loginView");
const appView = document.getElementById("appView");
const form = document.getElementById("loginForm");
const email = document.getElementById("email");
const password = document.getElementById("password");
const toast = document.getElementById("toast");
const primaryButton = form.querySelector(".primary-button");
let authMode = "login";
let authToken = localStorage.getItem("smartStudyToken");
let currentUser = JSON.parse(localStorage.getItem("smartStudyUser") || "null");
let studyTimer = null;
let timerRemainingSeconds = 0;
let timerPaused = false;
let timerMutedNotifications = true;
let timerInterval = null;

function apiAvailable() {
  return (
    window.location.protocol !== "file:" &&
    window.location.port !== "4173" &&
    !window.location.hostname.endsWith(".github.io")
  );
}

function authHeaders() {
  return authToken ? { "Authorization": `Bearer ${authToken}` } : {};
}

function showToast(message) {
  if (document.body.classList.contains("focus-active") && timerMutedNotifications) return;
  toast.textContent = message;
  toast.classList.add("show");
  window.clearTimeout(showToast.timer);
  showToast.timer = window.setTimeout(() => toast.classList.remove("show"), 2600);
}

function setFieldError(input, message) {
  const field = input.closest(".field");
  const error = field.querySelector(".error");
  field.classList.toggle("invalid", Boolean(message));
  input.setAttribute("aria-invalid", Boolean(message).toString());
  error.textContent = message;
}

document.getElementById("togglePassword").addEventListener("click", (event) => {
  const isHidden = password.type === "password";
  password.type = isHidden ? "text" : "password";
  event.currentTarget.setAttribute("aria-label", isHidden ? "Hide password" : "Show password");
});

email.addEventListener("input", () => {
  if (email.closest(".field").classList.contains("invalid")) setFieldError(email, "");
});

password.addEventListener("input", () => {
  if (password.closest(".field").classList.contains("invalid")) setFieldError(password, "");
});

form.addEventListener("submit", (event) => {
  event.preventDefault();
  const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  let valid = true;
  const name = document.getElementById("fullName");

  if (authMode === "register" && name.value.trim().length < 2) {
    document.getElementById("nameError").textContent = "Please enter your full name.";
    valid = false;
  } else {
    document.getElementById("nameError").textContent = "";
  }

  if (!email.value.trim()) {
    setFieldError(email, "Please enter your email address.");
    valid = false;
  } else if (!emailPattern.test(email.value.trim())) {
    setFieldError(email, "Please enter a valid email address.");
    valid = false;
  } else {
    setFieldError(email, "");
  }

  if (!password.value) {
    setFieldError(password, "Please enter your password.");
    valid = false;
  } else if (password.value.length < 6) {
    setFieldError(password, "Password must be at least 6 characters.");
    valid = false;
  } else {
    setFieldError(password, "");
  }

  if (!valid) {
    form.querySelector("[aria-invalid='true']")?.focus();
    return;
  }

  primaryButton.classList.add("loading");
  primaryButton.querySelector("span").textContent = authMode === "register" ? "Creating account..." : "Signing in...";
  authenticate();
});

const googleLoginDialog = document.getElementById("googleLoginDialog");
const socialDialogKicker = document.getElementById("socialDialogKicker");
const googleAccountList = document.getElementById("googleAccountList");
const googleEmailForm = document.getElementById("googleEmailForm");
const googleEmailInput = document.getElementById("googleEmailInput");
const googleEmailError = document.getElementById("googleEmailError");
const SOCIAL_PROVIDERS = {
  Google: {
    kicker: "Google Sign-In",
    storageKey: "smartStudyGoogleAccounts",
    placeholder: "yourname@gmail.com",
    avatarClass: "",
    providerId: "google",
  },
  Apple: {
    kicker: "Apple Sign-In",
    storageKey: "smartStudyAppleAccounts",
    placeholder: "yourname@icloud.com",
    avatarClass: "apple",
    providerId: "apple",
  },
};
let activeSocialProvider = "Google";

function getProviderConfig(provider = activeSocialProvider) {
  return SOCIAL_PROVIDERS[provider] || SOCIAL_PROVIDERS.Google;
}

function getSavedSocialAccounts(provider = activeSocialProvider) {
  const { storageKey } = getProviderConfig(provider);
  try {
    const parsed = JSON.parse(localStorage.getItem(storageKey) || "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveSocialAccount(account, provider = activeSocialProvider) {
  const { storageKey } = getProviderConfig(provider);
  const accounts = getSavedSocialAccounts(provider).filter(
    (item) => item.email.toLowerCase() !== account.email.toLowerCase()
  );
  accounts.unshift(account);
  localStorage.setItem(storageKey, JSON.stringify(accounts.slice(0, 5)));
}

function deriveNameFromEmail(address) {
  const local = address.split("@")[0] || "Student";
  return local
    .split(/[._-]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

function renderSocialAccounts(provider = activeSocialProvider) {
  const config = getProviderConfig(provider);
  const accounts = getSavedSocialAccounts(provider);
  if (!accounts.length) {
    googleAccountList.innerHTML = "";
    return;
  }
  googleAccountList.innerHTML = accounts
    .map((account) => {
      const initials = (account.name || account.email)
        .split(/\s+/)
        .map((part) => part[0])
        .join("")
        .slice(0, 2)
        .toUpperCase();
      return `
        <button type="button" class="google-account-item" data-email="${escapeHtml(account.email)}" data-name="${escapeHtml(account.name || "")}">
          <span class="google-account-avatar ${config.avatarClass}">${escapeHtml(initials)}</span>
          <span class="google-account-meta">
            <strong>${escapeHtml(account.name || deriveNameFromEmail(account.email))}</strong>
            <small>${escapeHtml(account.email)}</small>
          </span>
          <span class="google-account-arrow" aria-hidden="true">→</span>
        </button>
      `;
    })
    .join("");
  googleAccountList.querySelectorAll(".google-account-item").forEach((item) => {
    item.addEventListener("click", () => {
      signInWithSocialEmail(item.dataset.email, item.dataset.name, provider);
    });
  });
}

function signInWithSocialEmail(rawEmail, rawName, provider = activeSocialProvider) {
  const config = getProviderConfig(provider);
  const address = rawEmail.trim().toLowerCase();
  const displayName = (rawName || deriveNameFromEmail(address)).trim();
  saveSocialAccount({ email: address, name: displayName }, provider);
  if (!apiAvailable()) {
    authToken = "demo";
    currentUser = { name: displayName, email: address, provider: config.providerId };
    localStorage.setItem("smartStudyToken", authToken);
    localStorage.setItem("smartStudyUser", JSON.stringify(currentUser));
    googleLoginDialog.close();
    openApplication();
    showToast(`Signed in with ${provider} as ${address}`);
    return;
  }
  email.value = address;
  googleLoginDialog.close();
  password.focus();
  showToast(`${provider} email selected. Enter your password to continue.`);
}

document.querySelectorAll(".social-button").forEach((button) => {
  button.addEventListener("click", () => {
    activeSocialProvider = SOCIAL_PROVIDERS[button.dataset.provider]
      ? button.dataset.provider
      : "Google";
    const config = getProviderConfig(activeSocialProvider);
    socialDialogKicker.textContent = config.kicker;
    googleEmailInput.placeholder = config.placeholder;
    googleEmailError.textContent = "";
    googleEmailInput.value = email.value.trim();
    renderSocialAccounts(activeSocialProvider);
    googleLoginDialog.showModal();
  });
});

document.getElementById("closeGoogleDialog").addEventListener("click", () => {
  googleLoginDialog.close();
});

googleLoginDialog.addEventListener("click", (event) => {
  if (event.target === googleLoginDialog) googleLoginDialog.close();
});

googleEmailForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const address = googleEmailInput.value.trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) {
    googleEmailError.textContent = "Please enter a valid email address.";
    googleEmailInput.focus();
    return;
  }
  googleEmailError.textContent = "";
  signInWithSocialEmail(address, "", activeSocialProvider);
});

document.getElementById("forgotButton").addEventListener("click", () => {
  if (!apiAvailable()) {
    showToast("Start the FastAPI app to request an email password reset.");
    return;
  }
  const address = email.value.trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) {
    setFieldError(email, "Enter your registered email address first.");
    email.focus();
    return;
  }
  const button = document.getElementById("forgotButton");
  button.disabled = true;
  button.textContent = "Sending...";
  fetch("/api/auth/forgot-password", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: address }),
  })
    .then(async (response) => {
      const data = await response.json();
      if (!response.ok) throw new Error(data.detail || "Unable to request a password reset.");
      showToast(data.message);
    })
    .catch((error) => showToast(error.message))
    .finally(() => {
      button.disabled = false;
      button.textContent = "Forgot password?";
    });
});

document.getElementById("signupButton").addEventListener("click", () => {
  authMode = authMode === "login" ? "register" : "login";
  document.getElementById("nameField").hidden = authMode !== "register";
  document.getElementById("authTitle").textContent = authMode === "register" ? "Create your account" : "Welcome back";
  document.getElementById("authSubtitle").textContent = authMode === "register"
    ? "Start organizing your study journey."
    : "Sign in to continue your learning journey.";
  primaryButton.querySelector("span").textContent = authMode === "register" ? "Create account" : "Sign in";
  document.getElementById("signupButton").textContent = authMode === "register" ? "Back to sign in" : "Create account";
});

async function authenticate() {
  const payload = authMode === "register"
    ? { name: document.getElementById("fullName").value.trim(), email: email.value.trim(), password: password.value }
    : { email: email.value.trim(), password: password.value };

  if (!apiAvailable()) {
    authToken = "demo";
    currentUser = { name: payload.name || "Aarav Rao", email: payload.email };
    localStorage.setItem("smartStudyToken", authToken);
    localStorage.setItem("smartStudyUser", JSON.stringify(currentUser));
    window.setTimeout(() => {
      primaryButton.classList.remove("loading");
      primaryButton.querySelector("span").textContent = authMode === "register" ? "Create account" : "Sign in";
      openApplication();
    }, 300);
    return;
  }

  try {
    const response = await fetch(`/api/auth/${authMode === "register" ? "register" : "login"}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.detail || "Unable to sign in");
    authToken = data.token;
    currentUser = data.user;
    localStorage.setItem("smartStudyToken", authToken);
    localStorage.setItem("smartStudyUser", JSON.stringify(currentUser));
    openApplication();
  } catch (error) {
    showToast(error.message);
  } finally {
    primaryButton.classList.remove("loading");
    primaryButton.querySelector("span").textContent = authMode === "register" ? "Create account" : "Sign in";
  }
}

const WEEKLY_GOAL_HOURS = 25;
let currentSessions = [];

function userStorageKey(suffix) {
  const identity = (currentUser?.email || "guest").toLowerCase().trim();
  return `smartStudy_${suffix}_${identity}`;
}

function formatDateKey(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function parseDurationMinutes(duration) {
  const match = String(duration || "").match(/(\d+)/);
  return match ? Number(match[1]) : 0;
}

function formatStudyDuration(totalSeconds) {
  const totalMinutes = Math.max(0, Math.floor(totalSeconds / 60));
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return `${hours}h ${minutes}m`;
}

function formatShortBarDuration(totalSeconds) {
  if (totalSeconds <= 0) return "";
  const totalMinutes = Math.floor(totalSeconds / 60);
  if (totalMinutes < 1) return "<1m";
  if (totalMinutes < 60) return `${totalMinutes}m`;
  const hours = totalSeconds / 3600;
  return `${Number.isInteger(hours) ? hours : hours.toFixed(1)}h`;
}

function getStudyLog() {
  try {
    const parsed = JSON.parse(localStorage.getItem(userStorageKey("studyLog")) || "{}");
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function saveStudyLog(log) {
  localStorage.setItem(userStorageKey("studyLog"), JSON.stringify(log));
}

function addStudySeconds(seconds, dateKey = formatDateKey()) {
  const safeSeconds = Math.max(0, Math.floor(seconds));
  if (safeSeconds <= 0) return;
  const log = getStudyLog();
  log[dateKey] = (Number(log[dateKey]) || 0) + safeSeconds;
  saveStudyLog(log);
}

function getSessionStatusMap() {
  try {
    const parsed = JSON.parse(localStorage.getItem(userStorageKey("sessionStatus")) || "{}");
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function saveSessionStatusMap(map) {
  localStorage.setItem(userStorageKey("sessionStatus"), JSON.stringify(map));
}

function getLocalSessions() {
  try {
    const parsed = JSON.parse(localStorage.getItem(userStorageKey("sessions")) || "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveLocalSessions(sessions) {
  localStorage.setItem(userStorageKey("sessions"), JSON.stringify(sessions));
}

function getDayStudySeconds(dateKey, log = getStudyLog()) {
  const timerSeconds = Number(log[dateKey]) || 0;
  const completedSessionSeconds = currentSessions.reduce((sum, session) => {
    if (session.done && session.completedDate === dateKey) {
      return sum + parseDurationMinutes(session.duration) * 60;
    }
    return sum;
  }, 0);
  return timerSeconds + completedSessionSeconds;
}

function computeStreak(log) {
  let streak = 0;
  const cursor = new Date();
  cursor.setHours(12, 0, 0, 0);
  if (getDayStudySeconds(formatDateKey(cursor), log) <= 0) {
    cursor.setDate(cursor.getDate() - 1);
  }
  while (getDayStudySeconds(formatDateKey(cursor), log) > 0) {
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
    if (streak > 3650) break;
  }
  const bestKey = userStorageKey("bestStreak");
  const savedBest = Number(localStorage.getItem(bestKey)) || 0;
  const best = Math.max(savedBest, streak);
  if (best !== savedBest) {
    localStorage.setItem(bestKey, String(best));
  }
  return { streak, best };
}

function getCurrentWeekDays() {
  const now = new Date();
  now.setHours(12, 0, 0, 0);
  const mondayOffset = (now.getDay() + 6) % 7;
  const monday = new Date(now);
  monday.setDate(now.getDate() - mondayOffset);
  const labels = ["M", "T", "W", "T", "F", "S", "S"];
  const fullNames = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
  return labels.map((label, index) => {
    const day = new Date(monday);
    day.setDate(monday.getDate() + index);
    return {
      label,
      fullName: fullNames[index],
      dateKey: formatDateKey(day),
      isToday: index === mondayOffset,
    };
  });
}

function updateDashboard() {
  const log = getStudyLog();
  const todayKey = formatDateKey();
  const yesterday = new Date();
  yesterday.setHours(12, 0, 0, 0);
  yesterday.setDate(yesterday.getDate() - 1);
  const yesterdayKey = formatDateKey(yesterday);

  const todaySeconds = getDayStudySeconds(todayKey, log);
  const yesterdaySeconds = getDayStudySeconds(yesterdayKey, log);

  const studyTimeEl = document.getElementById("studyTime");
  const studyTimeNoteEl = document.getElementById("studyTimeNote");
  if (studyTimeEl) studyTimeEl.textContent = formatStudyDuration(todaySeconds);
  if (studyTimeNoteEl) {
    studyTimeNoteEl.classList.remove("positive");
    if (todaySeconds === 0 && yesterdaySeconds === 0) {
      studyTimeNoteEl.textContent = "Start a timer to log study time";
    } else if (todaySeconds === 0) {
      studyTimeNoteEl.textContent = `Yesterday: ${formatStudyDuration(yesterdaySeconds)}`;
    } else if (yesterdaySeconds === 0) {
      studyTimeNoteEl.textContent = "Logged today — keep going!";
      studyTimeNoteEl.classList.add("positive");
    } else {
      const pct = Math.round(((todaySeconds - yesterdaySeconds) / yesterdaySeconds) * 100);
      if (pct >= 0) {
        studyTimeNoteEl.textContent = `↑ ${pct}% from yesterday`;
        studyTimeNoteEl.classList.add("positive");
      } else {
        studyTimeNoteEl.textContent = `↓ ${Math.abs(pct)}% from yesterday`;
      }
    }
  }

  const tasksTotal = currentSessions.length;
  const tasksDone = currentSessions.filter((session) => session.done).length;
  const tasksPending = tasksTotal - tasksDone;
  const taskPercent = tasksTotal > 0 ? Math.round((tasksDone / tasksTotal) * 100) : 0;

  const tasksDoneEl = document.getElementById("tasksDone");
  const tasksTotalEl = document.getElementById("tasksTotal");
  const tasksNoteEl = document.getElementById("tasksNote");
  if (tasksDoneEl) tasksDoneEl.textContent = String(tasksDone);
  if (tasksTotalEl) tasksTotalEl.textContent = String(tasksTotal);
  if (tasksNoteEl) {
    tasksNoteEl.classList.toggle("positive", tasksTotal > 0 && tasksDone === tasksTotal);
    tasksNoteEl.textContent = tasksTotal === 0
      ? "No sessions planned yet"
      : `${taskPercent}% completed (${tasksPending} pending)`;
  }

  const { streak, best } = computeStreak(log);
  const streakCountEl = document.getElementById("streakCount");
  const streakNoteEl = document.getElementById("streakNote");
  if (streakCountEl) streakCountEl.textContent = String(streak);
  if (streakNoteEl) {
    streakNoteEl.classList.toggle("positive", streak > 0);
    streakNoteEl.textContent = `Best streak: ${best} ${best === 1 ? "day" : "days"}`;
  }

  const weekDays = getCurrentWeekDays();
  const weekTotals = weekDays.map((day) => ({
    ...day,
    seconds: getDayStudySeconds(day.dateKey, log),
  }));
  const weekTotalSeconds = weekTotals.reduce((sum, day) => sum + day.seconds, 0);
  const goalSeconds = WEEKLY_GOAL_HOURS * 3600;
  const goalPercent = Math.min(100, Math.round((weekTotalSeconds / goalSeconds) * 100));

  const goalPercentEl = document.getElementById("goalPercent");
  const goalBarEl = document.getElementById("goalProgressBar");
  const goalTextEl = document.getElementById("goalProgressText");
  if (goalPercentEl) goalPercentEl.textContent = `${goalPercent}%`;
  if (goalBarEl) goalBarEl.style.width = `${goalPercent}%`;
  if (goalTextEl) {
    goalTextEl.innerHTML = `<strong>${formatStudyDuration(weekTotalSeconds)}</strong> of ${WEEKLY_GOAL_HOURS} hours`;
  }

  const weekBarsEl = document.getElementById("weekBars");
  if (weekBarsEl) {
    const maxSeconds = Math.max(4 * 3600, ...weekTotals.map((day) => day.seconds));
    weekBarsEl.innerHTML = weekTotals
      .map((day) => {
        const heightPct = day.seconds > 0
          ? Math.max(8, Math.round((day.seconds / maxSeconds) * 100))
          : 0;
        const fillClass = [
          "bar-fill",
          day.isToday ? "today" : "",
          day.seconds > 0 ? "has-data" : "empty",
        ].filter(Boolean).join(" ");
        const tip = `${day.fullName}: ${formatStudyDuration(day.seconds)}`;
        return `
          <div title="${escapeHtml(tip)}">
            <em class="bar-value">${escapeHtml(formatShortBarDuration(day.seconds))}</em>
            <span class="bar-slot"><span class="${fillClass}" style="height:${heightPct}%"></span></span>
            <small class="${day.isToday ? "today" : ""}">${day.label}</small>
          </div>
        `;
      })
      .join("");
  }

  const revisionTitleEl = document.getElementById("revisionTitle");
  const revisionSummaryEl = document.getElementById("revisionSummary");
  if (revisionTitleEl && revisionSummaryEl) {
    if (tasksTotal === 0) {
      revisionTitleEl.textContent = "All caught up";
      revisionSummaryEl.textContent = "Add a study session to start tracking your subjects.";
    } else if (tasksPending === 0) {
      revisionTitleEl.textContent = "Everything done!";
      revisionSummaryEl.textContent = `All ${tasksTotal} ${tasksTotal === 1 ? "session" : "sessions"} completed.`;
    } else {
      revisionTitleEl.textContent = `${tasksPending} pending ${tasksPending === 1 ? "subject" : "subjects"}`;
      revisionSummaryEl.textContent = "Mark each session done as you finish studying.";
    }
  }

  renderSecondaryTabs(weekTotalSeconds, goalPercent, streak, best, tasksDone, tasksTotal);
  renderNotes();
}

function getCustomSubjects() {
  try {
    const parsed = JSON.parse(localStorage.getItem(userStorageKey("subjects")) || "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveCustomSubjects(subjects) {
  localStorage.setItem(userStorageKey("subjects"), JSON.stringify(subjects));
}

function renderSubjectsGrid() {
  const tones = ["lavender", "peach", "sage"];
  const subjectGrid = document.getElementById("subjectGrid");
  if (!subjectGrid) return;

  const customSubjects = getCustomSubjects();
  const merged = new Map();

  customSubjects.forEach((item) => {
    const key = item.name.trim().toLowerCase();
    merged.set(key, {
      id: item.id,
      name: item.name.trim(),
      notes: item.notes || "",
      total: 0,
      done: 0,
      isCustom: true,
    });
  });

  currentSessions.forEach((session) => {
    const key = session.subject.trim().toLowerCase();
    const existing = merged.get(key) || {
      id: null,
      name: session.subject.trim(),
      notes: "",
      total: 0,
      done: 0,
      isCustom: false,
    };
    existing.total += 1;
    if (session.done) existing.done += 1;
    merged.set(key, existing);
  });

  const entries = Array.from(merged.values());
  if (!entries.length) {
    renderCards("subjectGrid", [
      {
        icon: "＋",
        name: "No subjects yet",
        detail: "Type a subject above (or click here) to write your syllabus and notes.",
        tone: "lavender",
        cta: "Start typing →",
        onClick: () => document.getElementById("subjectNameInput")?.focus(),
      },
    ]);
    return;
  }

  subjectGrid.innerHTML = "";
  entries.forEach((entry, idx) => {
    const card = document.createElement("article");
    card.className = "resource-card is-clickable";
    const statusText = entry.total > 0
      ? `${entry.done} of ${entry.total} sessions done`
      : "No sessions planned yet";
    const badgeHtml = entry.total > 0
      ? `<span class="resource-status${entry.done === entry.total ? " done" : ""}">${entry.done === entry.total ? "Done" : "Pending"}</span>`
      : "";
    const notesHtml = entry.notes
      ? `<p class="subject-notes-preview">${escapeHtml(entry.notes)}</p>`
      : `<p class="subject-notes-preview muted">Click Edit to add syllabus, topics, or notes.</p>`;

    card.innerHTML = `
      <span class="resource-icon ${tones[idx % tones.length]}">${escapeHtml(entry.name.slice(0, 2).toUpperCase())}</span>
      <h3>${escapeHtml(entry.name)}</h3>
      ${notesHtml}
      <small class="subject-meta-line">${escapeHtml(statusText)}</small>
      ${badgeHtml}
      <div class="card-actions">
        <button type="button" class="row-action edit-subject">Edit</button>
        <button type="button" class="row-action plan-subject">+ Plan</button>
        ${entry.isCustom ? `<button type="button" class="row-action delete-session delete-subject">Delete</button>` : ""}
      </div>
    `;

    card.addEventListener("click", (event) => {
      if (event.target.closest("button")) return;
      openSubjectDialog(entry);
    });
    card.querySelector(".edit-subject")?.addEventListener("click", () => openSubjectDialog(entry));
    card.querySelector(".plan-subject")?.addEventListener("click", () => {
      openSessionDialog(null, entry.name);
    });
    card.querySelector(".delete-subject")?.addEventListener("click", () => deleteSubject(entry.id));
    subjectGrid.appendChild(card);
  });
}

function renderSecondaryTabs(weekTotalSeconds, goalPercent, streak, best, tasksDone, tasksTotal) {
  const tones = ["lavender", "peach", "sage"];

  renderSubjectsGrid();

  if (!currentSessions.length) {
    renderCards("plannerGrid", [
      {
        icon: "◷",
        name: "Fresh schedule",
        detail: "Click here to create your fresh study schedule and start tracking hours.",
        tone: "peach",
        cta: "Create schedule →",
        onClick: () => openSessionDialog(null),
      },
    ]);
    renderCards("revisionGrid", [
      {
        icon: "✓",
        name: "Nothing pending",
        detail: "Pending subjects you still need to finish will appear here.",
        tone: "sage",
        cta: "Open planner →",
        onClick: () => openPage("planner"),
      },
    ]);
  } else {
    const plannerGrid = document.getElementById("plannerGrid");
    if (plannerGrid) {
      plannerGrid.innerHTML = "";
      currentSessions.forEach((session, idx) => {
        const card = document.createElement("article");
        card.className = "resource-card is-clickable";
        const isDone = Boolean(session.done);
        card.innerHTML = `
          <span class="resource-icon ${tones[idx % tones.length]}">${escapeHtml(formatTime(session.time).split(":")[0] || "•")}</span>
          <h3>${escapeHtml(session.subject)}</h3>
          <p>${escapeHtml(session.topic)} · ${escapeHtml(session.duration || "60 minutes")} · ${escapeHtml(formatTime(session.time))}</p>
          <div class="card-actions">
            <button type="button" class="status-toggle${isDone ? " done" : ""}" aria-pressed="${isDone ? "true" : "false"}">${isDone ? "✓ Done" : "Pending"}</button>
            <button type="button" class="row-action edit-card">Edit</button>
            <button type="button" class="row-action delete-session delete-card">Delete</button>
          </div>
        `;
        card.addEventListener("click", (event) => {
          if (event.target.closest("button")) return;
          openSessionDialog(session);
        });
        card.querySelector(".status-toggle")?.addEventListener("click", () => toggleSessionDone(session.id));
        card.querySelector(".edit-card")?.addEventListener("click", () => editSession(session.id));
        card.querySelector(".delete-card")?.addEventListener("click", () => deleteSession(session.id));
        plannerGrid.appendChild(card);
      });
    }

    const pending = currentSessions.filter((session) => !session.done);
    renderCards(
      "revisionGrid",
      pending.length
        ? pending.map((session, idx) => ({
            icon: "◎",
            name: escapeHtml(session.subject),
            detail: `${escapeHtml(session.topic)} · ${escapeHtml(formatTime(session.time))}`,
            tone: tones[idx % tones.length],
            badge: "Pending",
            badgeDone: false,
            cta: "Mark done ✓",
            onClick: () => toggleSessionDone(session.id),
          }))
        : [{
            icon: "✓",
            name: "All done!",
            detail: "You marked every planned subject as done.",
            tone: "sage",
            badge: "Done",
            badgeDone: true,
            cta: "Add another →",
            onClick: () => openSessionDialog(null),
          }]
    );
  }

  renderCards("progressGrid", [
    { icon: `${goalPercent}%`, name: "Weekly goal", detail: `${formatStudyDuration(weekTotalSeconds)} of ${WEEKLY_GOAL_HOURS} hours`, tone: "lavender" },
    { icon: `${streak}`, name: "Revision streak", detail: `Best streak: ${best} ${best === 1 ? "day" : "days"}`, tone: "peach" },
    { icon: `${tasksDone}/${tasksTotal}`, name: "Tasks completed", detail: tasksTotal ? `${Math.round((tasksDone / tasksTotal) * 100)}% of your plan` : "No sessions planned yet", tone: "sage" },
  ]);
}

function openApplication() {
  loginView.classList.add("is-hidden");
  appView.classList.remove("is-hidden");
  document.body.style.background = "#f7f8f3";
  if (currentUser?.name) {
    const initials = currentUser.name.split(/\s+/).map((part) => part[0]).join("").slice(0, 2).toUpperCase();
    const avatar = document.querySelector(".profile-card .avatar");
    const name = document.querySelector(".profile-card strong");
    if (avatar) avatar.textContent = initials;
    if (name) name.textContent = currentUser.name;
    const firstName = currentUser.name.split(/\s+/)[0];
    pageTitles.overview = `${getTimeGreeting()}, ${firstName}`;
    if (document.getElementById("overviewPage")?.classList.contains("active")) {
      pageTitle.textContent = pageTitles.overview;
    }
  }
  loadSessions();
  restoreStudyTimer();
  updateDashboard();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

const THEME_MODE_KEY = "smartStudyThemeMode";
const THEME_MODES = ["auto", "light", "evening", "dark"];
const THEME_LABELS = {
  light: "☀️ Light",
  evening: "🌈 Evening",
  dark: "🌙 Dark",
};

function getThemeMode() {
  const saved = localStorage.getItem(THEME_MODE_KEY);
  return THEME_MODES.includes(saved) ? saved : "auto";
}

function getAutoThemeForHour(hour) {
  if (hour >= 5 && hour < 17) return "light";
  if (hour >= 17 && hour < 20) return "evening";
  return "dark";
}

function getTimeGreeting(date = new Date()) {
  const hour = date.getHours();
  if (hour >= 5 && hour < 12) return "Good morning";
  if (hour >= 12 && hour < 17) return "Good afternoon";
  if (hour >= 17 && hour < 20) return "Good evening";
  return "Good night";
}

function applyTheme(date = new Date()) {
  const mode = getThemeMode();
  const activeTheme = mode === "auto" ? getAutoThemeForHour(date.getHours()) : mode;
  document.documentElement.setAttribute("data-theme", activeTheme);

  const appSelect = document.getElementById("themeSelect");
  const loginSelect = document.getElementById("loginThemeSelect");
  const autoOptionLabel = `Auto (${activeTheme === "evening" ? "Evening" : activeTheme.charAt(0).toUpperCase() + activeTheme.slice(1)})`;

  [appSelect, loginSelect].forEach((select) => {
    if (!select) return;
    if (select.value !== mode) select.value = mode;
    const autoOption = select.querySelector('option[value="auto"]');
    if (autoOption && autoOption.textContent !== autoOptionLabel) {
      autoOption.textContent = autoOptionLabel;
    }
  });
}

function setThemeMode(next) {
  if (!THEME_MODES.includes(next)) return;
  localStorage.setItem(THEME_MODE_KEY, next);
  applyTheme();
  const resolved = next === "auto" ? getAutoThemeForHour(new Date().getHours()) : next;
  showToast(
    next === "auto"
      ? `Theme set to Auto (${resolved} right now).`
      : `${next === "evening" ? "Evening pastel rainbow" : next.charAt(0).toUpperCase() + next.slice(1)} theme enabled.`
  );
}

document.getElementById("themeSelect")?.addEventListener("change", (event) => {
  setThemeMode(event.target.value);
});
document.getElementById("loginThemeSelect")?.addEventListener("change", (event) => {
  setThemeMode(event.target.value);
});

const dateLine = document.getElementById("dateLine");
const liveClock = document.getElementById("liveClock");
const loginClock = document.getElementById("loginClock");
const navItems = document.querySelectorAll(".nav-item");
const pageTitle = document.getElementById("pageTitle");
const pageTitles = {
  overview: `${getTimeGreeting()}, Aarav`,
  subjects: "Your subjects",
  planner: "Study planner",
  revision: "Revision room",
  progress: "Your progress",
};

function updateLiveClockAndTheme() {
  const now = new Date();
  const dateText = now.toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
  });
  const timeText = now.toLocaleTimeString("en-US", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: true,
  });

  if (dateLine && dateLine.textContent !== dateText) {
    dateLine.textContent = dateText;
  }
  if (liveClock) liveClock.textContent = `◷ ${timeText}`;
  if (loginClock) loginClock.textContent = `◷ ${timeText}`;

  applyTheme(now);

  const firstName = currentUser?.name ? currentUser.name.split(/\s+/)[0] : "Aarav";
  const nextGreeting = `${getTimeGreeting(now)}, ${firstName}`;
  if (pageTitles.overview !== nextGreeting) {
    pageTitles.overview = nextGreeting;
    if (document.getElementById("overviewPage")?.classList.contains("active")) {
      pageTitle.textContent = nextGreeting;
    }
  }
}

updateLiveClockAndTheme();
window.setInterval(updateLiveClockAndTheme, 1000);

function openPage(pageName) {
  navItems.forEach((item) => item.classList.toggle("active", item.dataset.page === pageName));
  document.querySelectorAll(".page-content").forEach((page) => page.classList.remove("active"));
  const target = document.getElementById(`${pageName}Page`);
  if (target) target.classList.add("active");
  pageTitle.textContent = pageTitles[pageName];
  closeMobileNavigation();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

navItems.forEach((item) => item.addEventListener("click", () => openPage(item.dataset.page)));
document.querySelectorAll("[data-page-link]").forEach((button) => {
  button.addEventListener("click", () => openPage(button.dataset.pageLink));
});

const sidebar = document.getElementById("sidebar");
const overlay = document.getElementById("overlay");

function closeMobileNavigation() {
  sidebar.classList.remove("open");
  overlay.classList.remove("show");
}

document.getElementById("menuButton").addEventListener("click", () => {
  sidebar.classList.add("open");
  overlay.classList.add("show");
});
overlay.addEventListener("click", closeMobileNavigation);

document.getElementById("notificationButton").addEventListener("click", () => {
  const pendingNotes = getNotes().filter((note) => !note.done);
  const dueNotes = pendingNotes.filter((note) => note.reminderDate && note.reminderDate <= formatDateKey());
  const pendingSessions = currentSessions.filter((session) => !session.done).length;
  if (dueNotes.length) {
    showToast(`${dueNotes.length} reminder note${dueNotes.length === 1 ? "" : "s"} due in Study planner.`);
    openPage("planner");
  } else if (pendingNotes.length) {
    showToast(`${pendingNotes.length} missed-subject note${pendingNotes.length === 1 ? "" : "s"} pending.`);
    openPage("planner");
  } else if (pendingSessions) {
    showToast(`${pendingSessions} pending study session${pendingSessions === 1 ? "" : "s"} left today.`);
  } else {
    showToast("You’re all caught up.");
  }
});

const timerDialog = document.getElementById("timerDialog");
const timerForm = document.getElementById("timerForm");
const timerPresets = document.querySelectorAll(".timer-preset");

document.getElementById("openTimerButton").addEventListener("click", () => {
  if (studyTimer) {
    document.getElementById("focusBanner").scrollIntoView({ behavior: "smooth", block: "nearest" });
  } else {
    timerDialog.showModal();
  }
});

document.getElementById("closeTimerDialog").addEventListener("click", () => timerDialog.close());
timerDialog.addEventListener("click", (event) => {
  if (event.target === timerDialog) timerDialog.close();
});

timerPresets.forEach((button) => {
  button.addEventListener("click", () => {
    timerPresets.forEach((item) => item.classList.remove("selected"));
    button.classList.add("selected");
    document.getElementById("timerHours").value = button.dataset.hours;
    document.getElementById("timerMinutes").value = 0;
  });
});

timerForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const hours = Number(document.getElementById("timerHours").value || 0);
  const minutes = Number(document.getElementById("timerMinutes").value || 0);
  const totalSeconds = (hours * 60 + minutes) * 60;
  if (totalSeconds < 60) {
    showToast("Choose at least 1 minute.");
    return;
  }
  timerMutedNotifications = document.getElementById("muteNotifications").checked;
  startStudyTimer(totalSeconds);
  timerDialog.close();
});

function saveTimerState() {
  if (!studyTimer) return;
  localStorage.setItem(userStorageKey("focusState"), JSON.stringify({
    endTime: studyTimer.endTime,
    totalSeconds: studyTimer.totalSeconds,
    loggedSeconds: studyTimer.loggedSeconds,
    paused: timerPaused,
    remainingSeconds: timerRemainingSeconds,
    mute: timerMutedNotifications,
  }));
}

function clearTimerState() {
  localStorage.removeItem(userStorageKey("focusState"));
  localStorage.removeItem("smartStudyFocusEnd");
  localStorage.removeItem("smartStudyFocusMute");
}

function flushTimerProgress(forceDashboardUpdate = false) {
  if (!studyTimer) return;
  const elapsed = Math.max(0, studyTimer.totalSeconds - timerRemainingSeconds);
  const diff = elapsed - studyTimer.loggedSeconds;
  if (diff >= 60 || (forceDashboardUpdate && diff > 0)) {
    addStudySeconds(diff);
    studyTimer.loggedSeconds = elapsed;
    saveTimerState();
    updateDashboard();
  }
}

function startStudyTimer(totalSeconds) {
  studyTimer = {
    endTime: Date.now() + totalSeconds * 1000,
    totalSeconds,
    loggedSeconds: 0,
  };
  timerRemainingSeconds = totalSeconds;
  timerPaused = false;
  saveTimerState();
  document.getElementById("focusBanner").hidden = false;
  document.getElementById("openTimerButton").classList.add("active");
  document.getElementById("timerButtonText").textContent = formatTimer(totalSeconds);
  document.body.classList.toggle("focus-active", timerMutedNotifications);
  document.querySelector(".notification-dot")?.classList.toggle("is-muted", timerMutedNotifications);
  document.getElementById("pauseTimerButton").textContent = "Pause";
  updateTimer();
  window.clearInterval(timerInterval);
  timerInterval = window.setInterval(updateTimer, 1000);
  showToast("Focus session started.");
}

function formatTimer(totalSeconds) {
  const safeSeconds = Math.max(0, Math.ceil(totalSeconds));
  const hours = Math.floor(safeSeconds / 3600);
  const minutes = Math.floor((safeSeconds % 3600) / 60);
  const seconds = safeSeconds % 60;
  return [hours, minutes, seconds].map((value) => String(value).padStart(2, "0")).join(":");
}

function updateTimer() {
  if (!studyTimer) return;
  if (!timerPaused) {
    timerRemainingSeconds = Math.max(0, Math.ceil((studyTimer.endTime - Date.now()) / 1000));
    flushTimerProgress(false);
  }
  document.getElementById("focusCountdown").textContent = formatTimer(timerRemainingSeconds);
  document.getElementById("timerButtonText").textContent = formatTimer(timerRemainingSeconds);
  document.title = `${formatTimer(timerRemainingSeconds)} · Smart Study`;
  document.getElementById("focusStatus").textContent = timerPaused
    ? "Timer paused"
    : timerMutedNotifications
      ? "App notifications are muted"
      : "Notifications remain enabled";

  if (timerRemainingSeconds <= 0 && !timerPaused) stopStudyTimer(true);
}

document.getElementById("pauseTimerButton").addEventListener("click", () => {
  if (!studyTimer) return;
  if (!timerPaused) {
    timerRemainingSeconds = Math.max(0, Math.ceil((studyTimer.endTime - Date.now()) / 1000));
    flushTimerProgress(true);
    timerPaused = true;
    document.getElementById("pauseTimerButton").textContent = "Resume";
  } else {
    timerPaused = false;
    studyTimer.endTime = Date.now() + timerRemainingSeconds * 1000;
    document.getElementById("pauseTimerButton").textContent = "Pause";
  }
  saveTimerState();
  updateTimer();
});

document.getElementById("stopTimerButton").addEventListener("click", () => stopStudyTimer(false));

function stopStudyTimer(completed) {
  if (studyTimer) {
    if (!timerPaused) {
      timerRemainingSeconds = completed
        ? 0
        : Math.max(0, Math.ceil((studyTimer.endTime - Date.now()) / 1000));
    }
    flushTimerProgress(true);
  }
  const logged = studyTimer ? studyTimer.loggedSeconds : 0;
  window.clearInterval(timerInterval);
  timerInterval = null;
  studyTimer = null;
  timerPaused = false;
  timerRemainingSeconds = 0;
  clearTimerState();
  document.getElementById("focusBanner").hidden = true;
  document.getElementById("openTimerButton").classList.remove("active");
  document.getElementById("timerButtonText").textContent = "Start timer";
  document.body.classList.remove("focus-active");
  document.querySelector(".notification-dot")?.classList.remove("is-muted");
  document.title = "Smart Study & Exam Revision Hub";
  updateDashboard();
  if (completed) {
    showToast(`Study session complete (${formatStudyDuration(logged)} logged)!`);
  } else if (logged >= 60) {
    showToast(`Focus session ended. ${formatStudyDuration(logged)} added to your graph.`);
  } else {
    showToast("Focus session ended.");
  }
}

function restoreStudyTimer() {
  window.clearInterval(timerInterval);
  timerInterval = null;
  studyTimer = null;
  timerPaused = false;
  timerRemainingSeconds = 0;
  document.getElementById("focusBanner").hidden = true;
  document.getElementById("openTimerButton").classList.remove("active");
  document.getElementById("timerButtonText").textContent = "Start timer";
  document.body.classList.remove("focus-active");
  document.querySelector(".notification-dot")?.classList.remove("is-muted");

  let state = null;
  try {
    state = JSON.parse(localStorage.getItem(userStorageKey("focusState")) || "null");
  } catch {
    state = null;
  }
  if (!state || !state.totalSeconds) return;

  timerMutedNotifications = Boolean(state.mute);
  timerPaused = Boolean(state.paused);
  const remaining = timerPaused
    ? Math.max(0, Number(state.remainingSeconds) || 0)
    : Math.max(0, Math.ceil((state.endTime - Date.now()) / 1000));

  studyTimer = {
    endTime: state.endTime,
    totalSeconds: Number(state.totalSeconds) || 0,
    loggedSeconds: Number(state.loggedSeconds) || 0,
  };
  timerRemainingSeconds = remaining;

  if (remaining <= 0 && !timerPaused) {
    stopStudyTimer(true);
    return;
  }

  document.getElementById("focusBanner").hidden = false;
  document.getElementById("openTimerButton").classList.add("active");
  document.getElementById("pauseTimerButton").textContent = timerPaused ? "Resume" : "Pause";
  document.body.classList.toggle("focus-active", timerMutedNotifications);
  updateTimer();
  timerInterval = window.setInterval(updateTimer, 1000);
}

window.addEventListener("beforeunload", () => {
  if (studyTimer && !timerPaused) {
    timerRemainingSeconds = Math.max(0, Math.ceil((studyTimer.endTime - Date.now()) / 1000));
    flushTimerProgress(true);
  }
});

const confirmDialog = document.getElementById("confirmDialog");
const confirmDialogKicker = document.getElementById("confirmDialogKicker");
const confirmDialogTitle = document.getElementById("confirmDialogTitle");
const confirmDialogMessage = document.getElementById("confirmDialogMessage");
const confirmOkButton = document.getElementById("confirmOkButton");
const confirmCancelButton = document.getElementById("confirmCancelButton");
let confirmResolver = null;

function openConfirmDialog({ kicker = "Please confirm", title, message, confirmText = "Confirm", danger = false }) {
  return new Promise((resolve) => {
    confirmResolver = resolve;
    confirmDialogKicker.textContent = kicker;
    confirmDialogTitle.textContent = title;
    confirmDialogMessage.textContent = message;
    confirmOkButton.textContent = confirmText;
    confirmOkButton.classList.toggle("danger", danger);
    confirmDialog.showModal();
  });
}

function resolveConfirmDialog(accepted) {
  if (confirmDialog.open) confirmDialog.close();
  const resolver = confirmResolver;
  confirmResolver = null;
  if (resolver) resolver(accepted);
}

confirmOkButton.addEventListener("click", () => resolveConfirmDialog(true));
confirmCancelButton.addEventListener("click", () => resolveConfirmDialog(false));
document.getElementById("closeConfirmDialog").addEventListener("click", () => resolveConfirmDialog(false));
confirmDialog.addEventListener("click", (event) => {
  if (event.target === confirmDialog) resolveConfirmDialog(false);
});
confirmDialog.addEventListener("cancel", (event) => {
  event.preventDefault();
  resolveConfirmDialog(false);
});

document.getElementById("profileButton").addEventListener("click", async () => {
  const confirmed = await openConfirmDialog({
    kicker: "Account",
    title: "Sign out?",
    message: "Your study sessions, progress, and graph are saved safely for when you sign back in.",
    confirmText: "Sign out",
    danger: false,
  });
  if (!confirmed) return;
  if (studyTimer && !timerPaused) {
    timerRemainingSeconds = Math.max(0, Math.ceil((studyTimer.endTime - Date.now()) / 1000));
    flushTimerProgress(true);
  }
  window.clearInterval(timerInterval);
  timerInterval = null;
  studyTimer = null;
  timerPaused = false;
  currentSessions = [];
  localStorage.removeItem("smartStudyToken");
  localStorage.removeItem("smartStudyUser");
  authToken = null;
  currentUser = null;
  appView.classList.add("is-hidden");
  loginView.classList.remove("is-hidden");
  showToast("You have been signed out.");
});

function renderCards(containerId, cards) {
  const container = document.getElementById(containerId);
  if (!container) return;
  container.innerHTML = "";
  cards.forEach((card) => {
    const clickable = typeof card.onClick === "function";
    const element = document.createElement(clickable ? "button" : "article");
    if (clickable) element.type = "button";
    element.className = `resource-card${clickable ? " is-clickable" : ""}`;
    element.innerHTML = `
      <span class="resource-icon ${card.tone}">${card.icon}</span>
      <h3>${card.name}</h3>
      <p>${card.detail}</p>
      ${card.badge ? `<span class="resource-status${card.badgeDone ? " done" : ""}">${card.badge}</span>` : ""}
      ${card.cta ? `<span class="card-cta">${card.cta}</span>` : ""}
    `;
    if (clickable) {
      element.addEventListener("click", card.onClick);
    }
    container.appendChild(element);
  });
}

document.getElementById("plannerAddSessionButton")?.addEventListener("click", () => {
  openSessionDialog(null);
});

const subjectForm = document.getElementById("subjectForm");
const subjectNameInput = document.getElementById("subjectNameInput");
const subjectNotesInput = document.getElementById("subjectNotesInput");
const subjectDialog = document.getElementById("subjectDialog");
const subjectEditForm = document.getElementById("subjectEditForm");
let editingSubjectId = null;

subjectForm?.addEventListener("submit", (event) => {
  event.preventDefault();
  const name = subjectNameInput.value.trim();
  const notes = subjectNotesInput.value.trim();
  if (!name) {
    showToast("Please enter a subject name.");
    subjectNameInput.focus();
    return;
  }
  const subjects = getCustomSubjects();
  const existing = subjects.find((item) => item.name.trim().toLowerCase() === name.toLowerCase());
  if (existing) {
    existing.name = name;
    existing.notes = notes;
    showToast(`${name} updated.`);
  } else {
    subjects.unshift({
      id: `subj_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      name,
      notes,
    });
    showToast(`${name} added to your subjects.`);
  }
  saveCustomSubjects(subjects);
  subjectForm.reset();
  renderSubjectsGrid();
});

function openSubjectDialog(entry) {
  editingSubjectId = entry.id || null;
  document.getElementById("editSubjectName").value = entry.name || "";
  document.getElementById("editSubjectNotes").value = entry.notes || "";
  subjectDialog.showModal();
}

function closeSubjectDialog() {
  editingSubjectId = null;
  subjectDialog.close();
}

document.getElementById("closeSubjectDialog")?.addEventListener("click", closeSubjectDialog);
subjectDialog?.addEventListener("click", (event) => {
  if (event.target === subjectDialog) closeSubjectDialog();
});
subjectDialog?.addEventListener("cancel", () => {
  editingSubjectId = null;
});

subjectEditForm?.addEventListener("submit", (event) => {
  event.preventDefault();
  const name = document.getElementById("editSubjectName").value.trim();
  const notes = document.getElementById("editSubjectNotes").value.trim();
  if (!name) {
    showToast("Subject name cannot be blank.");
    return;
  }
  const subjects = getCustomSubjects();
  const existing = editingSubjectId
    ? subjects.find((item) => item.id === editingSubjectId)
    : subjects.find((item) => item.name.trim().toLowerCase() === name.toLowerCase());
  if (existing) {
    existing.name = name;
    existing.notes = notes;
  } else {
    subjects.unshift({
      id: `subj_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      name,
      notes,
    });
  }
  saveCustomSubjects(subjects);
  closeSubjectDialog();
  renderSubjectsGrid();
  showToast("Subject saved.");
});

async function deleteSubject(subjectId) {
  const subjects = getCustomSubjects();
  const target = subjects.find((item) => item.id === subjectId);
  if (!target) return;
  const confirmed = await openConfirmDialog({
    kicker: "Remove subject",
    title: "Delete subject?",
    message: `Remove "${target.name}" and its saved notes from My courses?`,
    confirmText: "Delete",
    danger: true,
  });
  if (!confirmed) return;
  saveCustomSubjects(subjects.filter((item) => item.id !== subjectId));
  renderSubjectsGrid();
  showToast("Subject deleted.");
}

const noteForm = document.getElementById("noteForm");
const noteSubjectInput = document.getElementById("noteSubject");
const noteReminderDateInput = document.getElementById("noteReminderDate");
const noteContentInput = document.getElementById("noteContent");
const notesListEl = document.getElementById("notesList");
const notesBadgeEl = document.getElementById("notesBadge");
const noteDialog = document.getElementById("noteDialog");
const noteEditForm = document.getElementById("noteEditForm");
let editingNoteId = null;

function getNotes() {
  try {
    const parsed = JSON.parse(localStorage.getItem(userStorageKey("notes")) || "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveNotes(notes) {
  localStorage.setItem(userStorageKey("notes"), JSON.stringify(notes));
}

function formatReadableDate(dateKey) {
  if (!dateKey) return "";
  const [year, month, day] = dateKey.split("-").map(Number);
  if (!year || !month || !day) return dateKey;
  return new Date(year, month - 1, day).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  });
}

function renderNotes() {
  if (!notesListEl || !notesBadgeEl) return;
  const notes = getNotes();
  const pendingCount = notes.filter((note) => !note.done).length;
  const todayKey = formatDateKey();
  const dueCount = notes.filter((note) => !note.done && note.reminderDate && note.reminderDate <= todayKey).length;

  notesBadgeEl.classList.toggle("has-pending", pendingCount > 0);
  notesBadgeEl.textContent = pendingCount === 0
    ? "All clear"
    : dueCount > 0
      ? `${dueCount} due · ${pendingCount} pending`
      : `${pendingCount} pending`;

  const dot = document.querySelector(".notification-dot");
  if (dot) {
    dot.style.visibility = dueCount > 0 || pendingCount > 0 ? "visible" : "hidden";
  }

  if (!notes.length) {
    notesListEl.innerHTML = '<p class="empty-state">No notes yet. Add a reminder if you miss a subject.</p>';
    return;
  }

  notesListEl.innerHTML = "";
  notes.forEach((note) => {
    const isDone = Boolean(note.done);
    let dueHtml = "";
    if (note.reminderDate) {
      let dueClass = "";
      let dueText = `Reminder: ${formatReadableDate(note.reminderDate)}`;
      if (!isDone && note.reminderDate < todayKey) {
        dueClass = " overdue";
        dueText = `Overdue · ${formatReadableDate(note.reminderDate)}`;
      } else if (!isDone && note.reminderDate === todayKey) {
        dueClass = " due";
        dueText = "Due today";
      }
      dueHtml = `<span class="note-due-pill${dueClass}">${escapeHtml(dueText)}</span>`;
    }
    const card = document.createElement("article");
    card.className = `note-card${isDone ? " done" : ""}`;
    card.innerHTML = `
      <div class="note-card-main">
        <div class="note-card-header">
          <span class="note-subject-pill">${escapeHtml(note.subject)}</span>
          ${dueHtml}
        </div>
        <p class="note-card-text">${escapeHtml(note.content)}</p>
      </div>
      <div class="note-card-actions">
        <button type="button" class="status-toggle${isDone ? " done" : ""}" aria-pressed="${isDone ? "true" : "false"}">${isDone ? "✓ Completed" : "Pending"}</button>
        <button type="button" class="row-action edit-note">Edit</button>
        <button type="button" class="row-action delete-session delete-note">Delete</button>
      </div>
    `;
    card.querySelector(".status-toggle")?.addEventListener("click", () => toggleNoteDone(note.id));
    card.querySelector(".edit-note")?.addEventListener("click", () => openNoteDialog(note));
    card.querySelector(".delete-note")?.addEventListener("click", () => deleteNote(note.id));
    notesListEl.appendChild(card);
  });
}

noteForm?.addEventListener("submit", (event) => {
  event.preventDefault();
  const subject = noteSubjectInput.value.trim();
  const content = noteContentInput.value.trim();
  const reminderDate = noteReminderDateInput.value;
  if (!subject || !content) {
    showToast("Please enter both a subject and a note.");
    return;
  }
  const notes = getNotes();
  notes.unshift({
    id: `note_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    subject,
    content,
    reminderDate: reminderDate || "",
    done: false,
    createdAt: formatDateKey(),
  });
  saveNotes(notes);
  noteForm.reset();
  renderNotes();
  showToast("Reminder note saved.");
});

function toggleNoteDone(noteId) {
  const notes = getNotes();
  const note = notes.find((item) => item.id === noteId);
  if (!note) return;
  note.done = !note.done;
  saveNotes(notes);
  renderNotes();
  showToast(note.done ? `${note.subject} note marked completed.` : `${note.subject} note marked pending.`);
}

function openNoteDialog(note) {
  editingNoteId = note.id;
  document.getElementById("editNoteSubject").value = note.subject || "";
  document.getElementById("editNoteReminderDate").value = note.reminderDate || "";
  document.getElementById("editNoteContent").value = note.content || "";
  noteDialog.showModal();
}

function closeNoteDialog() {
  editingNoteId = null;
  noteDialog.close();
}

document.getElementById("closeNoteDialog")?.addEventListener("click", closeNoteDialog);
noteDialog?.addEventListener("click", (event) => {
  if (event.target === noteDialog) closeNoteDialog();
});
noteDialog?.addEventListener("cancel", () => {
  editingNoteId = null;
});

noteEditForm?.addEventListener("submit", (event) => {
  event.preventDefault();
  if (!editingNoteId) return;
  const subject = document.getElementById("editNoteSubject").value.trim();
  const content = document.getElementById("editNoteContent").value.trim();
  const reminderDate = document.getElementById("editNoteReminderDate").value;
  if (!subject || !content) {
    showToast("Subject and note cannot be blank.");
    return;
  }
  const notes = getNotes();
  const note = notes.find((item) => item.id === editingNoteId);
  if (note) {
    note.subject = subject;
    note.content = content;
    note.reminderDate = reminderDate || "";
    saveNotes(notes);
  }
  closeNoteDialog();
  renderNotes();
  showToast("Note updated.");
});

async function deleteNote(noteId) {
  const notes = getNotes();
  const note = notes.find((item) => item.id === noteId);
  const label = note ? note.subject : "this note";
  const confirmed = await openConfirmDialog({
    kicker: "Remove note",
    title: "Delete reminder note?",
    message: `Remove the saved note for "${label}"?`,
    confirmText: "Delete",
    danger: true,
  });
  if (!confirmed) return;
  saveNotes(notes.filter((item) => item.id !== noteId));
  renderNotes();
  showToast("Note deleted.");
}

const sessionDialog = document.getElementById("sessionDialog");
const sessionForm = document.getElementById("sessionForm");
const sessionDialogKicker = document.getElementById("sessionDialogKicker");
const sessionDialogTitle = document.getElementById("sessionDialogTitle");
const sessionSubmitButton = document.getElementById("sessionSubmitButton");
let editingSessionId = null;

function openSessionDialog(session = null, prefillSubject = "") {
  editingSessionId = session ? session.id : null;
  if (session) {
    sessionDialogKicker.textContent = "Update your plan";
    sessionDialogTitle.textContent = "Edit study session";
    sessionSubmitButton.textContent = "Save changes";
    document.getElementById("sessionSubject").value = session.subject || "";
    document.getElementById("sessionTopic").value = session.topic || "";
    document.getElementById("sessionTime").value = session.time || "";
    document.getElementById("sessionDuration").value = session.duration || "60 minutes";
  } else {
    sessionDialogKicker.textContent = "Plan your time";
    sessionDialogTitle.textContent = "Add study session";
    sessionSubmitButton.textContent = "Add to planner";
    sessionForm.reset();
    document.getElementById("sessionSubject").value = prefillSubject || "";
    document.getElementById("sessionDuration").value = "60 minutes";
  }
  sessionDialog.showModal();
}

function closeSessionDialog() {
  editingSessionId = null;
  sessionDialog.close();
}

document.getElementById("addSessionButton").addEventListener("click", () => {
  openSessionDialog(null);
});

document.getElementById("closeDialog").addEventListener("click", closeSessionDialog);

sessionDialog.addEventListener("click", (event) => {
  if (event.target === sessionDialog) closeSessionDialog();
});

sessionDialog.addEventListener("cancel", () => {
  editingSessionId = null;
});

sessionForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const subject = document.getElementById("sessionSubject").value.trim();
  const topic = document.getElementById("sessionTopic").value.trim();
  const time = document.getElementById("sessionTime").value;
  const duration = document.getElementById("sessionDuration").value;
  if (!subject || !topic || !time) {
    showToast("Please fill in subject, topic, and time.");
    return;
  }

  if (editingSessionId) {
    await updateSessionDetails(editingSessionId, { subject, topic, time, duration });
    return;
  }

  if (!apiAvailable()) {
    const newSession = {
      id: `local_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      subject,
      topic,
      time,
      duration,
      done: false,
      completedDate: null,
    };
    currentSessions.push(newSession);
    saveLocalSessions(currentSessions);
    renderSessionList();
    updateDashboard();
    closeSessionDialog();
    sessionForm.reset();
    showToast("Study session added as Pending.");
    return;
  }

  const saved = await saveSession({ subject, topic, time, duration });
  if (saved) {
    await loadSessions();
    closeSessionDialog();
    sessionForm.reset();
    showToast("Study session added as Pending.");
  }
});

async function saveSession(session) {
  if (!apiAvailable()) return null;
  try {
    const response = await fetch("/api/sessions", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...authHeaders() },
      body: JSON.stringify(session),
    });
    if (!response.ok) throw new Error("The session could not be saved");
    return await response.json();
  } catch (error) {
    showToast(error.message);
    return null;
  }
}

function renderSessionList() {
  const sessionList = document.getElementById("sessionList");
  sessionList.innerHTML = "";
  if (!currentSessions.length) {
    sessionList.innerHTML = '<p class="empty-state">No sessions planned yet. Click “Add study session” to get started.</p>';
    return;
  }
  currentSessions.forEach((session) => {
    addSessionRow(sessionList, session);
  });
}

async function loadSessions() {
  if (!apiAvailable()) {
    currentSessions = getLocalSessions().map((session) => ({
      ...session,
      done: Boolean(session.done),
      completedDate: session.done ? (session.completedDate || formatDateKey()) : null,
      duration: session.duration || "60 minutes",
    }));
    renderSessionList();
    updateDashboard();
    return;
  }

  const sessionList = document.getElementById("sessionList");
  sessionList.innerHTML = '<p class="empty-state">Loading your study sessions…</p>';
  try {
    const response = await fetch("/api/sessions", { headers: authHeaders() });
    if (!response.ok) throw new Error("Study sessions could not be loaded.");
    const sessions = await response.json();
    const statusMap = getSessionStatusMap();
    currentSessions = sessions.reverse().map((session) => {
      const status = statusMap[session.id] || {};
      return {
        id: session.id,
        subject: session.subject,
        topic: session.topic,
        time: session.time,
        duration: session.duration || "60 minutes",
        done: Boolean(status.done),
        completedDate: status.done ? (status.completedDate || formatDateKey()) : null,
      };
    });
    renderSessionList();
    updateDashboard();
  } catch (error) {
    currentSessions = [];
    sessionList.innerHTML = '<p class="empty-state error-state">Your study sessions could not be loaded. Please try again.</p>';
    updateDashboard();
    showToast("Study sessions could not be loaded.");
  }
}

function formatTime(value) {
  if (!value || !value.includes(":")) return value || "";
  const [hours, minutes] = value.split(":").map(Number);
  return new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit" })
    .format(new Date(2024, 0, 1, hours, minutes));
}

function addSessionRow(container, session) {
  const isDone = Boolean(session.done);
  const subtitle = `${session.topic} · ${session.duration || "60 minutes"}`;
  container.insertAdjacentHTML("beforeend", `
    <article class="session-row" data-id="${escapeHtml(session.id || "")}">
      <span class="subject-dot ${isDone ? "done" : "indigo"}"></span>
      <div><strong>${escapeHtml(session.subject)}</strong><small>${escapeHtml(subtitle)}</small></div>
      <time>${escapeHtml(formatTime(session.time))}</time>
      <div class="session-actions">
        <button type="button" class="status-toggle${isDone ? " done" : ""}" aria-pressed="${isDone ? "true" : "false"}">${isDone ? "✓ Done" : "Pending"}</button>
        <button type="button" class="row-action edit-session" aria-label="Edit ${escapeHtml(session.subject)}">Edit</button>
        <button type="button" class="row-action delete-session" aria-label="Delete ${escapeHtml(session.subject)}">Delete</button>
      </div>
    </article>
  `);
  const row = container.lastElementChild;
  row.querySelector(".status-toggle")?.addEventListener("click", () => toggleSessionDone(session.id));
  row.querySelector(".edit-session")?.addEventListener("click", () => editSession(session.id));
  row.querySelector(".delete-session")?.addEventListener("click", () => deleteSession(session.id));
}

function toggleSessionDone(sessionId) {
  const session = currentSessions.find((item) => item.id === sessionId);
  if (!session) return;
  session.done = !session.done;
  session.completedDate = session.done ? formatDateKey() : null;

  if (!apiAvailable()) {
    saveLocalSessions(currentSessions);
  } else {
    const statusMap = getSessionStatusMap();
    statusMap[sessionId] = {
      done: session.done,
      completedDate: session.completedDate,
    };
    saveSessionStatusMap(statusMap);
  }

  renderSessionList();
  updateDashboard();
  showToast(
    session.done
      ? `${session.subject} marked as Done (${session.duration || "60 minutes"} added to graph).`
      : `${session.subject} marked as Pending.`
  );
}

function editSession(sessionId) {
  const session = currentSessions.find((item) => item.id === sessionId);
  if (!session) return;
  openSessionDialog(session);
}

async function updateSessionDetails(sessionId, updates) {
  const session = currentSessions.find((item) => item.id === sessionId);
  if (!session) return;

  if (!apiAvailable()) {
    session.subject = updates.subject;
    session.topic = updates.topic;
    session.time = updates.time;
    session.duration = updates.duration;
    saveLocalSessions(currentSessions);
    renderSessionList();
    updateDashboard();
    closeSessionDialog();
    sessionForm.reset();
    showToast("Study session updated.");
    return;
  }

  try {
    const response = await fetch(`/api/sessions/${sessionId}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json", ...authHeaders() },
      body: JSON.stringify(updates),
    });
    if (!response.ok) throw new Error("Session could not be updated");
    const updated = await response.json();
    session.subject = updated.subject;
    session.topic = updated.topic;
    session.time = updated.time || updates.time;
    session.duration = updated.duration || updates.duration;
    renderSessionList();
    updateDashboard();
    closeSessionDialog();
    sessionForm.reset();
    showToast("Study session updated.");
  } catch (error) {
    showToast(error.message);
  }
}

async function deleteSession(sessionId) {
  const session = currentSessions.find((item) => item.id === sessionId);
  const label = session ? session.subject : "this study session";
  const confirmed = await openConfirmDialog({
    kicker: "Remove session",
    title: "Delete study session?",
    message: `Remove "${label}" from your plan? This also updates your completed tasks and graph.`,
    confirmText: "Delete",
    danger: true,
  });
  if (!confirmed) return;

  if (!apiAvailable()) {
    currentSessions = currentSessions.filter((item) => item.id !== sessionId);
    saveLocalSessions(currentSessions);
    renderSessionList();
    updateDashboard();
    showToast("Study session deleted.");
    return;
  }

  try {
    const response = await fetch(`/api/sessions/${sessionId}`, {
      method: "DELETE",
      headers: authHeaders(),
    });
    if (!response.ok) throw new Error("Session could not be deleted");
    const statusMap = getSessionStatusMap();
    delete statusMap[sessionId];
    saveSessionStatusMap(statusMap);
    currentSessions = currentSessions.filter((item) => item.id !== sessionId);
    renderSessionList();
    updateDashboard();
    showToast("Study session deleted.");
  } catch (error) {
    showToast(error.message);
  }
}

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;",
  })[character]);
}

if (authToken && currentUser) {
  openApplication();
}

const resetToken = new URLSearchParams(window.location.search).get("reset_token");
const resetForm = document.getElementById("resetPasswordForm");
if (resetToken) {
  loginView.classList.add("is-hidden");
  appView.classList.add("is-hidden");
  document.getElementById("resetView").classList.remove("is-hidden");
  const cleanUrl = new URL(window.location.href);
  cleanUrl.searchParams.delete("reset_token");
  window.history.replaceState({}, "", cleanUrl.pathname + cleanUrl.search + cleanUrl.hash);
}

resetForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const newPassword = document.getElementById("newPassword").value;
  const confirmation = document.getElementById("confirmPassword").value;
  const message = document.getElementById("resetMessage");
  if (newPassword.length < 8) {
    message.textContent = "Use at least 8 characters for your new password.";
    message.style.color = "#bd5b65";
    return;
  }
  if (newPassword !== confirmation) {
    message.textContent = "Those passwords do not match.";
    message.style.color = "#bd5b65";
    return;
  }

  const submitButton = resetForm.querySelector("button[type='submit']");
  submitButton.disabled = true;
  submitButton.textContent = "Updating...";
  try {
    const response = await fetch("/api/auth/reset-password", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token: resetToken, password: newPassword }),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.detail || "Unable to update password.");
    message.textContent = data.message;
    message.style.color = "#6b806b";
    localStorage.removeItem("smartStudyToken");
    localStorage.removeItem("smartStudyUser");
    window.history.replaceState({}, "", window.location.pathname);
    window.setTimeout(() => {
      document.getElementById("resetView").classList.add("is-hidden");
      loginView.classList.remove("is-hidden");
    }, 1400);
  } catch (error) {
    message.textContent = error.message;
    message.style.color = "#bd5b65";
  } finally {
    submitButton.disabled = false;
    submitButton.textContent = "Update password";
  }
});
