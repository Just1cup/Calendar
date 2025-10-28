document.addEventListener('DOMContentLoaded', async () => {
  const user = UserManager.getUser();
  if (!user) {
    window.location.replace('onboarding.html');
    return;
  }

  const themeToggle = document.getElementById('theme-toggle');
  const settingsBtn = document.getElementById('settings-btn');
  const logoutBtn = document.getElementById('logout-btn');

  const logoutDialog = document.getElementById('logout-dialog');
  
  function showLogoutDialog() {
    if (logoutDialog) {
      logoutDialog.classList.remove('hidden');
    }
  }

  function hideLogoutDialog() {
    if (logoutDialog) {
      logoutDialog.classList.add('hidden');
    }
  }

  function handleLogout() {
    UserManager.deleteUser();
    window.location.replace('onboarding.html');
  }

  if (logoutBtn) {
    logoutBtn.addEventListener('click', showLogoutDialog);
  }

  // Handle logout dialog buttons
  document.querySelectorAll('[data-dismiss="logout"]').forEach(button => {
    button.addEventListener('click', hideLogoutDialog);
  });

  const confirmLogoutBtn = document.getElementById('confirm-logout');
  if (confirmLogoutBtn) {
    confirmLogoutBtn.addEventListener('click', handleLogout);
  }

  // Close dialog on Escape key
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && logoutDialog && !logoutDialog.classList.contains('hidden')) {
      hideLogoutDialog();
    }
  });

  // Close dialog when clicking outside
  logoutDialog?.addEventListener('click', (event) => {
    if (event.target === logoutDialog) {
      hideLogoutDialog();
    }
  });
  const iconLight = document.getElementById('theme-icon-light');
  const iconDark = document.getElementById('theme-icon-dark');

  const calendarContainer = document.getElementById('calendar-container');
  const notesSummary = document.getElementById('notes-summary');
  const notesCount = document.getElementById('notes-count');
  const modal = document.getElementById('note-modal');
  const modalTitle = document.getElementById('modal-date');
  const noteText = document.getElementById('note-text');
  const closeModalBtn = document.getElementById('close-modal');
  const saveNoteBtn = document.getElementById('save-note');
  const deleteNoteBtn = document.getElementById('delete-note');
  const ctxMenu = document.getElementById('note-ctxmenu');

  const API_BASE = 'http://localhost:3000';
  const notesIndex = new Map();
  let currentISO = null;

  const getTheme = () => localStorage.getItem('theme') || 'light';
  const applyTheme = (theme) => {
    localStorage.setItem('theme', theme);
    if (theme === 'dark') {
      document.documentElement.setAttribute('data-theme', 'dark');
      if (iconLight) iconLight.style.display = 'none';
      if (iconDark) iconDark.style.display = 'block';
      // Switch to dark mode icons
      document.querySelectorAll('.icon-img').forEach(img => {
        const darkSrc = img.getAttribute('data-dark');
        if (darkSrc) {
          img.src = darkSrc;
        }
      });
    } else {
      document.documentElement.removeAttribute('data-theme');
      if (iconLight) iconLight.style.display = 'block';
      if (iconDark) iconDark.style.display = 'none';
      // Switch to light mode icons
      document.querySelectorAll('.icon-img').forEach(img => {
        const lightSrc = img.getAttribute('data-light');
        if (lightSrc) {
          img.src = lightSrc;
        }
      });
    }
  };

  applyTheme(getTheme());
  if (themeToggle) {
    themeToggle.addEventListener('click', () => {
      applyTheme(getTheme() === 'light' ? 'dark' : 'light');
    });
  }

  if (settingsBtn) {
    settingsBtn.addEventListener('click', () => {
      window.location.assign('settings.html');
    });
  }

  const formatISO = (year, month, day) => `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  const monthsAhead = (count) => {
    const start = new Date();
    return Array.from({ length: count }, (_, idx) => new Date(start.getFullYear(), start.getMonth() + idx, 1));
  };

  async function fetchAllNotes() {
    try {
      const res = await fetch(`${API_BASE}/notes/summary`);
      if (!res.ok) throw new Error('network');
      const json = await res.json();
      return json.map((row) => ({ date: row.date, note: row.snippet }));
    } catch (err) {
      const fallback = [];
      for (let i = 0; i < localStorage.length; i += 1) {
        const key = localStorage.key(i);
        if (key && key.startsWith('note:')) {
          fallback.push({ date: key.slice(5), note: localStorage.getItem(key) || '' });
        }
      }
      return fallback.sort((a, b) => a.date.localeCompare(b.date));
    }
  }

  async function fetchNote(date) {
    try {
      const res = await fetch(`${API_BASE}/notes/${date}`);
      if (!res.ok) throw new Error('network');
      const json = await res.json();
      return json.note || '';
    } catch (err) {
      return localStorage.getItem(`note:${date}`) || '';
    }
  }

  async function saveNote(date, text) {
    try {
      const res = await fetch(`${API_BASE}/notes`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ date, note: text })
      });
      if (!res.ok) throw new Error('network');
    } catch (err) {
      // Ignore network errors, rely on local persistence
    }

    if (text.trim()) {
      localStorage.setItem(`note:${date}`, text);
      notesIndex.set(date, text);
    } else {
      localStorage.removeItem(`note:${date}`);
      notesIndex.delete(date);
    }
    updateSidebar();
    updateCalendarBadges();
  }

  const isDayOff = (year, monthIndex, day) => !WorkScheduleCalculator.isWorkDay(new Date(year, monthIndex, day), user);

  function showCtxMenu(x, y, date) {
    if (!ctxMenu) return;
    ctxMenu.dataset.date = date;
    ctxMenu.style.left = `${x}px`;
    ctxMenu.style.top = `${y}px`;
    ctxMenu.classList.remove('hidden');
  }

  function hideCtxMenu() {
    if (!ctxMenu) return;
    ctxMenu.dataset.date = '';
    ctxMenu.classList.add('hidden');
  }

  document.addEventListener('click', (event) => {
    if (ctxMenu && !ctxMenu.contains(event.target)) hideCtxMenu();
  });

  if (ctxMenu) {
    const openItem = document.getElementById('ctx-open');
    const eraseItem = document.getElementById('ctx-erase');

    if (openItem) {
      openItem.addEventListener('click', () => {
        const date = ctxMenu.dataset.date;
        hideCtxMenu();
        if (date) openNoteModal(date);
      });
    }

    if (eraseItem) {
      eraseItem.addEventListener('click', async () => {
        const date = ctxMenu.dataset.date;
        hideCtxMenu();
        if (date) await saveNote(date, '');
      });
    }
  }

  function createMonthCard(date) {
    const year = date.getFullYear();
    const monthIndex = date.getMonth();

    const wrapper = document.createElement('div');
    wrapper.className = 'month-card';

    const header = document.createElement('h3');
    header.className = 'month-title';
    header.textContent = date.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
    wrapper.appendChild(header);

    const daysWrapper = document.createElement('div');
    daysWrapper.className = 'days-wrapper';

    const weekdays = document.createElement('div');
    weekdays.className = 'weekday-headers';
    ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'].forEach((weekday) => {
      const el = document.createElement('div');
      el.className = 'weekday';
      el.textContent = weekday;
      weekdays.appendChild(el);
    });
    daysWrapper.appendChild(weekdays);

    const grid = document.createElement('div');
    grid.className = 'days-grid';

    const firstWeekday = new Date(year, monthIndex, 1).getDay();
    const totalDays = new Date(year, monthIndex + 1, 0).getDate();

    for (let gap = 0; gap < firstWeekday; gap += 1) {
      const placeholder = document.createElement('div');
      placeholder.className = 'day-placeholder';
      grid.appendChild(placeholder);
    }

    const now = new Date();

    for (let day = 1; day <= totalDays; day += 1) {
      const button = document.createElement('button');
      button.className = 'day-button';
      button.textContent = day;
      const dateISO = formatISO(year, monthIndex + 1, day);
      button.dataset.date = dateISO;

      const sameDay = now.getFullYear() === year && now.getMonth() === monthIndex && now.getDate() === day;
      if (sameDay) {
        button.classList.add('bg-today');
      } else if (isDayOff(year, monthIndex, day)) {
        button.classList.add('bg-off');
      } else {
        button.classList.add('bg-work');
      }

      button.addEventListener('click', () => openNoteModal(dateISO));
      button.addEventListener('contextmenu', (event) => {
        event.preventDefault();
        showCtxMenu(event.clientX, event.clientY, dateISO);
      });

      grid.appendChild(button);
    }

    daysWrapper.appendChild(grid);
    wrapper.appendChild(daysWrapper);
    return wrapper;
  }

  function renderCalendar() {
    calendarContainer.innerHTML = '';
    const months = monthsAhead(12);
    const fragment = document.createDocumentFragment();
    months.forEach((monthDate) => {
      fragment.appendChild(createMonthCard(monthDate));
    });
    calendarContainer.appendChild(fragment);
    updateCalendarBadges();
  }

  async function openNoteModal(date) {
    currentISO = date;
    if (modalTitle) modalTitle.textContent = `Anotação — ${date}`;
    if (modal) modal.classList.remove('hidden');
    if (noteText) {
      noteText.value = 'Carregando...';
      noteText.value = await fetchNote(date);
      noteText.focus();
    }
    // Ensure any visible context menu is hidden when opening the modal
    if (typeof hideCtxMenu === 'function') hideCtxMenu();
  }

  function closeModal() {
    if (modal) modal.classList.add('hidden');
    currentISO = null;
    if (noteText) noteText.value = '';
    // Also hide context menu when closing the modal for consistency
    if (typeof hideCtxMenu === 'function') hideCtxMenu();
  }

  if (closeModalBtn) closeModalBtn.addEventListener('click', closeModal);
  if (saveNoteBtn) {
    saveNoteBtn.addEventListener('click', async () => {
      if (!currentISO) return;
      await saveNote(currentISO, noteText ? noteText.value || '' : '');
      closeModal();
    });
  }

  if (deleteNoteBtn) {
    deleteNoteBtn.addEventListener('click', async () => {
      if (!currentISO) return;
      await saveNote(currentISO, '');
      closeModal();
    });
  }

  window.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && modal && !modal.classList.contains('hidden')) {
      closeModal();
    }
  });

  function updateSidebar() {
    if (!notesSummary || !notesCount) return;

    notesSummary.innerHTML = '';
    const fragment = document.createDocumentFragment();

    const entries = Array.from(notesIndex.entries()).sort(([a], [b]) => a.localeCompare(b));
    entries.forEach(([date, text]) => {
      const card = document.createElement('div');
      card.className = 'note-card';
      card.dataset.date = date;

      const header = document.createElement('div');
      header.className = 'note-card-date';
      header.textContent = date;

      const preview = document.createElement('div');
      preview.className = 'note-card-preview';
      preview.textContent = text && text.trim() ? `${text.slice(0, 120)}${text.length > 120 ? '…' : ''}` : 'Sem conteúdo';

      card.appendChild(header);
      card.appendChild(preview);

      card.addEventListener('click', () => openNoteModal(date));
      card.addEventListener('contextmenu', (event) => {
        event.preventDefault();
        showCtxMenu(event.clientX, event.clientY, date);
      });

      fragment.appendChild(card);
    });

    notesSummary.appendChild(fragment);
    notesCount.textContent = String(entries.length);
  }

  function updateCalendarBadges() {
    const buttons = calendarContainer.querySelectorAll('.day-button');
    buttons.forEach((button) => {
      const date = button.dataset.date;
      const note = notesIndex.get(date);
      const trimmed = note ? note.trim() : '';
      let badge = button.querySelector('.note-badge');

      if (trimmed && !badge) {
        badge = document.createElement('span');
        badge.className = 'note-badge';
        badge.title = 'Dia com anotação';
        button.appendChild(badge);
        button.classList.add('has-note');
      } else if (!trimmed && badge) {
        badge.remove();
        button.classList.remove('has-note');
      } else if (!trimmed) {
        button.classList.remove('has-note');
      }
    });
  }

  const notes = await fetchAllNotes();
  notes.forEach(({ date, note }) => {
    notesIndex.set(date, note || '');
  });

  renderCalendar();
  updateSidebar();
});
