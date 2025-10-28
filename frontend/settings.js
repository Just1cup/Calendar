// Theme management function
function applyTheme(theme) {
  if (theme === 'dark') {
    document.documentElement.setAttribute('data-theme', 'dark');
  } else {
    document.documentElement.removeAttribute('data-theme');
  }
}

document.addEventListener('DOMContentLoaded', () => {
  // Apply the saved theme from localStorage
  const savedTheme = localStorage.getItem('theme') || 'light';
  applyTheme(savedTheme);

  const user = UserManager.getUser();
  if (!user) {
    window.location.replace('onboarding.html');
    return;
  }

  const nameInput = document.getElementById('settings-name');
  const scheduleSelect = document.getElementById('settings-schedule-type');
  const startDateInput = document.getElementById('settings-start-date');
  const workStartInput = document.getElementById('settings-work-start');
  const workEndInput = document.getElementById('settings-work-end');
  const fixedDaysSection = document.getElementById('settings-fixed-days');
  const customSection = document.getElementById('settings-custom-pattern');
  const backBtn = document.getElementById('back-to-calendar');
  const resetBtn = document.getElementById('reset-account');
  const saveBtn = document.getElementById('save-settings');
  const onboardingBtn = document.getElementById('go-onboarding');
  const generatePatternBtn = document.getElementById('settings-generate-pattern');
  const patternLengthInput = document.getElementById('settings-pattern-length');
  const patternEditor = document.getElementById('settings-pattern-editor');
  const weekdayCheckboxes = Array.from(document.querySelectorAll('.settings-weekday'));

  function populateForm() {
    nameInput.value = user.name;
    scheduleSelect.value = user.scheduleType;
    startDateInput.value = user.startDate;
    workStartInput.value = user.workStartTime;
    workEndInput.value = user.workEndTime;

    // Handle 6x1 rest day
    if (user.scheduleType === '6x1' && typeof user.customPattern === 'number') {
      const restDayInput = restDayInputs.find(input => parseInt(input.value) === user.customPattern);
      if (restDayInput) {
        restDayInput.checked = true;
      }
    }

    // Handle 12x36 type
    if (user.scheduleType === '12x36' && typeof user.customPattern === 'string') {
      const typeInput = type12x36Inputs.find(input => input.value === user.customPattern);
      if (typeInput) {
        typeInput.checked = true;
      }
    }

    if (user.scheduleType === 'fixed' && Array.isArray(user.customPattern)) {
      weekdayCheckboxes.forEach((checkbox) => {
        checkbox.checked = user.customPattern.includes(parseInt(checkbox.value, 10));
      });
    } else if (user.scheduleType === 'custom' && Array.isArray(user.customPattern)) {
      patternLengthInput.value = user.customPattern.length;
      renderPattern(user.customPattern);
    }
    updateSections(user.scheduleType);
  }

  const restDaySection = document.getElementById('settings-6x1-rest');
  const restDayInputs = Array.from(document.querySelectorAll('.settings-rest-day'));
  const type12x36Section = document.getElementById('settings-12x36-type');
  const type12x36Inputs = Array.from(document.querySelectorAll('.settings-12x36'));

  function updateSections(type) {
    fixedDaysSection.classList.toggle('hidden', type !== 'fixed');
    customSection.classList.toggle('hidden', type !== 'custom');
    restDaySection.classList.toggle('hidden', type !== '6x1');
    type12x36Section.classList.toggle('hidden', type !== '12x36');
  }

  function renderPattern(pattern) {
    patternEditor.innerHTML = '';
    const fragment = document.createDocumentFragment();
    pattern.forEach((value, index) => {
      const day = document.createElement('div');
      day.className = value === 1 ? 'pattern-day work' : 'pattern-day off';
      day.dataset.index = String(index);
      day.dataset.value = String(value);

      const label = document.createElement('div');
      label.className = 'pattern-day-label';
      label.textContent = `Dia ${index + 1}`;

      const status = document.createElement('div');
      status.className = 'pattern-day-status';
      status.textContent = value === 1 ? 'Trabalho' : 'Folga';

      day.appendChild(label);
      day.appendChild(status);
      day.addEventListener('click', () => {
        const isWorkDay = day.dataset.value === '1';
        day.dataset.value = isWorkDay ? '0' : '1';
        day.classList.toggle('work', !isWorkDay);
        day.classList.toggle('off', isWorkDay);
        status.textContent = isWorkDay ? 'Folga' : 'Trabalho';
      });

      fragment.appendChild(day);
    });
    patternEditor.appendChild(fragment);
  }

  scheduleSelect.addEventListener('change', (event) => {
    const { value } = event.target;
    updateSections(value);
  });

  generatePatternBtn.addEventListener('click', () => {
    const length = Math.max(2, Math.min(30, parseInt(patternLengthInput.value, 10) || 7));
    patternLengthInput.value = length;
    renderPattern(Array(length).fill(1));
  });

  backBtn.addEventListener('click', () => {
    window.location.assign('index.html');
  });

  if (onboardingBtn) {
    onboardingBtn.addEventListener('click', () => {
      window.location.assign('onboarding.html');
    });
  }

  resetBtn.addEventListener('click', () => {
    if (confirm('Tem certeza que deseja resetar sua conta? Todos os dados serão apagados.')) {
      UserManager.deleteUser();
      localStorage.clear();
      window.location.replace('onboarding.html');
    }
  });

  saveBtn.addEventListener('click', () => {
    const updates = {
      name: nameInput.value.trim(),
      scheduleType: scheduleSelect.value,
      startDate: startDateInput.value,
      workStartTime: workStartInput.value,
      workEndTime: workEndInput.value,
      customPattern: null
    };

    if (!updates.name || !updates.startDate) {
      alert('Preencha nome e data de início.');
      return;
    }

    if (updates.scheduleType === '12x36') {
      const selectedType = type12x36Inputs.find(input => input.checked);
      if (!selectedType) {
        alert('Selecione se prefere trabalhar em dias pares ou ímpares na escala 12x36.');
        return;
      }
      updates.customPattern = selectedType.value;
    } else if (updates.scheduleType === '6x1') {
      const selectedRestDay = restDayInputs.find(input => input.checked);
      if (!selectedRestDay) {
        alert('Selecione o dia de folga para a escala 6x1.');
        return;
      }
      updates.customPattern = parseInt(selectedRestDay.value, 10);
    } else if (updates.scheduleType === 'fixed') {
      const selectedDays = weekdayCheckboxes
        .filter((checkbox) => checkbox.checked)
        .map((checkbox) => parseInt(checkbox.value, 10));
      if (selectedDays.length === 0) {
        alert('Selecione ao menos um dia da semana.');
        return;
      }
      updates.customPattern = selectedDays;
    } else if (updates.scheduleType === 'custom') {
      const nodes = Array.from(patternEditor.querySelectorAll('.pattern-day'));
      if (nodes.length === 0) {
        alert('Gere o padrão personalizado.');
        return;
      }
      updates.customPattern = nodes.map((node) => parseInt(node.dataset.value, 10));
    }

    UserManager.updateUser(updates);
    window.location.assign('index.html');
  });

  populateForm();

  // Set up storage event listener to sync theme across tabs
  window.addEventListener('storage', (event) => {
    if (event.key === 'theme') {
      applyTheme(event.newValue || 'light');
    }
  });
});
