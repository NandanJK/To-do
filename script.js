/* ==========================================================================
   Ledger — vanilla JS to-do app
   State lives in localStorage; no backend, no build step.
   ========================================================================== */

(() => {
  "use strict";

  const STORAGE_KEY = "ledger.tasks.v1";
  const THEME_KEY = "ledger.theme.v1";

  /** @typedef {{id:string, text:string, completed:boolean, priority:'low'|'medium'|'high', due:string|null, createdAt:number}} Task */

  // ---- DOM references ------------------------------------------------
  const form = document.getElementById("taskForm");
  const input = document.getElementById("taskInput");
  const prioritySelect = document.getElementById("prioritySelect");
  const dueInput = document.getElementById("dueInput");
  const list = document.getElementById("taskList");
  const emptyState = document.getElementById("emptyState");
  const counter = document.getElementById("taskCounter");
  const tabs = document.querySelectorAll(".tab");
  const clearCompletedBtn = document.getElementById("clearCompleted");
  const themeToggle = document.getElementById("themeToggle");
  const todayDateEl = document.getElementById("todayDate");

  // ---- State -----------------------------------------------------------
  /** @type {Task[]} */
  let tasks = loadTasks();
  let currentFilter = "all"; // 'all' | 'active' | 'completed'
  let dragSourceId = null;

  // ---- Init --------------------------------------------------------------
  init();

  function init() {
    initTheme();
    todayDateEl.textContent = formatToday();
    render();

    form.addEventListener("submit", handleAddTask);
    list.addEventListener("click", handleListClick);
    list.addEventListener("dblclick", handleListDblClick);
    list.addEventListener("dragstart", handleDragStart);
    list.addEventListener("dragover", handleDragOver);
    list.addEventListener("dragleave", handleDragLeave);
    list.addEventListener("drop", handleDrop);
    list.addEventListener("dragend", handleDragEnd);

    tabs.forEach(tab => tab.addEventListener("click", () => setFilter(tab.dataset.filter)));
    clearCompletedBtn.addEventListener("click", handleClearCompleted);
    themeToggle.addEventListener("click", toggleTheme);
  }

  // ---- Persistence -------------------------------------------------------

  function loadTasks() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch (err) {
      console.error("Could not read saved tasks:", err);
      return [];
    }
  }

  function saveTasks() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(tasks));
    } catch (err) {
      console.error("Could not save tasks:", err);
    }
  }

  // ---- Theme --------------------------------------------------------------

  function initTheme() {
    let theme = localStorage.getItem(THEME_KEY);
    if (!theme) {
      theme = window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
    }
    applyTheme(theme);
  }

  function applyTheme(theme) {
    document.documentElement.setAttribute("data-theme", theme);
    themeToggle.setAttribute("aria-label", theme === "dark" ? "Switch to light mode" : "Switch to dark mode");
    localStorage.setItem(THEME_KEY, theme);
  }

  function toggleTheme() {
    const current = document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light";
    applyTheme(current === "dark" ? "light" : "dark");
  }

  // ---- Task operations ------------------------------------------------------

  function handleAddTask(e) {
    e.preventDefault();
    const text = input.value.trim();
    if (!text) return;

    /** @type {Task} */
    const task = {
      id: makeId(),
      text,
      completed: false,
      priority: prioritySelect.value || "medium",
      due: dueInput.value || null,
      createdAt: Date.now(),
    };

    tasks.unshift(task);
    saveTasks();
    render();

    input.value = "";
    dueInput.value = "";
    prioritySelect.value = "medium";
    input.focus();
  }

  function toggleComplete(id) {
    const task = tasks.find(t => t.id === id);
    if (!task) return;
    task.completed = !task.completed;
    saveTasks();
    render();
  }

  function deleteTask(id) {
    tasks = tasks.filter(t => t.id !== id);
    saveTasks();
    render();
  }

  function updateTaskText(id, newText) {
    const task = tasks.find(t => t.id === id);
    if (!task) return;
    const trimmed = newText.trim();
    if (trimmed) {
      task.text = trimmed;
    }
    saveTasks();
    render();
  }

  function handleClearCompleted() {
    const hadCompleted = tasks.some(t => t.completed);
    if (!hadCompleted) return;
    tasks = tasks.filter(t => !t.completed);
    saveTasks();
    render();
  }

  // ---- Filtering ------------------------------------------------------------

  function setFilter(filter) {
    currentFilter = filter;
    tabs.forEach(tab => tab.classList.toggle("is-active", tab.dataset.filter === filter));
    render();
  }

  function getVisibleTasks() {
    if (currentFilter === "active") return tasks.filter(t => !t.completed);
    if (currentFilter === "completed") return tasks.filter(t => t.completed);
    return tasks;
  }

  // ---- Rendering --------------------------------------------------------------

  function render() {
    const visible = getVisibleTasks();
    list.innerHTML = "";

    if (tasks.length === 0) {
      emptyState.hidden = false;
      emptyState.querySelector(".empty-title").textContent = "The page is blank.";
      emptyState.querySelector(".empty-sub").textContent = "Nothing logged yet — write your first entry above.";
    } else if (visible.length === 0) {
      emptyState.hidden = false;
      emptyState.querySelector(".empty-title").textContent = "No entries here.";
      emptyState.querySelector(".empty-sub").textContent =
        currentFilter === "completed"
          ? "Nothing closed out yet."
          : "Everything on this page is closed out.";
    } else {
      emptyState.hidden = true;
    }

    const frag = document.createDocumentFragment();
    visible.forEach(task => frag.appendChild(renderTaskRow(task)));
    list.appendChild(frag);

    const remaining = tasks.filter(t => !t.completed).length;
    counter.textContent = `${remaining} open`;
  }

  function renderTaskRow(task) {
    const li = document.createElement("li");
    li.className = `entry priority-${task.priority}${task.completed ? " is-completed" : ""}`;
    li.dataset.id = task.id;
    li.draggable = true;

    const overdue = isOverdue(task);

    li.innerHTML = `
      <span class="drag-handle" aria-hidden="true" title="Drag to reorder">⠿</span>
      <input
        type="checkbox"
        class="entry-check"
        aria-label="${task.completed ? "Mark as open" : "Mark as done"}"
        ${task.completed ? "checked" : ""}
      >
      <div class="entry-body">
        <div class="entry-text" tabindex="0" role="button" aria-label="Edit entry text">${escapeHtml(task.text)}</div>
        <div class="entry-meta">
          <span class="chip chip-${task.priority}">${capitalize(task.priority)}</span>
          ${task.due ? `<span class="chip ${overdue ? "chip-overdue" : "chip-due"}">${overdue ? "Overdue · " : "Due "}${formatDate(task.due)}</span>` : ""}
        </div>
      </div>
      <div class="entry-actions">
        <button type="button" class="icon-btn edit" aria-label="Edit entry" title="Edit">
          <svg viewBox="0 0 24 24"><path d="M4 20h4l11-11-4-4L4 16v4z"/><path d="M13.5 6.5l4 4"/></svg>
        </button>
        <button type="button" class="icon-btn delete" aria-label="Delete entry" title="Delete">
          <svg viewBox="0 0 24 24"><path d="M4 7h16"/><path d="M9 7V4h6v3"/><path d="M6 7l1 13h10l1-13"/></svg>
        </button>
      </div>
    `;
    return li;
  }

  // ---- Event delegation -----------------------------------------------------

  function handleListClick(e) {
    const row = e.target.closest(".entry");
    if (!row) return;
    const id = row.dataset.id;

    if (e.target.classList.contains("entry-check")) {
      toggleComplete(id);
      return;
    }
    if (e.target.closest(".icon-btn.delete")) {
      deleteTask(id);
      return;
    }
    if (e.target.closest(".icon-btn.edit")) {
      startEditing(row, id);
      return;
    }
  }

  function handleListDblClick(e) {
    const row = e.target.closest(".entry");
    if (!row) return;
    if (e.target.classList.contains("entry-text")) {
      startEditing(row, row.dataset.id);
    }
  }

  function startEditing(row, id) {
    if (row.querySelector(".entry-edit-input")) return; // already editing
    const task = tasks.find(t => t.id === id);
    if (!task) return;

    const textEl = row.querySelector(".entry-text");
    const editInput = document.createElement("input");
    editInput.type = "text";
    editInput.className = "entry-edit-input";
    editInput.value = task.text;
    editInput.maxLength = 140;
    editInput.setAttribute("aria-label", "Edit entry text");

    textEl.replaceWith(editInput);
    editInput.focus();
    editInput.select();

    const commit = () => updateTaskText(id, editInput.value);
    const cancel = () => render();

    editInput.addEventListener("keydown", ev => {
      if (ev.key === "Enter") { ev.preventDefault(); commit(); }
      if (ev.key === "Escape") { ev.preventDefault(); cancel(); }
    });
    editInput.addEventListener("blur", commit);
  }

  // ---- Drag & drop reordering -------------------------------------------------

  function handleDragStart(e) {
    const row = e.target.closest(".entry");
    if (!row) return;
    dragSourceId = row.dataset.id;
    row.classList.add("is-dragging");
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData("text/plain", dragSourceId);
  }

  function handleDragOver(e) {
    const row = e.target.closest(".entry");
    if (!row) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    row.classList.add("drag-over");
  }

  function handleDragLeave(e) {
    const row = e.target.closest(".entry");
    if (row) row.classList.remove("drag-over");
  }

  function handleDrop(e) {
    const targetRow = e.target.closest(".entry");
    if (!targetRow || !dragSourceId) return;
    e.preventDefault();
    targetRow.classList.remove("drag-over");

    const targetId = targetRow.dataset.id;
    if (targetId === dragSourceId) return;

    const fromIndex = tasks.findIndex(t => t.id === dragSourceId);
    const toIndex = tasks.findIndex(t => t.id === targetId);
    if (fromIndex === -1 || toIndex === -1) return;

    const [moved] = tasks.splice(fromIndex, 1);
    tasks.splice(toIndex, 0, moved);

    saveTasks();
    render();
  }

  function handleDragEnd(e) {
    const row = e.target.closest(".entry");
    if (row) row.classList.remove("is-dragging");
    document.querySelectorAll(".entry.drag-over").forEach(el => el.classList.remove("drag-over"));
    dragSourceId = null;
  }

  // ---- Utilities ---------------------------------------------------------------

  function makeId() {
    return `t_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  }

  function capitalize(str) {
    return str.charAt(0).toUpperCase() + str.slice(1);
  }

  function escapeHtml(str) {
    const div = document.createElement("div");
    div.textContent = str;
    return div.innerHTML;
  }

  function formatToday() {
    return new Date().toLocaleDateString(undefined, { weekday: "long", year: "numeric", month: "long", day: "numeric" });
  }

  function formatDate(isoDate) {
    const d = new Date(`${isoDate}T00:00:00`);
    if (Number.isNaN(d.getTime())) return isoDate;
    return d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
  }

  function isOverdue(task) {
    if (!task.due || task.completed) return false;
    const due = new Date(`${task.due}T23:59:59`);
    return due.getTime() < Date.now();
  }
})();
